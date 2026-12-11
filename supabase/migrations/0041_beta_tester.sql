-- Account types. 'beta_tester' accounts have no character limit (nothing else changes: tokens, daily caps and Pro
-- features still follow the plan). Separate from `plan` so a beta tester can also be Pro, and buying or losing Pro
-- never changes it. Set only from Admin → People (service role): profiles has no update policy for users.
alter table public.profiles add column if not exists account_type text not null default 'standard';
alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check check (account_type in ('standard', 'beta_tester'));

-- As in 0023, plus: beta testers have no character limit.
create or replace function public.enforce_character_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; n int;
begin
  -- A marketplace purchase is always allowed (as in 0015).
  if coalesce(current_setting('marketplace.trusted', true), '') = 'on' and new.purchased_from_listing_id is not null then
    return new;
  end if;
  select plan, is_admin, pro_until, account_type into p from public.profiles where id = new.user_id;
  if coalesce(p.is_admin, false) or p.plan = 'pro' or coalesce(p.pro_until > now(), false) or p.account_type = 'beta_tester' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  select count(*) into n from public.characters where user_id = new.user_id;
  if n >= 1 then raise exception 'character_limit_reached'; end if;
  return new;
end $$;
