-- KYN KIDS: preços com o frete grátis embutido.
-- Preço novo = (preço original + R$ 12,50 de frete por peça) / 0,95 (taxa de pagamento), terminando em ,90,
-- sem nunca baixar o preço atual. Premissas: frete médio de R$ 25 e cerca de 2 peças por pedido.
-- "Preço original" é o de antes de qualquer aumento (store_price_backup). Para voltar atrás:
--   update public.store_catalog_variants v set unit_price = b.old_price
--   from public.store_price_backup b
--   where b.product_id = v.product_id and b.variant_index = v.variant_index;
update public.store_catalog_variants v
set unit_price = greatest(v.unit_price, round((b.old_price + 12.50) / 0.95 - 0.90) + 0.90)
from public.store_price_backup b
where b.product_id = v.product_id and b.variant_index = v.variant_index;
