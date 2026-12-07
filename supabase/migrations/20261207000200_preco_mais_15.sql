-- KYN KIDS: preços +15% (cobre o frete grátis), arredondados para terminar em ,90.
-- Os preços de antes ficam em store_price_backup; para voltar atrás:
--   update public.store_catalog_variants v set unit_price = b.old_price
--   from public.store_price_backup b
--   where b.product_id = v.product_id and b.variant_index = v.variant_index;
-- É seguro rodar de novo: o cálculo parte sempre do preço guardado no backup.
create table if not exists public.store_price_backup (
  product_id text not null,
  variant_index integer not null,
  old_price numeric(10,2) not null,
  saved_at timestamptz not null default now(),
  primary key (product_id, variant_index)
);
alter table public.store_price_backup enable row level security;
revoke all on public.store_price_backup from anon, authenticated;

insert into public.store_price_backup (product_id, variant_index, old_price)
select product_id, variant_index, unit_price from public.store_catalog_variants
on conflict (product_id, variant_index) do nothing;

update public.store_catalog_variants v
set unit_price = round(b.old_price * 1.15 - 0.90) + 0.90
from public.store_price_backup b
where b.product_id = v.product_id and b.variant_index = v.variant_index;
