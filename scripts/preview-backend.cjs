// A stand-in for Supabase, for looking at the signed-in pages on your own machine without the real project.
// It serves one signed-in user, three characters, five recent images and one marketplace persona, all placeholders.
// How to use it: docs/HANDOFF.md, "Looking at signed-in pages locally". Never deploy it; it has no security at all.
// MOCK=new shows a brand-new account, MOCK=done one that has finished every first step.
// MOCK_VIDEO=/path/to/clip.webm gives the persona a preview video that plays (without it the video fails to load and her
// page falls back to pictures only, which is also worth seeing).
// MOCK_ACTIVITY=1 fills the Ledger's Activity feed (purchases, tokens, AI calls). MOCK_RECEIPT=pack or pro also makes
// that the newest payment, so the Payment confirmed pop-up shows it (open a page with ?paid=1).
// MOCK_ADMIN=1 makes the user an admin with three other people (one on the Beta Tester plan), for Admin → People;
// plan changes are kept until the server stops.
const http = require('http');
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
  marketplace_listings: [{ id: LID, name: 'Nova', price_cents: 14900, currency: 'usd', status: 'available', reserved_until: null, published_at: '2026-11-01T00:00:00Z', sold_at: null, public_profile: { tagline: 'Sunset-chasing travel creator with a film camera.', bio: '', tags: [] }, preview_video_path: `${LID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webm` }],
  listing_images: [{ id: '55555555-5555-4555-8555-555555555555', listing_id: LID, storage_path: `${LID}/cover.png`, sort_order: 0 }],
  api_ledger: ACTIVITY ? [call(41, 'image', 'image:inject', 'seedream-4', 0.03, 12), call(40, 'llm', 'prompt', 'deepseek/v4.1-flash/chat', 0.0007, 13), call(39, 'vision', 'likeness', 'gemini-2.5-flash', 0.0021, 70, 'server'), call(38, 'llm', 'profile', 'deepseek/v4.1-flash/chat', 0.0034, 27 * 60)] : MODE === 'done' ? [{ id: 1 }] : [],
  orders,
  credit_spends: ACTIVITY ? [spend(1, 4, 'image:inject', 11), spend(2, 1, 'prompt', 14), spend(3, 4, 'image:variant', 65, true), spend(4, 2, 'profile', 27 * 60 + 2)] : [],
  credit_lots: ACTIVITY ? [{ id: '88888888-0000-4000-8000-000000000001', source: 'signup', amount: 20, note: null, created_at: ago(5 * 24 * 60), order_id: null }] : [],
  characters: MODE === 'new' ? [] : [ch(1, 'Ava Monroe'), ch(2, 'Lena'), ch(3, 'Mika Tanaka', false)].map((c, i) => (MODE === 'done' && i === 0 ? { ...c, reference_paths: [...c.reference_paths, 'u/pinned/x/p.png'] } : c)),
  profiles: [{ id: user.id, plan: 'free', is_admin: !!process.env.MOCK_ADMIN, pro_until: RECEIPT === 'pro' ? new Date(Date.now() + 30 * 864e5).toISOString() : null, generation_enabled: true, created_at: '2026-01-01T00:00:00Z' }],
};
const people = !process.env.MOCK_ADMIN ? [] : [['a', 'jordan@example.com', 'beta'], ['b', 'sam@example.com', 'pro'], ['c', 'riley@example.com', 'free']].map(([k, email, plan]) => ({ id: `99999999-000${k === 'a' ? 1 : k === 'b' ? 2 : 3}-4000-8000-000000000000`, email, plan }));
for (const x of people) tables.profiles.push({ id: x.id, plan: x.plan, is_admin: false, pro_until: null, created_at: ago(9 * 24 * 60) });
let authUsers = [user, ...people.map((x) => ({ ...user, id: x.id, email: x.email, last_sign_in_at: ago(90) }))];
const svg = (seed) => { const h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h} 55% 62%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360} 50% 30%)"/></linearGradient></defs><rect width="600" height="800" fill="url(#g)"/><circle cx="300" cy="300" r="120" fill="rgba(255,255,255,.35)"/><rect x="150" y="450" width="300" height="350" rx="120" fill="rgba(255,255,255,.3)"/></svg>`; };
http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname;
    const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj)); };
    if (req.method === 'OPTIONS') return send(200, {});
    if (p.startsWith('/auth/v1/user')) return send(200, user);
    if (p === '/auth/v1/admin/users') return send(200, { users: authUsers, aud: 'authenticated' });
    if (p.startsWith('/auth/v1/admin/users/') && req.method === 'DELETE') { const id = p.split('/').pop(); const i = authUsers.findIndex((x) => x.id === id); if (i >= 0) authUsers.splice(i, 1); tables.profiles = tables.profiles.filter((x) => x.id !== id); return send(200, {}); }
    if (p.startsWith('/auth/v1/admin/users/')) { const f = authUsers.find((x) => x.id === p.split('/').pop()); return f ? send(200, f) : send(404, {}); }
    if (p.startsWith('/auth/v1')) return send(200, {});
    if (p.startsWith('/storage/v1/object/sign/')) {
      if (req.method === 'GET') {
        if (/\.(webm|mp4)$/.test(p)) return process.env.MOCK_VIDEO ? send(200, require('fs').readFileSync(process.env.MOCK_VIDEO), p.endsWith('.mp4') ? 'video/mp4' : 'video/webm') : send(404, {});
        return send(200, svg(p), 'image/svg+xml');
      }
      const rest = p.slice('/storage/v1/object/sign/'.length); const j = body ? JSON.parse(body) : {};
      if (j.paths) return send(200, j.paths.map((x) => ({ path: x, error: null, signedURL: `/object/sign/${rest}/${x}?token=t` })));
      return send(200, { signedURL: `/object/sign/${rest}?token=t` });
    }
    // Signed uploads (photo drops): hand out a ticket and accept the file. Finalising is not faked here.
    if (p.startsWith('/storage/v1/object/upload/sign/')) { const rest = p.slice('/storage/v1/object/upload/sign/'.length); return req.method === 'POST' ? send(200, { url: `/object/upload/sign/${rest}?token=t` }) : send(200, { Key: rest }); }
    if (p.startsWith('/storage/v1')) return send(200, []);
    if (p.startsWith('/rest/v1/rpc/')) { if (p.includes('marketplace_counts')) return send(200, [{ available: 12, sold: 30 }]); if (p.includes('listing_stats')) return send(200, [{ listing_id: LID, views: 240, likes: 31, rank: 1 }]); return send(200, p.includes('balance') ? (RECEIPT === 'pro' ? 238 : RECEIPT ? 563 : 212) : null); }
    if (p.startsWith('/rest/v1/')) {
      const t = p.slice('/rest/v1/'.length); let rows = tables[t] ?? [];
      const id = u.searchParams.get('id'); if (id && id.startsWith('eq.')) rows = rows.filter((r) => r.id === id.slice(3)); const kq = u.searchParams.get('kind'); if (kq && kq.startsWith('in.(')) { const ks = kq.slice(4, -1).split(','); rows = rows.filter((r) => ks.includes(r.kind)); } const cq = u.searchParams.get('character_id'); if (cq === 'is.null') rows = rows.filter((r) => !r.character_id); else if (cq && cq.startsWith('eq.')) rows = rows.filter((r) => r.character_id === cq.slice(3));
      if (t === 'generations' && u.search.includes('expires_at=gt.')) { const off = Number(u.searchParams.get('offset') || 0); const lim = Number(u.searchParams.get('limit') || 1000); const total = rows.length; rows = rows.slice(off, off + lim); if ((req.headers.prefer || '').includes('count=exact')) { res.writeHead(200, { 'content-type': 'application/json', 'content-range': `${off}-${off + rows.length - 1}/${total}` }); return res.end(JSON.stringify(rows)); } }
      const st = u.searchParams.get('status') || ''; if (t === 'generations' && (st.startsWith('in.') || u.search.includes('output_path=is.null'))) rows = [];
      if (req.method === 'PATCH') { const j = body ? JSON.parse(body) : {}; for (const r of rows) Object.assign(r, j); return send(200, rows); }
      if (req.method === 'HEAD' || (req.headers.prefer || '').includes('count=exact')) { const n = t === 'generations' ? (rows.length ? (u.search.includes('created_at=gte') ? (u.search.includes('-01T00') ? 48 : 12) : 60) : 0) : rows.length; res.writeHead(200, { 'content-type': 'application/json', 'content-range': `0-0/${n}` }); return res.end(req.method === 'HEAD' ? undefined : '[]'); }
      if ((req.headers.accept || '').includes('vnd.pgrst.object')) return rows[0] ? send(200, rows[0]) : send(406, { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'none' });
      return send(200, rows);
    }
    send(200, {});
  });
}).listen(54321, '127.0.0.1');
