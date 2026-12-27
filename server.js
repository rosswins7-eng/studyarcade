// StudyArcade backend — Express. DB: Turso cloud when TURSO_URL set, else local SQLite.
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('./db');
// Study plan templates + generator + reward milestones, shared with the
// client (public/plans.js is require()-able) so unlock logic never drifts.
const { STUDY_PLANS, generatePlan, planMilestones } = require('./public/plans.js');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

// ---------- Stripe (lazy — boot never crashes without keys) ----------
// Keys come ONLY from env: STRIPE_SECRET_KEY, STRIPE_PRICE_ID,
// STRIPE_WEBHOOK_SECRET, PUBLIC_URL. Never hardcode them.
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  try {
    if (!getStripe._client) getStripe._client = require('stripe')(key);
    return getStripe._client;
  } catch (e) { console.error('Stripe init failed:', e.message); return null; }
}
const paymentsNotLive = (res) => res.status(503).json({ error: 'Payments are not live yet.' });

// Owner comp: these accounts always have Pro, regardless of subscription
// state. Stripe webhooks must never revoke them (see setProSafe below).
const LIFETIME_PRO_EMAILS = new Set(['rosswins7@gmail.com', 'rosswins77@gmail.com']);
const userIsPro = (u) => !!(u && (u.is_pro || LIFETIME_PRO_EMAILS.has((u.email || '').toLowerCase())));
// Owner accounts are max level with every cosmetic unlocked (Chris's call).
const levelOf = (u) => (u && LIFETIME_PRO_EMAILS.has((u.email || '').toLowerCase())) ? 1000 : levelFor(u ? u.xp : 0);
// Displayed XP always agrees with the displayed level (owner shows the Lv 1000 threshold).
const xpOf = (u) => !u ? 0 : (LIFETIME_PRO_EMAILS.has((u.email || '').toLowerCase()) ? Math.max(u.xp || 0, xpForLevel(1000)) : (u.xp || 0));
const setProSafe = (db, target, val, customerId, subId) =>
  db.setUserPro(target.id, LIFETIME_PRO_EMAILS.has((target.email || '').toLowerCase()) ? true : val, customerId, subId);
// Founder promo (Chris, 2026-11-05): the first 100 PAYING Pro users receive a
// permanent founder number that unlocks the Founder cosmetic pack. Owner-comp
// accounts don't consume a slot. Claiming is idempotent and never revoked —
// cancelling later keeps the number and the cosmetics.
const FOUNDER_LIMIT = 100;
const isFounderUser = (u) => !!(u && (u.founder_number || LIFETIME_PRO_EMAILS.has((u.email || '').toLowerCase())));
async function maybeClaimFounder(db, target) {
  try {
    if (!target || target.founder_number) return;
    if (LIFETIME_PRO_EMAILS.has((target.email || '').toLowerCase())) return;
    const n = await db.claimFounderNumber(target.id);
    if (n) console.log('Founder #' + n + ' claimed by user', target.id);
  } catch (e) { console.error('Founder claim failed:', e.message); }
}

// Stripe webhook MUST see the raw body for signature verification, so this
// route (with express.raw) is registered BEFORE express.json() below.
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  // Without keys/secret a signature can never verify — reject like a bad signature.
  if (!stripe || !secret) return res.status(400).json({ error: 'Webhook is not configured.' });
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (e) {
    console.error('Stripe webhook signature failed:', e.message);
    return res.status(400).json({ error: 'Invalid signature.' });
  }
  try {
    const obj = event.data.object || {};
    if (event.type === 'checkout.session.completed') {
      const userId = parseInt(obj.client_reference_id || (obj.metadata && obj.metadata.userId) || '');
      const customerId = obj.customer || null;
      const subId = obj.subscription || null;
      let target = userId ? await db.getUserById(userId) : null;
      if (!target && customerId) target = await db.getUserByStripeCustomer(customerId);
      if (target) {
        let isPro = true; // a completed subscription checkout = paid
        if (subId) {
          try {
            const sub = await stripe.subscriptions.retrieve(subId);
            isPro = sub.status === 'active' || sub.status === 'trialing';
          } catch (e) { /* keep completed-checkout default */ }
        }
        await setProSafe(db, target, isPro, customerId, subId);
        if (isPro) await maybeClaimFounder(db, target);
      }
    } else if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
      const isPro = obj.status === 'active' || obj.status === 'trialing';
      const target = await db.getUserByStripeCustomer(obj.customer);
      if (target) { await setProSafe(db, target, isPro, obj.customer, obj.id); if (isPro) await maybeClaimFounder(db, target); }
    } else if (event.type === 'customer.subscription.deleted') {
      const target = await db.getUserByStripeCustomer(obj.customer);
      if (target) await setProSafe(db, target, false, obj.customer, obj.id);
    }
  } catch (e) { console.error('Stripe webhook handling failed:', e); return res.status(500).json({ error: 'Webhook handling failed.' }); }
  res.json({ received: true });
});
// Game registry: subjects null = available everywhere; otherwise list of subject names.
const GAMES = [
  { id: 'quiz', subjects: null },
  { id: 'asteroid', subjects: null },
  { id: 'galaga', subjects: null },
  { id: 'match', subjects: null },
  { id: 'sort', subjects: null },
  { id: 'type', subjects: null },
  { id: 'math', subjects: null },
  { id: 'pop', subjects: null },
  { id: 'speed', subjects: null },
  { id: 'mole', subjects: null },
];
const GAME_IDS = GAMES.map((g) => g.id);

// Level curve: reaching level n needs 50*n*(n-1) total XP.
const levelFor = (xp) => Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * (xp || 0))) / 2));
const xpForLevel = (n) => 50 * n * (n - 1);

// ---------- profile customization catalog (level-gated cosmetics) ----------
// Levels are the progression currency: cosmetics unlock as you level, all the
// way to the Lv 1000 glimmering frame. The server is the source of truth —
// PATCH /api/auth/profile enforces unlock levels, the frontend just renders.
// Items may instead carry a `plan: '<milestone>'` gate (Study Plan rewards,
// enforced from plan_progress — see planRewardsForUser) or `founder: true`.
// Toothy — the Study Plan tooth mascot, hand-drawn inline SVG (no external
// assets) in the site palette (navy #0b0e22 / #2c3468, gold #ffd166).
const TOOTH_SVG = '<svg viewBox="0 0 64 64" width="1.5em" height="1.5em" style="display:block" role="img" aria-label="Toothy the tooth"><path d="M32 7C36.5 4.6 41.5 4 46 5.8C51.5 8 54.8 13.2 55.2 20.5C55.5 26.5 53.8 31.5 52.4 37.5C51.2 43.5 50.3 52 46.8 54.6C44 56.7 41.9 53.2 41 47.2C40.3 43.8 38.8 40.6 36 39.8C34.2 39.1 29.8 39.1 28 39.8C25.2 40.6 23.7 43.8 23 47.2C22.1 53.2 20 56.7 17.2 54.6C13.7 52 12.8 43.5 11.6 37.5C10.2 31.5 8.5 26.5 8.8 20.5C9.2 13.2 12.5 8 18 5.8C22.5 4 27.5 4.6 32 7Z" fill="#f4f8ff" stroke="#2c3468" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="17.5" cy="33" rx="3.2" ry="2.1" fill="#ff9fb2" opacity=".85"/><ellipse cx="46.5" cy="33" rx="3.2" ry="2.1" fill="#ff9fb2" opacity=".85"/><circle cx="24" cy="26" r="3.1" fill="#0b0e22"/><circle cx="40" cy="26" r="3.1" fill="#0b0e22"/><circle cx="25.2" cy="24.8" r="1.1" fill="#ffffff"/><circle cx="41.2" cy="24.8" r="1.1" fill="#ffffff"/><path d="M27 33Q32 37.5 37 33" fill="none" stroke="#0b0e22" stroke-width="2.5" stroke-linecap="round"/><path d="M52 1.5l1.6 4.6 4.6 1.6-4.6 1.6L52 13.9l-1.6-4.6-4.6-1.6 4.6-1.6z" fill="#ffd166" stroke="#b8860b" stroke-width="1" stroke-linejoin="round"/></svg>';
const PROFILE_CATALOG = {
  avatars: [
    { id: 'smile', e: '😀', name: 'Smiley', min: 1 }, { id: 'owl', e: '🦉', name: 'Owl', min: 1 },
    { id: 'panda', e: '🐼', name: 'Panda', min: 1 }, { id: 'fox', e: '🦊', name: 'Fox', min: 1 },
    { id: 'frog', e: '🐸', name: 'Frog', min: 1 }, { id: 'cat', e: '🐱', name: 'Cat', min: 1 },
    { id: 'bot', e: '🤖', name: 'Bot', min: 3 }, { id: 'octo', e: '🐙', name: 'Octo', min: 3 },
    { id: 'rocket', e: '🚀', name: 'Rocket', min: 5 }, { id: 'invader', e: '👾', name: 'Invader', min: 5 },
    { id: 'scholar', e: '🧑‍🎓', name: 'Scholar', min: 8 }, { id: 'ninja', e: '🥷', name: 'Ninja', min: 8 },
    { id: 'dragon', e: '🐲', name: 'Dragon', min: 12 }, { id: 'unicorn', e: '🦄', name: 'Unicorn', min: 12 },
    { id: 'ember', e: '🔥', name: 'Ember', min: 20 }, { id: 'crown', e: '👑', name: 'Crown', min: 35 },
    { id: 'gem', e: '💎', name: 'Gem', min: 50 }, { id: 'superstar', e: '🌟', name: 'Superstar', min: 75 },
    { id: 'champion', e: '🏆', name: 'Champion', min: 100 }, { id: 'comet', e: '☄️', name: 'Comet', min: 250 },
    { id: 'galaxy', e: '🌌', name: 'Galaxy', min: 500 },
    { id: 'pumpkin', e: '🎃', name: 'Pumpkin', min: 1 }, { id: 'ghost', e: '👻', name: 'Ghost', min: 1 },
    { id: 'bat', e: '🦇', name: 'Bat', min: 3 }, { id: 'skull', e: '💀', name: 'Skull', min: 5 },
    { id: 'wizard', e: '🧙', name: 'Wizard', min: 8 },
    { id: 'tooth', e: '🦷', name: 'Toothy', min: 1, plan: 'module1', svg: TOOTH_SVG },
    { id: 'founder-lion', e: '🦁', name: 'Founder Lion', min: 1, founder: true },
    { id: 'founder-eagle', e: '🦅', name: 'Founder Eagle', min: 1, founder: true },
    { id: 'founder-wolf', e: '🐺', name: 'Founder Wolf', min: 1, founder: true }
  ],
  frames: [
    { id: 'none', name: 'No frame', min: 1 }, { id: 'bronze', name: 'Bronze Ring', min: 5 },
    { id: 'silver', name: 'Silver Ring', min: 15 }, { id: 'gold', name: 'Gold Ring', min: 30 },
    { id: 'crystal', name: 'Crystal Aura', min: 50 }, { id: 'flame', name: 'Flame Aura', min: 75 },
    { id: 'galaxyswirl', name: 'Galaxy Swirl', min: 100 }, { id: 'rainbow', name: 'Rainbow Pulse', min: 250 },
    { id: 'glimmer', name: '✨ Glimmering', min: 1000 },
    { id: 'spooky', name: '🎃 Haunted Aura', min: 5 },
    { id: 'plan-bronze', name: 'Plan Bronze Ring', min: 1, plan: 'module1' },
    { id: 'plan-silver', name: 'Plan Silver Ring', min: 1, plan: 'half' },
    { id: 'plan-gold', name: 'Plan Gold Ring', min: 1, plan: 'full' },
    { id: 'founder', name: '🏆 Founder Gold', min: 1, founder: true }
  ],
  colors: [
    { id: 'violet', name: 'Violet', css: 'linear-gradient(135deg,#7c5cff,#00d4ff)', min: 1 },
    { id: 'crimson', name: 'Crimson', css: 'linear-gradient(135deg,#ef4444,#ff8a5c)', min: 3 },
    { id: 'emerald', name: 'Emerald', css: 'linear-gradient(135deg,#22c55e,#a3e635)', min: 5 },
    { id: 'ocean', name: 'Ocean', css: 'linear-gradient(135deg,#2563eb,#06b6d4)', min: 10 },
    { id: 'sunset', name: 'Sunset', css: 'linear-gradient(135deg,#f59e0b,#ef4444,#ec4899)', min: 20 },
    { id: 'royal', name: 'Royal', css: 'linear-gradient(135deg,#7c3aed,#db2777)', min: 40 },
    { id: 'gold', name: 'Gold', css: 'linear-gradient(135deg,#ffd166,#f59e0b)', min: 60 },
    { id: 'aurora', name: 'Aurora', css: 'linear-gradient(135deg,#34d399,#60a5fa,#a78bfa)', min: 150 },
    { id: 'prism', name: 'Prism', css: 'linear-gradient(135deg,#f43f5e,#f59e0b,#84cc16,#06b6d4,#8b5cf6)', min: 400 }
  ],
  titles: [
    { id: 'newcomer', text: 'Newcomer', min: 1 }, { id: 'learner', text: 'Keen Learner', min: 3 },
    { id: 'grinder', text: 'Quiz Grinder', min: 5 }, { id: 'striker', text: 'Boss Striker', min: 8 },
    { id: 'scholar', text: 'Scholar', min: 12 }, { id: 'ace', text: 'Quiz Ace', min: 20 },
    { id: 'master', text: 'Quiz Master', min: 35 }, { id: 'sage', text: 'Study Sage', min: 50 },
    { id: 'legend', text: 'Study Legend', min: 100 }, { id: 'mythic', text: 'Mythic Scholar', min: 250 },
    { id: 'eternal', text: 'Eternal Scholar ✨', min: 1000 },
    { id: 'pumpkin-scholar', text: '🎃 Pumpkin Scholar', min: 3 },
    { id: 'founder', text: 'Founder 💯', min: 1, founder: true }
  ]
};
const catItem = (kind, id) => PROFILE_CATALOG[kind].find((x) => x.id === id) || null;
// Resolve a user's stored cosmetic ids to display values (defaults if unset).
function cosmeticsOf(u) {
  const av = catItem('avatars', u.avatar_id) || PROFILE_CATALOG.avatars[0];
  const fr = catItem('frames', u.frame_id) || PROFILE_CATALOG.frames[0];
  const co = catItem('colors', u.color_id) || PROFILE_CATALOG.colors[0];
  const ti = catItem('titles', u.title_id) || PROFILE_CATALOG.titles[0];
  return {
    avatar_id: av.id, avatar: av.e, avatar_svg: av.svg || null,
    frame_id: fr.id, frame_name: fr.name,
    color_id: co.id, color_css: co.css,
    title_id: ti.id, title: ti.text,
    bio: u.bio || ''
  };
}
// The one public shape for the signed-in user (never leaks stripe ids).
function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, is_pro: userIsPro(u), xp: xpOf(u), level: levelOf(u), founder_number: u.founder_number || null, ...cosmeticsOf(u) };
}

app.use(express.json({ limit: '2mb' }));
// DB-backed session store: sessions survive server restarts (Render redeploys,
// free-tier sleep/wake cycles) instead of dying with the in-memory store.
class DbSessionStore extends session.Store {
  get(sid, cb) {
    db.getSession(sid).then((row) => {
      if (!row || row.expires <= Date.now()) return cb(null, null);
      try { cb(null, JSON.parse(row.sess)); } catch (e) { cb(e); }
    }).catch(cb);
  }
  set(sid, sess, cb) {
    const expires = (sess.cookie && sess.cookie.expires)
      ? new Date(sess.cookie.expires).getTime()
      : Date.now() + 30 * 24 * 3600 * 1000;
    db.setSession(sid, JSON.stringify(sess), expires).then(() => cb && cb()).catch(cb);
  }
  touch(sid, sess, cb) { this.set(sid, sess, cb); }
  destroy(sid, cb) { db.destroySession(sid).then(() => cb && cb()).catch(cb); }
}
app.use(session({
  store: new DbSessionStore(db),
  secret: process.env.SESSION_SECRET || 'studyarcade-dev-secret-change-me',
  resave: false, saveUninitialized: false,
  cookie: {
    httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 30,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  },
}));
// Sweep expired sessions hourly so the table doesn't grow forever.
setInterval(() => db.clearExpiredSessions().catch(() => {}), 3600 * 1000);

const authed = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Sign in required.' });
  next();
};
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- Pro gating ----------
// Official library = seeded by the system user (system@studyarcade) or legacy
// creator_id NULL. A user's own sets and community sets are NEVER gated.
const isOfficialSet = (row) => !row.creator_id || row.creator_email === 'system@studyarcade';
const proRequired = (res, message) => res.status(402).json({
  error: 'pro_required',
  message: message || 'This is a StudyClash Pro feature. Go Pro for $3.99/mo to unlock it.',
});
async function viewerIsPro(req) {
  if (!req.session.userId) return false;
  const u = await db.getUserById(req.session.userId);
  return userIsPro(u);
}
function monthStartIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-01 00:00:00`;
}

function validateQuestions(qs) {
  if (!Array.isArray(qs) || qs.length === 0 || qs.length > 500) return 'Add 1–500 questions.';
  for (const q of qs) {
    if (!q.q || !Array.isArray(q.options) || q.options.length !== 4 ||
        typeof q.answer !== 'number' || q.answer < 0 || q.answer > 3 || !q.explain)
      return 'Each question needs text, 4 options, an answer index (0–3), and an explanation.';
  }
  return null;
}

app.get('/health', (req, res) => res.json({ ok: true }));

// ---------- auth ----------
app.post('/api/auth/register', ah(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (await db.getUserByEmail(email.toLowerCase()))
    return res.status(409).json({ error: 'That email is already registered. Try signing in.' });
  const u = await db.createUser(name.trim(), email.toLowerCase(), bcrypt.hashSync(password, 10));
  req.session.userId = u.id;
  res.json(publicUser({ ...u, name: name.trim(), email: email.toLowerCase(), xp: 0, is_pro: 0 }));
}));

app.post('/api/auth/login', ah(async (req, res) => {
  const { email, password } = req.body || {};
  const u = await db.getUserByEmail((email || '').toLowerCase());
  if (!u || u.pass_hash === 'seed' || !bcrypt.compareSync(password || '', u.pass_hash))
    return res.status(401).json({ error: 'Wrong email or password.' });
  req.session.userId = u.id;
  res.json(publicUser(await db.getUserById(u.id)));
}));

app.post('/api/auth/logout', (req, res) => { req.session.destroy(() => res.json({ ok: true })); });

app.get('/api/auth/me', ah(async (req, res) => {
  if (!req.session.userId) return res.json(null);
  const u = await db.getUserById(req.session.userId);
  // Explicit shape (never leaks stripe ids): same fields login/register return.
  res.json(publicUser(u));
}));

// ---------- profile customization ----------
app.get('/api/profile/catalog', (req, res) => res.json(PROFILE_CATALOG));

// Founder promo counter (public): how many of the 100 slots are claimed.
app.get('/api/founders', ah(async (req, res) => {
  const claimed = await db.countFounders();
  res.json({ claimed, total: FOUNDER_LIMIT, remaining: Math.max(0, FOUNDER_LIMIT - claimed) });
}));

app.patch('/api/auth/profile', authed, ah(async (req, res) => {
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  const lvl = levelOf(u);
  const planEarned = await planRewardsForUser(u);
  const b = req.body || {};
  const fields = {};
  const pick = (kind, key) => {
    if (b[key] === undefined) return true;
    const item = catItem(kind, b[key]);
    if (!item) { res.status(400).json({ error: 'Unknown ' + key.replace('_id', '') + '.' }); return false; }
    if (item.founder && !isFounderUser(u)) { res.status(403).json({ error: '🏆 "' + (item.name || item.text) + '" is a Founder exclusive — only the first ' + FOUNDER_LIMIT + ' Pro users ever unlock it.', locked: true, founder: true }); return false; }
    if (item.plan && !planEarned[item.plan]) { res.status(403).json({ error: '🏆 "' + (item.name || item.text) + '" is a Study Plan reward — ' + PLAN_REWARD_LABELS[item.plan] + ' to unlock it.', locked: true, plan: item.plan }); return false; }
    if (lvl < item.min) { res.status(403).json({ error: '🔒 "' + (item.name || item.text) + '" unlocks at level ' + item.min + ' — you are level ' + lvl + '.', locked: true, need: item.min }); return false; }
    fields[key] = item.id;
    return true;
  };
  if (!pick('avatars', 'avatar_id')) return;
  if (!pick('frames', 'frame_id')) return;
  if (!pick('colors', 'color_id')) return;
  if (!pick('titles', 'title_id')) return;
  if (b.name !== undefined) {
    const name = String(b.name).trim();
    if (name.length < 2 || name.length > 30) return res.status(400).json({ error: 'Display name must be 2–30 characters.' });
    fields.name = name;
  }
  if (b.bio !== undefined) {
    const bio = String(b.bio).replace(/\s+/g, ' ').trim();
    if (bio.length > 140) return res.status(400).json({ error: 'Bio must be 140 characters or less.' });
    fields.bio = bio;
  }
  if (Object.keys(fields).length) await db.updateProfile(u.id, fields);
  res.json(publicUser(await db.getUserById(u.id)));
}));

// Public profile — what other players see (no email, no billing fields).
app.get('/api/users/:id', ah(async (req, res) => {
  const u = await db.getUserById(parseInt(req.params.id));
  if (!u) return res.status(404).json({ error: 'Player not found.' });
  const stats = await db.getUserStats(u.id);
  res.json({
    id: u.id, name: u.name, xp: xpOf(u), level: levelOf(u), is_pro: userIsPro(u),
    founder_number: u.founder_number || null,
    created_at: u.created_at, ...cosmeticsOf(u), stats
  });
}));

// ---------- billing ----------
app.post('/api/billing/checkout', authed, ah(async (req, res) => {
  const stripe = getStripe();
  const priceId = process.env.STRIPE_PRICE_ID;
  if (!stripe || !priceId) return paymentsNotLive(res);
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  const base = PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  try {
    const params = {
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: base + '/#/account?pro=success',
      cancel_url: base + '/#/account?pro=cancelled',
      client_reference_id: String(u.id),
      metadata: { userId: String(u.id) },
      subscription_data: { metadata: { userId: String(u.id) } },
    };
    if (u.stripe_customer_id) params.customer = u.stripe_customer_id;
    else params.customer_email = u.email;
    const s = await stripe.checkout.sessions.create(params);
    res.json({ url: s.url, id: s.id });
  } catch (e) { console.error('Stripe checkout failed:', e.message); res.status(500).json({ error: 'Could not start checkout.' }); }
}));

app.post('/api/billing/portal', authed, ah(async (req, res) => {
  const stripe = getStripe();
  if (!stripe) return paymentsNotLive(res);
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  if (!u.stripe_customer_id) return res.status(400).json({ error: 'No billing account yet — go Pro first.' });
  const base = PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  try {
    const s = await stripe.billingPortal.sessions.create({
      customer: u.stripe_customer_id,
      return_url: base + '/#/account',
    });
    res.json({ url: s.url });
  } catch (e) { console.error('Stripe portal failed:', e.message); res.status(500).json({ error: 'Could not open billing portal.' }); }
}));

// ---------- subjects & modules ----------
app.get('/api/subjects', ah(async (req, res) => res.json(await db.listSubjects())));

app.get('/api/subjects/:subject', ah(async (req, res) => {
  const rows = await db.getSubjectModules(req.params.subject);
  if (!rows.length) return res.status(404).json({ error: 'Subject not found.' });
  res.json({ subject: req.params.subject, modules: rows.map(db.publicSet) });
}));

app.get('/api/sets/combined', ah(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map((x) => parseInt(x)).filter(Boolean).slice(0, 20);
  if (!ids.length) return res.status(400).json({ error: 'Pick at least one module.' });
  const rows = await db.getSetsByIds(ids);
  if (!rows.length) return res.status(404).json({ error: 'No modules found.' });
  // Library-depth gate: any gated official module in the combo blocks non-Pro.
  if (rows.some((r) => isOfficialSet(r) && (r.module_order || 0) > 3) && !(await viewerIsPro(req)))
    return proRequired(res, 'Modules past the first 3 of a subject are Pro. Go Pro for $3.99/mo to play the full library.');
  const questions = [], rounds = [], titles = [];
  for (const r of rows) {
    titles.push(r.module || r.title);
    const qs = JSON.parse(r.questions_json);
    const rr = r.rounds_json ? JSON.parse(r.rounds_json) : null;
    if (rr && rr.length) {
      for (const rnd of rr) rounds.push({ ...rnd, title: `${r.module || r.title} — ${rnd.title}` });
    } else {
      rounds.push({ tag: r.module || 'Module', title: r.title, desc: r.description || '', count: qs.length, boss: false });
    }
    questions.push(...qs);
  }
  res.json({ id: 'combined', title: titles.join(' + '), subject: rows[0].subject,
             module: titles.join(' + '), description: `Combined set: ${titles.join(', ')}`,
             questionCount: questions.length, rounds, questions, combinedIds: ids });
}));

app.get('/api/sets', ah(async (req, res) => res.json((await db.listSets()).map(db.publicSet))));

// ---------- community ----------
app.get('/api/community', ah(async (req, res) => {
  const rows = await db.listCommunity();
  res.json(rows.map((r) => ({
    id: r.id, title: r.title, subject: r.subject, module: r.module,
    description: r.description, plays: r.plays, created_at: r.created_at,
    creator_name: r.creator_name || 'Unknown',
    questions: JSON.parse(r.questions_json).length,
  })));
}));

app.get('/api/sets/:id', ah(async (req, res) => {
  const row = await db.getSet(req.params.id);
  if (!row) return res.status(404).json({ error: 'Set not found.' });
  // Library-depth gate (official sets only; own + community sets exempt).
  if (isOfficialSet(row) && (row.module_order || 0) > 3 && !(await viewerIsPro(req)))
    return proRequired(res, 'Modules past the first 3 of a subject are Pro. Go Pro for $3.99/mo to play the full library.');
  await db.bumpPlays(req.params.id);
  const full = db.fullSet(row);
  full.combinedIds = [row.id];
  res.json(full);
}));

app.post('/api/sets', authed, ah(async (req, res) => {
  // Free tier: 1 created set. Pro: unlimited.
  if (!(await viewerIsPro(req)) && (await db.countUserSets(req.session.userId)) >= 1)
    return proRequired(res, 'Free accounts can create 1 set. Go Pro for $3.99/mo for unlimited sets.');
  const { title, subject, module, description, questions, rounds } = req.body || {};
  if (!title || !subject) return res.status(400).json({ error: 'Title and subject are required.' });
  const err = validateQuestions(questions);
  if (err) return res.status(400).json({ error: err });
  let roundsJson = null;
  if (rounds && rounds.length) {
    const total = rounds.reduce((n, r) => n + (r.count || 0), 0);
    if (total !== questions.length) return res.status(400).json({ error: 'Round question counts must add up to the total.' });
    roundsJson = JSON.stringify(rounds);
  }
  const order = await db.maxModuleOrder(subject.trim());
  const r = await db.createSet({
    title: title.trim(), subject: subject.trim(), module: (module || 'Module 1').trim(),
    module_order: order + 1, description: description || '',
    questionsJson: JSON.stringify(questions), roundsJson, creatorId: req.session.userId,
  });
  res.json({ id: r.id });
}));

app.delete('/api/sets/:id', authed, ah(async (req, res) => {
  const row = await db.getSet(req.params.id);
  if (!row) return res.status(404).json({ error: 'Set not found.' });
  if (row.creator_id !== req.session.userId) return res.status(403).json({ error: 'Only the creator can delete this.' });
  await db.deleteSet(req.params.id);
  res.json({ ok: true });
}));

// ---------- scores & leaderboards ----------
app.post('/api/sets/:id/scores', authed, ah(async (req, res) => {
  const { game, score, accuracy, setIds } = req.body || {};
  if (!GAME_IDS.includes(game)) return res.status(400).json({ error: 'Unknown game.' });
  const ids = (Array.isArray(setIds) && setIds.length ? setIds : [parseInt(req.params.id)])
    .map(Number).filter(Boolean).slice(0, 20);
  for (const id of ids) await db.addScore(id, req.session.userId, game, score | 0, +accuracy || 0);
  // XP + levels: 1 XP per 10 score points + 25 for finishing.
  const before = await db.getUserById(req.session.userId);
  const xpEarned = Math.floor((score | 0) / 10) + 25;
  const xp = await db.addXp(req.session.userId, xpEarned);
  const levelBefore = levelOf(before), level = levelOf({ ...before, xp });
  res.json({ ok: true, xp_earned: xpEarned, xp, level, leveled_up: level > levelBefore,
             xp_next: level >= 1000 ? xp : xpForLevel(level + 1) });
}));

app.get('/api/sets/:id/leaderboard', ah(async (req, res) => {
  const game = GAME_IDS.includes(req.query.game) ? req.query.game : 'asteroid';
  const rows = await db.getLeaderboard(req.params.id, game);
  // Explicit shape: r carries the user's email for levelOf — never leak it.
  res.json(rows.map((r) => ({ user_id: r.user_id, name: r.name, xp: xpOf(r), best: r.best, acc: r.acc, level: levelOf(r), ...cosmeticsOf(r) })));
}));

// Global level leaderboard — top players by XP, with cosmetics on display.
app.get('/api/leaderboard/levels', ah(async (req, res) => {
  const rows = await db.getLevelLeaders(50);
  const top = rows.map((r) => ({ user_id: r.user_id, name: r.name, xp: xpOf(r), level: levelOf(r), is_pro: userIsPro(r), ...cosmeticsOf(r) }));
  top.sort((a, b) => b.xp - a.xp);
  let me = null;
  if (req.session.userId) {
    const rank = await db.getUserRank(req.session.userId);
    if (rank) {
      me = rank;
      const self = top.find((t) => t.user_id === req.session.userId) || await db.getUserById(req.session.userId);
      if (self && LIFETIME_PRO_EMAILS.has((self.email || '').toLowerCase())) { me.rank = 1; me.xp = xpOf(self); }
    }
  }
  res.json({ top, me });
}));

app.get('/api/me/scores', authed, ah(async (req, res) => res.json(await db.getUserScores(req.session.userId))));
app.get('/api/me/sets', authed, ah(async (req, res) => res.json((await db.getUserSets(req.session.userId)).map(db.publicSet))));

// ---------- AI generation requests ----------
// Deterministic notes → question-set generator. Parses term/definition lines
// ("Term: definition") and definitional sentences ("X is ..."), then builds
// forward + reverse MCQs with shuffled distractors. Instant, no API key needed.
const GEN_STOP = new Set(['this','that','it','they','we','you','he','she','the','a','an','there','here','these','those','my','our','their','its']);
const GEN_CODE_TERM = /^[A-Za-z]{1,5}\d+[A-Za-z0-9]*$/; // LO5, CH8, Q12 — labels, not concepts
const GEN_LABEL_TERM = /^(lo|obj|objective|chapter|ch|module|mod|unit|topic|section|sec|part|page|fig|figure|table|slide|week|day|learning objectives?|key terms?|notes?|vocabulary|definitions?|summary|overview|introduction)$/i;
function genIsJunkTerm(term) {
  const t = term.trim();
  if (GEN_CODE_TERM.test(t)) return true;
  if (GEN_LABEL_TERM.test(t)) return true;
  if (/^\d+$/.test(t)) return true;
  return false;
}
function genExtractPairs(notes) {
  const pairs = [], seen = new Set();
  const push = (term, def) => {
    term = (term || '').replace(/^[*#\-–—\d.)\s]+/, '').trim();
    def = (def || '').trim();
    if (!term || !def) return;
    if (term.length < 3 || term.length > 60 || def.length < 15 || def.length > 400) return;
    if (term.split(/\s+/).length > 8) return;
    if (genIsJunkTerm(term)) return;
    if (GEN_STOP.has(term.toLowerCase().split(/\s+/)[0])) return;
    const k = term.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    pairs.push({ term, def });
  };
  for (const line of notes.split(/\r?\n/)) {
    const m = line.match(/^(.{1,60}?)\s*[:\u2014\u2013-]\s+(.{15,400})$/);
    if (m) push(m[1], m[2]);
  }
  for (const s of notes.replace(/\r?\n/g, ' ').split(/(?<=[.!?])\s+/)) {
    const m = s.match(/^([A-Z][\w\s,'()/-]{2,50}?)\s+(is|are|refers to|means)\s+(.{15,400})$/);
    if (m) push(m[1], m[3]);
  }
  return pairs;
}
function genShort(s, n = 140) { s = s.trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function genShuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function genBuildQuestions(pairs) {
  pairs = pairs.filter((p) => !genIsJunkTerm(p.term));
  const qs = [];
  const defs = pairs.map((p) => genShort(p.def));
  const terms = pairs.map((p) => p.term);
  pairs.forEach((p, i) => {
    const dOthers = genShuffle(defs.map((d, j) => j)
      .filter((j) => j !== i && defs[j].toLowerCase() !== defs[i].toLowerCase())).slice(0, 3);
    if (dOthers.length === 3) {
      const opts = genShuffle([defs[i], ...dOthers.map((j) => defs[j])]);
      qs.push({ q: `What is ${p.term}?`, options: opts, answer: opts.indexOf(defs[i]),
                explain: `${p.term}: ${p.def}` });
    }
    if (i % 2 === 0) {
      const tOthers = genShuffle(terms.map((t, j) => j)
        .filter((j) => j !== i && terms[j].toLowerCase() !== terms[i].toLowerCase())).slice(0, 3);
      if (tOthers.length === 3) {
        const opts = genShuffle([terms[i], ...tOthers.map((j) => terms[j])]);
        qs.push({ q: `"${genShort(p.def, 120)}" — this describes:`, options: opts,
                  answer: opts.indexOf(terms[i]), explain: `${p.term}: ${p.def}` });
      }
    }
  });
  return genShuffle(qs).slice(0, 60);
}

app.post('/api/generate', authed, ah(async (req, res) => {
  // Free tier: 3 AI generations per calendar month. Pro: unlimited.
  if (!(await viewerIsPro(req)) &&
      (await db.countGenRequestsSince(req.session.userId, monthStartIso())) >= 3)
    return proRequired(res, 'Free accounts get 3 AI generations a month. Go Pro for $3.99/mo for unlimited generation.');
  const { subject, notes } = req.body || {};
  if (!subject || !notes || notes.trim().length < 50)
    return res.status(400).json({ error: 'Add a subject and paste at least a few sentences of notes.' });
  await db.addGenRequest(req.session.userId, subject.trim(), notes.trim());
  const pairs = genExtractPairs(notes);
  if (pairs.length < 4)
    return res.status(400).json({ error: `I found only ${pairs.length} clear term(s) in your notes. Try one "Term: definition" per line — paste at least 4.` });
  const questions = genBuildQuestions(pairs);
  const title = `From notes: ${subject.trim()}`;
  const order = await db.maxModuleOrder(subject.trim());
  const r = await db.createSet({
    title, subject: subject.trim(), module: title, module_order: order + 1,
    description: `Auto-generated from your notes (${pairs.length} terms). Skim the questions and edit anything that looks off.`,
    questionsJson: JSON.stringify(questions),
    roundsJson: JSON.stringify([{ tag: title, title, desc: 'Generated from notes', count: questions.length, boss: false }]),
    creatorId: req.session.userId,
  });
  res.json({ ok: true, id: r.id, message: `Built ${questions.length} questions from ${pairs.length} terms — your module is live!` });
}));

// ---------- study plan cosmetic rewards ----------
// Finishing plan work earns profile cosmetics: the Toothy avatar + Plan
// Bronze Ring for completing the plan's first module, the Plan Silver Ring
// at 50%, the Plan Gold Ring at 100%. Earned state is computed from real
// plan_progress rows with the shared plans.js milestone logic — never
// trusted from the client. Owner-comp accounts have every cosmetic unlocked
// (the same rule as levels), so they earn these too.
const PLAN_REWARD_LABELS = {
  module1: 'finish every content-review step of your study plan\'s first module',
  half: 'reach 50% of a study plan',
  full: 'complete 100% of a study plan',
};
async function planRewardsForUser(u) {
  const earned = { module1: false, half: false, full: false };
  if (!u) return earned;
  if (LIFETIME_PRO_EMAILS.has((u.email || '').toLowerCase()))
    return { module1: true, half: true, full: true };
  for (const subject of Object.keys(STUDY_PLANS)) {
    const row = await db.getPlan(u.id, subject);
    if (!row || !row.test_date) continue;
    const gen = generatePlan(STUDY_PLANS[subject], {
      testDate: row.test_date, hoursPerDay: row.hours_per_day || 4,
      startDate: row.start_date || undefined,
    });
    let done = [];
    try { done = JSON.parse(row.done_json || '[]'); } catch (e) { done = []; }
    const m = planMilestones(gen, new Set(done));
    if (m.module1) earned.module1 = true;
    if (m.half) earned.half = true;
    if (m.full) earned.full = true;
  }
  return earned;
}
app.get('/api/plan-rewards', authed, ah(async (req, res) => {
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  res.json({ earned: await planRewardsForUser(u), labels: PLAN_REWARD_LABELS });
}));

// ---------- study plans ----------
// Plan setup + per-step progress, stored per (user, subject) in plan_progress
// (same server-side pattern as scores/XP). The plan template itself lives in
// public/plans.js; the server only persists setup + done step keys, and tells
// the client whether the viewer is Pro (owner comp included via userIsPro).
function planShape(row, isPro) {
  if (!row) return { plan: null, isPro: !!isPro };
  let done = [];
  try { done = JSON.parse(row.done_json || '[]'); } catch (e) { done = []; }
  return {
    isPro: !!isPro,
    plan: {
      subject: row.subject, testDate: row.test_date || null,
      hoursPerDay: row.hours_per_day || null, startDate: row.start_date || null,
      done,
    },
  };
}
app.get('/api/plans/:subject', authed, ah(async (req, res) => {
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  res.json(planShape(await db.getPlan(u.id, req.params.subject), userIsPro(u)));
}));
app.put('/api/plans/:subject', authed, ah(async (req, res) => {
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  const { testDate, hoursPerDay, startDate } = req.body || {};
  if (testDate && !/^\d{4}-\d{2}-\d{2}$/.test(testDate))
    return res.status(400).json({ error: 'Test date must be YYYY-MM-DD.' });
  const hrs = [2, 4, 6].includes(+hoursPerDay) ? +hoursPerDay : null;
  if (hoursPerDay !== undefined && hoursPerDay !== null && !hrs)
    return res.status(400).json({ error: 'Hours per day must be 2, 4, or 6.' });
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate))
    return res.status(400).json({ error: 'Start date must be YYYY-MM-DD.' });
  const row = await db.savePlan(u.id, req.params.subject, { testDate, hoursPerDay: hrs, startDate });
  res.json(planShape(row, userIsPro(u)));
}));
app.post('/api/plans/:subject/steps', authed, ah(async (req, res) => {
  const u = await db.getUserById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Sign in required.' });
  const { stepKey, done } = req.body || {};
  if (!stepKey || typeof stepKey !== 'string' || stepKey.length > 80)
    return res.status(400).json({ error: 'A step key is required.' });
  const row = await db.getPlan(u.id, req.params.subject);
  let keys = [];
  try { keys = row ? JSON.parse(row.done_json || '[]') : []; } catch (e) { keys = []; }
  keys = keys.filter((k) => k !== stepKey);
  if (done) keys.push(stepKey);
  const saved = await db.setPlanDone(u.id, req.params.subject, keys);
  res.json(planShape(saved, userIsPro(u)));
}));

// ---------- practice exams (Exam Mode) ----------
// Timed, Prometric-style practice tests assembled from the question library —
// the feature every major DAT prep platform is built around (Booster/Bootcamp
// charge $549+; here the first section test is free and the rest ride on Pro).
// Section sizes + pacing mirror the real exam (ADA Candidate Guide): SNS
// 100q/90min, PAT 90q/60min, RC 50q/60min, QR 40q/45min. Where our bank is
// smaller than the real section (PAT 40q, RC 40q) the test uses the full bank
// and the UI labels the counts honestly. Module -> section mapping comes from
// the shared plans.js registry so it never drifts from the study plan.
const EXAM_SPECS = {
  'DAT Prep': {
    freeSection: 'Biology',
    tests: [
      { name: 'Biology', from: ['Biology'], count: 40, secondsPerQ: 54 },
      { name: 'General Chemistry', from: ['General Chemistry'], count: 30, secondsPerQ: 54 },
      { name: 'Organic Chemistry', from: ['Organic Chemistry'], count: 30, secondsPerQ: 54 },
      { name: 'Survey of the Natural Sciences', from: ['Biology', 'General Chemistry', 'Organic Chemistry'],
        counts: { Biology: 40, 'General Chemistry': 30, 'Organic Chemistry': 30 }, secondsPerQ: 54 },
      { name: 'Perceptual Ability', from: ['Perceptual Ability'], count: 90, secondsPerQ: 40 },
      { name: 'Reading Comprehension', from: ['Reading Comprehension'], count: 50, secondsPerQ: 72 },
      { name: 'Quantitative Reasoning', from: ['Quantitative Reasoning'], count: 40, secondsPerQ: 67.5 },
    ],
    fullOrder: ['Survey of the Natural Sciences', 'Perceptual Ability', 'Reading Comprehension', 'Quantitative Reasoning'],
  },
};

// NOTE: /api/exam/results must be registered before /api/exam/:subject or
// Express swallows it as subject="results".
app.get('/api/exam/results', authed, ah(async (req, res) => {
  const subject = String(req.query.subject || '');
  if (!STUDY_PLANS[subject]) return res.status(400).json({ error: 'Unknown exam subject.' });
  const rows = await db.getExamResults(req.session.userId, subject, 50);
  res.json(rows.map((r) => {
    let sections = [];
    try { sections = JSON.parse(r.sections_json || '[]'); } catch (e) { sections = []; }
    return { id: r.id, mode: r.mode, total: r.total, correct: r.correct, scaled: r.scaled, sections, created_at: r.created_at };
  }));
}));

app.get('/api/exam/:subject', ah(async (req, res) => {
  const subject = req.params.subject;
  const def = STUDY_PLANS[subject], spec = EXAM_SPECS[subject];
  if (!def || !spec) return res.status(404).json({ error: 'No practice exams for this subject yet.' });
  const rows = await db.getSubjectModules(subject);
  if (!rows.length) return res.status(404).json({ error: 'Subject not found.' });
  const sectionOf = {};
  for (const u of def.units) sectionOf[u.module] = u.section;
  const pools = {};
  for (const r of rows) {
    const sec = sectionOf[r.module];
    if (!sec) continue;
    let qs = [];
    try { qs = JSON.parse(r.questions_json); } catch (e) { qs = []; }
    pools[sec] = pools[sec] || [];
    for (const q of qs) pools[sec].push({ q: q.q, options: q.options, answer: q.answer, explain: q.explain || '', module: r.module });
  }
  const isPro = await viewerIsPro(req);
  if (!isPro) {
    // Free taste: the first section's pool only — enough for one full
    // section test, mirroring the plan's "first modules free" philosophy.
    for (const k of Object.keys(pools)) if (k !== spec.freeSection) delete pools[k];
  }
  res.json({ subject, isPro, freeSection: spec.freeSection, tests: spec.tests, fullOrder: spec.fullOrder, pools });
}));

app.post('/api/exam/results', authed, ah(async (req, res) => {
  const { subject, mode, total, correct, scaled, sections } = req.body || {};
  if (!STUDY_PLANS[subject] || !EXAM_SPECS[subject]) return res.status(400).json({ error: 'Unknown exam subject.' });
  if (!['section', 'full'].includes(mode)) return res.status(400).json({ error: 'Unknown exam mode.' });
  const t = Math.max(0, Math.min(400, total | 0)), c = Math.max(0, Math.min(t, correct | 0));
  const sc = scaled == null ? null : Math.max(200, Math.min(600, scaled | 0));
  const secs = (Array.isArray(sections) ? sections : []).slice(0, 8).map((s) => ({
    section: String(s.section || '').slice(0, 60),
    total: Math.max(0, Math.min(400, s.total | 0)),
    correct: Math.max(0, Math.min(400, s.correct | 0)),
    scaled: s.scaled == null ? null : Math.max(200, Math.min(600, s.scaled | 0)),
  })).filter((s) => s.section && s.total > 0);
  await db.addExamResult(req.session.userId, subject, mode, t, c, sc, secs);
  // XP like a finished game run, scaled by questions answered correctly.
  const before = await db.getUserById(req.session.userId);
  const xpEarned = c * 2 + 25;
  const xp = await db.addXp(req.session.userId, xpEarned);
  const levelBefore = levelOf(before), level = levelOf({ ...before, xp });
  res.json({ ok: true, xp_earned: xpEarned, xp, level, leveled_up: level > levelBefore });
}));

// ---------- games registry ----------
app.get('/api/games', (req, res) => {
  res.json([
    { id: 'asteroid', title: 'Asteroid Destroyer', icon: '☄️', subjects: null,
      desc: 'Answers drift through space. Drag the correct one into the black hole to blow it up.' },
    { id: 'galaga', title: 'Star Defender', icon: '🚀', subjects: null,
      desc: 'Galaga-style shooter. Waves of enemy ships carry the answers — blast the correct one, dodge their fire.' },
    { id: 'quiz', title: 'Quiz Boss Battle', icon: '⚡', subjects: null,
      desc: 'Rapid-fire quiz combat. 20 seconds a question, streaks multiply your score.' },
    { id: 'match', title: 'Match Pairs', icon: '🃏', subjects: null,
      desc: 'Flip the cards and match each term to its definition. Clear the board fast for big points.' },
    { id: 'sort', title: 'Slingshot Smash', icon: '🏹', subjects: null,
      desc: 'Drag the slingshot, aim, and smash the correct answer brick on the wall — wrong answers bounce back and cost a life.' },
    { id: 'type', title: 'Type Attack', icon: '⌨️', subjects: null,
      desc: 'No multiple choice. Type the answer from memory before the clock runs out.' },
    { id: 'math', title: 'Math Rush', icon: '🧮', subjects: null,
      desc: 'Built for math: when the answer is a number there are no choices — type it on the pad. Fractions count (1/2 = 0.5), streaks build combos, 3 hearts.' },
    { id: 'pop', title: 'Balloon Pop', icon: '🎈', subjects: null,
      desc: 'Guess the hidden answer letter by letter — every wrong guess pops a balloon.' },
    { id: 'speed', title: 'Speed Type', icon: '🚀', subjects: null,
      desc: 'Type out real study material as fast as you can — WPM and accuracy tracked.' },
    { id: 'mole', title: 'Mole Mash', icon: '🔨', subjects: null,
      desc: 'Whack-a-mole with answers: moles pop up holding answer signs — bonk the correct one before they duck. Wrong bonk costs a heart, golden moles pay bonus points.' },
  ]);
});

// ---------- static frontend + PWA ----------
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error.' }); });

db.init().then(() => {
  app.listen(PORT, () => console.log(`StudyClash running on http://localhost:${PORT}`));
}).catch((e) => { console.error('DB init failed:', e.message); process.exit(1); });
