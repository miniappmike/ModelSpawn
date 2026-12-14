-- Admin-set views and likes on marketplace listings (the owner's ask, December 14). Safe to run more than once.
-- The listing editor has Views and Likes fields. Saving them stores the difference from the real counts here, so new
-- real views and hearts keep adding on top of the number the admin set. Shown numbers never go below 0.
-- The Virality Rank uses the shown numbers.

create table if not exists public.listing_stat_adjust (
  listing_id uuid primary key references public.marketplace_listings on delete cascade,
  views int not null default 0,
  likes int not null default 0
);
alter table public.listing_stat_adjust enable row level security;
revoke all on public.listing_stat_adjust from anon, authenticated;

-- Sets what a listing shows. Only the server calls it, after checking the caller is an admin.
create or replace function public.set_listing_counts(p_listing uuid, p_views int, p_likes int)
returns table (views int, likes int)
language plpgsql security definer set search_path = public as $$
declare real_views int; real_likes int;
begin
  if p_views is null or p_likes is null or p_views < 0 or p_likes < 0 then
    raise exception 'counts_bad' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(sum(n), 0)::int into real_views from (
    select least(count(*), 5) as n from public.listing_views where listing_id = p_listing group by viewer) x;
  select coalesce(sum(presses), 0)::int into real_likes from public.listing_likes where listing_id = p_listing;
  insert into public.listing_stat_adjust as a (listing_id, views, likes) values (p_listing, p_views - real_views, p_likes - real_likes)
    on conflict (listing_id) do update set views = excluded.views, likes = excluded.likes;
  return query select p_views, p_likes;
end $$;
revoke all on function public.set_listing_counts(uuid, int, int) from public, anon, authenticated;
grant execute on function public.set_listing_counts(uuid, int, int) to service_role;

-- Hearts for the heart button: real presses plus the admin's adjustment.
create or replace function public.listing_like_counts(p_listings uuid[], p_liker text default null)
returns table (listing_id uuid, likes int, liked boolean)
language sql stable security definer set search_path = public as $$
  select l.id,
         greatest(0, (select coalesce(sum(k.presses), 0)::int from public.listing_likes k where k.listing_id = l.id)
           + coalesce((select a.likes from public.listing_stat_adjust a where a.listing_id = l.id), 0)),
         p_liker is not null and exists (select 1 from public.listing_likes k where k.listing_id = l.id and k.liker = p_liker)
  from public.marketplace_listings l
  where l.id = any (p_listings)
    and (l.status in ('available', 'sold') or (l.status = 'reserved' and l.reserved_until <= now()))
$$;
revoke all on function public.listing_like_counts(uuid[], text) from public, anon, authenticated;
grant execute on function public.listing_like_counts(uuid[], text) to service_role;

-- A heart press answers with the shown total too.
create or replace function public.listing_likes_shown(p_listing uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, (select coalesce(sum(presses), 0)::int from public.listing_likes where listing_id = p_listing)
    + coalesce((select likes from public.listing_stat_adjust where listing_id = p_listing), 0))
$$;
revoke all on function public.listing_likes_shown(uuid) from public, anon, authenticated;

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
  return query select removed = 0, public.listing_likes_shown(p_listing);
end $$;
revoke all on function public.toggle_listing_like(uuid, text) from public, anon, authenticated;
grant execute on function public.toggle_listing_like(uuid, text) to service_role;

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
  return query select true, public.listing_likes_shown(p_listing);
end $$;
revoke all on function public.add_listing_like(uuid, text) from public, anon, authenticated;
grant execute on function public.add_listing_like(uuid, text) to service_role;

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
    select p.id, p.status, p.published_at,
      greatest(0, coalesce(v.n, 0) + coalesce(a.views, 0))::int as views,
      greatest(0, coalesce(k.n, 0) + coalesce(a.likes, 0))::int as likes
    from pub p left join v on v.listing_id = p.id left join k on k.listing_id = p.id
      left join public.listing_stat_adjust a on a.listing_id = p.id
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
