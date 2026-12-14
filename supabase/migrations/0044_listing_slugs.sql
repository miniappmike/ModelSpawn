-- Readable marketplace addresses, draft edits for listings that are live, and last names for characters (all read by the app only once this has run).
--
-- Readable marketplace addresses: modelspawn.com/marketplace/sienna-rossi instead of /marketplace/<uuid>.
--
-- slug: the listing's current address, made from her name when she is published (and again when a live listing's
-- name changes). Unique, lower-case letters, digits and single dashes. Two models with the same name get -2, -3...
-- old_slugs: addresses she had before a rename, so old links still land on her page (they redirect to the new one).
-- Both are public (anyone who can see the listing can see its address). The old /marketplace/<uuid> links keep working
-- too: the page redirects them to the slug.

alter table public.marketplace_listings add column if not exists slug text;
alter table public.marketplace_listings add column if not exists old_slugs text[] not null default '{}';

do $$ begin
  alter table public.marketplace_listings add constraint marketplace_listings_slug_format
    check (slug is null or (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80));
exception when duplicate_object then null; end $$;

create unique index if not exists marketplace_listings_slug_key on public.marketplace_listings (slug);
create index if not exists marketplace_listings_old_slugs on public.marketplace_listings using gin (old_slugs);

-- Give every listing that is (or was) on show an address now, oldest first, so the first "Sienna" keeps "sienna".
do $$
declare r record; b text; candidate text; n int;
begin
  -- Sold listings can only be changed by trusted code (marketplace_listing_guard); this only fills in their address.
  perform set_config('marketplace.trusted', 'on', true);
  for r in select id, name from public.marketplace_listings where slug is null and status <> 'draft' order by coalesce(published_at, created_at), id loop
    b := coalesce(nullif(trim(both '-' from left(trim(both '-' from regexp_replace(lower(r.name), '[^a-z0-9]+', '-', 'g')), 60)), ''), 'model');
    candidate := b; n := 1;
    while exists (select 1 from public.marketplace_listings where slug = candidate) loop
      n := n + 1; candidate := b || '-' || n;
    end loop;
    update public.marketplace_listings set slug = candidate where id = r.id;
  end loop;
end $$;

grant select (slug, old_slugs) on public.marketplace_listings to anon, authenticated;

-- Edits to a listing that is already on show, saved but not published yet: {"name", "publicProfile", "savedAt"}.
-- Shoppers keep seeing public_profile until Update listing applies the draft. Private: only admins (service role) read it.
alter table public.marketplace_listings add column if not exists draft jsonb;

-- Her last name (optional), set on the character page. Her full name is "name last_name"; a new listing starts from it,
-- so her marketplace address becomes firstname-lastname. Characters are already private to their owner (row policy).
alter table public.characters add column if not exists last_name text;
do $$ begin
  alter table public.characters add constraint characters_last_name_length check (last_name is null or char_length(last_name) <= 60);
exception when duplicate_object then null; end $$;
