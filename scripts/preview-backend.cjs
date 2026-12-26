// A stand-in for Supabase, for looking at the signed-in pages on your own machine without the real project.
// It serves one signed-in user, three characters, five recent images and one marketplace persona, all placeholders.
// How to use it: docs/HANDOFF.md, "Looking at signed-in pages locally". Never deploy it; it has no security at all.
// GET /__new?n=2 adds images finished just now (Library Refresh). MOCK=new shows a brand-new account, MOCK=done one that has finished every first step.
// MOCK_VIDEO=/path/to/clip.webm gives the persona a preview video that plays (without it the video fails to load and her
// page falls back to pictures only, which is also worth seeing).
// MOCK_ACTIVITY=1 fills the Ledger's Activity feed (purchases, tokens, AI calls). MOCK_RECEIPT=pack or pro also makes
// that the newest payment, so the Payment confirmed pop-up shows it (open a page with ?paid=1).
// MOCK_PRICE_DROPS=1 (with MOCK_ADMIN=1) gives two personas a price drop and signed-in viewers, for CRM → Price Drop.
// MOCK_LISTINGS=2 drops the third persona (Mila), leaving two. MOCK_ADMIN=1 makes the user an admin with three other people (one on the Beta Tester plan), for Admin → People;
// plan changes are kept until the server stops. It also fills Admin → CRM (follow-ups, templates, rules, sent emails,
// blasts); MOCK_PHOTOS=/dir/with/pictures serves real photos (.webp/.jpg/.png) as the persona's listing pictures.
// MOCK_MORE=1 (with MOCK_PHOTOS=public/landing) lists four models with looks for More Models, one with a long name
// (/marketplace/alexandria), and a sold one (/marketplace/zara).
const http = require('http');
let expired = false; // see /__expire
// The persona's hearts and views, kept while the server runs (one heart per person, 5 views per person; admins add a heart per press).
const hearts = { likes: 31, liked: false, views: 240, myViews: 0 };
const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'preview@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const ch = (i, name, sheets = true) => ({ id: `2222222${i}-2222-4222-8222-222222222222`, user_id: user.id, name, profile: { face: 'Oval face, green eyes', hair: 'Long auburn hair', body: 'Athletic' }, profile_photo_path: `u/p${i}.png`, face_sheet_path: sheets ? `u/f${i}.png` : null, body_sheet_path: sheets ? `u/b${i}.png` : null, reference_paths: [`u/r${i}a.png`, `u/r${i}b.png`], x_reference_paths: [`u/x${i}a.png`, `u/x${i}b.png`], sheet_pack: null, created_at: `2026-10-0${i}T00:00:00Z`, updated_at: `2026-11-0${4 - i}T00:00:00Z`, sort_order: null });
const MODE = process.env.MOCK || 'mid';
const gen = (i, hours) => ({ id: `3333333${i}-3333-4333-8333-333333333333`, character_id: i % 4 === 3 ? null : `2222222${(i % 3) + 1}-2222-4222-8222-222222222222`, kind: ['inject', 'variant', 'direct_swap', 'inject', 'edit'][i % 5], status: 'complete', model: 'seedream', prompt: 'A photo', error: null, output_path: `u/g${i}.png`, created_at: new Date(Date.now() - i * 3600e3).toISOString(), expires_at: new Date(Date.now() + hours * 3600e3).toISOString(), cost_usd: null, params: { key_source: 'server', credits: 4, request: { kind: 'inject', characterId: '22222221-2222-4222-8222-222222222222', extraPaths: [], prompt: 'A photo', resolution: '2k', aspectRatio: '3:4', outputFormat: 'jpeg' } } });
const hist = (i) => ({ id: `6666666${String(i).padStart(2, '0')}-6666-4666-8666-666666666666`.slice(0, 36), character_id: '22222221-2222-4222-8222-222222222222', kind: ['inject', 'variant', 'carousel'][i % 3], label: ['Inject: bedroom mirror selfie', 'Variants: new outfit takes', 'Carousel: weekend slides'][i % 3], prompt: 'A candid smartphone photo of the woman from @image1 sitting on a sunlit window seat in a cream knit sweater, one knee pulled up, soft morning light from the left, natural skin texture, slight film grain, shallow depth of field, relaxed expression looking just off camera, casual and unposed.', image_path: `u/t${i}.png`, extra_image_paths: [], meta: {}, created_at: new Date(Date.now() - i * 5400e3).toISOString() });
const LID = '44444444-4444-4444-8444-444444444444';
const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
const RECEIPT = process.env.MOCK_RECEIPT || '';
const order = (id, kind, credits, cents, stars, provider, min, extra = {}) => ({ id, user_id: '11111111-1111-4111-8111-111111111111', kind, listing_id: null, credits, amount_cents: cents, amount_stars: stars, first_month_bonus: false, provider, status: 'paid', paid_at: ago(min), created_at: ago(min + 1), renews_order_id: null, ...extra });
const ACTIVITY = !!process.env.MOCK_ACTIVITY || !!RECEIPT;
const orders = !ACTIVITY ? [] : [
  order('9f3c27a1-0000-4000-8000-000000000001', 'pack', 525, 2500, 1500, 'base', RECEIPT === 'pro' ? 300 : 3),
  order('4b81d0e6-0000-4000-8000-000000000002', 'pro', 220, 999, 750, 'telegram', RECEIPT === 'pro' ? 2 : 26 * 60, { first_month_bonus: true }),
  order('c07e5512-0000-4000-8000-000000000003', 'persona', 0, 14900, 11500, 'nowpayments', 3 * 24 * 60, { listing_id: LID }),
].sort((a, b) => b.paid_at.localeCompare(a.paid_at));
const spend = (i, amount, reason, min, refunded = false) => ({ id: `77777777-0000-4000-8000-00000000000${i}`, amount, reason, refunded_at: refunded ? ago(min - 1) : null, created_at: ago(min) });
const call = (id, job, feature, model, cost, min, key = 'byok', status = 'succeeded') => ({ id, created_at: ago(min), platform: 'spicyapi', job, feature, model, key_source: key, status, cost_usd: cost, cost_known: true, input_tokens: 1200, output_tokens: 300, cost_source: 'provider', generation_id: null });
const tables = {
  generations: MODE === 'new' ? [] : Array.from({ length: 30 }, (_, k) => gen(k + 1, 2 + k * 2.2)),
  prompt_history: MODE === 'new' ? [] : Array.from({ length: 13 }, (_, k) => hist(k + 1)),
  marketplace_listings: [{ id: LID, name: 'Nova', price_cents: 14900, currency: 'usd', status: 'available', reserved_until: null, published_at: '2026-11-01T00:00:00Z', sold_at: null, slug: 'nova', old_slugs: [], public_profile: { tagline: 'Sunset-chasing travel creator with a film camera.', bio: '', tags: ['Red hair', 'Green eyes', 'Olive skin'] }, preview_video_path: `${LID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webm` }],
  listing_images: [{ id: '55555555-5555-4555-8555-555555555555', listing_id: LID, storage_path: `${LID}/cover.png`, sort_order: 0 }],
  api_ledger: ACTIVITY ? [call(41, 'image', 'image:inject', 'seedream-4', 0.03, 12), call(40, 'llm', 'prompt', 'deepseek/v4.1-flash/chat', 0.0007, 13), call(39, 'vision', 'likeness', 'gemini-2.5-flash', 0.0021, 70, 'server'), call(38, 'llm', 'profile', 'deepseek/v4.1-flash/chat', 0.0034, 27 * 60)] : MODE === 'done' ? [{ id: 1 }] : [],
  orders,
  credit_spends: ACTIVITY ? [spend(1, 4, 'image:inject', 11), spend(2, 1, 'prompt', 14), spend(3, 4, 'image:variant', 65, true), spend(4, 2, 'profile', 27 * 60 + 2)] : [],
  credit_lots: ACTIVITY ? [{ id: '88888888-0000-4000-8000-000000000001', source: 'signup', amount: 20, note: null, created_at: ago(5 * 24 * 60), order_id: null }] : [],
  characters: MODE === 'new' ? [] : [ch(1, 'Ava Monroe'), ch(2, 'Lena'), ch(3, 'Mika Tanaka', false)].map((c, i) => (MODE === 'done' && i === 0 ? { ...c, reference_paths: [...c.reference_paths, 'u/pinned/x/p.png'] } : c)),
  profiles: [{ id: user.id, plan: 'free', is_admin: !!process.env.MOCK_ADMIN, pro_until: RECEIPT === 'pro' ? new Date(Date.now() + 30 * 864e5).toISOString() : null, generation_enabled: true, created_at: '2026-01-01T00:00:00Z' }],
};
const people = !process.env.MOCK_ADMIN ? [] : [['a', 'jordan@example.com', 'beta'], ['b', 'sam@example.com', 'pro'], ['c', 'riley@example.com', 'free']].map(([k, email, plan]) => ({ id: `99999999-000${k === 'a' ? 1 : k === 'b' ? 2 : 3}-4000-8000-000000000000`, email, plan }));
// MOCK_KEYS=1: the user is on Pro with a SpicyAPI key for every job and a few models in the quick switcher (Settings →
// "Models you can switch between", the Image/Text model buttons). MOCK_IMAGE_CHOICES=1: the admin offers a second image
// model to people on tokens (Admin → AI models).
if (process.env.MOCK_KEYS) {
  tables.profiles[0].plan = 'pro';
  tables.user_settings = [{ user_id: user.id, prefs: { generation: { enabled: true, confirmed: true }, roles: { image: { provider: 'spicyapi', model: 'bytedance/seedream-5.0-pro/edit' }, vision: { keyFrom: 'image', model: 'anthropic/claude-sonnet-5.5/chat' } }, quickModels: { image: [{ id: 'bytedance/seedream-5.5/edit', on: true }, { id: 'google/nano-banana-2.1/edit', on: false }], text: [{ id: 'zai/glm-5.3-vision/chat', on: true }, { id: 'google/gemini-2.5-flash/chat', on: true }] } } }];
}
if (process.env.MOCK_IMAGE_CHOICES) tables.app_settings = [{ id: '1', config: { serverImageModel: 'bytedance/seedream-5.0-pro/edit', serverImageChoices: ['bytedance/seedream-5.5/edit'] } }];
for (const x of people) tables.profiles.push({ id: x.id, plan: x.plan, is_admin: false, pro_until: null, created_at: ago(9 * 24 * 60) });
if (process.env.MOCK_ADMIN) {
  const more = ['mia.rose', 'devon', 'kai.studio', 'luna.ai', 'tess', 'omar.k', 'priya.creates', 'zoe'].map((n, i) => ({ id: `99999999-00${String(i + 10).padStart(2, '0')}-4000-8000-000000000000`, email: `${n}@example.com`, plan: i % 3 === 0 ? 'pro' : 'free', days: [3, 1, 12, 40, 6, 20, 2, 70][i] }));
  for (const x of more) { people.push(x); tables.profiles.push({ id: x.id, plan: x.plan, is_admin: false, pro_until: x.plan === 'pro' && x.days < 10 ? new Date(Date.now() + 2 * 864e5).toISOString() : null, created_at: ago(x.days * 24 * 60) }); }
  const T = (i) => `aaaaaaa${i}-0000-4000-8000-000000000000`;
  const tpl = (i, name, subject, body, icon, uses) => ({ id: T(i), name, subject, body, icon, uses, attachments: i === 2 ? [{ path: 'templates/x/token-guide.pdf', name: 'token-guide.pdf', size: 184320, type: 'application/pdf' }] : [], created_at: ago(1e4 - i), updated_at: ago(600 * i) });
  tables.crm_templates = [
    tpl(1, 'Welcome', 'Welcome to ModelSpawn, {{first_name}}', 'Hey {{first_name}},\n\nThanks for joining ModelSpawn! The fastest way to start is to create your first character: upload one clear face photo and we build her face and body sheets for you.\n\n[[Create your character|/reference-sheet]]\n\nReply to this email if anything is unclear. I read every message.', 'user', 14),
    tpl(2, 'Top-up nudge', "You're out of tokens, {{first_name}}", "Hey {{first_name}},\n\nYou've used all your tokens, which means you've been busy! Your characters and images are all still saved.\n\n[[Get tokens|/tokens]]", 'bolt', 6),
    tpl(3, 'Left checkout', 'Still thinking it over?', "Hey {{first_name}},\n\nYou started a checkout but didn't finish. If something went wrong, reply and I'll sort it out.\n\n[[Pick up where you left off|/tokens]]", 'cart', 3),
    tpl(4, 'Beta check-in', 'Quick check-in on the beta', "Hey {{first_name}},\n\nHow's it going so far? Reply with anything that felt slow or confusing.", 'note', 2),
    tpl(5, 'Pro renewal', 'Your Pro renews on {{renew_date}}', 'Hey {{first_name}},\n\nHeads up: your Pro pass ends on {{renew_date}}.\n\n[[See your plan|/upgrade]]', 'clock', 1),
    tpl(6, 'We miss you', 'New on ModelSpawn since you were here', "Hey {{first_name}},\n\nIt's been a little while. Your characters are still saved.\n\n[[Open ModelSpawn|/home]]", 'check', 0),
  ];
  tables.crm_rules = [['signup_no_character', true, 1], ['out_of_tokens', true, 2], ['left_checkout', true, 3], ['pro_renews', true, 5], ['beta_checkin', false, 4], ['inactive', false, 6]].map(([kind, enabled, t]) => ({ kind, enabled, template_id: T(t) }));
  const fu = (i, who, kind, reason, dueMin, t) => ({ id: `bbbbbbb${i}-0000-4000-8000-000000000000`, user_id: who, kind, reason, due_at: ago(dueMin), status: 'open', template_id: t ? T(t) : null, created_at: ago(dueMin + 60) });
  tables.crm_followups = [
    fu(1, more[0].id, 'signup_no_character', 'Signed up · no character yet', 2 * 24 * 60, 1),
    fu(2, more[2].id, 'out_of_tokens', 'Out of tokens · 4 days', 30 * 60, 2),
    fu(3, more[4].id, 'left_checkout', 'Left checkout · Pro', 90, 3),
    fu(4, people[1].id, 'pro_renews', 'Pro ends Dec 15', 20, 5),
    fu(5, more[1].id, 'manual', 'Check in', -2 * 24 * 60, null),
    fu(6, more[6].id, 'signup_no_character', 'Signed up · no character yet', -26 * 60, 1),
  ];
  tables.crm_notes = [];
  tables.crm_settings = [{ id: 1, config: { remindDrops: true } }];
  tables.email_prefs = [{ user_id: more[7].id, drops: true, tips: true, unsubscribed_at: ago(3000) }];
  const em = (i, to, subject, kind, min, opened, status = 'sent', error = null) => ({ id: `ccccccc${i}-0000-4000-8000-000000000000`, user_id: null, to_email: to, subject, kind, status, error, opened_at: opened ? ago(min - 20) : null, created_at: ago(min), sent_at: ago(min), blast_id: null, template_id: null });
  tables.crm_emails = [em(1, 'jordan@example.com', 'Quick check-in on the beta', 'followup', 50, true), em(2, 'sam@example.com', 'Your Pro renews on December 15', 'followup', 300, false), em(3, 'riley@example.com', "You're out of tokens, Riley", 'followup', 1500, true), em(4, 'preview@example.com', '[Test] Welcome to ModelSpawn, Preview', 'test', 2000, true), em(5, 'tess@example.com', 'Still thinking it over?', 'followup', 3000, false, 'failed', 'Invalid login: 535-5.7.8 Username and Password not accepted')];
  tables.crm_blasts = [{ id: 'ddddddd1-0000-4000-8000-000000000000', listing_id: LID, image_path: `${LID}/cover.png`, image_bucket: 'marketplace-previews', frame: { x: 0.5, y: 0.3, zoom: 1 }, audience: {}, subject: 'Meet Nova! - New Drop | ModelSpawn', status: 'sent', total: 9, sent_count: 9, failed_count: 0, created_at: ago(20 * 24 * 60), updated_at: ago(20 * 24 * 60), sent_at: ago(20 * 24 * 60) }];
  const L2 = '44444444-4444-4444-8444-444444444445';
  tables.marketplace_listings.push({ id: L2, name: 'Sienna', price_cents: 14900, currency: 'usd', status: 'available', reserved_until: null, published_at: ago(5 * 60), created_at: ago(6 * 60), sold_at: null, slug: 'sienna', old_slugs: ['sienna-old'], public_profile: { tagline: 'Rooftop golden hour.' } });
  const photos = ['hotel', 'satin-dress', 'street', 'romper'];
  photos.forEach((n, i) => tables.listing_images.push({ id: `5555555${i}-5555-4555-8555-55555555555${i}`, listing_id: L2, storage_path: `${L2}/${n}.webp`, sort_order: i }));
  // A third persona (MOCK_LISTINGS=2 leaves her out, to see the carousel with two models).
  const L3 = '44444444-4444-4444-8444-444444444446';
  if (process.env.MOCK_LISTINGS !== '2') tables.marketplace_listings.push({ id: L3, name: 'Mila', price_cents: 4999, currency: 'usd', status: 'available', reserved_until: null, published_at: ago(30), created_at: ago(40), sold_at: null, slug: 'mila', old_slugs: [], public_profile: { tagline: 'Stadium lights and late dinners.' } });
  ['dinner', 'stadium', 'street'].forEach((n, i) => tables.listing_images.push({ id: `5555556${i}-5555-4555-8555-55555555555${i}`, listing_id: L3, storage_path: `${L3}/${n}.webp`, sort_order: i }));
  tables.listing_views = [{ viewer: `u:${more[0].id}`, day: '2026-12-12' }, { viewer: `u:${more[3].id}`, day: '2026-12-10' }];
  tables.credit_lots = [...tables.credit_lots, ...more.slice(0, 2).map((x) => ({ user_id: x.id, remaining: 12, expires_at: null }))];
  // MOCK_PRICE_DROPS=1: Sienna dropped $149 → $99 two hours ago and Mila $69 → $49.99 yesterday, with signed-in viewers
  // and hearts, for Admin → CRM → Price Drop.
  if (process.env.MOCK_PRICE_DROPS) {
    const sienna = tables.marketplace_listings.find((l) => l.id === L2);
    Object.assign(sienna, { price_cents: 9900, price_drop_from_cents: 14900, price_dropped_at: ago(120) });
    const mila = tables.marketplace_listings.find((l) => l.id === L3);
    if (mila) Object.assign(mila, { price_drop_from_cents: 6900, price_dropped_at: ago(26 * 60) });
    const day = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
    const seen = [[0, [2, 4, 6]], [1, [1, 3]], [2, [3]], [4, [5]], [5, [8]], [6, [0]], [7, [2]], [3, [9]]];
    tables.listing_views = [...tables.listing_views.map((v) => ({ listing_id: LID, ...v })), ...seen.flatMap(([i, ds]) => ds.map((d) => ({ listing_id: L2, viewer: `u:${more[i].id}`, day: day(d) }))), { listing_id: L3, viewer: `u:${more[0].id}`, day: day(9) }];
    tables.listing_likes = [{ listing_id: L2, liker: `u:${more[0].id}` }, { listing_id: L2, liker: `u:${more[1].id}` }];
  }
}
if (process.env.MOCK_MORE) {
  const more = [['Nova Lane', 'nova', 'Black', 'Brown', 'Brown', 9, 'satin-dress'], ['Sienna Rossi', 'sienna', 'Brown', 'Light', 'Brown', 4, 'hotel'], ['Alexandria Montgomery', 'alexandria', 'Strawberry Blonde', 'Light', 'Green', 8, 'street'], ['Ivy Chen', 'ivy', 'Black', 'Brown', 'Green', 12, 'stadium'], ['Zara Bell', 'zara', 'Black', 'Tan', 'Brown', 30, 'dinner']];
  tables.marketplace_listings = more.map(([name, slug, hair, skin, eyes, days], i) => ({ id: i ? `44444444-4444-4444-8444-44444444445${i}` : LID, name, slug, old_slugs: [], price_cents: 4999, currency: 'usd', status: slug === 'zara' ? 'sold' : 'available', reserved_until: null, published_at: ago(days * 24 * 60), sold_at: slug === 'zara' ? ago(60) : null, public_profile: { tagline: 'AI Lifestyle', bio: 'Coffee runs and a killer dress', tags: [], looks: { hair, skin, eyes } } }));
  tables.listing_images = more.flatMap(([, , , , , , photo], i) => [photo, 'romper', 'robe'].map((n, k) => ({ id: `5555557${i}-5555-4555-8555-55555555555${k}`, listing_id: tables.marketplace_listings[i].id, storage_path: `x${i}/${n}.webp`, sort_order: k })));
}
const photoFile = (p) => { const d = process.env.MOCK_PHOTOS; if (!d) return null; const name = p.split('/').pop().split('?')[0]; const f = require('path').join(d, name); return require('fs').existsSync(f) ? require('fs').readFileSync(f) : null; };
let authUsers = [user, ...people.map((x) => ({ ...user, id: x.id, email: x.email, last_sign_in_at: ago(90) }))];
const svg = (seed) => { const h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h} 55% 62%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360} 50% 30%)"/></linearGradient></defs><rect width="600" height="800" fill="url(#g)"/><circle cx="300" cy="300" r="120" fill="rgba(255,255,255,.35)"/><rect x="150" y="450" width="300" height="350" rx="120" fill="rgba(255,255,255,.3)"/></svg>`; };
http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname;
    const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj)); };
    if (req.method === 'OPTIONS') return send(200, {});
    if (p === '/__expire') { expired = true; return send(200, { expired }); }
    // GET /__new?n=2 adds n images finished just now, as if made on another device (for the Library's Refresh button).
    if (p === '/__new') { const n = Math.min(10, Number(u.searchParams.get('n') || 2)); for (let k = 0; k < n; k++) { const g = gen(k + 1, 72); g.id = `55555555-5555-4555-8555-${String(Date.now() + k).slice(-12)}`; g.output_path = `u/n${k}.png`; g.created_at = new Date(Date.now() + k).toISOString(); tables.generations.unshift(g); } tables.generations.sort((a, b) => b.created_at.localeCompare(a.created_at)); return send(200, { added: n }); }
    if (p.startsWith('/auth/v1/user')) return send(200, user);
    if (p === '/auth/v1/admin/users') return send(200, { users: authUsers, aud: 'authenticated' });
    if (p.startsWith('/auth/v1/admin/users/') && req.method === 'DELETE') { const id = p.split('/').pop(); const i = authUsers.findIndex((x) => x.id === id); if (i >= 0) authUsers.splice(i, 1); tables.profiles = tables.profiles.filter((x) => x.id !== id); return send(200, {}); }
    if (p.startsWith('/auth/v1/admin/users/')) { const f = authUsers.find((x) => x.id === p.split('/').pop()); return f ? send(200, f) : send(404, {}); }
    if (p.startsWith('/auth/v1')) return send(200, {});
    if (p.startsWith('/storage/v1/object/sign/')) {
      if (req.method === 'GET') {
        // After GET /__expire, links signed before it (token=t) have run out, as on Supabase an hour after signing.
        if (expired && u.searchParams.get('token') === 't') return send(400, { statusCode: '400', error: 'InvalidJWT', message: '"exp" claim timestamp check failed' });
        if (/\.(webm|mp4)$/.test(p)) return process.env.MOCK_VIDEO ? send(200, require('fs').readFileSync(process.env.MOCK_VIDEO), p.endsWith('.mp4') ? 'video/mp4' : 'video/webm') : send(404, {});
        const real = photoFile(p); if (real) return send(200, real, 'image/webp');
        return send(200, svg(p), 'image/svg+xml');
      }
      const rest = p.slice('/storage/v1/object/sign/'.length); const j = body ? JSON.parse(body) : {};
      const tok = expired ? 'fresh' : 't';
      if (j.paths) return send(200, j.paths.map((x) => ({ path: x, error: null, signedURL: `/object/sign/${rest}/${x}?token=${tok}` })));
      return send(200, { signedURL: `/object/sign/${rest}?token=${tok}` });
    }
    // Signed uploads (photo drops): hand out a ticket and accept the file. Finalising is not faked here.
    if (p.startsWith('/storage/v1/object/upload/sign/')) { const rest = p.slice('/storage/v1/object/upload/sign/'.length); return req.method === 'POST' ? send(200, { url: `/object/upload/sign/${rest}?token=t` }) : send(200, { Key: rest }); }
    if (p.startsWith('/storage/v1/object/') && req.method === 'GET') { const real = photoFile(p); return real ? send(200, real, 'image/webp') : send(200, svg(p), 'image/svg+xml'); }
    if (p.startsWith('/storage/v1')) return send(200, []);
    if (p.startsWith('/rest/v1/rpc/')) { if (p.includes('marketplace_counts')) return send(200, [{ available: 12, sold: 30 }]); if (p.includes('listing_stats')) return send(200, [{ listing_id: LID, views: hearts.views, likes: hearts.likes, rank: 1 }]); if (p.includes('record_listing_view')) { if (hearts.myViews < 5) { hearts.myViews++; hearts.views++; } return send(200, null); } if (p.includes('listing_like_counts')) return send(200, [{ listing_id: LID, likes: hearts.likes, liked: hearts.liked }]); if (p.includes('toggle_listing_like')) { hearts.likes += hearts.liked ? -1 : 1; hearts.liked = !hearts.liked; return send(200, [{ liked: hearts.liked, likes: hearts.likes }]); } if (p.includes('add_listing_like')) { hearts.likes++; hearts.liked = true; return send(200, [{ liked: true, likes: hearts.likes }]); } return send(200, p.includes('balance') ? (RECEIPT === 'pro' ? 238 : RECEIPT ? 563 : 212) : null); }
    if (p.startsWith('/rest/v1/')) {
      const t = p.slice('/rest/v1/'.length); let rows = tables[t] ?? [];
      const id = u.searchParams.get('id'); if (id && id.startsWith('eq.')) rows = rows.filter((r) => r.id === id.slice(3)); const kq = u.searchParams.get('kind'); if (kq && kq.startsWith('in.(')) { const ks = kq.slice(4, -1).split(','); rows = rows.filter((r) => ks.includes(r.kind)); } const cq = u.searchParams.get('character_id'); if (cq === 'is.null') rows = rows.filter((r) => !r.character_id); else if (cq && cq.startsWith('eq.')) rows = rows.filter((r) => r.character_id === cq.slice(3));
      if (t === 'generations' && u.search.includes('expires_at=gt.')) { const off = Number(u.searchParams.get('offset') || 0); const lim = Number(u.searchParams.get('limit') || 1000); const total = rows.length; rows = rows.slice(off, off + lim); if ((req.headers.prefer || '').includes('count=exact')) { res.writeHead(200, { 'content-type': 'application/json', 'content-range': `${off}-${off + rows.length - 1}/${total}` }); return res.end(JSON.stringify(rows)); } }
      if (t.startsWith('crm_') || t === 'email_prefs' || t === 'listing_images' || t === 'marketplace_listings' || t === 'listing_views' || t === 'listing_likes') {
        for (const [k, v] of u.searchParams) {
          if (['select', 'order', 'limit', 'offset', 'id'].includes(k)) continue;
          if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
          else if (v.startsWith('neq.')) rows = rows.filter((r) => String(r[k]) !== v.slice(4));
          else if (v.startsWith('in.(')) { const vs = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')); rows = rows.filter((r) => vs.includes(String(r[k]))); }
          else if (v.startsWith('cs.{')) { const vs = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')); rows = rows.filter((r) => Array.isArray(r[k]) && vs.every((x) => r[k].includes(x))); }
          else if (v.startsWith('like.')) { const re = new RegExp('^' + v.slice(5).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*') + '$'); rows = rows.filter((r) => re.test(String(r[k] ?? ''))); }
        }
        if (req.method === 'POST') {
          const j = body ? JSON.parse(body) : {}; const list = Array.isArray(j) ? j : [j];
          const made = list.map((x) => { const key = t === 'crm_rules' ? 'kind' : t === 'email_prefs' || t === 'crm_notes' ? 'user_id' : 'id'; const ex = (tables[t] ??= []).find((r) => key !== 'id' ? r[key] === x[key] : x.id && r.id === x.id); if (ex) return Object.assign(ex, x); const row = { id: require('crypto').randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: t === 'crm_blasts' ? 'draft' : undefined, total: 0, sent_count: 0, failed_count: 0, ...x }; tables[t].push(row); return row; });
          if ((req.headers.accept || '').includes('vnd.pgrst.object')) return send(201, made[0]);
          return send(201, made);
        }
        if (req.method === 'DELETE') { tables[t] = (tables[t] ?? []).filter((r) => !rows.includes(r)); return send(200, rows); }
      }
      const st = u.searchParams.get('status') || ''; if (t === 'generations' && (st.startsWith('in.') || u.search.includes('output_path=is.null'))) rows = [];
      if (req.method === 'PATCH') { const j = body ? JSON.parse(body) : {}; for (const r of rows) Object.assign(r, j); return send(200, rows); }
      if (req.method === 'HEAD' || (req.headers.prefer || '').includes('count=exact')) { const n = t === 'generations' ? (rows.length ? (u.search.includes('created_at=gte') ? (u.search.includes('-01T00') ? 48 : 12) : 60) : 0) : rows.length; res.writeHead(200, { 'content-type': 'application/json', 'content-range': `0-0/${n}` }); return res.end(req.method === 'HEAD' ? undefined : '[]'); }
      if ((req.headers.accept || '').includes('vnd.pgrst.object')) return rows[0] ? send(200, rows[0]) : send(406, { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'none' });
      return send(200, rows);
    }
    send(200, {});
  });
}).listen(54321, '127.0.0.1');
