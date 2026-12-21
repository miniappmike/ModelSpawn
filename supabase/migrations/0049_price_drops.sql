-- Price drops for Admin → CRM → Price Drop. Safe to run more than once.

-- When an admin lowers a listing's price, what she cost before and when. Cleared when the price goes back up to (or
-- past) that price. Only the server (service role) writes these.
alter table public.marketplace_listings
  add column if not exists price_drop_from_cents int check (price_drop_from_cents is null or price_drop_from_cents > 0),
  add column if not exists price_dropped_at timestamptz;

-- A blast is a New Drop flyer ('drop', every blast so far) or a Price Drop flyer ('price'). A price blast keeps the
-- was/now prices its flyer and emails show.
alter table public.crm_blasts
  add column if not exists kind text not null default 'drop',
  add column if not exists price_from_cents int,
  add column if not exists price_to_cents int;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_blasts_kind_check') then
    alter table public.crm_blasts add constraint crm_blasts_kind_check check (kind in ('drop', 'price'));
  end if;
end $$;
create index if not exists crm_blasts_listing_kind on public.crm_blasts (listing_id, kind, status);
