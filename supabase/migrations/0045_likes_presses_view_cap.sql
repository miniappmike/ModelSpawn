-- Marketplace hearts and views, round two (the owner's rules, December 14). Safe to run more than once.
--
-- Hearts:
--   * Everyone who isn't an admin hearts a persona once; pressing again takes the heart back (as before).
--   * Admins can press as many times as they like and every press adds one heart. Their presses are kept on their one
--     row in `presses`, so a persona's heart count is now the sum of presses, not the number of rows.
--   The app decides who is an admin (on the server) and calls add_listing_like for them, toggle_listing_like for others.
--
-- Views:
--   * Each person counts as at most 5 views of a persona: signed in, per account; signed out, per browser (the same
--     private visitor id the hearts use). After 5, more visits by that person are not recorded.
--   * The count is capped when it is read too, so visits recorded before this ran also count at most 5 per person.
--
-- The Virality Rank still orders personas for sale by views + likes, so it follows both changes on its own.

alter table public.listing_likes add column if not exists presses int not null default 1;
do $$ begin
  alter table public.listing_likes add constraint listing_likes_presses_positive check (presses >= 1);
exception when duplicate_object then null; end $$;

-- For "how many times has this person viewed her" on every view.
create index if not exists listing_views_listing_viewer on public.listing_views (listing_id, viewer);

-- A non-admin's heart: on if it's off, off if it's on. Returns the new state and the persona's total hearts.
create or replace function public.toggle_listing_like(p_listing uuid, p_liker text)
returns table (liked boolean, likes int)
language plpgsql security definer set search_path = public as $$
declare removed int;
begin
  if p_liker is null or p_liker !~ '^(u|v):[0-9a-f-]{36}$' then
    raise exception 'like_bad_liker' using errcode = 'invalid_parameter_value';
  end if;
  if not public.listing_is_public(p_listing::text) then
    raise exception 'like_not_public' using errcode = 'check_violation';
  end if;
  delete from public.listing_likes where listing_id = p_listing and liker = p_liker;
  get diagnostics removed = row_count;
  if removed = 0 then
    insert into public.listing_likes (listing_id, liker) values (p_listing, p_liker) on conflict do nothing;
  end if;
  return query select removed = 0,
    (select coalesce(sum(k.presses), 0)::int from public.listing_likes k where k.listing_id = p_listing);
end $$;
revoke all on function public.toggle_listing_like(uuid, text) from public, anon, authenticated;
grant execute on function public.toggle_listing_like(uuid, text) to service_role;

-- An admin's press: always adds one heart. Only for signed-in likers; the server checks they are an admin first.
create or replace function public.add_listing_like(p_listing uuid, p_liker text)
returns table (liked boolean, likes int)
language plpgsql security definer set search_path = public as $$
begin
  if p_liker is null or p_liker !~ '^u:[0-9a-f-]{36}$' then
    raise exception 'like_bad_liker' using errcode = 'invalid_parameter_value';
  end if;
  if not public.listing_is_public(p_listing::text) then
    raise exception 'like_not_public' using errcode = 'check_violation';
  end if;
  insert into public.listing_likes as k (listing_id, liker) values (p_listing, p_liker)
    on conflict (listing_id, liker) do update set presses = k.presses + 1;
  return query select true,
    (select coalesce(sum(k.presses), 0)::int from public.listing_likes k where k.listing_id = p_listing);
end $$;
revoke all on function public.add_listing_like(uuid, text) from public, anon, authenticated;
grant execute on function public.add_listing_like(uuid, text) to service_role;

create or replace function public.listing_like_counts(p_listings uuid[], p_liker text default null)
returns table (listing_id uuid, likes int, liked boolean)
language sql stable security definer set search_path = public as $$
  select l.id,
         (select coalesce(sum(k.presses), 0)::int from public.listing_likes k where k.listing_id = l.id),
         p_liker is not null and exists (select 1 from public.listing_likes k where k.listing_id = l.id and k.liker = p_liker)
  from public.marketplace_listings l
  where l.id = any (p_listings)
    and (l.status in ('available', 'sold') or (l.status = 'reserved' and l.reserved_until <= now()))
$$;
revoke all on function public.listing_like_counts(uuid[], text) from public, anon, authenticated;
grant execute on function public.listing_like_counts(uuid[], text) to service_role;

-- Records one view, unless this person has already been counted 5 times for her (or she isn't public).
create or replace function public.record_listing_view(p_listing uuid, p_viewer text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_viewer is null or p_viewer !~ '^(u|v):[0-9a-f-]{36}$' then
    raise exception 'view_bad_viewer' using errcode = 'invalid_parameter_value';
  end if;
  if not public.listing_is_public(p_listing::text) then return; end if;
  if (select count(*) from public.listing_views where listing_id = p_listing and viewer = p_viewer) >= 5 then return; end if;
  insert into public.listing_views (listing_id, viewer) values (p_listing, p_viewer);
end $$;
revoke all on function public.record_listing_view(uuid, text) from public, anon, authenticated;
grant execute on function public.record_listing_view(uuid, text) to service_role;

-- Views (at most 5 per person), hearts (sum of presses) and the Virality Rank, for public personas.
create or replace function public.listing_stats(p_listings uuid[] default null)
returns table (listing_id uuid, views int, likes int, rank int)
language sql stable security definer set search_path = public as $$
  with pub as (
    select l.id, l.status, l.published_at from public.marketplace_listings l
    where l.status in ('available', 'sold') or (l.status = 'reserved' and l.reserved_until <= now())
  ),
  per_viewer as (select listing_id, least(count(*), 5) as n from public.listing_views group by listing_id, viewer),
  v as (select listing_id, sum(n) as n from per_viewer group by listing_id),
  k as (select listing_id, sum(presses) as n from public.listing_likes group by listing_id),
  s as (
    select p.id, p.status, p.published_at, coalesce(v.n, 0)::int as views, coalesce(k.n, 0)::int as likes
    from pub p left join v on v.listing_id = p.id left join k on k.listing_id = p.id
  ),
  r as (
    select id, row_number() over (order by views + likes desc, published_at asc nulls last, id)::int as rank
    from s where status <> 'sold'
  )
  select s.id, s.views, s.likes, r.rank
  from s left join r on r.id = s.id
  where p_listings is null or s.id = any (p_listings)
$$;
revoke all on function public.listing_stats(uuid[]) from public, anon, authenticated;
grant execute on function public.listing_stats(uuid[]) to anon, authenticated, service_role;
