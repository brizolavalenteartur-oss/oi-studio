-- KYN KIDS: pagamento pelo Mercado Pago (Checkout Pro), frete configurável e limpeza de pedidos não pagos.
-- Compatível com a versão anterior do site: tudo é aditivo.

-- 1) Dados do pagamento no pedido
alter table public.store_orders
  add column if not exists mp_preference_id text,
  add column if not exists mp_payment_id text,
  add column if not exists mp_payment_type text,
  add column if not exists mp_status text,
  add column if not exists paid_at timestamptz;

-- Com Checkout Pro o cliente escolhe a forma de pagamento no Mercado Pago.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.store_orders'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%payment_method%'
  loop
    execute format('alter table public.store_orders drop constraint %I', c);
  end loop;
end $$;
alter table public.store_orders
  add constraint store_orders_payment_method_check check (payment_method in ('pix','credit','debit','mercadopago'));

-- 2) Ajustes da loja (frete): frete = 0 quando o subtotal >= free_shipping_min, senão shipping_flat_fee.
-- Com os dois em 0 o frete é sempre grátis.
create table if not exists public.store_settings (
  key text primary key,
  value numeric not null,
  updated_at timestamptz not null default now()
);
alter table public.store_settings enable row level security;
drop policy if exists "Settings are public" on public.store_settings;
create policy "Settings are public" on public.store_settings for select to anon, authenticated using (true);
drop policy if exists "Admins manage settings" on public.store_settings;
create policy "Admins manage settings" on public.store_settings for all to authenticated
  using (public.is_store_admin()) with check (public.is_store_admin());
grant select on public.store_settings to anon, authenticated;
grant insert, update, delete on public.store_settings to authenticated;
insert into public.store_settings (key, value) values ('shipping_flat_fee', 0), ('free_shipping_min', 0)
on conflict (key) do nothing;

-- 3) Pedido: calcula o frete no servidor e aceita 'mercadopago'
create or replace function public.submit_store_order(
  p_customer jsonb,
  p_items jsonb,
  p_payment_method text,
  p_delivery_method text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(10,2) := 0;
  v_item jsonb;
  v_variant public.store_catalog_variants%rowtype;
  v_quantity integer;
  v_line_total numeric(10,2);
  v_shipping_fee numeric(10,2) := 0;
  v_flat numeric(10,2);
  v_free_min numeric(10,2);
  v_email text := lower(trim(coalesce(p_customer->>'email', '')));
  v_cpf text := nullif(regexp_replace(coalesce(p_customer->>'cpf', ''), '[^0-9]', '', 'g'), '');
begin
  if p_payment_method not in ('pix','credit','debit','mercadopago') then
    raise exception 'Forma de pagamento inválida';
  end if;
  if p_delivery_method not in ('shipping','malinha') then
    raise exception 'Forma de entrega inválida';
  end if;
  if p_delivery_method = 'malinha' and lower(coalesce(p_customer->>'city','')) not like '%caxias do sul%' then
    raise exception 'A malinha gratuita está disponível somente em Caxias do Sul';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Carrinho inválido';
  end if;
  if coalesce(trim(p_customer->>'name'),'') = '' or v_email = ''
    or coalesce(trim(p_customer->>'phone'),'') = '' or coalesce(trim(p_customer->>'zip_code'),'') = ''
    or coalesce(trim(p_customer->>'address_line'),'') = '' or coalesce(trim(p_customer->>'address_number'),'') = ''
    or coalesce(trim(p_customer->>'neighborhood'),'') = '' or coalesce(trim(p_customer->>'city'),'') = ''
    or coalesce(trim(p_customer->>'state'),'') = '' then
    raise exception 'Preencha todos os dados obrigatórios de entrega';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido';
  end if;
  if length(regexp_replace(p_customer->>'zip_code', '[^0-9]', '', 'g')) <> 8 then
    raise exception 'CEP inválido';
  end if;
  if v_cpf is not null and not public.is_valid_cpf(v_cpf) then
    raise exception 'CPF inválido';
  end if;

  if (select count(*) from public.store_orders where customer_email = v_email and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'Muitos pedidos em pouco tempo com este e-mail. Aguarde alguns minutos ou fale com a loja.';
  end if;
  if (select count(*) from public.store_orders where created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'A loja recebeu muitos pedidos agora. Tente novamente em alguns minutos.';
  end if;

  insert into public.store_orders (
    customer_name, customer_email, customer_phone, customer_document, zip_code, address_line, address_number,
    complement, neighborhood, city, state, delivery_method, payment_method,
    subtotal, shipping_fee, total, payment_status, fulfillment_status, shipping_status
  ) values (
    trim(p_customer->>'name'), v_email, trim(p_customer->>'phone'), v_cpf,
    regexp_replace(p_customer->>'zip_code','[^0-9]','','g'), trim(p_customer->>'address_line'),
    trim(p_customer->>'address_number'), nullif(trim(coalesce(p_customer->>'complement','')),''),
    trim(p_customer->>'neighborhood'), trim(p_customer->>'city'), upper(trim(p_customer->>'state')),
    p_delivery_method, p_payment_method, 0, 0, 0, 'pending', 'received', 'quote_pending'
  ) returning id, order_number into v_order_id, v_order_number;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity is null or v_quantity < 1 or v_quantity > 20 then raise exception 'Quantidade inválida'; end if;

    select v.* into v_variant
    from public.store_catalog_variants v
    join public.store_products p on p.id = v.product_id and p.active
    where v.product_id = v_item->>'product_id'
      and v.variant_index = (v_item->>'variant_index')::integer
      and v.active = true
    for update of v;

    if not found then raise exception 'Produto ou tamanho indisponível'; end if;
    if v_variant.stock < v_quantity then
      raise exception 'Estoque insuficiente: % (tamanho %) — restam % unidade(s)',
        v_variant.product_name,
        v_variant.size_label || case when v_variant.color <> '' then ' ' || v_variant.color else '' end,
        v_variant.stock
        using errcode = 'P0001';
    end if;

    update public.store_catalog_variants
    set stock = stock - v_quantity
    where product_id = v_variant.product_id and variant_index = v_variant.variant_index;

    v_line_total := v_variant.unit_price * v_quantity;
    v_subtotal := v_subtotal + v_line_total;

    insert into public.store_order_items (
      order_id, product_id, variant_index, product_name, size_label, color, quantity, unit_price, line_total
    ) values (
      v_order_id, v_variant.product_id, v_variant.variant_index, v_variant.product_name, v_variant.size_label,
      v_variant.color, v_quantity, v_variant.unit_price, v_line_total
    );
  end loop;

  select coalesce((select value from public.store_settings where key = 'shipping_flat_fee'), 0) into v_flat;
  select coalesce((select value from public.store_settings where key = 'free_shipping_min'), 0) into v_free_min;
  v_shipping_fee := case when v_subtotal >= v_free_min then 0 else v_flat end;

  update public.store_orders
  set subtotal = v_subtotal, shipping_fee = v_shipping_fee, total = v_subtotal + v_shipping_fee
  where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping_fee,
    'total', v_subtotal + v_shipping_fee
  );
end;
$$;
revoke all on function public.submit_store_order(jsonb,jsonb,text,text) from public;
grant execute on function public.submit_store_order(jsonb,jsonb,text,text) to anon, authenticated;

-- 4) Aviso do Mercado Pago: só o servidor (service_role) chama. Idempotente.
create or replace function public.apply_payment_update(
  p_order_number text, p_payment_id text, p_status text, p_payment_type text, p_amount numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.store_orders%rowtype;
  v_note text := 'ok';
begin
  select * into o from public.store_orders where order_number = p_order_number for update;
  if not found then return jsonb_build_object('result', 'order_not_found'); end if;

  if p_status = 'approved' then
    -- Só confirma se o valor pago for exatamente o total do pedido.
    if p_amount is null or round(p_amount, 2) <> round(o.total, 2) then
      update public.store_orders
      set mp_payment_id = p_payment_id, mp_status = 'amount_mismatch', mp_payment_type = p_payment_type
      where id = o.id;
      return jsonb_build_object('result', 'amount_mismatch', 'expected', o.total, 'received', p_amount);
    end if;
    update public.store_orders
    set payment_status = 'paid', paid_at = coalesce(paid_at, now()),
        mp_payment_id = p_payment_id, mp_status = p_status, mp_payment_type = p_payment_type,
        payment_method = case p_payment_type
          when 'bank_transfer' then 'pix' when 'credit_card' then 'credit' when 'debit_card' then 'debit'
          else payment_method end
    where id = o.id;
    -- Pagou depois de o pedido ser cancelado por falta de pagamento: tenta reabrir (se ainda houver estoque).
    if o.fulfillment_status = 'cancelled' then
      begin
        update public.store_orders set fulfillment_status = 'received' where id = o.id;
        v_note := 'reopened';
      exception when others then
        v_note := 'paid_but_cancelled_no_stock';
      end;
    end if;
  elsif p_status in ('refunded', 'charged_back') then
    update public.store_orders
    set payment_status = 'refunded', mp_payment_id = p_payment_id, mp_status = p_status, mp_payment_type = p_payment_type
    where id = o.id;
  else
    -- pending, in_process, rejected, cancelled...: só registra. O cliente ainda pode tentar de novo no mesmo link.
    update public.store_orders
    set mp_payment_id = p_payment_id, mp_status = p_status, mp_payment_type = p_payment_type
    where id = o.id and payment_status <> 'paid';
  end if;

  return jsonb_build_object('result', v_note, 'order', o.order_number);
end;
$$;
revoke all on function public.apply_payment_update(text,text,text,text,numeric) from public, anon, authenticated;
grant execute on function public.apply_payment_update(text,text,text,text,numeric) to service_role;

-- 5) Página de retorno: status de um pedido pelo número (sem dados pessoais).
create or replace function public.get_order_status(p_order_number text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object(
       'order_number', order_number, 'total', total, 'payment_status', payment_status,
       'fulfillment_status', fulfillment_status, 'created_at', created_at)
     from public.store_orders where order_number = upper(trim(p_order_number))),
    'null'::jsonb);
$$;
grant execute on function public.get_order_status(text) to anon, authenticated;

-- 6) Pedidos que ninguém pagou liberam o estoque (o gatilho store_orders_restock devolve as peças).
create or replace function public.cancel_unpaid_orders(p_hours integer default 3)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update public.store_orders
  set fulfillment_status = 'cancelled', payment_status = 'failed'
  where payment_status = 'pending' and fulfillment_status = 'received'
    and created_at < now() - make_interval(hours => p_hours);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.cancel_unpaid_orders(integer) from public, anon, authenticated;
grant execute on function public.cancel_unpaid_orders(integer) to service_role;
