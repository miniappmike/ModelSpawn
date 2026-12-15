-- Faster database reads (December 15, the owner asked for a faster site). Safe to run more than once. Changes no data
-- and no rules: every policy below keeps exactly who can read and write what.
--
-- 1. Row rules ask "who is signed in?" once per query instead of once per row. Writing auth.uid() as
--    (select auth.uid()) lets Postgres work it out one time (Supabase's performance advisor flagged all 19).
-- 2. Indexes on the columns pages look things up by that had none (a person's characters, a character's images and
--    prompts, a listing's source character).
-- 3. Small grid copies of finished images (`<image>.thumb.webp`, see src/lib/thumb-path.ts) can be read by the image's
--    owner under exactly the same rule as the image itself: own folder, own image, not expired. Until this runs, grids
--    simply keep loading the full-size images.

alter policy "own ledger read" on public.api_ledger using ((select auth.uid()) = user_id);
alter policy "own characters" on public.characters using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "file report" on public.content_reports with check ((select auth.uid()) = reporter_id);
alter policy "own credit lots read" on public.credit_lots using ((select auth.uid()) = user_id);
alter policy "own credit spends read" on public.credit_spends using ((select auth.uid()) = user_id);
alter policy "own daily usage read" on public.daily_usage using ((select auth.uid()) = user_id);
alter policy "own email prefs insert" on public.email_prefs with check ((select auth.uid()) = user_id);
alter policy "own email prefs read" on public.email_prefs using ((select auth.uid()) = user_id);
alter policy "own email prefs update" on public.email_prefs using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "own generations insert" on public.generations with check ((select auth.uid()) = user_id);
alter policy "own generations read" on public.generations using ((select auth.uid()) = user_id);
alter policy "own invites read" on public.invites using ((select auth.uid()) = inviter_id);
alter policy "own orders read" on public.orders using ((select auth.uid()) = user_id);
alter policy "own outfits" on public.outfits using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "own profile read" on public.profiles using ((select auth.uid()) = id);
alter policy "own history" on public.prompt_history using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "own purchases read" on public.purchases using ((buyer_id = (select auth.uid())) or (select public.is_admin()));
alter policy "own counters read" on public.usage_counters using ((select auth.uid()) = user_id);
alter policy "own settings" on public.user_settings using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create index if not exists characters_user_id_idx on public.characters (user_id, created_at desc);
create index if not exists generations_character_id_idx on public.generations (character_id) where character_id is not null;
create index if not exists prompt_history_character_id_idx on public.prompt_history (character_id) where character_id is not null;
create index if not exists marketplace_listings_source_character_idx on public.marketplace_listings (source_character_id);
create index if not exists purchases_character_id_idx on public.purchases (character_id) where character_id is not null;

drop policy if exists "own unexpired generation files read" on storage.objects;
create policy "own unexpired generation files read" on storage.objects for select to authenticated
  using (
    bucket_id = 'generations'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.generations g
      where g.user_id = (select auth.uid())
        and g.expires_at > now()
        and (g.output_path = objects.name or regexp_replace(g.output_path, '\.[^./]+$', '') || '.thumb.webp' = objects.name)
    )
  );
