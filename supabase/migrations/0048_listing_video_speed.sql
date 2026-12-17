alter table public.marketplace_listings
  add column if not exists preview_video_speed numeric not null default 1
  check (preview_video_speed between 1 and 3);

-- Admins have table-level UPDATE privileges. Only the owner-checked server action may set speed.
create or replace function public.guard_listing_video_speed() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.preview_video_path is distinct from old.preview_video_path then
    new.preview_video_speed := 1;
  elsif new.preview_video_speed is distinct from old.preview_video_speed and current_user in ('anon', 'authenticated') then
    raise exception 'Use the listing owner action to change playback speed';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_listing_video_speed on public.marketplace_listings;
create trigger guard_listing_video_speed before insert or update on public.marketplace_listings
  for each row execute function public.guard_listing_video_speed();
