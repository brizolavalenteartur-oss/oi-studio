-- KYN KIDS: cadastro de produto com foto pelo painel.

-- 1) Fotos: leitura pública; só administradoras enviam, trocam ou apagam.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 5242880, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload product photos" on storage.objects;
create policy "Admins upload product photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'produtos' and public.is_store_admin());
drop policy if exists "Admins update product photos" on storage.objects;
create policy "Admins update product photos" on storage.objects for update to authenticated
  using (bucket_id = 'produtos' and public.is_store_admin())
  with check (bucket_id = 'produtos' and public.is_store_admin());
drop policy if exists "Admins delete product photos" on storage.objects;
create policy "Admins delete product photos" on storage.objects for delete to authenticated
  using (bucket_id = 'produtos' and public.is_store_admin());

-- 2) Cria o produto e os tamanhos juntos (ou nada). O produto novo aparece primeiro na vitrine.
create or replace function public.admin_create_product(p_product jsonb, p_variants jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := 'produto-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  v_name text := trim(coalesce(p_product->>'name', ''));
  v_category text := p_product->>'category';
  v_image text := trim(coalesce(p_product->>'image_url', ''));
  v_item jsonb;
  v_index integer := 0;
  v_price numeric(10,2);
  v_stock integer;
  v_size text;
begin
  if not public.is_store_admin() then
    raise exception 'Somente a administração da loja pode cadastrar produtos';
  end if;
  if v_name = '' or v_image = '' then raise exception 'Informe o nome e a foto do produto'; end if;
  if v_category not in ('Meninas','Meninos','Bebês','Conjuntos') then raise exception 'Categoria inválida'; end if;
  if jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) < 1 or jsonb_array_length(p_variants) > 40 then
    raise exception 'Informe de 1 a 40 tamanhos';
  end if;

  insert into public.store_products (id, name, category, image_url, description, position)
  values (v_id, v_name, v_category, v_image, nullif(trim(coalesce(p_product->>'description', '')), ''),
    coalesce((select min(position) from public.store_products), 1) - 1);

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_size := trim(coalesce(v_item->>'size', ''));
    v_price := (v_item->>'price')::numeric;
    v_stock := (v_item->>'stock')::integer;
    if v_size = '' then raise exception 'Todo tamanho precisa de um nome'; end if;
    if v_price is null or v_price <= 0 then raise exception 'Preço inválido no tamanho %', v_size; end if;
    if v_stock is null or v_stock < 0 then raise exception 'Estoque inválido no tamanho %', v_size; end if;
    insert into public.store_catalog_variants
      (product_id, variant_index, product_name, size_label, color, unit_price, stock, active)
    values (v_id, v_index, v_name, v_size, trim(coalesce(v_item->>'color', '')), v_price, v_stock, true);
    v_index := v_index + 1;
  end loop;

  return v_id;
end;
$$;
revoke all on function public.admin_create_product(jsonb,jsonb) from public, anon;
grant execute on function public.admin_create_product(jsonb,jsonb) to authenticated;
