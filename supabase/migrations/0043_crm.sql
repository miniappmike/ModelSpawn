-- Admin → CRM: follow-ups, email templates, alert rules, the sent log, New Drop blasts, and people's email choices.
-- Everything except email_prefs is admin-only and read and written by the server with the service role.

-- Email templates. body is plain text with {{fields}}; a line [[Label|/path]] becomes a button.
create table if not exists public.crm_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  -- Icon and colour on the template card: user, bolt, cart, note, clock, check.
  icon text not null default 'note',
  -- Files sent with every email that uses it: [{"path": "...", "name": "...", "size": 123, "type": "application/pdf"}]
  attachments jsonb not null default '[]',
  uses int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Alert rules: a fixed list in code (src/lib/crm/people.ts); this keeps which are on and which template each uses.
create table if not exists public.crm_rules (
  kind text primary key,
  enabled boolean not null default true,
  template_id uuid references public.crm_templates on delete set null,
  updated_at timestamptz not null default now()
);

-- Someone to email: made by a rule or by hand.
create table if not exists public.crm_followups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  -- A rule kind, or 'manual'.
  kind text not null,
  reason text not null check (char_length(reason) <= 200),
  due_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'done')),
  template_id uuid references public.crm_templates on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists crm_followups_open on public.crm_followups (status, due_at);
create index if not exists crm_followups_user on public.crm_followups (user_id, kind, created_at desc);

-- The admin's private note on a person.
create table if not exists public.crm_notes (
  user_id uuid primary key references auth.users on delete cascade,
  note text not null default '' check (char_length(note) <= 4000),
  updated_at timestamptz not null default now()
);

-- New Drop blasts: one marketplace listing, the photo and framing picked for the flyer, who it went to.
create table if not exists public.crm_blasts (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.marketplace_listings on delete set null,
  -- A preview picture of the listing (marketplace-previews bucket) or a photo uploaded for this blast (crm-files).
  image_path text,
  image_bucket text not null default 'marketplace-previews' check (image_bucket in ('marketplace-previews', 'crm-files')),
  -- How the photo sits in the flyer's frame: x and y from 0 to 1 (the point kept in view), zoom from 1 to 3.
  frame jsonb not null default '{"x": 0.5, "y": 0.3, "zoom": 1}',
  subject text not null default '',
  audience jsonb not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  total int not null default 0,
  sent_count int not null default 0,
  failed_count int not null default 0,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

-- Every email sent from the CRM (follow-ups, blasts, tests). Blast emails are queued here and sent in batches.
create table if not exists public.crm_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  to_email text not null,
  subject text not null,
  kind text not null check (kind in ('followup', 'blast', 'test')),
  template_id uuid references public.crm_templates on delete set null,
  blast_id uuid references public.crm_blasts on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  provider text,
  error text,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists crm_emails_recent on public.crm_emails (created_at desc);
create index if not exists crm_emails_user on public.crm_emails (user_id, created_at desc);
create index if not exists crm_emails_blast on public.crm_emails (blast_id, status);

-- One row: the signature and CRM switches.
create table if not exists public.crm_settings (
  id int primary key default 1 check (id = 1),
  config jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.crm_settings (id) values (1) on conflict do nothing;

alter table public.crm_templates enable row level security;
alter table public.crm_rules enable row level security;
alter table public.crm_followups enable row level security;
alter table public.crm_notes enable row level security;
alter table public.crm_blasts enable row level security;
alter table public.crm_emails enable row level security;
alter table public.crm_settings enable row level security;
-- No policies: only the service role (the server, after checking the admin) reads or writes these.
revoke all on public.crm_templates, public.crm_rules, public.crm_followups, public.crm_notes, public.crm_blasts,
  public.crm_emails, public.crm_settings from anon, authenticated;

-- Which emails someone wants. No row means everything is on. Unsubscribing (the link in every CRM email) turns
-- marketing emails off; account emails (receipts, sign-in links) are not affected.
create table if not exists public.email_prefs (
  user_id uuid primary key references auth.users on delete cascade,
  drops boolean not null default true,
  tips boolean not null default true,
  unsubscribed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.email_prefs enable row level security;
drop policy if exists "own email prefs read" on public.email_prefs;
create policy "own email prefs read" on public.email_prefs for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own email prefs insert" on public.email_prefs;
create policy "own email prefs insert" on public.email_prefs for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "own email prefs update" on public.email_prefs;
create policy "own email prefs update" on public.email_prefs for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.email_prefs from anon, authenticated;
grant select, insert, update on public.email_prefs to authenticated;

-- Attachments, signature logos and photos uploaded for a blast. Private: the server reads them with the service role.
insert into storage.buckets (id, name, public, file_size_limit) values ('crm-files', 'crm-files', false, 26214400)
on conflict (id) do nothing;

-- Starter templates and rules (only if there are none yet).
do $$
declare t_welcome uuid; t_topup uuid; t_checkout uuid; t_beta uuid; t_pro uuid; t_inactive uuid;
begin
  if exists (select 1 from public.crm_templates) then return; end if;
  insert into public.crm_templates (name, subject, body, icon) values
    ('Welcome', 'Welcome to ModelSpawn, {{first_name}}',
     E'Hey {{first_name}},\n\nThanks for joining ModelSpawn! The fastest way to start is to create your first character: upload one clear face photo and we build her face and body sheets for you.\n\n[[Create your character|/reference-sheet]]\n\nReply to this email if anything is unclear. I read every message.',
     'user') returning id into t_welcome;
  insert into public.crm_templates (name, subject, body, icon) values
    ('Top-up nudge', 'You''re out of tokens, {{first_name}}',
     E'Hey {{first_name}},\n\nYou''ve used all your tokens, which means you''ve been busy! Your characters and images are all still saved.\n\nWhen you''re ready for more, token packs never expire:\n\n[[Get tokens|/tokens]]\n\nReply anytime if something''s not working.',
     'bolt') returning id into t_topup;
  insert into public.crm_templates (name, subject, body, icon) values
    ('Left checkout', 'Still thinking it over?',
     E'Hey {{first_name}},\n\nYou started a checkout on ModelSpawn but didn''t finish. If something went wrong with the payment, reply and I''ll sort it out.\n\n[[Pick up where you left off|/tokens]]',
     'cart') returning id into t_checkout;
  insert into public.crm_templates (name, subject, body, icon) values
    ('Beta check-in', 'Quick check-in on the beta',
     E'Hey {{first_name}},\n\nHow''s it going so far? Reply with anything that felt slow or confusing. I read every message and fix what I can quickly.',
     'note') returning id into t_beta;
  insert into public.crm_templates (name, subject, body, icon) values
    ('Pro renewal', 'Your Pro renews on {{renew_date}}',
     E'Hey {{first_name}},\n\nHeads up: your Pro pass ends on {{renew_date}}. Nothing to do if you''d like to keep it going.\n\n[[See your plan|/upgrade]]',
     'clock') returning id into t_pro;
  insert into public.crm_templates (name, subject, body, icon) values
    ('We miss you', 'New on ModelSpawn since you were here',
     E'Hey {{first_name}},\n\nIt''s been a little while. Your characters are still saved and ready whenever you are.\n\n[[Open ModelSpawn|/home]]',
     'check') returning id into t_inactive;
  insert into public.crm_rules (kind, enabled, template_id) values
    ('signup_no_character', true, t_welcome),
    ('out_of_tokens', true, t_topup),
    ('left_checkout', true, t_checkout),
    ('pro_renews', true, t_pro),
    ('beta_checkin', false, t_beta),
    ('inactive', false, t_inactive)
  on conflict (kind) do nothing;
end $$;
