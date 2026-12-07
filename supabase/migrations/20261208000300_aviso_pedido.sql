-- Marca quando a loja foi avisada por e-mail de um pedido pago (evita e-mail repetido).
alter table public.store_orders add column if not exists notified_at timestamptz;
