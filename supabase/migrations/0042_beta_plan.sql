-- Beta Tester is a plan (owner's call), not a separate account type: profiles.plan is now 'free', 'pro' or 'beta'.
-- Beta: unlimited characters; everything else as Free (tokens, daily caps, no Pro features). A Pro pass (pro_until)
-- still makes them Pro while it lasts. Replaces 0041's account_type column; anyone marked there moves to the plan.
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'pro', 'beta'));

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'account_type') then
    execute $q$update public.profiles set plan = 'beta' where account_type = 'beta_tester' and plan = 'free'$q$;
  end if;
end $$;

-- The trigger stops reading account_type first, then the column goes.
create or replace function public.enforce_character_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; n int;
begin
  -- A marketplace purchase is always allowed (as in 0015).
  if coalesce(current_setting('marketplace.trusted', true), '') = 'on' and new.purchased_from_listing_id is not null then
    return new;
  end if;
  select plan, is_admin, pro_until into p from public.profiles where id = new.user_id;
  if coalesce(p.is_admin, false) or p.plan in ('pro', 'beta') or coalesce(p.pro_until > now(), false) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  select count(*) into n from public.characters where user_id = new.user_id;
  if n >= 1 then raise exception 'character_limit_reached'; end if;
  return new;
end $$;

alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles drop column if exists account_type;
