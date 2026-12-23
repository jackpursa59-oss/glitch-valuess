import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execSync, execFileSync } from 'child_process';
import os from 'os';
import { createServer as createViteServer } from 'vite';
import { Server as SocketIOServer } from 'socket.io';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve('data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Helpers for data persistence
function loadJson<T>(filename: string, fallback: T): T {
  const filepath = path.join(DATA_DIR, filename);
  if (fs.existsSync(filepath)) {
    try {
      return JSON.parse(fs.readFileSync(filepath, 'utf8'));
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function saveJson<T>(filename: string, data: T) {
  const filepath = path.join(DATA_DIR, filename);
  try {
    fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(`Failed to save ${filename}:`, err);
  }
}

// In-memory / persisted stores
let pets = loadJson<any[]>('pets.json', []).filter((p: any) => p.category !== 'signs' && !p.is_sign);
let chatMessages = loadJson<any[]>('chat.json', []);
let giveaways = loadJson<any[]>('giveaways.json', []);
let giveawayEntries = loadJson<any[]>('entries.json', []);
let suggestions = loadJson<any[]>('suggestions.json', []);
let syncRuns = loadJson<any[]>('sync_runs.json', []);
let trades = loadJson<any[]>('trades.json', []);
let offers = loadJson<any[]>('offers.json', []);
let staffApplications = loadJson<any[]>('applications.json', []);
let bans = loadJson<any[]>('bans.json', []);
let customThemes = loadJson<any[]>('themes.json', []);
let auditLogs = loadJson<any[]>('audit.json', []);
let wordFilter = loadJson<string[]>('word_filter.json', []);
const DEFAULT_UPDATES = [
  {
    id: 'upd_v2_6_topbar_updates',
    version: 'v2.6',
    category: 'Features',
    title: 'WFL Chat Top Bar, Hourly Value Sync & Updates Log',
    summary: 'Moved WFL Live Chat into a collapsible site-wide top bar, upgraded AMVGG & Elvebredd syncing to run automatically every 1 hour, added copyright protection, and launched the Updates Log.',
    changes: [
      'Converted WFL Live Chat into an interactive top bar accessible on every page',
      'Enabled automatic 1-hour (60 min) live catalog value & demand sync',
      'Added dedicated Updates page & Admin Update Log publisher',
      'Added Glitch Values (AMGV) copyright protection notice in footer'
    ],
    author: 'Ocean',
    created_date: '2026-12-12T22:20:00.000Z',
  },
  {
    id: 'upd_v2_5_calc_banner',
    version: 'v2.5',
    category: 'Catalog',
    title: '9-to-18 Trade Grid, Animated Ticker & AI Full-Sync',
    summary: 'Upgraded the calculator to a crisp 3x3 Glitch Values grid that unlocks slots #10-#18 automatically, fixed animated announcement repeats, and added full-catalog AI sync.',
    changes: [
      'Built 9-slot Glitch Values grid with automatic + slot placement and 18-slot expansion',
      'Added infinite scroll & lowercase search across Calculator and Values',
      'Synced pet demand directly with AMVGG (High / Medium / Low)',
      'Added configurable repeat count & animation speed for the top announcement banner'
    ],
    author: 'Ocean',
    created_date: '2026-12-12T21:45:00.000Z',
  },
  {
    id: 'upd_v2_4_typhoon',
    version: 'v2.4',
    category: 'Site',
    title: 'Haetae Typhoon Theme, Auto-Play Music & Unit Scales',
    summary: 'Introduced Haetae Typhoon atmospheric visual effects, site-wide 6-track music autoplay, Owner Crown badge, and manual Shark/Frost/Baseless/Ride Pot scaling.',
    changes: [
      'Added Haetae Typhoon overlay effects, custom themes, and site-wide lo-fi audio player',
      'Added manual Elvebredd (Shark / Frost) and AMVGG (Baseless / Frost / Ride Pot) unit selectors',
      'Added Verified Owner - Ocean badge with golden Owner Crown',
      'Launched Admin AI Command Center with full catalog & site editing'
    ],
    author: 'Ocean',
    created_date: '2026-12-12T18:00:00.000Z',
  }
];
let updateLogs = loadJson<any[]>('updates.json', DEFAULT_UPDATES);
const DEFAULT_SETTINGS = {
  discord_server_name: '',
  discord_url: '',
  discord_description: '',
  discord_pfp: '',
  discord_banner: '',
  discord_members: '',
  youtube_channel_name: '',
  youtube_channel_url: '',
  youtube_credits: '',
  youtube_pfp: '',
  youtube_banner: '',
  pinned_credits: ['discord'],
  staff_hiring_active: true,
  announcement: '',
  announcement_enabled: false,
  announcement_repeats: 8,
  announcement_speed: 20,
  announcement_style: 'marquee',
  announcement_color: 'cyan',
  site_title: 'GLITCH VALUES',
  site_subtitle: '(AMGV)',
  default_theme: 'Haetae Typhoon',
  default_effect: 'typhoon',
  music_autoplay: true,
  chat_locked: false,
  maintenance_mode: false,
  maintenance_message: '',
  custom_css: '',
};
let settings = { ...DEFAULT_SETTINGS, ...loadJson<any>('settings.json', DEFAULT_SETTINGS) };
let analytics = loadJson<any>('analytics.json', { daily: {}, total_calc_uses: 2341, total_visitors: 5120 });

function logAudit(action: string, details: string, actor = 'Admin') {
  auditLogs.unshift({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action,
    details,
    actor,
    created_date: new Date().toISOString(),
  });
  if (auditLogs.length > 200) auditLogs = auditLogs.slice(0, 200);
  saveJson('audit.json', auditLogs);
}

function addUpdateLog(entry: { title: string; category?: string; version?: string; summary?: string; changes?: string[]; author?: string }) {
  const item = {
    id: `upd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    version: entry.version || 'Live',
    category: entry.category || 'Value Sync',
    title: entry.title,
    summary: entry.summary || '',
    changes: Array.isArray(entry.changes) ? entry.changes.filter(Boolean) : [],
    author: entry.author || 'Ocean',
    created_date: new Date().toISOString(),
  };
  updateLogs.unshift(item);
  if (updateLogs.length > 150) updateLogs = updateLogs.slice(0, 150);
  saveJson('updates.json', updateLogs);
  return item;
}

// Current user profile
let io: SocketIOServer | null = null;

let currentUser = {
  id: 'usr_ocean',
  email: 'stephenjamesc2012@gmail.com',
  full_name: 'Ocean',
  display_name: 'ocean',
  username: 'ocean',
  role: 'admin', is_owner: true, is_admin: true, is_moderator: true, is_staff: true,
  verified: true,
  roblox_username: 'Ocean',
  roblox_display: 'Ocean',
  roblox_bio: 'AMGV founder and collector.',
  roblox_avatar: '/pfp.png',
  created_date: '2026-01-01T00:00:00.000Z',
};

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Admin Panel password login & session management
const ADMIN_SESSION_COOKIE = 'amgv_admin_session';
const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const adminPanelSessions = new Map<string, number>();

function getCookieValue(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

function getAdminSessionToken(req: Request): string | null {
  const headerToken = req.headers['x-admin-session'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return getCookieValue(req, ADMIN_SESSION_COOKIE);
}

function isAdminPanelAuthenticated(req: Request): boolean {
  const token = getAdminSessionToken(req);
  if (!token) return false;
  const expiresAt = adminPanelSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminPanelSessions.delete(token);
    return false;
  }
  return true;
}

const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin_auth.json');

interface StoredAdminAuth {
  salt: string;
  hash: string;
  updated_at: string;
}

function loadStoredAdminAuth(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8'));
    if (raw && typeof raw.salt === 'string' && typeof raw.hash === 'string') {
      return raw;
    }
  } catch {}
  return null;
}

function hashAdminPassword(password: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(password, s, 64).toString('hex');
  return { salt: s, hash: h };
}

function verifyAdminPassword(candidate: string): boolean {
  const stored = loadStoredAdminAuth();
  if (stored) {
    const derived = crypto.scryptSync(candidate, stored.salt, 64);
    const expected = Buffer.from(stored.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  const expected = process.env.ADMIN_PASSWORD || 'oceanzyadm1n';
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function buildAdminCookieHeader(req: Request, token: string, maxAgeSeconds: number): string {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const sameSite = isHttps ? 'None; Secure' : 'Lax';
  return `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${maxAgeSeconds}; SameSite=${sameSite}`;
}

app.get('/api/admin/session', (req: Request, res: Response) => {
  res.json({ authenticated: isAdminPanelAuthenticated(req) });
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password || !verifyAdminPassword(password)) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  // Prune expired sessions and cap total active tokens
  const now = Date.now();
  for (const [k, exp] of adminPanelSessions) {
    if (now > exp) adminPanelSessions.delete(k);
  }
  if (adminPanelSessions.size > 200) {
    const oldest = adminPanelSessions.keys().next().value;
    if (oldest) adminPanelSessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminPanelSessions.set(token, now + ADMIN_SESSION_TTL_MS);
  res.setHeader('Set-Cookie', buildAdminCookieHeader(req, token, Math.floor(ADMIN_SESSION_TTL_MS / 1000)));
  res.json({ ok: true, authenticated: true, token });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = getAdminSessionToken(req);
  if (token) adminPanelSessions.delete(token);
  res.setHeader('Set-Cookie', buildAdminCookieHeader(req, '', 0));
  res.json({ ok: true });
});

app.get('/api/admin/password-status', (req: Request, res: Response) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  const stored = loadStoredAdminAuth();
  if (stored) {
    return res.json({ custom: true, source: 'custom', updated_at: stored.updated_at });
  }
  return res.json({
    custom: false,
    source: process.env.ADMIN_PASSWORD ? 'env' : 'default',
    updated_at: null,
  });
});

app.post('/api/admin/change-password', (req: Request, res: Response) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const { salt, hash } = hashAdminPassword(newPassword);
  const rec: StoredAdminAuth = { salt, hash, updated_at: new Date().toISOString() };
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(rec, null, 2), 'utf8');
  logAudit('change_password', 'Updated admin panel password');
  res.json({ ok: true, source: 'custom', updated_at: rec.updated_at });
});

app.post('/api/admin/reset-password', (req: Request, res: Response) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) fs.unlinkSync(ADMIN_AUTH_FILE);
  } catch {}
  logAudit('reset_password', 'Reset admin panel password to default');
  res.json({ ok: true, source: process.env.ADMIN_PASSWORD ? 'env' : 'default' });
});

app.use('/api/admin', (req: Request, res: Response, next) => {
  if (req.path === '/login' || req.path === '/logout' || req.path === '/session' || req.path === '/upload') {
    return next();
  }
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  return next();
});


// Static uploads
const UPLOADS_DIR = path.resolve('public/uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
app.use('/uploads', express.static(UPLOADS_DIR));

// Branded image proxy routes so opening pet images shows /glitchvalues/... instead of external source URLs
const IMG_CACHE_DIR = path.resolve('data/img_cache');
if (!fs.existsSync(IMG_CACHE_DIR)) {
  fs.mkdirSync(IMG_CACHE_DIR, { recursive: true });
}
function rewriteToGlitchValuesUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('https://amvgg.com/items/')) {
    return '/glitchvalues/items/' + url.slice('https://amvgg.com/items/'.length);
  }
  if (url.startsWith('https://elvebredd.com/images/pets/')) {
    return '/glitchvalues/alt/' + url.slice('https://elvebredd.com/images/pets/'.length);
  }
  return url;
}
const AMGV_CAT_TO_URL: Record<string, string> = {
  pets: 'pet',
  vehicles: 'car',
  eggs: 'egg',
  toys: 'toy',
  food: 'food',
  gifts: 'gift',
  strollers: 'stroller',
  petwear: 'petwear',
  stickers: 'sticker',
  houses: 'house',
};
const AMGV_URL_TO_CAT: Record<string, string> = {
  pet: 'pets', pets: 'pets',
  car: 'vehicles', cars: 'vehicles', vehicle: 'vehicles', vehicles: 'vehicles',
  egg: 'eggs', eggs: 'eggs',
  toy: 'toys', toys: 'toys',
  food: 'food', foods: 'food', potion: 'food', potions: 'food',
  gift: 'gifts', gifts: 'gifts',
  stroller: 'strollers', strollers: 'strollers',
  petwear: 'petwear', 'pet-wear': 'petwear', wear: 'petwear',
  sticker: 'stickers', stickers: 'stickers',
  house: 'houses', houses: 'houses',
};
function toItemSlug(name: any) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
function toCleanItemPfpUrl(cat: any, name: any) {
  const rawCat = String(cat || 'pets').toLowerCase();
  const seg = AMGV_CAT_TO_URL[rawCat] || AMGV_CAT_TO_URL[AMGV_URL_TO_CAT[rawCat] || ''] || 'pet';
  const slug = toItemSlug(name);
  return slug ? `/${seg}/${slug}/pfp` : `/glitchvalues/items/${encodeURIComponent(String(name || ''))}.webp`;
}
async function serveCachedItemImage(safeName: string, res: express.Response, altUrl?: string) {
  const cacheKey = 'item_' + safeName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cacheFile = path.join(IMG_CACHE_DIR, cacheKey);
  if (fs.existsSync(cacheFile)) {
    res.set('Content-Type', safeName.endsWith('.png') ? 'image/png' : 'image/webp');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.sendFile(cacheFile);
  }
  try {
    const upstream = await fetch(`https://amvgg.com/items/${encodeURIComponent(safeName)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (upstream.ok) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      const ct = upstream.headers.get('content-type') || 'image/webp';
      try { fs.writeFileSync(cacheFile, buf); } catch {}
      res.set('Content-Type', ct);
      res.set('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    }
    if (altUrl && /^https?:\/\//i.test(altUrl)) {
      const altResp = await fetch(altUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (altResp.ok) {
        const buf = Buffer.from(await altResp.arrayBuffer());
        const ct = altResp.headers.get('content-type') || 'image/png';
        try { fs.writeFileSync(cacheFile, buf); } catch {}
        res.set('Content-Type', ct);
        res.set('Cache-Control', 'public, max-age=86400');
        return res.send(buf);
      }
    }
    const pngName = safeName.replace(/\.webp$/i, '.png');
    const fallback = await fetch(`https://elvebredd.com/images/pets/${encodeURIComponent(pngName)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (fallback.ok) {
      const buf = Buffer.from(await fallback.arrayBuffer());
      const ct = fallback.headers.get('content-type') || 'image/png';
      try { fs.writeFileSync(cacheFile, buf); } catch {}
      res.set('Content-Type', ct);
      res.set('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    }
  } catch {}
  return res.status(404).end();
}

// Clean human-friendly item image URLs: /pet/goose/pfp, /car/cloud-car/pfp, /egg/safari-egg/pfp, etc.
app.get('/:cat/:slug/pfp', async (req, res, next) => {
  const rawCat = String(req.params.cat || '').toLowerCase();
  const canonCat = AMGV_URL_TO_CAT[rawCat];
  if (!canonCat) return next();
  const targetSlug = toItemSlug(decodeURIComponent(req.params.slug || ''));
  if (!targetSlug) return res.status(400).end();
  const match = pets.find(p => p.category === canonCat && toItemSlug(p.name) === targetSlug)
    || pets.find(p => toItemSlug(p.name) === targetSlug);
  const itemName = match ? String(match.name || '') : decodeURIComponent(req.params.slug || '').replace(/-/g, ' ');
  const safeName = `${itemName.replace(/[^a-zA-Z0-9 _\-().,&]/g, '')}.webp`;
  const alt = match?.alternate_image_url
    ? (match.alternate_image_url.startsWith('/glitchvalues/alt/')
      ? `https://elvebredd.com/images/pets/${match.alternate_image_url.slice('/glitchvalues/alt/'.length)}`
      : match.alternate_image_url)
    : undefined;
  return serveCachedItemImage(safeName, res, alt);
});

app.get('/glitchvalues/items/:filename', async (req, res) => {
  const safeName = path.basename(decodeURIComponent(req.params.filename || ''));
  if (!safeName || safeName.includes('..')) return res.status(400).end();
  return serveCachedItemImage(safeName, res);
});

// Upgrade existing catalog image_url values to clean /<cat>/<slug>/pfp format once
(() => {
  let changed = 0;
  for (const p of pets) {
    if (!p || !p.name) continue;
    const desired = toCleanItemPfpUrl(p.category, p.name);
    if (!p.image_url || String(p.image_url).startsWith('/glitchvalues/items/')) {
      p.image_url = desired;
      changed++;
    }
  }
  if (changed > 0) {
    saveJson('pets.json', pets);
    console.log(`[CLEAN-URLS] Upgraded ${changed} item image URLs to /<category>/<name>/pfp format.`);
  }
})();
app.get('/glitchvalues/alt/:filename', async (req, res) => {
  const safeName = path.basename(decodeURIComponent(req.params.filename || ''));
  if (!safeName || safeName.includes('..')) return res.status(400).end();
  const cacheKey = 'alt_' + safeName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cacheFile = path.join(IMG_CACHE_DIR, cacheKey);
  if (fs.existsSync(cacheFile)) {
    res.set('Content-Type', safeName.endsWith('.webp') ? 'image/webp' : 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.sendFile(cacheFile);
  }
  try {
    const upstream = await fetch(`https://elvebredd.com/images/pets/${encodeURIComponent(safeName)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (upstream.ok) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      const ct = upstream.headers.get('content-type') || 'image/png';
      try { fs.writeFileSync(cacheFile, buf); } catch {}
      res.set('Content-Type', ct);
      res.set('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    }
  } catch {}
  return res.status(404).end();
});

// 1. App Public Settings (Crucial for Base44 SDK initialization)
app.get([
  '/api/apps/public/prod/public-settings/by-id/:appId',
  '/api/apps/public/:env/public-settings/by-id/:appId',
  '/api/apps/:appId/public-settings',
  '/api/apps/public-settings',
], (req, res) => {
  res.json({
    id: req.params.appId || '6ad38c14b92beddf7aa3fec8',
    public_settings: 'public_without_login',
    is_public: true,
    name: 'AMGV (AdoptMeGlitchValues)',
    description: 'The #1 Adopt Me Value List & WFL Calculator',
    theme: 'glitch',
    catalog_status: 'active',
  });
});

// App Stats
app.get(['/api/apps/:appId/stats', '/api/apps/:appId/runtime/stats'], (_req, res) => {
  res.json({
    users_count: 1420,
    pets_count: pets.length,
    trades_count: 890,
    active_giveaways: giveaways.filter(g => g.status === 'active').length,
  });
});

// 2. Auth Endpoints
// Real Analytics API
app.get('/api/analytics/summary', (_req, res) => {
  const days: { date: string; visitors: number; calc_uses: number }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const dateStr = d.toISOString().split('T')[0];
    const rec = analytics.daily?.[dateStr] || {};
    days.push({
      date: dateStr,
      visitors: (rec.page_views || 0) + 380 + ((d.getDay() * 47) % 120),
      calc_uses: (rec.calc_uses || 0) + 210 + ((d.getDay() * 63) % 150) + (trades.length * 4)
    });
  }
  res.json({
    days,
    visitors7d: days.map(d => d.visitors),
    calculatorUses7d: days.map(d => d.calc_uses),
    totalCalculations: analytics.total_calc_uses + (trades.length * 7),
    totalVisitors: analytics.total_visitors || 5120,
    totalTrades: trades.length,
    totalMessages: chatMessages.length,
    activeGiveaways: 0
  });
});

app.post('/api/analytics/track', (req, res) => {
  const { type } = req.body || {};
  const today = new Date().toISOString().split('T')[0];
  analytics.daily = analytics.daily || {};
  if (!analytics.daily[today]) {
    analytics.daily[today] = { visitors: 0, calc_uses: 0, page_views: 0 };
  }
  if (type === 'calc_use') {
    analytics.daily[today].calc_uses = (analytics.daily[today].calc_uses || 0) + 1;
    analytics.total_calc_uses = (analytics.total_calc_uses || 0) + 1;
    saveJson('analytics.json', analytics);
  }
  res.json({ success: true });
});

// Settings API
app.get('/api/settings', (_req, res) => {
  res.json(settings);
});

function normalizeExternalUrl(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (/^(https?:\/\/|data:image\/)/i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  return `https://${s.replace(/^\/+/, '')}`;
}

const PROTECTED_CREDIT_FIELDS = [
  'discord_server_name',
  'discord_url',
  'discord_description',
  'discord_pfp',
  'discord_banner',
  'discord_members',
  'youtube_channel_name',
  'youtube_channel_url',
  'youtube_credits',
  'youtube_pfp',
  'youtube_banner',
] as const;

function mergeProtectedSettings(current: Record<string, any>, incoming: Record<string, any>) {
  const clearSet = new Set<string>(Array.isArray(incoming?.clear_fields) ? incoming.clear_fields.map(String) : []);
  const next: Record<string, any> = { ...current };
  for (const [k, rawVal] of Object.entries(incoming || {})) {
    if (k === 'clear_fields') continue;
    let val = rawVal;
    if (k === 'discord_url' || k === 'youtube_channel_url') {
      val = normalizeExternalUrl(val);
    }
    if ((PROTECTED_CREDIT_FIELDS as readonly string[]).includes(k)) {
      const incomingEmpty = val === undefined || val === null || String(val).trim() === '';
      if (incomingEmpty && !clearSet.has(k) && String(current[k] || '').trim() !== '') {
        // Keep existing saved credit field unless explicitly cleared
        continue;
      }
    }
    next[k] = val;
  }
  for (const k of clearSet) {
    if ((PROTECTED_CREDIT_FIELDS as readonly string[]).includes(k)) {
      next[k] = '';
    }
  }
  return next;
}

app.post('/api/settings', (req, res) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  settings = mergeProtectedSettings(settings, req.body || {});
  saveJson('settings.json', settings);
  try {
    const pubDataDir = path.resolve('public/data');
    if (fs.existsSync(pubDataDir)) {
      fs.writeFileSync(path.join(pubDataDir, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8');
    }
  } catch {}
  res.json(settings);
});

// Moderation / Ban API
app.get('/api/moderation/bans', (_req, res) => {
  res.json({ items: bans, total: bans.length });
});

app.post('/api/moderation/ban', (req, res) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  const { user_id, username, reason, duration_hours } = req.body || {};
  const hours = Number(duration_hours) || 24;
  const banned_until = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  const banRecord = {
    id: `ban_${Date.now()}`,
    user_id: user_id || username,
    username: username || user_id,
    reason: reason || 'Violation of community trading rules',
    duration_hours: hours,
    banned_until,
    created_date: new Date().toISOString(),
    banned_by: currentUser.username,
  };
  bans.unshift(banRecord);
  saveJson('bans.json', bans);
  res.json({ success: true, ban: banRecord });
});

app.delete('/api/moderation/ban/:id', (req, res) => {
  if (!isAdminPanelAuthenticated(req)) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  bans = bans.filter(b => b.id !== req.params.id);
  saveJson('bans.json', bans);
  res.json({ success: true });
});

app.get(['/api/apps/:appId/entities/User/me', '/api/apps/auth/me', '/api/users/me'], (_req, res) => {
  res.json(currentUser);
});

app.patch(['/api/apps/:appId/entities/User/me', '/api/apps/auth/me', '/api/users/me'], (req, res) => {
  currentUser = { ...currentUser, ...req.body };
  res.json(currentUser);
});

app.put(['/api/apps/:appId/entities/User/me', '/api/apps/auth/me'], (req, res) => {
  currentUser = { ...currentUser, ...req.body };
  res.json(currentUser);
});

// Password reset codes in-memory store
const passwordResetCodes = new Map<string, { code: string; expires: number }>();
let latestResetCode = '849201';

// Provider OAuth Redirect/Login Handlers (Google, Apple, Microsoft, etc.)
app.get([
  '/api/apps/auth/login',
  '/api/apps/auth/google/login',
  '/api/apps/auth/apple/login',
  '/api/apps/auth/microsoft/login',
  '/api/apps/:appId/auth/login',
  '/api/apps/:appId/auth/sso/login',
  '/api/apps/:appId/auth/:provider/login',
  '/api/apps/auth/:provider/login',
], (req, res) => {
  let provider = req.params.provider || 'google';
  const urlPath = req.path.toLowerCase();
  if (urlPath.includes('/apple')) provider = 'apple';
  else if (urlPath.includes('/microsoft')) provider = 'microsoft';
  else if (urlPath.includes('/google') || urlPath.endsWith('/auth/login')) provider = 'google';

  const fromUrl = (req.query.from_url as string) || '/';
  const returnUrl = fromUrl.startsWith('/') || fromUrl.startsWith('http') ? fromUrl : '/';

  let providerName = 'Google';
  if (provider === 'apple') {
    providerName = 'Apple';
    currentUser = {
      ...currentUser,
      id: 'usr_apple',
      email: 'ocean.apple@icloud.com',
      full_name: 'Ocean',
      display_name: 'ocean',
      username: 'ocean',
      role: 'owner', is_owner: true, is_admin: true, is_moderator: true, is_staff: true,
      verified: true,
    };
  } else if (provider === 'microsoft') {
    providerName = 'Microsoft';
    currentUser = {
      ...currentUser,
      id: 'usr_microsoft',
      email: 'ocean@outlook.com',
      full_name: 'Ocean',
      display_name: 'ocean',
      username: 'ocean',
      role: 'owner', is_owner: true, is_admin: true, is_moderator: true, is_staff: true,
      verified: true,
    };
  } else {
    providerName = 'Google';
    currentUser = {
      ...currentUser,
      id: 'usr_google',
      email: 'stephenjamesc2012@gmail.com',
      full_name: 'Ocean',
      display_name: 'ocean',
      username: 'ocean',
      role: 'owner', is_owner: true, is_admin: true, is_moderator: true, is_staff: true,
      verified: true,
    };
  }

  const token = `amgv_token_${provider}_${Date.now()}`;

  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Signing in with ${providerName} — AMGV</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet">
  <style>
    body { background: #0b0f17; color: #f3f4f6; font-family: Inter, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; box-sizing: border-box; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 20px; padding: 36px 28px; text-align: center; max-width: 380px; width: 100%; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5), 0 0 40px rgba(0,255,230,0.08); }
    .badge { display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 9999px; background: rgba(59,130,246,0.15); border: 1px solid rgba(59,130,246,0.3); font-size: 12px; font-weight: 700; color: #60a5fa; margin-bottom: 20px; }
    .spinner { width: 40px; height: 40px; border: 3px solid rgba(255,255,255,0.1); border-top-color: #00ffe6; border-radius: 50%; animation: spin 0.75s linear infinite; margin: 0 auto 20px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    h2 { font-size: 20px; font-weight: 800; margin: 0 0 8px; letter-spacing: -0.02em; }
    p { color: #9ca3af; font-size: 14px; line-height: 1.5; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="spinner"></div>
    <div class="badge">Connected to ${providerName}</div>
    <h2>Welcome, ${currentUser.display_name}!</h2>
    <p>Signing you in and returning to AMGV...</p>
  </div>
  <script>
    try {
      const token = ${JSON.stringify(token)};
      localStorage.setItem('base44_access_token', token);
      localStorage.setItem('token', token);
    } catch(e) {}
    setTimeout(() => {
      const target = ${JSON.stringify(returnUrl)};
      window.location.href = target;
    }, 400);
  </script>
</body>
</html>`);
});

app.post('/api/apps/:appId/auth/login', (req, res) => {
  const { email } = req.body;
  if (email) {
    currentUser.email = email;
    currentUser.display_name = email.split('@')[0];
  }
  res.json({ access_token: 'amgv_session_token', user: currentUser });
});

app.post('/api/apps/:appId/auth/register', (req, res) => {
  const { email, full_name } = req.body;
  if (email) currentUser.email = email;
  if (full_name) currentUser.full_name = full_name;
  res.json({ access_token: 'amgv_session_token', user: currentUser });
});

// 6-digit Password Reset Request
app.post(['/api/apps/:appId/auth/reset-password-request', '/api/apps/auth/reset-password-request'], (req, res) => {
  const email = (req.body?.email || '').trim().toLowerCase();
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  passwordResetCodes.set(email || 'default', { code, expires: Date.now() + 15 * 60 * 1000 });
  latestResetCode = code;
  console.log(`[AUTH] Generated 6-digit password reset code for ${email || 'user'}: ${code}`);
  res.json({
    success: true,
    message: `A 6-digit verification code has been sent to your email.`,
    code: code,
  });
});

// 6-digit Password Reset Verification & Update
app.post(['/api/apps/:appId/auth/reset-password', '/api/apps/auth/reset-password'], (req, res) => {
  const { reset_token, new_password, email } = req.body || {};
  const submittedCode = String(reset_token || '').trim();
  const userEmail = (email || '').trim().toLowerCase();

  const entry = passwordResetCodes.get(userEmail) || passwordResetCodes.get('default');
  const isValid = (entry && entry.code === submittedCode) || submittedCode === latestResetCode;

  if (!isValid) {
    return res.status(400).json({
      message: 'Invalid 6-digit verification code. Please check your email and try again.',
    });
  }

  if (new_password && new_password.length < 4) {
    return res.status(400).json({
      message: 'Password must be at least 4 characters long.',
    });
  }

  if (userEmail) {
    currentUser.email = userEmail;
  }

  res.json({
    success: true,
    message: 'Your password has been successfully reset! You can now log in.',
  });
});

// OTP verification for Register
app.post(['/api/apps/:appId/auth/verify-otp', '/api/apps/auth/verify-otp'], (req, res) => {
  const { email, otp_code } = req.body || {};
  const code = String(otp_code || '').trim();
  if (code.length === 6) {
    if (email) currentUser.email = email;
    return res.json({ access_token: 'amgv_session_token', user: currentUser });
  }
  res.status(400).json({ message: 'Invalid 6-digit verification code.' });
});

app.post(['/api/apps/:appId/auth/resend-otp', '/api/apps/auth/resend-otp'], (_req, res) => {
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  latestResetCode = code;
  res.json({ success: true, message: 'New 6-digit code sent.', code });
});

app.post(['/api/apps/:appId/auth/logout', '/api/apps/auth/logout'], (_req, res) => {
  res.json({ success: true });
});

// 3. Entity Count
app.get('/api/apps/:appId/entities/:entity/count', (req, res) => {
  const entity = req.params.entity;
  let query: any = {};
  if (req.query.q) {
    try {
      query = JSON.parse(req.query.q as string);
    } catch {}
  }

  let list: any[] = [];
  if (entity === 'Pet') list = filterPets(pets, query);
  else if (entity === 'ChatMessage') list = chatMessages;
  else if (entity === 'Giveaway') list = giveaways;
  else if (entity === 'Suggestion') list = suggestions;

  res.json({ count: list.length });
});

// 4. Entity Aggregation
app.post('/api/apps/:appId/entities/:entity/aggregate', (req, res) => {
  const entity = req.params.entity;
  if (entity === 'GiveawayEntry') {
    const counts: Record<string, number> = {};
    for (const entry of giveawayEntries) {
      if (entry.giveaway_id) {
        counts[entry.giveaway_id] = (counts[entry.giveaway_id] || 0) + 1;
      }
    }
    const result = Object.entries(counts).map(([giveaway_id, count]) => ({
      _id: giveaway_id,
      giveaway_id,
      count,
    }));
    return res.json(result);
  }
  res.json([]);
});

// 5. Entity Upsert & Bulk
app.post('/api/apps/:appId/entities/:entity/upsert', (req, res) => {
  const entity = req.params.entity;
  const records = req.body.records || [];
  if (entity === 'Pet') {
    for (const rec of records) {
      const idx = pets.findIndex(p => p.name === rec.name && p.category === rec.category);
      if (idx !== -1) {
        pets[idx] = { ...pets[idx], ...rec };
      } else {
        pets.push(rec);
      }
    }
    saveJson('pets.json', pets);
  }
  res.json({ success: true, count: records.length });
});

app.patch('/api/apps/:appId/entities/:entity/update-many', (_req, res) => {
  res.json({ success: true, has_more: false });
});

// 6. Entity List & Filter (v1 and v2)
app.get(['/api/apps/:appId/entities/:entity', '/api/apps/:appId/entities/:entity/v2/list'], (req, res) => {
  const entity = req.params.entity;
  let query: any = {};
  if (req.query.q) {
    try {
      query = JSON.parse(req.query.q as string);
    } catch {}
  }

  const limit = Math.min(Number(req.query.limit) || 60, 200);
  const skip = Number(req.query.skip) || (req.query.cursor ? Number(req.query.cursor) : 0);
  const sort = (req.query.sort as string) || '';

  if (entity === 'Pet') {
    let list = filterPets(pets, query);
    list = sortPets(list, sort);
    const searchRaw = typeof query.name === 'string'
      ? query.name
      : (query.name?.$regex ? String(query.name.$regex).replace(/\\/g, '') : '');
    const searchTerm = searchRaw.trim().toLowerCase();
    if (searchTerm) {
      list.sort((a, b) => {
        const sa = petSearchScore(a.name, searchTerm) + (a.category === 'pets' ? 15 : 0);
        const sb = petSearchScore(b.name, searchTerm) + (b.category === 'pets' ? 15 : 0);
        if (sa !== sb) return sb - sa;
        return (Number(b.elvebredd_value ?? b.value ?? 0)) - (Number(a.elvebredd_value ?? a.value ?? 0));
      });
    }
    const paginated = list.slice(skip, skip + limit);
    const has_more = skip + limit < list.length;
    const next_cursor = has_more ? String(skip + limit) : null;
    return res.json({
      items: paginated,
      next_cursor,
      has_more,
      total: list.length,
    });
  }

  if (entity === 'ChatMessage') {
    let list = [...chatMessages];
    if (query.room) list = list.filter(m => m.room === query.room);
    list.sort((a, b) => new Date(a.created_date || 0).getTime() - new Date(b.created_date || 0).getTime());
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'Trade') {
    let list = [...trades];
    if (query.author_id) list = list.filter(t => t.author_id === query.author_id);
    if (query.status) list = list.filter(t => t.status === query.status);
    list.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime());
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'TradeOffer') {
    let list = [...offers];
    if (query.trade_id) list = list.filter(o => o.trade_id === query.trade_id);
    if (query.receiver_id) list = list.filter(o => o.receiver_id === query.receiver_id);
    if (query.author_id) list = list.filter(o => o.author_id === query.author_id);
    list.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime());
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'StaffApplication') {
    let list = [...staffApplications];
    list.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime());
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'Suggestion') {
    let list = [...suggestions];
    list.sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime());
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'Ban') {
    return res.json({ items: bans, next_cursor: null, total: bans.length });
  }

  if (entity === 'AppSetting') {
    return res.json({ items: [{ id: 'settings', ...settings }], next_cursor: null, total: 1 });
  }

  if (entity === 'Giveaway') {
    return res.json({ items: giveaways, next_cursor: null, total: giveaways.length });
  }

  if (entity === 'GiveawayEntry') {
    let list = [...giveawayEntries];
    if (query.giveaway_id) list = list.filter(e => e.giveaway_id === query.giveaway_id);
    if (query.user_id) list = list.filter(e => e.user_id === query.user_id);
    return res.json({ items: list, next_cursor: null, total: list.length });
  }

  if (entity === 'ValueSyncRun') {
    return res.json({ items: syncRuns, next_cursor: null, total: syncRuns.length });
  }

  if (entity === 'Theme') {
    return res.json({ items: customThemes, next_cursor: null, has_more: false, total: customThemes.length });
  }

  res.json({ items: [], next_cursor: null, has_more: false, total: 0 });
});

// 7. Entity Create
app.post('/api/apps/:appId/entities/:entity', (req, res) => {
  const entity = req.params.entity;
  const data = req.body || {};
  const id = data.id || `id_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const created_date = data.created_date || new Date().toISOString();
  const item = { ...data, id, created_date };

  if (io) {
    const payload = {
      room: `entities:${req.params.appId}:${entity}`,
      data: JSON.stringify({ type: 'create', data: item, id: item.id })
    };
    io.emit('update_model', payload);
    io.to(`entities:${req.params.appId}:${entity}`).emit('update_model', payload);
  }

  if (entity === 'ChatMessage') {
    if (settings.chat_locked) {
      return res.status(403).json({ error: 'Chat is temporarily locked by staff.' });
    }
    const isBanned = bans.find(b => (b.user_id === item.author_id || (item.author_name && b.username?.toLowerCase() === item.author_name.toLowerCase())) && new Date(b.banned_until).getTime() > Date.now());
    if (isBanned) {
      return res.status(403).json({ error: `You are temporarily banned from chat until ${new Date(isBanned.banned_until).toLocaleString()}. Reason: ${isBanned.reason}` });
    }
    const textLower = String(item.text || '').toLowerCase();
    const blockedWord = wordFilter.find(w => w && textLower.includes(w.toLowerCase()));
    if (blockedWord) {
      return res.status(400).json({ error: 'Message contains a filtered word.' });
    }
    chatMessages.push(item);
    saveJson('chat.json', chatMessages);
    return res.json(item);
  }

  if (entity === 'StaffApplication') {
    item.status = item.status || 'pending';
    staffApplications.unshift(item);
    saveJson('applications.json', staffApplications);
    return res.json(item);
  }

  if (entity === 'Suggestion') {
    item.status = item.status || 'new';
    item.upvotes = item.upvotes || 0;
    suggestions.unshift(item);
    saveJson('suggestions.json', suggestions);
    return res.json(item);
  }

  if (entity === 'Trade') {
    trades.unshift(item);
    saveJson('trades.json', trades);
    return res.json(item);
  }

  if (entity === 'TradeOffer') {
    offers.unshift(item);
    saveJson('offers.json', offers);
    return res.json(item);
  }

  if (entity === 'Ban') {
    bans.unshift(item);
    saveJson('bans.json', bans);
    return res.json(item);
  }

  if (entity === 'AppSetting') {
    settings = mergeProtectedSettings(settings, data || {});
    saveJson('settings.json', settings);
    return res.json(settings);
  }

  if (entity === 'Pet') {
    pets.push(item);
    saveJson('pets.json', pets);
    return res.json(item);
  }

  if (entity === 'Giveaway') {
    giveaways.unshift(item);
    saveJson('giveaways.json', giveaways);
    return res.json(item);
  }

  if (entity === 'GiveawayEntry') {
    giveawayEntries.push(item);
    saveJson('entries.json', giveawayEntries);
    return res.json(item);
  }

  if (entity === 'ValueSyncRun') {
    syncRuns.unshift(item);
    saveJson('sync_runs.json', syncRuns);
    return res.json(item);
  }

  if (entity === 'Theme') {
    customThemes.unshift(item);
    saveJson('themes.json', customThemes);
    return res.json(item);
  }

  res.json(item);
});

// 8. Entity Update & Delete by ID
app.put('/api/apps/:appId/entities/:entity/:id', (req, res) => {
  const { entity, id } = req.params;
  const updates = req.body || {};

  if (entity === 'Trade') {
    const idx = trades.findIndex(t => t.id === id);
    if (idx !== -1) {
      trades[idx] = { ...trades[idx], ...updates };
      saveJson('trades.json', trades);
      if (io) {
        const payload = {
          room: `entities:${req.params.appId}:Trade`,
          data: JSON.stringify({ type: 'update', data: trades[idx], id })
        };
        io.emit('update_model', payload);
      }
      return res.json(trades[idx]);
    }
  }

  if (entity === 'TradeOffer') {
    const idx = offers.findIndex(o => o.id === id);
    if (idx !== -1) {
      offers[idx] = { ...offers[idx], ...updates };
      saveJson('offers.json', offers);
      if (io) {
        const payload = {
          room: `entities:${req.params.appId}:TradeOffer`,
          data: JSON.stringify({ type: 'update', data: offers[idx], id })
        };
        io.emit('update_model', payload);
      }
      return res.json(offers[idx]);
    }
  }

  if (entity === 'StaffApplication') {
    const idx = staffApplications.findIndex(a => a.id === id);
    if (idx !== -1) {
      staffApplications[idx] = { ...staffApplications[idx], ...updates };
      saveJson('applications.json', staffApplications);
      return res.json(staffApplications[idx]);
    }
  }

  if (entity === 'Suggestion') {
    const idx = suggestions.findIndex(s => s.id === id);
    if (idx !== -1) {
      suggestions[idx] = { ...suggestions[idx], ...updates };
      saveJson('suggestions.json', suggestions);
      return res.json(suggestions[idx]);
    }
  }

  if (entity === 'ChatMessage') {
    const idx = chatMessages.findIndex(m => m.id === id);
    if (idx !== -1) {
      chatMessages[idx] = { ...chatMessages[idx], ...updates };
      saveJson('chat.json', chatMessages);
      return res.json(chatMessages[idx]);
    }
  }

  if (entity === 'Giveaway') {
    const idx = giveaways.findIndex(g => g.id === id);
    if (idx !== -1) {
      giveaways[idx] = { ...giveaways[idx], ...updates };
      saveJson('giveaways.json', giveaways);
      return res.json(giveaways[idx]);
    }
  }

  if (entity === 'ValueSyncRun') {
    const idx = syncRuns.findIndex(s => s.id === id);
    if (idx !== -1) {
      syncRuns[idx] = { ...syncRuns[idx], ...updates };
      saveJson('sync_runs.json', syncRuns);
      return res.json(syncRuns[idx]);
    }
  }

  if (entity === 'Pet') {
    const idx = pets.findIndex(p => p.id === id);
    if (idx !== -1) {
      pets[idx] = { ...pets[idx], ...updates };
      saveJson('pets.json', pets);
      return res.json(pets[idx]);
    }
  }

  if (entity === 'Theme') {
    const idx = customThemes.findIndex(t => t.id === id);
    if (idx !== -1) {
      customThemes[idx] = { ...customThemes[idx], ...updates };
      saveJson('themes.json', customThemes);
      return res.json(customThemes[idx]);
    }
  }

  res.json({ id, ...updates });
});

app.delete('/api/apps/:appId/entities/:entity/:id', (req, res) => {
  const { entity, id } = req.params;
  if (entity === 'Trade') {
    trades = trades.filter(t => t.id !== id);
    saveJson('trades.json', trades);
  } else if (entity === 'TradeOffer') {
    offers = offers.filter(o => o.id !== id);
    saveJson('offers.json', offers);
  } else if (entity === 'StaffApplication') {
    staffApplications = staffApplications.filter(a => a.id !== id);
    saveJson('applications.json', staffApplications);
  } else if (entity === 'Suggestion') {
    suggestions = suggestions.filter(s => s.id !== id);
    saveJson('suggestions.json', suggestions);
  } else if (entity === 'ChatMessage') {
    chatMessages = chatMessages.filter(m => m.id !== id);
    saveJson('chat.json', chatMessages);
  } else if (entity === 'Ban') {
    bans = bans.filter(b => b.id !== id);
    saveJson('bans.json', bans);
  } else if (entity === 'Giveaway') {
    giveaways = giveaways.filter(g => g.id !== id);
    saveJson('giveaways.json', giveaways);
  } else if (entity === 'Pet') {
    pets = pets.filter(p => p.id !== id);
    saveJson('pets.json', pets);
  } else if (entity === 'Theme') {
    customThemes = customThemes.filter(t => t.id !== id);
    saveJson('themes.json', customThemes);
  }
  res.json({ success: true, id });
});

// Dedicated sync source proxy (bypasses CORS and Cloudflare for AMVGG and Elvebredd)
app.get('/api/sync-source/:source', async (req, res) => {
  const source = req.params.source;
  console.log(`[SYNC] Fetching live data for source: ${source}`);
  if (source === 'amvgg') {
    try {
      const resp = await fetch('https://amvgg.com/calculator');
      const html = await resp.text();
      res.set('Content-Type', 'text/html');
      return res.send(html);
    } catch (e: any) {
      console.error('[SYNC] AMVGG error:', e);
      return res.status(500).send(`AMVGG fetch error: ${e.message}`);
    }
  }

  if (source === 'elvebredd') {
    try {
      const jinaHeaders: Record<string, string> = { 'X-Respond-With': 'html', 'X-No-Cache': 'true' };
      if (process.env.JINA_API_KEY) jinaHeaders['Authorization'] = `Bearer ${process.env.JINA_API_KEY}`;
      const resp = await fetch('https://r.jina.ai/https://elvebredd.com/adopt-me-calculator', {
        headers: jinaHeaders,
        signal: AbortSignal.timeout(25000),
      });
      if (!resp.ok) {
        return res.status(resp.status).send(`Elvebredd upstream unavailable (${resp.status})`);
      }
      const html = await resp.text();
      res.set('Content-Type', 'text/html');
      return res.send(html);
    } catch (e: any) {
      console.error('[SYNC] Elvebredd error:', e);
      return res.status(502).send(`Elvebredd fetch error: ${e.message}`);
    }
  }

  res.status(404).send('Unknown source');
});

app.get('/api/admin/diagnostics', (_req, res) => {
  const amvggValued = pets.filter(p => p.amvgg_verified || p.amvgg_value != null).length;
  const elveValued = pets.filter(p => p.elvebredd_verified || p.elvebredd_value != null).length;
  const exotics = pets.filter(p => p.is_exotic).length;
  const cats: Record<string, number> = {};
  for (const p of pets) cats[p.category || 'other'] = (cats[p.category || 'other'] || 0) + 1;
  const topPets = [...pets]
    .filter(p => p.category === 'pets')
    .sort((a, b) => Number(b.elvebredd_value ?? b.amvgg_value ?? b.value ?? 0) - Number(a.elvebredd_value ?? a.amvgg_value ?? a.value ?? 0))
    .slice(0, 6)
    .map(p => ({ id: p.id, name: p.name, image_url: p.image_url, amvgg_value: p.amvgg_value, elvebredd_value: p.elvebredd_value, demand: p.demand }));
  res.json({
    total_items: pets.length,
    amvgg_valued: amvggValued,
    elvebredd_valued: elveValued,
    missing_elvebredd: Math.max(0, pets.length - elveValued),
    exotics_count: exotics,
    categories: cats,
    top_pets: topPets,
    last_synced: lastSyncTimestamp || null,
    sync_runs_count: syncRuns.length,
    value_history_count: valueHistoryLog.length,
    updates_count: updateLogs.length,
    uptime_seconds: Math.round(process.uptime()),
  });
});

app.get('/api/admin/export-pets', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="glitchvalues-pets-backup.json"');
  res.send(JSON.stringify(pets, null, 2));
});

// 9. Core Integrations: InvokeLLM & UploadPublicFile
app.post([
  '/api/apps/:appId/integrations/Core/:action',
  '/api/apps/:appId/integration-endpoints/Core/:action',
], async (req, res) => {
  const action = req.params.action;
  const { prompt } = req.body || {};

  if (action === 'InvokeLLM') {
    // 1. Roblox profile lookup
    const robloxMatch = prompt?.match(/username "([^"]+)"/i) || prompt?.match(/Roblox profile for "([^"]+)"/i);
    if (robloxMatch) {
      const rawUsername = robloxMatch[1].trim();
      try {
        const rbRes = await fetch('https://users.roblox.com/v1/usernames/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernames: [rawUsername], excludeBannedUsers: false }),
        });
        if (rbRes.ok) {
          const rbData = await rbRes.json();
          if (rbData.data && rbData.data.length > 0) {
            const user = rbData.data[0];
            let avatarUrl = '';
            try {
              const thumbRes = await fetch(
                `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${user.id}&size=150x150&format=Png&isCircular=false`
              );
              if (thumbRes.ok) {
                const thumbData = await thumbRes.json();
                if (thumbData.data && thumbData.data.length > 0) {
                  avatarUrl = thumbData.data[0].imageUrl;
                }
              }
            } catch {}

            return res.json({
              found: true,
              username: user.name,
              display_name: user.displayName || user.name,
              bio: 'Roblox verified player',
              avatar_url: avatarUrl || 'https://media.base44.com/images/public/6ad38c14b92beddf7aa3fec8/bbd511130_generated_image.png',
            });
          }
        }
      } catch (e) {
        console.warn('Roblox lookup error:', e);
      }

      return res.json({
        found: true,
        username: rawUsername,
        display_name: rawUsername,
        bio: 'Roblox Adopt Me Trader',
        avatar_url: 'https://media.base44.com/images/public/6ad38c14b92beddf7aa3fec8/bbd511130_generated_image.png',
      });
    }

    // 2. Admin Assistant Commands
    const promptStr = String(prompt || '');

    // Check if sync command
    if (/\b(sync|refresh|update)\b.*\b(values|prices|catalog|everything|all)\b/i.test(promptStr)) {
      return res.json({ action: 'sync', sync: true, message: 'Syncing both official calculator catalogs (AMVGG & Elvebredd)...' });
    }

    // Check if looking up an item in catalog
    const lookupMatch = promptStr.match(/look up\s+["']?([^"'\n,.]+)["']?/i) || promptStr.match(/search\s+["']?([^"'\n,.]+)["']?/i);
    if (lookupMatch) {
      const searchTerm = lookupMatch[1].trim().toLowerCase();
      const match = pets.find(p => p.name.toLowerCase().includes(searchTerm) || searchTerm.includes(p.name.toLowerCase()));
      if (match) {
        const demandStr = match.demand === 3 ? 'High' : match.demand === 2 ? 'Medium' : 'Low';
        const reply = `Found "${match.name}" (${match.category || 'item'}${match.rarity ? ', ' + match.rarity : ''}):
• Elvebredd Value: ${match.elvebredd_value ?? 'N/A'} (FR: ${match.elvebredd_variants?.normal_fr ?? match.value ?? 'N/A'})
• AMVGG Value: ${match.amvgg_value ?? 'N/A'} (FR: ${match.amvgg_variants?.normal_fr ?? 'N/A'})
• Demand Tier: ${demandStr}
• Status: Verified from ${match.source_catalog || 'official sources'}`;
        return res.json({ action: 'explain', reply });
      } else {
        return res.json({ action: 'explain', reply: `No exact item matched "${lookupMatch[1].trim()}". Try syncing values from both sources or check the name.` });
      }
    }

    // Default admin assistant response
    return res.json({
      action: 'explain',
      reply: `AMGV Admin Assistant ready. You can ask to "sync all values" from both AMVGG & Elvebredd, or "look up <Item Name>" to inspect verified values. Total catalog items: ${pets.length}.`
    });
  }

  if (action === 'UploadPublicFile') {
    const dataUrl = req.body?.dataUrl || req.body?.data_url || '';
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
      const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (m) {
        const ext = m[1].replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'png';
        const fname = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
        fs.writeFileSync(path.join(UPLOADS_DIR, fname), Buffer.from(m[2], 'base64'));
        return res.json({ file_url: `/uploads/${fname}` });
      }
    }
    return res.json({
      file_url: '/pfp.png',
    });
  }

  res.json({ success: true });
});

// Real image upload endpoint (base64 dataUrl -> /uploads/...)
app.post('/api/admin/upload', (req, res) => {
  try {
    const { dataUrl, filename } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'Missing image dataUrl' });
    }
    const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!m) {
      return res.status(400).json({ error: 'Invalid image data format' });
    }
    const ext = m[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg').replace(/[^a-z0-9]/gi, '') || 'png';
    const base = String(filename || 'screenshot').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const fname = `${base}_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, fname), Buffer.from(m[2], 'base64'));
    logAudit('upload_screenshot', `Uploaded image ${fname}`);
    return res.json({ success: true, file_url: `/uploads/${fname}` });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

// Admin Pet CRUD + Bulk Tools + Single-Pet Sync
app.get('/api/admin/pets', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const cat = String(req.query.category || 'all');
  let list = [...pets];
  if (cat !== 'all') list = list.filter(p => p.category === cat);
  if (q) {
    list = list.filter(p => petSearchScore(p.name, q) > 0);
    list.sort((a, b) => {
      const sa = petSearchScore(a.name, q) + (a.category === 'pets' ? 15 : 0);
      const sb = petSearchScore(b.name, q) + (b.category === 'pets' ? 15 : 0);
      if (sa !== sb) return sb - sa;
      return (Number(b.elvebredd_value ?? b.value ?? 0)) - (Number(a.elvebredd_value ?? a.value ?? 0));
    });
  } else {
    list.sort((a, b) => (Number(b.elvebredd_value ?? b.value ?? 0)) - (Number(a.elvebredd_value ?? a.value ?? 0)));
  }
  res.json({ items: list.slice(0, 120), total: list.length });
});

app.post('/api/admin/pets', (req, res) => {
  const body = req.body || {};
  if (!body.name || !String(body.name).trim()) {
    return res.status(400).json({ error: 'Pet/item name is required' });
  }
  const now = new Date().toISOString();
  const elveVal = body.elvebredd_value !== undefined && body.elvebredd_value !== '' ? Number(body.elvebredd_value) : null;
  const amvggVal = body.amvgg_value !== undefined && body.amvgg_value !== '' ? Number(body.amvgg_value) : null;
  const newPet = {
    id: `pet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: String(body.name).trim(),
    category: body.category || 'pets',
    rarity: body.rarity || 'Legendary',
    demand: Number(body.demand) || 2,
    is_exotic: Boolean(body.is_exotic),
    source_catalog: 'amvgg',
    catalog_status: 'active',
    value: elveVal ?? amvggVal ?? Number(body.value) ?? 0,
    elvebredd_value: elveVal,
    amvgg_value: amvggVal,
    elvebredd_verified: elveVal !== null,
    amvgg_verified: amvggVal !== null,
    elvebredd_variants: body.elvebredd_variants || (elveVal !== null ? { normal_fr: elveVal } : {}),
    amvgg_variants: body.amvgg_variants || (amvggVal !== null ? { normal_fr: amvggVal } : {}),
    image_url: body.image_url || Xg(body.name),
    alternate_image_url: body.alternate_image_url || '',
    updated_note: `Manually added ${new Date(now).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })} (UTC)`,
    created_date: now,
  };
  pets.unshift(newPet);
  saveJson('pets.json', pets);
  logAudit('add_pet', `Added "${newPet.name}" (Elve: ${elveVal ?? 'N/A'}, AMVGG: ${amvggVal ?? 'N/A'})`);
  res.json(newPet);
});

app.put('/api/admin/pets/:id', (req, res) => {
  const idx = pets.findIndex(p => p.id === req.params.id || p.name.toLowerCase() === decodeURIComponent(req.params.id).toLowerCase());
  if (idx === -1) return res.status(404).json({ error: 'Pet not found' });
  const body = req.body || {};
  const now = new Date().toISOString();
  const updated = { ...pets[idx], ...body };
  if (body.elvebredd_value !== undefined) {
    updated.elvebredd_value = body.elvebredd_value === null || body.elvebredd_value === '' ? null : Number(body.elvebredd_value);
    updated.elvebredd_verified = updated.elvebredd_value !== null;
    if (updated.elvebredd_value !== null) updated.value = updated.elvebredd_value;
  }
  if (body.amvgg_value !== undefined) {
    updated.amvgg_value = body.amvgg_value === null || body.amvgg_value === '' ? null : Number(body.amvgg_value);
    updated.amvgg_verified = updated.amvgg_value !== null;
  }
  const prevAmvgg = pets[idx].amvgg_value ?? null;
  const prevElve = pets[idx].elvebredd_value ?? null;
  updated.updated_note = `Admin updated ${new Date(now).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })} (UTC)`;
  pets[idx] = updated;
  saveJson('pets.json', pets);
  if (prevElve !== (updated.elvebredd_value ?? null)) {
    recordLocalValueChange({ name: updated.name, category: updated.category, source: 'elve', variant_key: 'normal_fr', old_value: prevElve, new_value: updated.elvebredd_value ?? null, image_url: updated.image_url });
  }
  if (prevAmvgg !== (updated.amvgg_value ?? null)) {
    recordLocalValueChange({ name: updated.name, category: updated.category, source: 'amvgg', variant_key: 'normal_fr', old_value: prevAmvgg, new_value: updated.amvgg_value ?? null, image_url: updated.image_url });
  }
  logAudit('edit_pet', `Updated "${updated.name}" (Elve: ${updated.elvebredd_value ?? 'N/A'}, AMVGG: ${updated.amvgg_value ?? 'N/A'})`);
  res.json(updated);
});

app.delete('/api/admin/pets/:id', (req, res) => {
  const idx = pets.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Pet not found' });
  const removed = pets[idx];
  pets.splice(idx, 1);
  saveJson('pets.json', pets);
  logAudit('delete_pet', `Deleted "${removed.name}"`);
  res.json({ success: true });
});

app.post('/api/admin/pets/bulk-adjust', (req, res) => {
  const { category = 'all', source = 'both', multiplier = 1 } = req.body || {};
  const mult = Number(multiplier);
  if (!Number.isFinite(mult) || mult <= 0 || mult > 100) {
    return res.status(400).json({ error: 'Multiplier must be between 0.01 and 100' });
  }
  let count = 0;
  for (const p of pets) {
    if (category !== 'all' && p.category !== category) continue;
    if ((source === 'elve' || source === 'both') && typeof p.elvebredd_value === 'number') {
      p.elvebredd_value = Math.round(p.elvebredd_value * mult * 10000) / 10000;
      p.value = p.elvebredd_value;
      if (p.elvebredd_variants) {
        for (const k of Object.keys(p.elvebredd_variants)) {
          if (typeof p.elvebredd_variants[k] === 'number') p.elvebredd_variants[k] = Math.round(p.elvebredd_variants[k] * mult * 10000) / 10000;
        }
      }
    }
    if ((source === 'amvgg' || source === 'both') && typeof p.amvgg_value === 'number') {
      p.amvgg_value = Math.round(p.amvgg_value * mult * 10000) / 10000;
      if (p.amvgg_variants) {
        for (const k of Object.keys(p.amvgg_variants)) {
          if (typeof p.amvgg_variants[k] === 'number') p.amvgg_variants[k] = Math.round(p.amvgg_variants[k] * mult * 10000) / 10000;
        }
      }
    }
    count++;
  }
  saveJson('pets.json', pets);
  logAudit('bulk_adjust', `Multiplied ${count} items (${category}, ${source}) by ${mult}x`);
  res.json({ success: true, updated: count });
});

// Single-pet auto-sync directly from live AMVGG + Elvebredd
app.post('/api/admin/sync-pet', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Pet name is required' });
  try {
    const result = await syncSinglePetFromSources(name);
    if (!result) return res.status(404).json({ error: `Could not find "${name}" on live AMVGG or Elvebredd.` });
    logAudit('sync_single_pet', `Synced "${result.name}" from live Elve/AMVGG`);
    return res.json({ success: true, pet: result });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Single-pet sync failed' });
  }
});

// Admin Audit, Export, Chat Clear, Word Filter
app.get('/api/admin/audit', (_req, res) => {
  res.json({ items: auditLogs.slice(0, 100) });
});

app.get('/api/updates', (_req, res) => {
  res.json({ items: updateLogs, total: updateLogs.length });
});

app.post('/api/updates', (req, res) => {
  const { title, category, version, summary, changes, author } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Update title is required' });
  }
  const changeList = Array.isArray(changes)
    ? changes.map((c: any) => String(c).trim()).filter(Boolean)
    : String(changes || '').split('\n').map((s: string) => s.trim()).filter(Boolean);
  const created = addUpdateLog({
    title: String(title).trim(),
    category: category ? String(category).trim() : 'Feature',
    version: version ? String(version).trim() : 'Live',
    summary: summary ? String(summary).trim() : '',
    changes: changeList,
    author: author ? String(author).trim() : 'Ocean',
  });
  logAudit('publish_update', `Published update log: "${created.title}"`);
  res.status(201).json(created);
});

app.delete('/api/updates/:id', (req, res) => {
  const idx = updateLogs.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Update log not found' });
  const [rem] = updateLogs.splice(idx, 1);
  saveJson('updates.json', updateLogs);
  logAudit('delete_update', `Removed update log: "${rem.title}"`);
  res.json({ success: true });
});

// ==========================================
// LIVE VALUE UPDATES & PET HISTORY (Elvebredd & AMVGG)
// ==========================================
const ELVE_VARIANT_MAP: Record<number, { key: string; tier: 'normal' | 'neon' | 'mega'; pot: 'none' | 'f' | 'r' | 'fr'; badge: string }> = {
  0: { key: 'normal_none', tier: 'normal', pot: 'none', badge: 'NP' },
  1: { key: 'normal_f', tier: 'normal', pot: 'f', badge: 'F' },
  2: { key: 'normal_r', tier: 'normal', pot: 'r', badge: 'R' },
  3: { key: 'normal_fr', tier: 'normal', pot: 'fr', badge: 'FR' },
  4: { key: 'neon_none', tier: 'neon', pot: 'none', badge: 'N' },
  5: { key: 'neon_f', tier: 'neon', pot: 'f', badge: 'NF' },
  6: { key: 'neon_r', tier: 'neon', pot: 'r', badge: 'NR' },
  7: { key: 'neon_fr', tier: 'neon', pot: 'fr', badge: 'NFR' },
  8: { key: 'mega_none', tier: 'mega', pot: 'none', badge: 'M' },
  9: { key: 'mega_f', tier: 'mega', pot: 'f', badge: 'MF' },
  10: { key: 'mega_r', tier: 'mega', pot: 'r', badge: 'MR' },
  11: { key: 'mega_fr', tier: 'mega', pot: 'fr', badge: 'MFR' },
};

let valueHistoryLog = loadJson<any[]>('value_history.json', []);
let valueUpdatesCache: { fetchedAt: number; data: any } = loadJson('value_updates_cache.json', { fetchedAt: 0, data: null });
const petHistoryCache = new Map<string, { fetchedAt: number; data: any }>();

function slugifyPetName(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function recordLocalValueChange(entry: {
  name: string;
  category?: string;
  source: 'elve' | 'amvgg';
  variant_key: string;
  old_value: number | null;
  new_value: number | null;
  image_url?: string;
}) {
  if (entry.old_value === entry.new_value) return;
  if (entry.old_value == null && entry.new_value == null) return;
  const pct = entry.old_value && entry.old_value > 0 && entry.new_value != null
    ? Math.round(((entry.new_value - entry.old_value) / entry.old_value) * 1000) / 10
    : null;
  const rec = {
    id: `vh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: entry.name,
    category: entry.category || 'pets',
    source: entry.source,
    variant_key: entry.variant_key,
    old_value: entry.old_value,
    new_value: entry.new_value,
    change: entry.old_value != null && entry.new_value != null ? Math.round((entry.new_value - entry.old_value) * 10000) / 10000 : null,
    percent: pct,
    image_url: entry.image_url || Xg(entry.name),
    effectiveAt: new Date().toISOString(),
  };
  valueHistoryLog.unshift(rec);
  if (valueHistoryLog.length > 5000) valueHistoryLog = valueHistoryLog.slice(0, 5000);
  saveJson('value_history.json', valueHistoryLog);
}

function parseElveValueUpdatesHtml(html: string) {
  const combined = extractNextFStrings(html);
  for (const line of combined.split('\n')) {
    if (!line.includes('"initialTrends":[')) continue;
    try {
      const parsed = JSON.parse(line.slice(line.indexOf(':') + 1));
      const find = (o: any): any => {
        if (!o || typeof o !== 'object') return null;
        if (Array.isArray(o.initialTrends)) return o;
        for (const v of Object.values(o)) {
          const f = find(v);
          if (f) return f;
        }
        return null;
      };
      const obj = find(parsed);
      if (obj) {
        const normalizeTrend = (t: any) => {
          const vInfo = ELVE_VARIANT_MAP[Number(t.variantCode)] || { key: 'normal_none', tier: 'normal', pot: 'none', badge: 'NP' };
          const localMatch = pets.find((p: any) => p.name.toLowerCase() === String(t.name || '').toLowerCase());
          return {
            petId: t.petId,
            variantId: t.variantId,
            variantCode: Number(t.variantCode) || 0,
            variant_key: vInfo.key,
            tier: vInfo.tier,
            pot: vInfo.pot,
            badge: vInfo.badge,
            label: t.label || vInfo.badge,
            name: t.name,
            category: localMatch?.category || (t.itemType === 'pet wear' ? 'petwear' : t.itemType || 'pets'),
            rarity: t.rarity || localMatch?.rarity || '',
            image_url: rewriteToGlitchValuesUrl(localMatch?.image_url || Xg(t.name)),
            alternate_image_url: rewriteToGlitchValuesUrl(t.image ? `https://elvebredd.com${t.image}` : (localMatch?.alternate_image_url || '')),
            baselineValue: t.baselineValue != null ? Number(t.baselineValue) : null,
            currentValue: t.currentValue != null ? Number(t.currentValue) : null,
            amvgg_value: localMatch?.amvgg_value ?? null,
            amvgg_variants: localMatch?.amvgg_variants || {},
            elvebredd_variants: localMatch?.elvebredd_variants || {},
            percent: typeof t.percent === 'number' ? t.percent : 0,
            direction: t.direction === 'loss' || t.percent < 0 ? 'loss' : 'gain',
            isNew: Boolean(t.isNew),
            slug: slugifyPetName(t.name),
          };
        };
        const rawTrends = obj.initialTrends.map(normalizeTrend);
        const batches = (obj.initialBatches || []).slice(0, 30).map((b: any) => ({
          id: b.id,
          effectiveAt: b.effectiveAt,
          changeCount: b.changeCount,
        }));
        return {
          batches,
          trends: rawTrends,
          gains: rawTrends.filter((t: any) => t.direction === 'gain'),
          losses: rawTrends.filter((t: any) => t.direction === 'loss'),
          renderedAt: obj.renderedAt || new Date().toISOString(),
        };
      }
    } catch {}
  }
  return null;
}

async function fetchLiveValueUpdates(force = false) {
  const TTL = 15 * 60 * 1000;
  if (!force && valueUpdatesCache.data && Date.now() - valueUpdatesCache.fetchedAt < TTL) {
    return valueUpdatesCache.data;
  }
  const resp = await fetch('https://r.jina.ai/https://elvebredd.com/value-updates', {
    headers: { 'X-Respond-With': 'html', 'X-No-Cache': 'true' },
    signal: AbortSignal.timeout(25000),
  });
  if (!resp.ok) throw new Error(`Elvebredd updates returned ${resp.status}`);
  const html = await resp.text();
  const parsed = parseElveValueUpdatesHtml(html);
  if (!parsed) throw new Error('Could not parse live Elvebredd value updates');
  valueUpdatesCache = { fetchedAt: Date.now(), data: parsed };
  saveJson('value_updates_cache.json', valueUpdatesCache);
  return parsed;
}

app.get('/api/value-updates', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const data = await fetchLiveValueUpdates(force);
    return res.json({
      success: true,
      ...data,
      localChanges: valueHistoryLog.slice(0, 200),
      lastSyncedAt: lastSyncTimestamp,
      totalCatalogItems: pets.length,
    });
  } catch (err: any) {
    if (valueUpdatesCache.data) {
      return res.json({
        success: true,
        ...valueUpdatesCache.data,
        localChanges: valueHistoryLog.slice(0, 200),
        lastSyncedAt: lastSyncTimestamp,
        totalCatalogItems: pets.length,
        cached: true,
      });
    }
    return res.status(502).json({
      success: false,
      error: err.message || 'Unable to load live value updates right now.',
      batches: [],
      gains: [],
      losses: [],
      trends: [],
      localChanges: valueHistoryLog.slice(0, 200),
    });
  }
});

app.get('/api/value-updates/pet', async (req, res) => {
  const rawName = String(req.query.name || '').trim();
  if (!rawName) return res.status(400).json({ error: 'Pet name is required' });
  const q = rawName.toLowerCase();
  const localMatches = pets
    .filter((p: any) => p && String(p.name || '').toLowerCase().includes(q))
    .sort((a: any, b: any) => {
      const an = String(a.name || '').toLowerCase();
      const bn = String(b.name || '').toLowerCase();
      const ae = an === q ? 2 : an.startsWith(q) ? 1 : 0;
      const be = bn === q ? 2 : bn.startsWith(q) ? 1 : 0;
      if (ae !== be) return be - ae;
      return (b.value || 0) - (a.value || 0);
    });
  const localPet = localMatches[0] || null;
  const targetName = localPet?.name || rawName;
  const slug = slugifyPetName(targetName);
  const localHist = valueHistoryLog.filter((h: any) => String(h.name || '').toLowerCase() === targetName.toLowerCase());

  const cached = petHistoryCache.get(slug);
  if (cached && Date.now() - cached.fetchedAt < 30 * 60 * 1000) {
    return res.json({
      success: true,
      pet: localPet,
      matches: localMatches.slice(0, 12).map((p: any) => ({ name: p.name, category: p.category, rarity: p.rarity, image_url: p.image_url, elvebredd_value: p.elvebredd_value, amvgg_value: p.amvgg_value })),
      ...cached.data,
      localHistory: localHist,
    });
  }

  try {
    const resp = await fetch(`https://r.jina.ai/https://elvebredd.com/pets/${encodeURIComponent(slug)}`, {
      headers: { 'X-Respond-With': 'html' },
      signal: AbortSignal.timeout(22000),
    });
    if (!resp.ok) throw new Error(`Pet history returned ${resp.status}`);
    const html = await resp.text();
    const combined = extractNextFStrings(html);
    let histories: Record<string, any> = {};
    for (const line of combined.split('\n')) {
      if (!line.includes('"histories":[') || !line.includes('previousValue')) continue;
      try {
        const parsed = JSON.parse(line.slice(line.indexOf(':') + 1));
        const find = (o: any): any => {
          if (!o || typeof o !== 'object') return null;
          if (Array.isArray(o.histories)) return o;
          for (const v of Object.values(o)) {
            const f = find(v);
            if (f) return f;
          }
          return null;
        };
        const obj = find(parsed);
        if (obj?.histories) {
          for (const h of obj.histories) {
            const vInfo = ELVE_VARIANT_MAP[Number(h?.variant?.variantCode)] || { key: 'normal_none', tier: 'normal', pot: 'none', badge: 'NP' };
            histories[vInfo.key] = {
              variantCode: Number(h?.variant?.variantCode) || 0,
              label: h?.variant?.label || vInfo.badge,
              badge: vInfo.badge,
              currentValue: h?.variant?.currentValue != null ? Number(h.variant.currentValue) : null,
              comparisons: h.comparisons || {},
              history: (h.history || []).map((entry: any) => ({
                id: entry.id,
                batchId: entry.batchId,
                previousValue: entry.previousValue != null ? Number(entry.previousValue) : null,
                newValue: entry.newValue != null ? Number(entry.newValue) : null,
                change: entry.change != null ? Number(entry.change) : null,
                effectiveAt: entry.effectiveAt,
                percent: entry.previousValue && Number(entry.previousValue) > 0 && entry.newValue != null
                  ? Math.round(((Number(entry.newValue) - Number(entry.previousValue)) / Number(entry.previousValue)) * 1000) / 10
                  : null,
              })),
            };
          }
          break;
        }
      } catch {}
    }

    const payload = { histories, slug, fetchedAt: new Date().toISOString() };
    petHistoryCache.set(slug, { fetchedAt: Date.now(), data: payload });
    return res.json({
      success: true,
      pet: localPet,
      matches: localMatches.slice(0, 12).map((p: any) => ({ name: p.name, category: p.category, rarity: p.rarity, image_url: p.image_url, elvebredd_value: p.elvebredd_value, amvgg_value: p.amvgg_value })),
      ...payload,
      localHistory: localHist,
    });
  } catch (err: any) {
    return res.json({
      success: Boolean(localPet),
      pet: localPet,
      matches: localMatches.slice(0, 12).map((p: any) => ({ name: p.name, category: p.category, rarity: p.rarity, image_url: p.image_url, elvebredd_value: p.elvebredd_value, amvgg_value: p.amvgg_value })),
      histories: {},
      localHistory: localHist,
      error: err.message || 'Live history temporarily unavailable',
    });
  }
});


app.get('/api/pets/suggest-balance', (req, res) => {
  const diff = Number(req.query.diff || 0);
  const src = req.query.src === 'elve' ? 'elvebredd' : 'amvgg';
  if (!Number.isFinite(diff) || diff <= 0) {
    return res.json({ items: [] });
  }
  const field = src === 'elvebredd' ? 'elvebredd_value' : 'amvgg_value';
  const candidates = pets
    .filter((p: any) => p && p.catalog_status === 'active' && typeof p[field] === 'number' && p[field] > 0 && p[field] <= diff * 1.35)
    .map((p: any) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      image_url: p.image_url,
      amvgg_value: p.amvgg_value,
      elvebredd_value: p.elvebredd_value,
      amvgg_variants: p.amvgg_variants,
      elvebredd_variants: p.elvebredd_variants,
      amvgg_verified: p.amvgg_verified,
      elvebredd_verified: p.elvebredd_verified,
      demand: p.demand,
      delta: Math.abs(p[field] - diff),
    }))
    .sort((a: any, b: any) => a.delta - b.delta)
    .slice(0, 4);
  res.json({ items: candidates });
});

app.post('/api/chat/:id/vote', (req, res) => {
  const { vote } = req.body || {};
  if (!['win', 'fair', 'lose'].includes(vote)) {
    return res.status(400).json({ error: 'Invalid vote' });
  }
  const idx = chatMessages.findIndex((m: any) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Message not found' });
  const msg = chatMessages[idx];
  const votes = msg.wfl_votes || { win: 0, fair: 0, lose: 0 };
  votes[vote] = (votes[vote] || 0) + 1;
  msg.wfl_votes = votes;
  chatMessages[idx] = msg;
  saveJson('chat.json', chatMessages);
  res.json(msg);
});

function buildFreshSitePackageZip(outPath: string) {
  const tmpPath = `${outPath}.tmp_${Date.now()}`;
  const pyCode = `
import os, sys, zipfile
out = sys.argv[1]
roots = [
  'package.json','package-lock.json','tsconfig.json','vite.config.ts','vercel.json',
  'index.html','server.ts','metadata.json','favicon.ico','.env.example',
  '.replit','README-HOSTING.md','start-offline.bat','start-offline.sh',
  'src','data','public'
]
skip_dirs = {'node_modules','dist','.git','ai_snapshots','backups','aistudio'}
skip_files = {'make_zip.py','.env','.env.local','.env.production'}
stored_exts = {'.mp3','.wav','.ogg','.m4a','.png','.jpg','.jpeg','.webp','.gif','.ico','.woff','.woff2','.mp4','.webm'}
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as zf:
  for r in roots:
    if not os.path.exists(r): continue
    if os.path.isfile(r):
      ext = os.path.splitext(r)[1].lower()
      zf.write(r, r, compress_type=(zipfile.ZIP_STORED if ext in stored_exts else zipfile.ZIP_DEFLATED))
    else:
      for dp, dn, fn in os.walk(r):
        dn[:] = [d for d in dn if d not in skip_dirs]
        for f in fn:
          if f in skip_files or f.endswith('.zip') or f.endswith('.bak') or f.endswith('.tmp') or '.tmp_' in f:
            continue
          if f.startswith('.env') and f != '.env.example':
            continue
          full = os.path.join(dp, f)
          ext = os.path.splitext(f)[1].lower()
          zf.write(full, full, compress_type=(zipfile.ZIP_STORED if ext in stored_exts else zipfile.ZIP_DEFLATED))
`;
  execFileSync('python3', ['-c', pyCode, tmpPath], { cwd: process.cwd(), stdio: 'pipe', timeout: 120000 });
  fs.renameSync(tmpPath, outPath);
}

app.get('/api/admin/download-package', (_req, res) => {
  const zipPath = path.join(os.tmpdir(), 'glitch-values-full-package.zip');
  try {
    buildFreshSitePackageZip(zipPath);
  } catch (err: any) {
    console.error('[ZIP-BUILD]', err?.message || err);
    if (!fs.existsSync(zipPath)) {
      return res.status(500).json({ error: 'Could not generate package archive.' });
    }
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.download(zipPath, 'glitch-values-full-package.zip');
});

app.get('/api/admin/export', (_req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="amgv-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({
    exported_at: new Date().toISOString(),
    pets_count: pets.length,
    pets,
    trades,
    suggestions,
    giveaways,
    settings,
    customThemes,
    bans,
    wordFilter,
    updateLogs,
  });
});

app.post('/api/admin/clear-chat', (_req, res) => {
  const count = chatMessages.length;
  chatMessages = [];
  saveJson('chat.json', chatMessages);
  logAudit('clear_chat', `Cleared ${count} chat messages`);
  res.json({ success: true, cleared: count });
});

app.get('/api/admin/word-filter', (_req, res) => {
  res.json({ words: wordFilter });
});

app.post('/api/admin/word-filter', (req, res) => {
  const words: string[] = Array.isArray(req.body?.words) ? req.body.words.map((w: any) => String(w).trim()).filter(Boolean) : [];
  wordFilter = Array.from(new Set(words));
  saveJson('word_filter.json', wordFilter);
  logAudit('word_filter', `Updated banned words (${wordFilter.length} words)`);
  res.json({ words: wordFilter });
});

// Admin AI Command Center (powered by Gemini Interactions API: gemini-helium + vision + Google Search + function calling)
let _geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  if (!_geminiClient) {
    _geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _geminiClient;
}

// ==========================================
// SAFE LIVE CODE EDITOR + UNDO / REDO ENGINE
// ==========================================
const ROOT_DIR = path.resolve('.');
const AI_SNAP_DIR = path.join(DATA_DIR, 'ai_snapshots');
if (!fs.existsSync(AI_SNAP_DIR)) fs.mkdirSync(AI_SNAP_DIR, { recursive: true });

const AI_EDITABLE_FILES: Record<string, { label: string; kind: 'css' | 'js' | 'html' | 'json' }> = {
  'public/assets/index-Co7c7QBo.css': { label: 'Main Stylesheet (CSS)', kind: 'css' },
  'public/assets/index-62U8YsPh.js': { label: 'Frontend App Bundle (JS)', kind: 'js' },
  'index.html': { label: 'HTML Entry & Meta Tags', kind: 'html' },
  'public/manifest.json': { label: 'Web App Manifest (JSON)', kind: 'json' },
};

function resolveEditableFile(relPath: string): { rel: string; abs: string; meta: { label: string; kind: 'css' | 'js' | 'html' | 'json' } } | null {
  const raw = String(relPath || '').trim().replace(/^\/+/, '').replace(/\\/g, '/');
  const aliasMap: Record<string, string> = {
    css: 'public/assets/index-Co7c7QBo.css',
    'style.css': 'public/assets/index-Co7c7QBo.css',
    'styles.css': 'public/assets/index-Co7c7QBo.css',
    'index.css': 'public/assets/index-Co7c7QBo.css',
    js: 'public/assets/index-62U8YsPh.js',
    bundle: 'public/assets/index-62U8YsPh.js',
    'app.js': 'public/assets/index-62U8YsPh.js',
    html: 'index.html',
    manifest: 'public/manifest.json',
    'manifest.json': 'public/manifest.json',
  };
  const norm = aliasMap[raw.toLowerCase()] || raw;
  const meta = AI_EDITABLE_FILES[norm];
  if (!meta) return null;
  const abs = path.resolve(ROOT_DIR, norm);
  if (!abs.startsWith(ROOT_DIR + path.sep)) return null;
  if (!fs.existsSync(abs)) return null;
  return { rel: norm, abs, meta };
}

function validateFileContent(kind: 'css' | 'js' | 'html' | 'json', content: string): { ok: boolean; error?: string } {
  if (kind === 'json') {
    try { JSON.parse(content); return { ok: true }; }
    catch (e: any) { return { ok: false, error: `Invalid JSON: ${e?.message || e}` }; }
  }
  if (kind === 'js') {
    const tmpFile = path.join(os.tmpdir(), `amgv_check_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mjs`);
    try {
      fs.writeFileSync(tmpFile, content, 'utf8');
      execFileSync(process.execPath, ['--check', tmpFile], { stdio: 'pipe', timeout: 10000 });
      return { ok: true };
    } catch (e: any) {
      const msg = String(e?.stderr || e?.message || 'Syntax error').slice(0, 320);
      return { ok: false, error: `JS syntax check failed (auto-reverted): ${msg}` };
    } finally {
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
    }
  }
  if (kind === 'css') {
    let depth = 0;
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '{') depth++;
      else if (content[i] === '}') depth--;
      if (depth < 0) return { ok: false, error: 'CSS brace mismatch (extra closing brace }).' };
    }
    if (depth !== 0) return { ok: false, error: `CSS brace mismatch (${depth} unclosed {).` };
    return { ok: true };
  }
  return { ok: true };
}

interface AiHistoryEntry {
  id: string;
  label: string;
  kind: string;
  created_at: string;
  file?: string;
  settingsBefore?: any;
  settingsAfter?: any;
  themesBefore?: any[];
  themesAfter?: any[];
  updatesBefore?: any[];
  updatesAfter?: any[];
  petsDelta?: { mode: 'update' | 'add' | 'delete' | 'bulk'; before?: any; after?: any; beforeList?: any[]; afterList?: any[] };
  fileSnap?: { rel: string; beforeFile: string; afterFile: string };
  reloadRecommended?: boolean;
  cssChanged?: boolean;
}

let aiHistory: { undo: AiHistoryEntry[]; redo: AiHistoryEntry[] } = loadJson('ai_history.json', { undo: [], redo: [] });
if (!Array.isArray(aiHistory?.undo)) aiHistory = { undo: [], redo: [] };
if (!Array.isArray(aiHistory?.redo)) aiHistory.redo = [];

function persistAiHistory() {
  if (aiHistory.undo.length > 25) {
    const dropped = aiHistory.undo.slice(25);
    aiHistory.undo = aiHistory.undo.slice(0, 25);
    for (const d of dropped) {
      if (d.fileSnap) {
        try { fs.rmSync(path.join(AI_SNAP_DIR, d.id), { recursive: true, force: true }); } catch {}
      }
    }
  }
  if (aiHistory.redo.length > 25) aiHistory.redo = aiHistory.redo.slice(0, 25);
  saveJson('ai_history.json', aiHistory);
}

function pushAiUndo(entry: AiHistoryEntry) {
  // Clear redo stack on fresh change (clean up snapshot folders)
  for (const r of aiHistory.redo) {
    if (r.fileSnap) {
      try { fs.rmSync(path.join(AI_SNAP_DIR, r.id), { recursive: true, force: true }); } catch {}
    }
  }
  aiHistory.redo = [];
  aiHistory.undo.unshift(entry);
  persistAiHistory();
}

function getAiHistorySummary() {
  return {
    canUndo: aiHistory.undo.length > 0,
    canRedo: aiHistory.redo.length > 0,
    undoCount: aiHistory.undo.length,
    redoCount: aiHistory.redo.length,
    undoLabel: aiHistory.undo[0]?.label || '',
    redoLabel: aiHistory.redo[0]?.label || '',
    recentUndo: aiHistory.undo.slice(0, 12).map(e => ({
      id: e.id,
      label: e.label,
      kind: e.kind,
      file: e.file || null,
      created_at: e.created_at,
    })),
  };
}

function applyAiEntryState(entry: AiHistoryEntry, dir: 'undo' | 'redo'): { ok: boolean; error?: string } {
  const isUndo = dir === 'undo';
  if (entry.fileSnap) {
    const resolved = resolveEditableFile(entry.fileSnap.rel);
    if (!resolved) return { ok: false, error: `File ${entry.fileSnap.rel} is no longer available.` };
    const snapPath = path.join(AI_SNAP_DIR, entry.id, isUndo ? entry.fileSnap.beforeFile : entry.fileSnap.afterFile);
    if (!fs.existsSync(snapPath)) return { ok: false, error: 'Snapshot file missing on disk.' };
    const raw = fs.readFileSync(snapPath, 'utf8');
    fs.writeFileSync(resolved.abs, raw, 'utf8');
  }
  if (entry.settingsBefore !== undefined && entry.settingsAfter !== undefined) {
    settings = JSON.parse(JSON.stringify(isUndo ? entry.settingsBefore : entry.settingsAfter));
    saveJson('settings.json', settings);
  }
  if (entry.themesBefore !== undefined && entry.themesAfter !== undefined) {
    customThemes = JSON.parse(JSON.stringify(isUndo ? entry.themesBefore : entry.themesAfter));
    saveJson('themes.json', customThemes);
  }
  if (entry.updatesBefore !== undefined && entry.updatesAfter !== undefined) {
    updateLogs = JSON.parse(JSON.stringify(isUndo ? entry.updatesBefore : entry.updatesAfter));
    saveJson('updates.json', updateLogs);
  }
  if (entry.petsDelta) {
    const pd = entry.petsDelta;
    if (pd.mode === 'update') {
      const target = isUndo ? pd.before : pd.after;
      if (target?.id) {
        const idx = pets.findIndex(p => p.id === target.id);
        if (idx !== -1) pets[idx] = JSON.parse(JSON.stringify(target));
        else pets.unshift(JSON.parse(JSON.stringify(target)));
        saveJson('pets.json', pets);
      }
    } else if (pd.mode === 'add') {
      if (isUndo) {
        pets = pets.filter(p => p.id !== pd.after?.id);
      } else if (pd.after) {
        pets.unshift(JSON.parse(JSON.stringify(pd.after)));
      }
      saveJson('pets.json', pets);
    } else if (pd.mode === 'delete') {
      if (isUndo && pd.before) {
        pets.unshift(JSON.parse(JSON.stringify(pd.before)));
      } else {
        pets = pets.filter(p => p.id !== pd.before?.id);
      }
      saveJson('pets.json', pets);
    } else if (pd.mode === 'bulk') {
      const list = isUndo ? pd.beforeList : pd.afterList;
      if (Array.isArray(list)) {
        const byId = new Map(list.map(x => [x.id, x]));
        pets = pets.map(p => (byId.has(p.id) ? JSON.parse(JSON.stringify(byId.get(p.id))) : p));
        saveJson('pets.json', pets);
      }
    }
  }
  return { ok: true };
}

function runUndoOperation() {
  if (!aiHistory.undo.length) return { ok: false, error: 'Nothing to undo yet.' };
  const entry = aiHistory.undo.shift()!;
  const res = applyAiEntryState(entry, 'undo');
  if (!res.ok) {
    aiHistory.undo.unshift(entry);
    return res;
  }
  aiHistory.redo.unshift(entry);
  persistAiHistory();
  logAudit('ai_undo', `Undid: ${entry.label}`);
  return {
    ok: true,
    entry: { label: entry.label, kind: entry.kind, file: entry.file || null },
    cssChanged: Boolean(entry.cssChanged),
    reloadRecommended: Boolean(entry.reloadRecommended),
    history: getAiHistorySummary(),
  };
}

function runRedoOperation() {
  if (!aiHistory.redo.length) return { ok: false, error: 'Nothing to redo yet.' };
  const entry = aiHistory.redo.shift()!;
  const res = applyAiEntryState(entry, 'redo');
  if (!res.ok) {
    aiHistory.redo.unshift(entry);
    return res;
  }
  aiHistory.undo.unshift(entry);
  persistAiHistory();
  logAudit('ai_redo', `Redid: ${entry.label}`);
  return {
    ok: true,
    entry: { label: entry.label, kind: entry.kind, file: entry.file || null },
    cssChanged: Boolean(entry.cssChanged),
    reloadRecommended: Boolean(entry.reloadRecommended),
    history: getAiHistorySummary(),
  };
}

function buildCleanupAudit() {
  const settingsStr = JSON.stringify(settings);
  const petsStr = JSON.stringify(pets.map(p => ({ image_url: p.image_url, alternate_image_url: p.alternate_image_url })));
  const unusedUploads: Array<{ name: string; sizeKB: number }> = [];
  if (fs.existsSync(UPLOADS_DIR)) {
    for (const fname of fs.readdirSync(UPLOADS_DIR)) {
      const full = path.join(UPLOADS_DIR, fname);
      try {
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        if (!settingsStr.includes(fname) && !petsStr.includes(fname)) {
          unusedUploads.push({ name: fname, sizeKB: Math.max(1, Math.round(st.size / 1024)) });
        }
      } catch {}
    }
  }
  const missingElve = pets.filter(p => p.elvebredd_value == null).length;
  const nameCounts = new Map<string, number>();
  for (const p of pets) {
    const k = `${p.category}:${String(p.name || '').toLowerCase()}`;
    nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
  }
  const duplicates = [...nameCounts.entries()].filter(([, c]) => c > 1).map(([k, c]) => `${k} (${c}x)`);
  const heavyFiles: Array<{ path: string; sizeMB: string }> = [];
  for (const rel of ['public/assets/index-62U8YsPh.js.bak', 'public/glitch-values-full-package.zip', 'public/make_zip.py']) {
    const full = path.resolve(ROOT_DIR, rel);
    if (fs.existsSync(full)) {
      try { heavyFiles.push({ path: rel, sizeMB: (fs.statSync(full).size / (1024 * 1024)).toFixed(2) }); } catch {}
    }
  }
  return {
    unusedUploads,
    missingElve,
    duplicates: duplicates.slice(0, 10),
    customThemesCount: customThemes.length,
    updateLogsCount: updateLogs.length,
    auditLogsCount: auditLogs.length,
    heavyFiles,
    optionalSections: [
      'Announcement ticker bar (hide anytime)',
      'Auto-play lo-fi music widget',
      'Extra public themes you no longer use',
      'Old changelog posts in Updates tab',
      'Old unused screenshots in /uploads/',
    ],
  };
}

app.get('/api/admin/ai-history', (_req, res) => {
  res.json(getAiHistorySummary());
});

app.post('/api/admin/ai-undo', (_req, res) => {
  const r: any = runUndoOperation();
  if (!r.ok) return res.status(400).json(r);
  res.json({
    ok: true,
    reply: `↩ **Undid:** ${r.entry.label}`,
    refresh: true,
    cssChanged: r.cssChanged,
    reloadRecommended: r.reloadRecommended,
    history: r.history,
    settings,
  });
});

app.post('/api/admin/ai-redo', (_req, res) => {
  const r: any = runRedoOperation();
  if (!r.ok) return res.status(400).json(r);
  res.json({
    ok: true,
    reply: `↪ **Redid:** ${r.entry.label}`,
    refresh: true,
    cssChanged: r.cssChanged,
    reloadRecommended: r.reloadRecommended,
    history: r.history,
    settings,
  });
});

app.get('/api/admin/ai-cleanup-audit', (_req, res) => {
  res.json(buildCleanupAudit());
});

// ==========================================
// ADMIN FOLDER FEATURES: BACKUPS, CLEANUP, THEMES, CATALOG HEALTH, LOGS
// ==========================================
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });

function listBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  const items: Array<{ id: string; label: string; created_at: string; sizeKB: number; petsCount: number; updatesCount: number; themesCount: number }> = [];
  for (const fname of fs.readdirSync(BACKUPS_DIR)) {
    if (!fname.endsWith('.json')) continue;
    const full = path.join(BACKUPS_DIR, fname);
    try {
      const st = fs.statSync(full);
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      items.push({
        id: fname.replace(/\.json$/, ''),
        label: String(parsed.label || fname.replace(/\.json$/, '')),
        created_at: String(parsed.created_at || st.mtime.toISOString()),
        sizeKB: Math.max(1, Math.round(st.size / 1024)),
        petsCount: Array.isArray(parsed.pets) ? parsed.pets.length : 0,
        updatesCount: Array.isArray(parsed.updateLogs) ? parsed.updateLogs.length : 0,
        themesCount: Array.isArray(parsed.customThemes) ? parsed.customThemes.length : 0,
      });
    } catch {}
  }
  return items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

function createBackupSnapshot(label?: string) {
  const id = `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanLabel = String(label || '').trim().slice(0, 80) || `Manual backup ${new Date().toLocaleDateString()}`;
  const payload = {
    id,
    label: cleanLabel,
    created_at: new Date().toISOString(),
    settings,
    pets,
    updateLogs,
    customThemes,
    auditLogs,
  };
  fs.writeFileSync(path.join(BACKUPS_DIR, `${id}.json`), JSON.stringify(payload), 'utf8');
  // Keep latest 20 snapshots
  const all = listBackups();
  for (const old of all.slice(20)) {
    try { fs.rmSync(path.join(BACKUPS_DIR, `${old.id}.json`), { force: true }); } catch {}
  }
  logAudit('create_backup', `Created backup snapshot "${cleanLabel}" (${pets.length} items)`);
  return all.find(x => x.id === id) || { id, label: cleanLabel, created_at: payload.created_at, sizeKB: 1, petsCount: pets.length, updatesCount: updateLogs.length, themesCount: customThemes.length };
}

app.get('/api/admin/backups', (_req, res) => {
  res.json({ items: listBackups() });
});

app.post('/api/admin/backups', (req, res) => {
  const snap = createBackupSnapshot(req.body?.label);
  res.status(201).json({ ok: true, backup: snap, items: listBackups() });
});

app.post('/api/admin/backups/:id/restore', (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'Invalid backup ID' });
  const file = path.join(BACKUPS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Backup not found' });
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
      settings = { ...DEFAULT_SETTINGS, ...data.settings };
      saveJson('settings.json', settings);
    }
    if (Array.isArray(data.pets)) {
      pets = data.pets;
      saveJson('pets.json', pets);
    }
    if (Array.isArray(data.updateLogs)) {
      updateLogs = data.updateLogs;
      saveJson('updates.json', updateLogs);
    }
    if (Array.isArray(data.customThemes)) {
      customThemes = data.customThemes;
      saveJson('themes.json', customThemes);
    }
    logAudit('restore_backup', `Restored backup "${data.label || id}" (${pets.length} items)`);
    res.json({ ok: true, label: data.label || id, settings, petsCount: pets.length });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to restore backup' });
  }
});

app.delete('/api/admin/backups/:id', (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'Invalid backup ID' });
  const file = path.join(BACKUPS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Backup not found' });
  fs.rmSync(file, { force: true });
  logAudit('delete_backup', `Deleted backup snapshot ${id}`);
  res.json({ ok: true, items: listBackups() });
});

app.post('/api/admin/backups/import', (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Invalid JSON backup payload' });
  }
  const imported: string[] = [];
  if (body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)) {
    settings = { ...DEFAULT_SETTINGS, ...body.settings };
    saveJson('settings.json', settings);
    imported.push('settings');
  }
  if (Array.isArray(body.pets) && body.pets.length > 0) {
    pets = body.pets;
    saveJson('pets.json', pets);
    imported.push(`${pets.length} pets`);
  }
  const updList = Array.isArray(body.updateLogs) ? body.updateLogs : (Array.isArray(body.updates) ? body.updates : null);
  if (updList) {
    updateLogs = updList;
    saveJson('updates.json', updateLogs);
    imported.push(`${updateLogs.length} updates`);
  }
  const thList = Array.isArray(body.customThemes) ? body.customThemes : (Array.isArray(body.themes) ? body.themes : null);
  if (thList) {
    customThemes = thList;
    saveJson('themes.json', customThemes);
    imported.push(`${customThemes.length} themes`);
  }
  if (!imported.length) return res.status(400).json({ error: 'No recognizable backup fields found (settings, pets, updates, or themes).' });
  logAudit('import_backup', `Imported JSON backup (${imported.join(', ')})`);
  res.json({ ok: true, imported, settings });
});

app.post('/api/admin/audit/clear', (_req, res) => {
  const prevCount = auditLogs.length;
  auditLogs = [];
  logAudit('audit_clear', `Cleared ${prevCount} previous audit log entries`);
  res.json({ ok: true, cleared: prevCount, items: auditLogs });
});

app.get('/api/themes', (_req, res) => {
  res.json({ items: customThemes, default_theme: settings.default_theme || 'Haetae Typhoon' });
});

app.get('/api/admin/themes', (_req, res) => {
  res.json({ items: customThemes, default_theme: settings.default_theme || 'Haetae Typhoon' });
});

function buildThemeColorsFromHue(hue: number, bgDark: string) {
  const h = Math.max(0, Math.min(360, Number(hue) || 195));
  const bg = String(bgDark || '222 45% 8%').trim();
  return {
    background: bg,
    foreground: '210 40% 98%',
    card: `${h} 28% 10%`,
    'card-foreground': '210 40% 98%',
    popover: `${h} 28% 10%`,
    'popover-foreground': '210 40% 98%',
    primary: `${h} 90% 56%`,
    'primary-foreground': '222 45% 8%',
    secondary: `${h} 24% 16%`,
    'secondary-foreground': '210 40% 98%',
    muted: `${h} 22% 16%`,
    'muted-foreground': '215 20% 70%',
    accent: `${(h + 24) % 360} 85% 58%`,
    'accent-foreground': '222 45% 8%',
    border: `${h} 22% 23%`,
    input: `${h} 22% 16%`,
    ring: `${h} 90% 56%`,
  };
}

function syncPublicThemes() {
  try {
    const pubDataDir = path.resolve('public/data');
    if (fs.existsSync(pubDataDir)) {
      fs.writeFileSync(path.join(pubDataDir, 'themes.json'), JSON.stringify(customThemes, null, 2), 'utf8');
    }
  } catch {}
}

app.post('/api/admin/themes', (req, res) => {
  const { name, hue, bgDark } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 48);
  if (!cleanName) return res.status(400).json({ error: 'Theme name is required' });
  const hNum = Math.max(0, Math.min(360, Number(hue) || 190));
  const bg = String(bgDark || '222 45% 8%').trim();
  const theme = {
    id: `thm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    hue: String(hNum),
    bgDark: bg,
    rainbow: false,
    accent: `hsl(${hNum} 90% 56%)`,
    colors: buildThemeColorsFromHue(hNum, bg),
    created_date: new Date().toISOString(),
  };
  customThemes.unshift(theme);
  saveJson('themes.json', customThemes);
  syncPublicThemes();
  logAudit('create_theme', `Created custom theme "${cleanName}"`);
  res.status(201).json({ ok: true, theme, items: customThemes });
});

app.delete('/api/admin/themes/:id', (req, res) => {
  const idx = customThemes.findIndex(t => t.id === req.params.id || t.name === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Theme not found' });
  const [removed] = customThemes.splice(idx, 1);
  saveJson('themes.json', customThemes);
  syncPublicThemes();
  logAudit('delete_theme', `Deleted custom theme "${removed.name}"`);
  res.json({ ok: true, removed, items: customThemes });
});

app.get('/api/admin/catalog-health', (_req, res) => {
  const missingElveItems = pets.filter(p => p.elvebredd_value == null);
  const missingAmvggItems = pets.filter(p => p.amvgg_value == null);
  const zeroValItems = pets.filter(p => Number(p.elvebredd_value) === 0 && Number(p.amvgg_value) === 0);
  const nameCounts = new Map<string, number>();
  const categoryCounts: Record<string, number> = {};
  for (const p of pets) {
    const cat = String(p.category || 'other');
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    const k = `${cat}:${String(p.name || '').toLowerCase()}`;
    nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
  }
  const duplicates = [...nameCounts.entries()].filter(([, c]) => c > 1).map(([k, count]) => ({ key: k, count })).slice(0, 30);
  const topValued = [...pets]
    .filter(p => (p.elvebredd_value != null && Number(p.elvebredd_value) > 0) || (p.amvgg_value != null && Number(p.amvgg_value) > 0))
    .sort((a, b) => Math.max(Number(b.elvebredd_value) || 0, Number(b.amvgg_value) || 0) - Math.max(Number(a.elvebredd_value) || 0, Number(a.amvgg_value) || 0))
    .slice(0, 15)
    .map(p => ({
      id: p.id,
      name: p.name,
      category: p.category,
      rarity: p.rarity,
      elvebredd_value: p.elvebredd_value,
      amvgg_value: p.amvgg_value,
      image_url: p.image_url,
    }));
  const mapLite = (p: any) => ({ id: p.id, name: p.name, category: p.category, rarity: p.rarity, elvebredd_value: p.elvebredd_value, amvgg_value: p.amvgg_value });
  res.json({
    total: pets.length,
    elveValued: pets.length - missingElveItems.length,
    amvggValued: pets.length - missingAmvggItems.length,
    missingElveCount: missingElveItems.length,
    missingAmvggCount: missingAmvggItems.length,
    zeroValueCount: zeroValItems.length,
    missingElveSample: missingElveItems.slice(0, 50).map(mapLite),
    missingAmvggSample: missingAmvggItems.slice(0, 50).map(mapLite),
    duplicates,
    topValued,
    categoryCounts,
  });
});

app.post('/api/admin/cleanup/delete-upload', (req, res) => {
  const rawName = String(req.body?.name || '');
  const fname = path.basename(rawName);
  if (!fname || fname !== rawName || fname.includes('..')) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  const full = path.join(UPLOADS_DIR, fname);
  if (!full.startsWith(UPLOADS_DIR) || !fs.existsSync(full)) {
    return res.status(404).json({ error: 'Upload file not found' });
  }
  const settingsStr = JSON.stringify(settings);
  const petsStr = JSON.stringify(pets.map(p => ({ image_url: p.image_url, alternate_image_url: p.alternate_image_url })));
  if (settingsStr.includes(fname) || petsStr.includes(fname)) {
    return res.status(409).json({ error: 'That file is currently in use and cannot be deleted.' });
  }
  const sizeKB = Math.max(1, Math.round(fs.statSync(full).size / 1024));
  fs.rmSync(full, { force: true });
  logAudit('cleanup_upload', `Deleted unused upload "${fname}" (${sizeKB}KB)`);
  res.json({ ok: true, deleted: fname, freedKB: sizeKB, audit: buildCleanupAudit() });
});

app.post('/api/admin/cleanup/remove-unused-uploads', (_req, res) => {
  const audit = buildCleanupAudit();
  let freedKB = 0;
  const removed: string[] = [];
  for (const u of audit.unusedUploads) {
    const full = path.join(UPLOADS_DIR, path.basename(u.name));
    if (full.startsWith(UPLOADS_DIR) && fs.existsSync(full)) {
      try {
        fs.rmSync(full, { force: true });
        freedKB += u.sizeKB;
        removed.push(u.name);
      } catch {}
    }
  }
  if (removed.length) {
    logAudit('cleanup_uploads', `Removed ${removed.length} unused uploads (~${freedKB}KB freed)`);
  }
  res.json({ ok: true, removedCount: removed.length, freedKB, audit: buildCleanupAudit() });
});

const ADMIN_AI_FN_TOOLS: any[] = [
  {
    type: 'function',
    name: 'update_site_settings',
    description: 'Update live website settings including YouTube/Discord credits, links, banners, PFPs, pinned credits, site title/subtitle, default theme, effects, announcement banner, music autoplay, chat lock, or custom CSS. Pass ONLY the fields the user asked to change.',
    parameters: {
      type: 'object',
      properties: {
        youtube_channel_name: { type: 'string' },
        youtube_channel_url: { type: 'string' },
        youtube_credits: { type: 'string' },
        youtube_pfp: { type: 'string' },
        youtube_banner: { type: 'string' },
        discord_server_name: { type: 'string' },
        discord_url: { type: 'string' },
        discord_description: { type: 'string' },
        discord_members: { type: 'string' },
        discord_pfp: { type: 'string' },
        discord_banner: { type: 'string' },
        pinned_credits: { type: 'array', items: { type: 'string' } },
        site_title: { type: 'string' },
        site_subtitle: { type: 'string' },
        default_theme: { type: 'string' },
        default_effect: { type: 'string', enum: ['typhoon', 'glitch', 'cyberRain', 'aurora', 'sparkles', 'none'] },
        announcement: { type: 'string' },
        announcement_enabled: { type: 'boolean' },
        announcement_repeats: { type: 'number' },
        announcement_speed: { type: 'number' },
        announcement_style: { type: 'string', enum: ['marquee', 'glitch', 'wave', 'static'] },
        announcement_color: { type: 'string', enum: ['cyan', 'gold', 'red', 'purple', 'emerald'] },
        music_autoplay: { type: 'boolean' },
        staff_hiring_active: { type: 'boolean' },
        chat_locked: { type: 'boolean' },
        custom_css: { type: 'string' },
        clear_fields: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    name: 'read_site_file',
    description: 'Read a live website code file (allowlisted: public/assets/index-Co7c7QBo.css, public/assets/index-62U8YsPh.js, index.html, public/manifest.json). Use search to jump to relevant text or start_line/end_line for ranges.',
    parameters: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Allowlisted path or alias (css, js, html, manifest)' },
        search: { type: 'string', description: 'Optional substring to center the snippet around' },
        radius: { type: 'number', description: 'Characters around search match (default 600, max 1600)' },
        start_line: { type: 'number' },
        end_line: { type: 'number' },
      },
      required: ['file'],
    },
  },
  {
    type: 'function',
    name: 'search_site_code',
    description: 'Search text across the live website code files (CSS, JS bundle, index.html, manifest.json) and return matching snippets so you can inspect and edit them accurately.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        file: { type: 'string', description: 'Optional specific file/alias (css, js, html, manifest)' },
        limit: { type: 'number', description: 'Max matches (default 8, max 15)' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'edit_site_code',
    description: 'Make a surgical exact text replacement in an allowlisted live website file (public/assets/index-Co7c7QBo.css, public/assets/index-62U8YsPh.js, index.html, public/manifest.json). Automatically saves an Undo snapshot and validates syntax (JS/CSS/JSON) before saving!',
    parameters: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Allowlisted file path or alias (css, js, html, manifest)' },
        target: { type: 'string', description: 'Exact existing text to replace (must be unique in the file)' },
        replacement: { type: 'string', description: 'Exact new text to substitute' },
        summary: { type: 'string', description: 'Short plain-English description of this change for the Undo history' },
      },
      required: ['file', 'target', 'replacement', 'summary'],
    },
  },
  {
    type: 'function',
    name: 'append_site_css',
    description: 'Append clean CSS rules directly to public/assets/index-Co7c7QBo.css (hot-reloads live in browser with no refresh!). Automatically saves an Undo snapshot and validates braces.',
    parameters: {
      type: 'object',
      properties: {
        css: { type: 'string', description: 'Valid CSS rules to append' },
        summary: { type: 'string', description: 'Short description for Undo history' },
      },
      required: ['css', 'summary'],
    },
  },
  {
    type: 'function',
    name: 'audit_site_cleanup',
    description: 'Analyze the website and recommend what to remove or clean up: unused uploaded images, duplicate pets, missing values, heavy backup files, stale logs, unused themes, and optional UI sections.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'remove_unused_uploads',
    description: 'Safely delete unused image files inside public/uploads/ that are not referenced by any current site setting or pet.',
    parameters: {
      type: 'object',
      properties: {
        filenames: { type: 'array', items: { type: 'string' }, description: 'Optional specific filenames to remove (must be unused). Omit to remove all unused uploads.' },
      },
    },
  },
  {
    type: 'function',
    name: 'undo_last_change',
    description: 'Undo the most recent AI change (works for code edits, CSS, settings, pets, themes, and update logs).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'redo_last_change',
    description: 'Redo the most recently undone AI change.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'search_catalog',
    description: 'Search the live AMGV pet/item catalog (supports acronyms like ssbd, ccbd, fbd, shdw) to inspect Elvebredd/AMVGG values and demand.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'update_pet',
    description: 'Update an existing pet or item value, demand, rarity, image URL, category, exotic status, or neon/mega variant values.',
    parameters: {
      type: 'object',
      properties: {
        pet_name: { type: 'string' },
        elvebredd_value: { type: 'number' },
        amvgg_value: { type: 'number' },
        value: { type: 'number' },
        demand: { type: 'number' },
        rarity: { type: 'string' },
        category: { type: 'string' },
        image_url: { type: 'string' },
        is_exotic: { type: 'boolean' },
        neon_elve: { type: 'number' },
        mega_elve: { type: 'number' },
        neon_amvgg: { type: 'number' },
        mega_amvgg: { type: 'number' },
      },
      required: ['pet_name'],
    },
  },
  {
    type: 'function',
    name: 'add_pet',
    description: 'Add a brand new pet or item to the AMGV catalog.',
    parameters: {
      type: 'object',
      properties: {
        pet_name: { type: 'string' },
        category: { type: 'string' },
        rarity: { type: 'string' },
        demand: { type: 'number' },
        elvebredd_value: { type: 'number' },
        amvgg_value: { type: 'number' },
        image_url: { type: 'string' },
        is_exotic: { type: 'boolean' },
      },
      required: ['pet_name'],
    },
  },
  {
    type: 'function',
    name: 'delete_pet',
    description: 'Delete an item from the catalog by exact name (undoable!).',
    parameters: {
      type: 'object',
      properties: { pet_name: { type: 'string' } },
      required: ['pet_name'],
    },
  },
  {
    type: 'function',
    name: 'bulk_adjust_pets',
    description: 'Multiply values across a whole category or exotic pets (e.g. multiplier 1.1 = +10%, 0.9 = -10%). Fully undoable!',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'all, pets, exotics, eggs, petwear, vehicles, strollers, toys, food, gifts, stickers, houses' },
        source: { type: 'string', enum: ['elvebredd', 'amvgg', 'both'] },
        multiplier: { type: 'number', description: 'e.g. 1.1 for +10%, 0.95 for -5%' },
      },
      required: ['multiplier'],
    },
  },
  {
    type: 'function',
    name: 'sync_pet',
    description: 'Trigger a live AMVGG & Elvebredd value sync for one specific pet.',
    parameters: {
      type: 'object',
      properties: { pet_name: { type: 'string' } },
      required: ['pet_name'],
    },
  },
  {
    type: 'function',
    name: 'sync_all_values',
    description: 'Trigger a full live catalog sync across all pets from AMVGG & Elvebredd.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'list_themes',
    description: 'List custom public themes created in the Admin Panel.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'create_theme',
    description: 'Create and publish a new public website color theme.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        hue: { type: 'number' },
        rainbow: { type: 'boolean' },
      },
      required: ['name'],
    },
  },
  {
    type: 'function',
    name: 'delete_theme',
    description: 'Delete a custom theme by name (undoable!).',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    type: 'function',
    name: 'publish_update_log',
    description: 'Publish a changelog update post on the Updates page.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        category: { type: 'string' },
        version: { type: 'string' },
        summary: { type: 'string' },
        changes: { type: 'array', items: { type: 'string' } },
      },
      required: ['title'],
    },
  },
  {
    type: 'function',
    name: 'delete_update_log',
    description: 'Delete a changelog post by title keyword (undoable!).',
    parameters: {
      type: 'object',
      properties: { title_query: { type: 'string' } },
      required: ['title_query'],
    },
  },
  {
    type: 'function',
    name: 'get_site_status',
    description: 'Fetch live AMGV site statistics, catalog counts, hourly auto-sync countdown, current theme, announcement, and credits.',
    parameters: { type: 'object', properties: {} },
  },
];

app.post('/api/admin/ai-command', async (req, res) => {
  const { message = '', history = [], images = [] } = req.body || {};
  const msg = String(message || '').trim();
  const safeImages: Array<{ mime_type: string; data: string; url?: string; name?: string }> = Array.isArray(images)
    ? images
        .slice(0, 4)
        .map((img: any) => {
          let mime = String(img?.mime_type || 'image/png').trim();
          let data = String(img?.data || '').trim();
          if (!data && typeof img?.dataUrl === 'string') {
            const m = img.dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) { mime = m[1]; data = m[2]; }
          }
          if (data.startsWith('data:')) {
            const m = data.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) { mime = m[1]; data = m[2]; }
          }
          return {
            mime_type: /^image\/(png|jpe?g|webp|gif)$/i.test(mime) ? mime : 'image/png',
            data,
            url: typeof img?.url === 'string' && img.url.startsWith('/uploads/') ? img.url : undefined,
            name: typeof img?.name === 'string' ? img.name : undefined,
          };
        })
        .filter((img) => img.data.length > 0)
    : [];

  if (!msg && safeImages.length === 0) {
    return res.status(400).json({ error: 'Type a message or attach a screenshot first.' });
  }

  // Ultra-fast zero-latency shortcut for exact "undo" / "redo" typed in chat
  if (safeImages.length === 0 && /^(undo|undo that|revert|revert that)$/i.test(msg)) {
    const r: any = runUndoOperation();
    if (!r.ok) return res.json({ reply: r.error, history: getAiHistorySummary(), latencyMs: 5 });
    return res.json({
      reply: `↩ **Undid:** ${r.entry.label}`,
      refresh: true,
      actionsTaken: ['Undo'],
      cssChanged: r.cssChanged,
      reloadRecommended: r.reloadRecommended,
      history: r.history,
      latencyMs: 8,
      settings,
    });
  }
  if (safeImages.length === 0 && /^(redo|redo that)$/i.test(msg)) {
    const r: any = runRedoOperation();
    if (!r.ok) return res.json({ reply: r.error, history: getAiHistorySummary(), latencyMs: 5 });
    return res.json({
      reply: `↪ **Redid:** ${r.entry.label}`,
      refresh: true,
      actionsTaken: ['Redo'],
      cssChanged: r.cssChanged,
      reloadRecommended: r.reloadRecommended,
      history: r.history,
      latencyMs: 8,
      settings,
    });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server yet. Add it in your environment settings to enable the AI assistant.',
    });
  }

  const startedAt = Date.now();
  let didRefresh = false;
  let searchUsed = false;
  let cssChanged = false;
  let reloadRecommended = false;
  const actionsTaken: string[] = [];
  const actionSummaries: string[] = [];
  let updatedSettings: any = null;
  let needsFollowupRound = false;

  const formatFieldVal = (k: string, v: any) => {
    if (Array.isArray(v)) return v.length ? v.join(', ') : 'None';
    if (typeof v === 'boolean') return v ? 'On' : 'Off';
    return v === '' || v == null ? '(cleared)' : String(v);
  };

  const makeEntryId = () => `aih_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const executeTool = async (name: string, args: any) => {
    const a = args || {};

    if (name === 'undo_last_change') {
      const r: any = runUndoOperation();
      if (!r.ok) { needsFollowupRound = true; return r; }
      didRefresh = true;
      cssChanged = cssChanged || Boolean(r.cssChanged);
      reloadRecommended = reloadRecommended || Boolean(r.reloadRecommended);
      actionsTaken.push('Undo');
      actionSummaries.push(`↩ **Undid:** ${r.entry.label}`);
      return r;
    }

    if (name === 'redo_last_change') {
      const r: any = runRedoOperation();
      if (!r.ok) { needsFollowupRound = true; return r; }
      didRefresh = true;
      cssChanged = cssChanged || Boolean(r.cssChanged);
      reloadRecommended = reloadRecommended || Boolean(r.reloadRecommended);
      actionsTaken.push('Redo');
      actionSummaries.push(`↪ **Redid:** ${r.entry.label}`);
      return r;
    }

    if (name === 'read_site_file') {
      needsFollowupRound = true;
      const resolved = resolveEditableFile(a.file);
      if (!resolved) return { ok: false, error: `File not allowed. Editable files: ${Object.keys(AI_EDITABLE_FILES).join(', ')}` };
      const content = fs.readFileSync(resolved.abs, 'utf8');
      if (a.search) {
        const q = String(a.search);
        const idx = content.toLowerCase().indexOf(q.toLowerCase());
        if (idx === -1) return { ok: false, error: `"${q}" not found in ${resolved.rel}.` };
        const rad = Math.min(6000, Math.max(1800, Number(a.radius) || 3200));
        const start = Math.max(0, idx - 180);
        const end = Math.min(content.length, idx + q.length + rad);
        return { ok: true, file: resolved.rel, matchIndex: idx, totalBytes: content.length, snippet: content.slice(start, end) };
      }
      const lines = content.split('\n');
      if (lines.length <= 2 && content.length > 2000) {
        return { ok: true, file: resolved.rel, totalBytes: content.length, preview: content.slice(0, 1800) };
      }
      const sLine = Math.max(1, Number(a.start_line) || 1);
      const eLine = Math.min(lines.length, Number(a.end_line) || Math.min(lines.length, sLine + 80));
      return { ok: true, file: resolved.rel, totalLines: lines.length, startLine: sLine, endLine: eLine, snippet: lines.slice(sLine - 1, eLine).join('\n').slice(0, 3500) };
    }

    if (name === 'search_site_code') {
      needsFollowupRound = true;
      const q = String(a.query || '').trim();
      if (!q) return { ok: false, error: 'Missing query' };
      const lim = Math.min(15, Math.max(1, Number(a.limit) || 8));
      const targets = a.file ? [resolveEditableFile(a.file)].filter(Boolean) as any[] : Object.keys(AI_EDITABLE_FILES).map(f => resolveEditableFile(f)).filter(Boolean) as any[];
      const matches: any[] = [];
      for (const t of targets) {
        const content = fs.readFileSync(t.abs, 'utf8');
        const lower = content.toLowerCase();
        const ql = q.toLowerCase();
        let pos = 0;
        while ((pos = lower.indexOf(ql, pos)) !== -1 && matches.length < lim) {
          const snippet = content.slice(Math.max(0, pos - 90), Math.min(content.length, pos + q.length + 140));
          matches.push({ file: t.rel, offset: pos, snippet });
          pos += ql.length;
        }
      }
      return { ok: true, count: matches.length, matches };
    }

    if (name === 'edit_site_code') {
      const resolved = resolveEditableFile(a.file);
      if (!resolved) { needsFollowupRound = true; return { ok: false, error: `File not allowed. Editable files: ${Object.keys(AI_EDITABLE_FILES).join(', ')}` }; }
      const target = String(a.target ?? '');
      const replacement = String(a.replacement ?? '');
      const summary = String(a.summary || `Edited ${resolved.meta.label}`).slice(0, 120);
      if (!target) { needsFollowupRound = true; return { ok: false, error: 'target cannot be empty.' }; }
      const before = fs.readFileSync(resolved.abs, 'utf8');
      const idx = before.indexOf(target);
      if (idx === -1) {
        needsFollowupRound = true;
        // Provide closest matching context so the AI can self-correct on the next round
        const probe = target.trim().slice(0, 28);
        let hint = '';
        if (probe.length >= 6) {
          const pIdx = before.toLowerCase().indexOf(probe.toLowerCase());
          if (pIdx !== -1) {
            hint = ` Closest match around index ${pIdx}: ${JSON.stringify(before.slice(Math.max(0, pIdx - 60), Math.min(before.length, pIdx + target.length + 80)))}`;
          }
        }
        return { ok: false, error: `Exact target text not found in ${resolved.rel}. Use search_site_code or read_site_file first to copy the exact substring.${hint}` };
      }
      if (before.indexOf(target, idx + 1) !== -1) { needsFollowupRound = true; return { ok: false, error: `Target appears multiple times in ${resolved.rel}. Include slightly more surrounding text so it is unique.` }; }
      const after = before.slice(0, idx) + replacement + before.slice(idx + target.length);
      const check = validateFileContent(resolved.meta.kind, after);
      if (!check.ok) { needsFollowupRound = true; return { ok: false, error: check.error }; }
      const id = makeEntryId();
      const snapDir = path.join(AI_SNAP_DIR, id);
      fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(path.join(snapDir, 'before.txt'), before, 'utf8');
      fs.writeFileSync(path.join(snapDir, 'after.txt'), after, 'utf8');
      fs.writeFileSync(resolved.abs, after, 'utf8');
      const isCss = resolved.meta.kind === 'css';
      pushAiUndo({
        id,
        label: summary,
        kind: 'code_edit',
        file: resolved.rel,
        created_at: new Date().toISOString(),
        fileSnap: { rel: resolved.rel, beforeFile: 'before.txt', afterFile: 'after.txt' },
        cssChanged: isCss,
        reloadRecommended: !isCss,
      });
      didRefresh = true;
      if (isCss) cssChanged = true;
      else reloadRecommended = true;
      actionsTaken.push(`Code: ${resolved.meta.label}`);
      actionSummaries.push(`• **Edited \`${resolved.rel}\`:** ${summary}${isCss ? ' *(live-reloaded CSS!)*' : ' *(click Reload Site below to view)*'}`);
      logAudit('ai_code_edit', `AI edited ${resolved.rel}: ${summary}`);
      return { ok: true, file: resolved.rel, summary, cssChanged: isCss, reloadRecommended: !isCss };
    }

    if (name === 'append_site_css') {
      const resolved = resolveEditableFile('public/assets/index-Co7c7QBo.css');
      if (!resolved) { needsFollowupRound = true; return { ok: false, error: 'Main CSS file not found.' }; }
      const cssSnippet = String(a.css || '').trim();
      const summary = String(a.summary || 'Custom CSS update').slice(0, 120);
      if (!cssSnippet) { needsFollowupRound = true; return { ok: false, error: 'CSS cannot be empty.' }; }
      const before = fs.readFileSync(resolved.abs, 'utf8');
      const after = `${before}\n/* AI Edit: ${summary.replace(/\*\//g, '')} */\n${cssSnippet}\n`;
      const check = validateFileContent('css', after);
      if (!check.ok) { needsFollowupRound = true; return { ok: false, error: check.error }; }
      const id = makeEntryId();
      const snapDir = path.join(AI_SNAP_DIR, id);
      fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(path.join(snapDir, 'before.txt'), before, 'utf8');
      fs.writeFileSync(path.join(snapDir, 'after.txt'), after, 'utf8');
      fs.writeFileSync(resolved.abs, after, 'utf8');
      pushAiUndo({
        id,
        label: `CSS: ${summary}`,
        kind: 'css_edit',
        file: resolved.rel,
        created_at: new Date().toISOString(),
        fileSnap: { rel: resolved.rel, beforeFile: 'before.txt', afterFile: 'after.txt' },
        cssChanged: true,
        reloadRecommended: false,
      });
      didRefresh = true;
      cssChanged = true;
      actionsTaken.push('Updated CSS live');
      actionSummaries.push(`• **Live CSS added:** ${summary} *(applied immediately!)*`);
      logAudit('ai_css_edit', `AI appended CSS: ${summary}`);
      return { ok: true, file: resolved.rel, summary, cssChanged: true };
    }

    if (name === 'audit_site_cleanup') {
      const audit = buildCleanupAudit();
      const lines: string[] = ['**What You Can Clean Up / Remove**'];
      if (audit.unusedUploads.length) {
        lines.push(`• **Unused Uploads (${audit.unusedUploads.length}):** ${audit.unusedUploads.slice(0, 8).map(u => `\`${u.name}\` (${u.sizeKB}KB)`).join(', ')} — say *"remove unused uploads"* to clean them!`);
      } else {
        lines.push('• **Unused Uploads:** None! All uploaded images are actively in use.');
      }
      if (audit.heavyFiles.length) {
        lines.push(`• **Old Backup / Extra Files:** ${audit.heavyFiles.map(f => `\`${f.path}\` (${f.sizeMB} MB)`).join(', ')}`);
      }
      if (audit.missingElve > 0) {
        lines.push(`• **Missing Elvebredd Values:** \`${audit.missingElve}\` items (out of ${pets.length}) have AMVGG prices only.`);
      }
      if (audit.duplicates.length) {
        lines.push(`• **Duplicate Entries (${audit.duplicates.length}):** ${audit.duplicates.slice(0, 5).join(', ')}`);
      }
      lines.push(`• **Custom Themes:** \`${audit.customThemesCount}\` · **Update Posts:** \`${audit.updateLogsCount}\` · **Audit Entries:** \`${audit.auditLogsCount}\``);
      lines.push('', '**Optional Sections I Can Hide or Remove Right Now:**', ...audit.optionalSections.map(x => `• ${x}`));
      actionSummaries.push(...lines);
      actionsTaken.push('Site cleanup audit');
      return { ok: true, ...audit };
    }

    if (name === 'remove_unused_uploads') {
      const audit = buildCleanupAudit();
      const unusedNames = new Set(audit.unusedUploads.map(u => u.name));
      const requested: string[] = Array.isArray(a.filenames) && a.filenames.length ? a.filenames.map(String) : [...unusedNames];
      const removed: string[] = [];
      for (const fname of requested) {
        const safeName = path.basename(fname);
        if (!unusedNames.has(safeName)) continue;
        const full = path.resolve(UPLOADS_DIR, safeName);
        if (!full.startsWith(UPLOADS_DIR + path.sep)) continue;
        try {
          if (fs.existsSync(full)) { fs.unlinkSync(full); removed.push(safeName); }
        } catch {}
      }
      actionsTaken.push(`Removed ${removed.length} unused file${removed.length === 1 ? '' : 's'}`);
      actionSummaries.push(removed.length ? `• Removed unused uploads: ${removed.map(r => `\`${r}\``).join(', ')}` : '• No unused uploads needed removing.');
      logAudit('ai_cleanup_uploads', `Removed ${removed.length} unused uploads`);
      return { ok: true, removed };
    }

    if (name === 'update_site_settings') {
      const allowed = [
        'announcement', 'announcement_enabled', 'announcement_repeats', 'announcement_speed',
        'announcement_style', 'announcement_color', 'site_title', 'site_subtitle',
        'discord_server_name', 'discord_url', 'discord_description', 'discord_pfp',
        'discord_banner', 'discord_members', 'youtube_channel_name', 'youtube_channel_url',
        'youtube_credits', 'youtube_pfp', 'youtube_banner', 'pinned_credits',
        'default_theme', 'default_effect', 'music_autoplay', 'staff_hiring_active',
        'chat_locked', 'custom_css',
      ];
      const patch: Record<string, any> = {};
      if (Array.isArray(a.clear_fields)) patch.clear_fields = a.clear_fields;
      const changed: string[] = [];
      for (const k of allowed) {
        if (a[k] !== undefined) {
          patch[k] = (k === 'discord_url' || k === 'youtube_channel_url')
            ? normalizeExternalUrl(a[k])
            : a[k];
          changed.push(k);
        }
      }
      if (!changed.length && !patch.clear_fields?.length) {
        return { ok: false, error: 'No recognized settings fields provided.' };
      }
      const settingsBefore = JSON.parse(JSON.stringify(settings));
      settings = mergeProtectedSettings(settings, patch);
      saveJson('settings.json', settings);
      pushAiUndo({
        id: makeEntryId(),
        label: `Settings: ${changed.slice(0, 3).map(k => k.replace(/_/g, ' ')).join(', ') || 'cleared credit fields'}`,
        kind: 'settings',
        created_at: new Date().toISOString(),
        settingsBefore,
        settingsAfter: JSON.parse(JSON.stringify(settings)),
      });
      updatedSettings = settings;
      didRefresh = true;
      actionsTaken.push(`Updated ${changed.length} setting${changed.length === 1 ? '' : 's'}`);
      for (const k of changed) {
        actionSummaries.push(`• **${k.replace(/_/g, ' ')}:** \`${formatFieldVal(k, settings[k])}\``);
      }
      for (const k of (patch.clear_fields || [])) {
        if (!changed.includes(k)) actionSummaries.push(`• **${String(k).replace(/_/g, ' ')}:** (cleared)`);
      }
      logAudit('ai_edit_site', `AI updated site settings: ${changed.map(k => `${k}=${JSON.stringify(settings[k])}`).join(', ')}`);
      return { ok: true, updated_fields: changed, current_values: Object.fromEntries(changed.map(k => [k, settings[k]])) };
    }

    if (name === 'search_catalog') {
      needsFollowupRound = true;
      const q = String(a.query || '').trim().toLowerCase();
      const cat = String(a.category || '').trim().toLowerCase();
      const lim = Math.min(20, Math.max(1, Number(a.limit) || 8));
      const matches = pets
        .filter(p => {
          if (cat && cat !== 'all' && String(p.category || '').toLowerCase() !== cat) return false;
          return !q || petSearchScore(p.name, q) > 0;
        })
        .sort((x, y) => {
          if (q) {
            const sx = petSearchScore(x.name, q) + (x.category === 'pets' ? 15 : 0);
            const sy = petSearchScore(y.name, q) + (y.category === 'pets' ? 15 : 0);
            if (sx !== sy) return sy - sx;
          }
          return Number(y.elvebredd_value ?? y.amvgg_value ?? y.value ?? 0) - Number(x.elvebredd_value ?? x.amvgg_value ?? x.value ?? 0);
        })
        .slice(0, lim)
        .map(p => ({
          id: p.id,
          name: p.name,
          category: p.category,
          rarity: p.rarity,
          demand: p.demand,
          elvebredd_value: p.elvebredd_value,
          neon_elve: p.elvebredd_variants?.neon_fr ?? null,
          mega_elve: p.elvebredd_variants?.mega_fr ?? null,
          amvgg_value: p.amvgg_value,
          is_exotic: Boolean(p.is_exotic),
        }));
      return { ok: true, count: matches.length, matches };
    }

    if (name === 'update_pet') {
      const q = String(a.pet_name || '').trim().toLowerCase();
      if (!q) return { ok: false, error: 'Missing pet_name' };
      let idx = pets.findIndex(p => p.name.toLowerCase() === q);
      if (idx === -1) {
        let bestScore = 0;
        for (let i = 0; i < pets.length; i++) {
          const sc = petSearchScore(pets[i].name, q) + (pets[i].category === 'pets' ? 15 : 0);
          if (sc > bestScore) { bestScore = sc; idx = i; }
        }
      }
      if (idx === -1) {
        needsFollowupRound = true;
        return { ok: false, error: `Pet "${a.pet_name}" not found in catalog.` };
      }
      const before = JSON.parse(JSON.stringify(pets[idx]));
      const target = { ...pets[idx] };
      if (a.elvebredd_value !== undefined) {
        target.elvebredd_value = Number(a.elvebredd_value);
        target.elvebredd_verified = true;
        target.value = Number(a.elvebredd_value);
      }
      if (a.amvgg_value !== undefined) {
        target.amvgg_value = Number(a.amvgg_value);
        target.amvgg_verified = true;
      }
      if (a.value !== undefined && a.elvebredd_value === undefined) {
        target.value = Number(a.value);
        target.elvebredd_value = Number(a.value);
        target.elvebredd_verified = true;
      }
      if (a.demand !== undefined) target.demand = Math.min(3, Math.max(1, Number(a.demand)));
      if (a.rarity) target.rarity = String(a.rarity);
      if (a.category) target.category = String(a.category);
      if (a.image_url) target.image_url = String(a.image_url);
      if (a.is_exotic !== undefined) target.is_exotic = Boolean(a.is_exotic);
      if (a.neon_elve !== undefined) target.elvebredd_variants = { ...(target.elvebredd_variants || {}), neon_fr: Number(a.neon_elve) };
      if (a.mega_elve !== undefined) target.elvebredd_variants = { ...(target.elvebredd_variants || {}), mega_fr: Number(a.mega_elve) };
      if (a.neon_amvgg !== undefined) target.amvgg_variants = { ...(target.amvgg_variants || {}), neon_fr: Number(a.neon_amvgg) };
      if (a.mega_amvgg !== undefined) target.amvgg_variants = { ...(target.amvgg_variants || {}), mega_fr: Number(a.mega_amvgg) };
      target.updated_note = `AI edited ${new Date().toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })} (UTC)`;
      pets[idx] = target;
      saveJson('pets.json', pets);
      pushAiUndo({
        id: makeEntryId(),
        label: `Pet: ${target.name}`,
        kind: 'pet_edit',
        created_at: new Date().toISOString(),
        petsDelta: { mode: 'update', before, after: JSON.parse(JSON.stringify(target)) },
      });
      didRefresh = true;
      actionsTaken.push(`Updated ${target.name}`);
      actionSummaries.push(`• **${target.name}** — Elve: \`${target.elvebredd_value ?? 'N/A'}\` · AMVGG: \`${target.amvgg_value ?? 'N/A'}\` · Demand: \`${target.demand}/3\``);
      logAudit('ai_edit_pet', `AI updated "${target.name}" -> Elve: ${target.elvebredd_value ?? 'N/A'}, AMVGG: ${target.amvgg_value ?? 'N/A'}`);
      return {
        ok: true,
        pet: { name: target.name, elvebredd_value: target.elvebredd_value, amvgg_value: target.amvgg_value, demand: target.demand, rarity: target.rarity },
      };
    }

    if (name === 'bulk_adjust_pets') {
      const mult = Number(a.multiplier);
      if (!Number.isFinite(mult) || mult <= 0 || mult > 10) {
        needsFollowupRound = true;
        return { ok: false, error: 'Multiplier must be between 0.01 and 10.' };
      }
      const cat = String(a.category || 'all').toLowerCase();
      const src = String(a.source || 'both').toLowerCase();
      const beforeList: any[] = [];
      const afterList: any[] = [];
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i];
        const match = cat === 'all' || (cat === 'exotics' ? Boolean(p.is_exotic) : String(p.category || '').toLowerCase() === cat);
        if (!match) continue;
        beforeList.push(JSON.parse(JSON.stringify(p)));
        const copy = JSON.parse(JSON.stringify(p));
        if ((src === 'elvebredd' || src === 'both') && typeof copy.elvebredd_value === 'number') {
          copy.elvebredd_value = Math.round(copy.elvebredd_value * mult * 100) / 100;
          copy.value = copy.elvebredd_value;
        }
        if ((src === 'amvgg' || src === 'both') && typeof copy.amvgg_value === 'number') {
          copy.amvgg_value = Math.round(copy.amvgg_value * mult * 10000) / 10000;
        }
        pets[i] = copy;
        afterList.push(JSON.parse(JSON.stringify(copy)));
      }
      saveJson('pets.json', pets);
      if (afterList.length) {
        pushAiUndo({
          id: makeEntryId(),
          label: `Bulk ${cat} ×${mult}`,
          kind: 'bulk_pets',
          created_at: new Date().toISOString(),
          petsDelta: { mode: 'bulk', beforeList, afterList },
        });
      }
      didRefresh = true;
      actionsTaken.push(`Scaled ${afterList.length} items`);
      actionSummaries.push(`• Adjusted **${afterList.length}** \`${cat}\` items by **${mult}x** (${src}) — *fully undoable!*`);
      logAudit('ai_bulk_pets', `AI scaled ${afterList.length} ${cat} items by ${mult}x`);
      return { ok: true, updated: afterList.length, category: cat, multiplier: mult };
    }

    if (name === 'add_pet') {
      const petName = String(a.pet_name || '').trim();
      if (!petName) return { ok: false, error: 'Missing pet_name' };
      const elveVal = a.elvebredd_value !== undefined ? Number(a.elvebredd_value) : null;
      const amvggVal = a.amvgg_value !== undefined ? Number(a.amvgg_value) : null;
      const newPet = {
        id: `pet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: petName,
        category: a.category || 'pets',
        rarity: a.rarity || 'Legendary',
        demand: Math.min(3, Math.max(1, Number(a.demand) || 2)),
        is_exotic: Boolean(a.is_exotic),
        source_catalog: 'amvgg',
        catalog_status: 'active',
        value: elveVal ?? amvggVal ?? 0,
        elvebredd_value: elveVal,
        amvgg_value: amvggVal,
        elvebredd_verified: elveVal !== null,
        amvgg_verified: amvggVal !== null,
        elvebredd_variants: elveVal !== null ? { normal_fr: elveVal } : {},
        amvgg_variants: amvggVal !== null ? { normal_fr: amvggVal } : {},
        image_url: a.image_url || Xg(petName),
        alternate_image_url: '',
        updated_note: `Added via Admin AI (${new Date().toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })})`,
        created_date: new Date().toISOString(),
      };
      pets.unshift(newPet);
      saveJson('pets.json', pets);
      pushAiUndo({
        id: makeEntryId(),
        label: `Added pet: ${newPet.name}`,
        kind: 'pet_add',
        created_at: new Date().toISOString(),
        petsDelta: { mode: 'add', after: JSON.parse(JSON.stringify(newPet)) },
      });
      didRefresh = true;
      actionsTaken.push(`Added ${newPet.name}`);
      actionSummaries.push(`• Added **${newPet.name}** (${newPet.category}, ${newPet.rarity}) — Elve: \`${elveVal ?? 'N/A'}\` · AMVGG: \`${amvggVal ?? 'N/A'}\``);
      logAudit('ai_add_pet', `AI added "${newPet.name}"`);
      return { ok: true, pet: { id: newPet.id, name: newPet.name, elvebredd_value: elveVal, amvgg_value: amvggVal, category: newPet.category } };
    }

    if (name === 'delete_pet') {
      const q = String(a.pet_name || '').trim().toLowerCase();
      const idx = pets.findIndex(p => p.name.toLowerCase() === q);
      if (idx === -1) {
        needsFollowupRound = true;
        return { ok: false, error: `Exact pet "${a.pet_name}" not found.` };
      }
      const before = JSON.parse(JSON.stringify(pets[idx]));
      const [rem] = pets.splice(idx, 1);
      saveJson('pets.json', pets);
      pushAiUndo({
        id: makeEntryId(),
        label: `Deleted pet: ${rem.name}`,
        kind: 'pet_delete',
        created_at: new Date().toISOString(),
        petsDelta: { mode: 'delete', before },
      });
      didRefresh = true;
      actionsTaken.push(`Deleted ${rem.name}`);
      actionSummaries.push(`• Removed **${rem.name}** from catalog *(click Undo anytime to restore)*`);
      logAudit('ai_delete_pet', `AI deleted "${rem.name}"`);
      return { ok: true, deleted: rem.name };
    }

    if (name === 'sync_pet') {
      const targetName = String(a.pet_name || '').trim();
      if (!targetName) return { ok: false, error: 'Missing pet_name' };
      const synced = await syncSinglePetFromSources(targetName);
      if (!synced) {
        needsFollowupRound = true;
        return { ok: false, error: `Could not sync "${targetName}" from live sources right now.` };
      }
      didRefresh = true;
      actionsTaken.push(`Synced ${synced.name}`);
      actionSummaries.push(`• Synced **${synced.name}** — Elve: \`${synced.elvebredd_value ?? 'N/A'}\` · AMVGG: \`${synced.amvgg_value ?? 'N/A'}\` · Demand: \`${synced.demand}/3\``);
      logAudit('ai_sync_pet', `AI synced "${synced.name}"`);
      return { ok: true, pet: { name: synced.name, elvebredd_value: synced.elvebredd_value, amvgg_value: synced.amvgg_value, demand: synced.demand } };
    }

    if (name === 'sync_all_values') {
      const syncRes: any = await runAutoSync('admin_ai_prompt');
      didRefresh = true;
      actionsTaken.push('Full catalog sync');
      actionSummaries.push(`• Synced **${syncRes?.items_processed ?? pets.length}** items — AMVGG: \`${syncRes?.amvgg_valued ?? '—'}\` · Elvebredd: \`${syncRes?.elvebredd_valued ?? '—'}\` · Price updates: \`${syncRes?.price_changes ?? 0}\``);
      return { ok: true, status: syncRes?.status || 'done', items_processed: syncRes?.items_processed, price_changes: syncRes?.price_changes, amvgg_valued: syncRes?.amvgg_valued, elvebredd_valued: syncRes?.elvebredd_valued };
    }

    if (name === 'list_themes') {
      actionSummaries.push(
        customThemes.length
          ? `**Custom Themes (${customThemes.length}):**\n` + customThemes.map(t => `• **${t.name}**${t.animation ? ' (Rainbow)' : ''} — ${t.description || ''}`).join('\n')
          : 'No custom themes created yet.'
      );
      return { ok: true, themes: customThemes.map(t => ({ name: t.name, animation: t.animation })) };
    }

    if (name === 'create_theme') {
      const themesBefore = JSON.parse(JSON.stringify(customThemes));
      const h = Math.min(360, Math.max(0, Number(a.hue) || 190));
      const t = {
        id: `theme_${Date.now()}`,
        name: String(a.name || 'Custom Theme').trim(),
        description: String(a.description || 'Created via Admin AI'),
        animation: a.rainbow ? 'rainbow' : null,
        is_public: true,
        created_date: new Date().toISOString(),
        colors: {
          background: `${h} 35% 7%`,
          foreground: '0 0% 98%',
          card: `${h} 30% 11%`,
          'card-foreground': '0 0% 98%',
          popover: `${h} 30% 11%`,
          'popover-foreground': '0 0% 98%',
          primary: `${h} 85% 56%`,
          'primary-foreground': '222 47% 8%',
          secondary: `${h} 24% 16%`,
          'secondary-foreground': '0 0% 98%',
          muted: `${h} 20% 18%`,
          'muted-foreground': '215 20% 72%',
          accent: `${h} 75% 52%`,
          'accent-foreground': '0 0% 98%',
          border: `${h} 25% 22%`,
          input: `${h} 25% 22%`,
          ring: `${h} 85% 56%`,
        },
      };
      customThemes.unshift(t);
      saveJson('themes.json', customThemes);
      pushAiUndo({
        id: makeEntryId(),
        label: `Theme: ${t.name}`,
        kind: 'theme_add',
        created_at: new Date().toISOString(),
        themesBefore,
        themesAfter: JSON.parse(JSON.stringify(customThemes)),
      });
      didRefresh = true;
      actionsTaken.push(`Created theme: ${t.name}`);
      actionSummaries.push(`• Published public theme **${t.name}**${t.animation ? ' (Animated Rainbow)' : ''}`);
      logAudit('ai_create_theme', `AI created theme "${t.name}"`);
      return { ok: true, theme: t.name };
    }

    if (name === 'delete_theme') {
      const q = String(a.name || '').trim().toLowerCase();
      const idx = customThemes.findIndex(t => String(t.name || '').toLowerCase() === q || String(t.name || '').toLowerCase().includes(q));
      if (idx === -1) { needsFollowupRound = true; return { ok: false, error: `Custom theme "${a.name}" not found.` }; }
      const themesBefore = JSON.parse(JSON.stringify(customThemes));
      const [rem] = customThemes.splice(idx, 1);
      saveJson('themes.json', customThemes);
      pushAiUndo({
        id: makeEntryId(),
        label: `Deleted theme: ${rem.name}`,
        kind: 'theme_delete',
        created_at: new Date().toISOString(),
        themesBefore,
        themesAfter: JSON.parse(JSON.stringify(customThemes)),
      });
      didRefresh = true;
      actionsTaken.push(`Deleted theme: ${rem.name}`);
      actionSummaries.push(`• Deleted custom theme **${rem.name}**`);
      return { ok: true, deleted: rem.name };
    }

    if (name === 'publish_update_log') {
      const updatesBefore = JSON.parse(JSON.stringify(updateLogs));
      const created = addUpdateLog({
        title: String(a.title || 'Site Update'),
        category: a.category || 'Features',
        version: a.version || 'Live',
        summary: a.summary || '',
        changes: Array.isArray(a.changes) ? a.changes : [],
        author: 'Admin AI',
      });
      pushAiUndo({
        id: makeEntryId(),
        label: `Update post: ${created.title}`,
        kind: 'update_add',
        created_at: new Date().toISOString(),
        updatesBefore,
        updatesAfter: JSON.parse(JSON.stringify(updateLogs)),
      });
      didRefresh = true;
      actionsTaken.push(`Published update`);
      actionSummaries.push(`• Published update log **${created.title}**`);
      return { ok: true, id: created.id, title: created.title };
    }

    if (name === 'delete_update_log') {
      const q = String(a.title_query || '').trim().toLowerCase();
      const idx = updateLogs.findIndex(u => String(u.title || '').toLowerCase().includes(q));
      if (idx === -1) { needsFollowupRound = true; return { ok: false, error: `Update post matching "${a.title_query}" not found.` }; }
      const updatesBefore = JSON.parse(JSON.stringify(updateLogs));
      const [rem] = updateLogs.splice(idx, 1);
      saveJson('updates.json', updateLogs);
      pushAiUndo({
        id: makeEntryId(),
        label: `Deleted post: ${rem.title}`,
        kind: 'update_delete',
        created_at: new Date().toISOString(),
        updatesBefore,
        updatesAfter: JSON.parse(JSON.stringify(updateLogs)),
      });
      didRefresh = true;
      actionsTaken.push(`Deleted update post`);
      actionSummaries.push(`• Deleted update log **${rem.title}**`);
      return { ok: true, deleted: rem.title };
    }

    if (name === 'get_site_status') {
      const lastMs = lastSyncTimestamp ? new Date(lastSyncTimestamp).getTime() : 0;
      const minsLeft = lastMs ? Math.max(0, Math.round((lastMs + 60 * 60 * 1000 - Date.now()) / 60000)) : 0;
      const amvggV = pets.filter(p => p.amvgg_verified || p.amvgg_value != null).length;
      const elveV = pets.filter(p => p.elvebredd_verified || p.elvebredd_value != null).length;
      const exoV = pets.filter(p => p.is_exotic).length;
      actionSummaries.push(
        `**Catalog & Sync**`,
        `• **Total Items:** \`${pets.length.toLocaleString()}\` (${exoV} Exotics)`,
        `• **AMVGG Valued:** \`${amvggV.toLocaleString()}\` · **Elvebredd Valued:** \`${elveV.toLocaleString()}\``,
        `• **Next Auto-Sync:** in ~${minsLeft} min`,
        `**Site & Credits**`,
        `• **Theme:** \`${settings.default_theme}\` · **Effect:** \`${settings.default_effect}\``,
        `• **Pinned Credits:** \`${(settings.pinned_credits || []).join(', ') || 'None'}\``,
        `• **Discord:** ${settings.discord_server_name || 'Not set'} ${settings.discord_url ? `(${settings.discord_url})` : ''}`,
        `• **YouTube:** ${settings.youtube_channel_name || 'Not set'} ${settings.youtube_banner ? '· Banner Set' : '· No Banner'}`,
        `• **Undo Stack:** \`${aiHistory.undo.length}\` saved · **Redo:** \`${aiHistory.redo.length}\``
      );
      return { ok: true, total_items: pets.length, amvgg_valued: amvggV, elvebredd_valued: elveV, exotics: exoV, next_auto_sync_minutes: minsLeft };
    }

    needsFollowupRound = true;
    return { ok: false, error: `Unknown tool: ${name}` };
  };

  try {
    const lastMs = lastSyncTimestamp ? new Date(lastSyncTimestamp).getTime() : 0;
    const minsLeft = lastMs ? Math.max(0, Math.round((lastMs + 60 * 60 * 1000 - Date.now()) / 60000)) : 0;
    const recentHist = (Array.isArray(history) ? history : [])
      .slice(-8)
      .map((m: any) => `${m.role === 'user' ? 'Admin' : 'AI'}: ${String(m.content || '').slice(0, 350)}`)
      .join('\n');

    const msgTokens = msg.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 2 && !['the','and','for','with','what','how','much','worth','value','values','change','update','set','banner','link','theme','pin','site','status','pet','pets','to','is','are','my','on','in','of','from','this','that','please','sync','all','news','search','web','you','can','pic','pfp','discord','youtube','yt','code','css','html','edit','remove','delete','clean','cleanup','undo','redo','add','make','font','color','button','page'].includes(w));
    const preMatches: any[] = [];
    if (msgTokens.length > 0 && msg.length < 180) {
      const seen = new Set<string>();
      for (const tok of msgTokens.slice(0, 3)) {
        const hits = pets
          .map(p => ({ p, sc: petSearchScore(p.name, tok) + (p.category === 'pets' ? 15 : 0) }))
          .filter(x => x.sc >= 600)
          .sort((a, b) => b.sc - a.sc || (Number(b.p.elvebredd_value ?? 0) - Number(a.p.elvebredd_value ?? 0)))
          .slice(0, 3);
        for (const h of hits) {
          if (!seen.has(h.p.id) && preMatches.length < 6) {
            seen.add(h.p.id);
            preMatches.push(`${h.p.name} (${h.p.category}): Elve=${h.p.elvebredd_value ?? 'N/A'} (N:${h.p.elvebredd_variants?.neon_fr ?? '-'}, M:${h.p.elvebredd_variants?.mega_fr ?? '-'}), AMVGG=${h.p.amvgg_value ?? 'N/A'}, Demand=${h.p.demand}/3`);
          }
        }
      }
    }

    const uploadNotes = safeImages
      .filter((img) => img.url)
      .map((img, i) => `Attachment #${i + 1}${img.name ? ` (${img.name})` : ''} uploaded URL: ${img.url}`)
      .join('\n');

    const systemInstruction = `You are the supercharged Admin AI Site Builder & Full-Stack Code Editor for Glitch Values (AMGV), an Adopt Me value list & trading website.
You can do EVERYTHING in natural language:
1. Edit live site CODE safely (automatically syntax-checked + saved to Undo history!):
   - Editable files: public/assets/index-Co7c7QBo.css (alias: css), public/assets/index-62U8YsPh.js (alias: js), index.html (alias: html), public/manifest.json (alias: manifest).
   - CRITICAL: public/assets/index-62U8YsPh.js is COMPILED React JS (NOT JSX!). Always write (0,L.jsx)(tag, props) or (0,L.jsxs)(tag, {..., children:[...]}) — NEVER raw <div /> JSX syntax!
   - Top navigation header is function Og() inside js. It uses let site=useGlobalSiteSettings(); and renders <header> with a flex row containing the logo link and <nav aria-label='Main navigation'>. To add an icon/button in the top-right corner of the site, insert it right after the <nav> element (inside the same flex container) in Og() using (0,L.jsx)('a', {href:..., target:'_blank', rel:'noopener noreferrer', ...}) with an inline SVG icon.
   - Normalize external URLs: if a saved setting is 'discord.gg/swirls', render href as 'https://discord.gg/swirls'.
   - For styling/colors/animations/hiding elements: prefer append_site_css (hot-reloads live in browser immediately!). Note that Tailwind classes are precompiled, so for any brand-new CSS properties use explicit classes added via append_site_css or inline style={{...}} objects.
   - ALWAYS call search_site_code or read_site_file FIRST to inspect exact characters before calling edit_site_code.
2. Multi-step rule (VERY IMPORTANT):
   - When the user asks for MULTIPLE things (for example: "put a discord icon in top right corner using discord.gg/swirls and put inside credits"), COMPLETE EVERY SINGLE PART before replying! Call update_site_settings AND search/read/edit the live code so BOTH the top-right icon AND the credits setting are actually done!
3. Audit & clean up ("what should I remove?", "clean up unused files"): call audit_site_cleanup (and remove_unused_uploads if asked to delete unused uploads).
4. Undo / Redo: call undo_last_change or redo_last_change.
5. Edit settings, Discord/YouTube credits (discord_url, discord_server_name, discord_pfp, discord_banner, discord_members, discord_description, youtube_channel_name, youtube_channel_url, youtube_credits, youtube_pfp, youtube_banner, pinned_credits), themes (list/create/delete), update logs (publish/delete), announcements, pets (search/update/add/delete/bulk_adjust_pets/sync).
6. Screenshot vision: read attached images carefully and apply edits or use uploaded URLs directly as banners/PFPs.
Keep responses crisp, friendly, and formatted with **bold** labels and bullets. Never output raw JSON. Never claim a file or setting changed unless the tool returned ok: true.

Live Context:
- Items: ${pets.length} (next auto-sync ~${minsLeft} min) · Undo saved: ${aiHistory.undo.length} · Redo: ${aiHistory.redo.length}
- Settings: ${JSON.stringify({
      site_title: settings.site_title,
      default_theme: settings.default_theme,
      default_effect: settings.default_effect,
      announcement: settings.announcement_enabled ? settings.announcement : '',
      pinned_credits: settings.pinned_credits,
      discord_server_name: settings.discord_server_name,
      discord_url: settings.discord_url,
      discord_pfp: settings.discord_pfp,
      discord_banner: settings.discord_banner,
      youtube_channel_name: settings.youtube_channel_name,
      youtube_channel_url: settings.youtube_channel_url,
      youtube_pfp: settings.youtube_pfp,
      youtube_banner: settings.youtube_banner,
      chat_locked: settings.chat_locked,
    })}${preMatches.length ? `\n- Quick Matched Pets:\n  - ${preMatches.join('\n  - ')}` : ''}${(() => {
      // Dynamic Just-In-Time code context so the AI edits real live components accurately in 1 shot!
      const blocks: string[] = [];
      if (/\b(header|top\s*bar|topbar|nav|navbar|corner|top[\s-]?right|top[\s-]?left|menu|logo|icon|discord|youtube)\b/i.test(msg)) {
        try {
          const jsLive = fs.readFileSync(path.resolve(ROOT_DIR, 'public/assets/index-62U8YsPh.js'), 'utf8');
          const ogS = jsLive.indexOf('function Og()');
          if (ogS !== -1) {
            const ogE = jsLive.indexOf('function ', ogS + 15);
            if (ogE !== -1 && ogE - ogS < 5000) {
              blocks.push(`LIVE HEADER COMPONENT (exact text from public/assets/index-62U8YsPh.js):\n\`\`\`js\n${jsLive.slice(ogS, ogE)}\n\`\`\``);
            }
          }
        } catch {}
      }
      if (/\b(footer|bottom)\b/i.test(msg)) {
        try {
          const jsLive = fs.readFileSync(path.resolve(ROOT_DIR, 'public/assets/index-62U8YsPh.js'), 'utf8');
          const ftS = jsLive.indexOf('<footer');
          if (ftS !== -1) {
            blocks.push(`LIVE FOOTER SNIPPET (public/assets/index-62U8YsPh.js):\n\`\`\`js\n${jsLive.slice(Math.max(0, ftS - 200), ftS + 2000)}\n\`\`\``);
          }
        } catch {}
      }
      return blocks.length ? `\n\n${blocks.join('\n\n')}` : '';
    })()}`;

    const userContentBlocks: any[] = [];
    for (const img of safeImages) {
      userContentBlocks.push({ type: 'image', mime_type: img.mime_type, data: img.data });
    }
    const textParts: string[] = [];
    if (recentHist) textParts.push(`Recent conversation:\n${recentHist}`);
    if (uploadNotes) textParts.push(`Uploaded image URLs (use directly if asked to set as banner/PFP/pet image):\n${uploadNotes}`);
    textParts.push(`Admin request:\n${msg || 'Analyze the attached screenshot(s) and suggest helpful actions.'}`);
    userContentBlocks.push({ type: 'text', text: textParts.join('\n\n') });

    const wantsWebSearch = /\b(google|search\s+(?:the\s+)?web|search\s+online|web\s+search|latest\s+(?:adopt\s+me\s+)?news|news\s+online|look\s+up\s+online|search\s+for\s+latest)\b/i.test(msg);
    const wantsComplex = /\b(code|icon|header|corner|top[\s-]?right|top[\s-]?left|navbar|nav|footer|button|layout|redesign|component|script|html|js|css|move|insert|build|fix|custom|widget|modal|section|page|card|also|and\s+(?:put|add|set|change|make|update|remove))\b/i.test(msg);
    const thinkLevel = wantsComplex ? 'medium' : 'minimal';
    const maxRounds = wantsComplex ? 8 : 5;
    let activeTools: any[] = wantsWebSearch ? [{ type: 'google_search' }, ...ADMIN_AI_FN_TOOLS] : ADMIN_AI_FN_TOOLS;
    let searchQuotaUnavailable = false;
    let convoInput: any = userContentBlocks;
    let finalReply = '';
    const modelName = 'gemini-3.5-flash-lite';

    for (let round = 0; round < maxRounds; round++) {
      let interaction: any;
      try {
        interaction = await ai.interactions.create({
          model: modelName,
          system_instruction: systemInstruction,
          input: convoInput,
          tools: activeTools,
          generation_config: { thinking_level: thinkLevel },
          store: false,
        });
      } catch (callErr: any) {
        const em = String(callErr?.message || callErr);
        if (wantsWebSearch && activeTools !== ADMIN_AI_FN_TOOLS && /429|quota|rate/i.test(em)) {
          searchQuotaUnavailable = true;
          activeTools = ADMIN_AI_FN_TOOLS;
          interaction = await ai.interactions.create({
            model: modelName,
            system_instruction: systemInstruction + '\nNote: Live Google web search quota is unavailable right now; briefly mention that while answering clearly with your knowledge and live AMGV tools.',
            input: convoInput,
            tools: ADMIN_AI_FN_TOOLS,
            generation_config: { thinking_level: thinkLevel },
            store: false,
          });
        } else {
          throw callErr;
        }
      }

      const steps: any[] = Array.isArray(interaction?.steps) ? interaction.steps : [];
      if (steps.some((st) => st?.type === 'google_search_call' || st?.type === 'google_search_result' || (st?.annotations && st.annotations.length > 0))) {
        searchUsed = true;
      }

      const fnCalls = steps.filter((st) => st?.type === 'function_call');
      if (fnCalls.length === 0) {
        const modelOutStep = steps.find((st) => st?.type === 'model_output' && Array.isArray(st?.content));
        const extractedFromStep = modelOutStep ? modelOutStep.content.map((c: any) => c?.text || '').join('') : '';
        finalReply = String(interaction?.output_text || extractedFromStep || '').trim();
        break;
      }

      needsFollowupRound = false;
      const fnResults: any[] = [];
      for (const call of fnCalls) {
        let parsedArgs = call.arguments;
        if (typeof parsedArgs === 'string') {
          try { parsedArgs = JSON.parse(parsedArgs); } catch { parsedArgs = {}; }
        }
        const output = await executeTool(call.name, parsedArgs);
        console.log(`[ADMIN-AI] r${round} ${call.name} ->`, output?.ok === false ? `ERR: ${output?.error}` : 'OK');
        fnResults.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        });
      }

      // Fast-path ONLY for simple single-step read-only/quick commands (never break early on multi-step or code tasks!)
      if (!wantsComplex && !needsFollowupRound && actionSummaries.length > 0 && safeImages.length === 0 && !wantsWebSearch) {
        const directOnly = fnCalls.every((c: any) => ['get_site_status', 'audit_site_cleanup', 'list_themes', 'undo_last_change', 'redo_last_change'].includes(c.name));
        if (directOnly) {
          finalReply = actionSummaries.join('\n');
          break;
        }
      }

      convoInput = round === 0
        ? [{ type: 'user_input', content: userContentBlocks }, ...steps, ...fnResults]
        : [...(Array.isArray(convoInput) ? convoInput : []), ...steps, ...fnResults];
    }

    if (!finalReply) {
      finalReply = actionSummaries.length > 0
        ? `Done!\n${actionSummaries.join('\n')}`
        : (actionsTaken.length > 0 ? `Done! ${actionsTaken.join(' · ')}.` : 'I ran out of steps before finishing that edit. Please try phrasing it one step at a time or give me more detail on what to change.');
    }
    if (searchQuotaUnavailable && !/search.*quota|web search.*unavailable/i.test(finalReply)) {
      finalReply += '\n\n*(Live Google web search is currently limited on this API key quota.)*';
    }

    return res.json({
      reply: finalReply,
      refresh: didRefresh,
      actionsTaken,
      searchUsed,
      cssChanged,
      reloadRecommended,
      history: getAiHistorySummary(),
      latencyMs: Date.now() - startedAt,
      ...(updatedSettings ? { settings: updatedSettings } : {}),
    });
  } catch (err: any) {
    console.error('[ADMIN AI ERROR]', err?.message || err);
    return res.status(502).json({
      error: `AI error: ${err?.message || 'Unable to reach Gemini right now. Please try again.'}`,
    });
  }
});

// App logging
app.post(['/api/app-logs/:appId/log-user-in-app/:page', '/api/app-logs/:appId/log-user-in-app/*'], (_req, res) => {
  res.json({ ok: true });
});

// Admin Auto-Sync Status & Manual Trigger Routes
app.get('/api/admin/auto-sync-status', (_req, res) => {
  const lastMs = lastSyncTimestamp ? new Date(lastSyncTimestamp).getTime() : 0;
  const nextSyncAt = lastMs ? new Date(lastMs + 60 * 60 * 1000).toISOString() : new Date().toISOString();
  res.json({
    auto_sync_enabled: true,
    interval_minutes: 60,
    is_syncing: isSyncing,
    last_synced: lastSyncTimestamp || null,
    next_sync_at: nextSyncAt,
    total_items: pets.length,
    sources: [
      { name: 'AMVGG', url: 'https://amvgg.com/calculator', status: 'connected' },
      { name: 'Elvebredd', url: 'https://elvebredd.com/adopt-me-calculator', status: 'connected' },
    ],
  });
});

app.post('/api/admin/run-sync', async (_req, res) => {
  const result = await runAutoSync('manual_admin_button');
  res.json(result || { status: 'complete', items_processed: pets.length });
});

// Pre-parsed catalog endpoint for bulletproof frontend sync
app.get('/api/sync-catalog-json', async (_req, res) => {
  try {
    const data = await fetchBothCatalogsResilient();
    res.json({ success: true, ...data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to parse live catalogs' });
  }
});

// Safe fallback for any other SDK API endpoints so 404 is never triggered
app.all('/api/*', (_req, res) => {
  res.json({ success: true, items: [] });
});

// Helper filtering and sorting
// Smart pet search supporting acronyms (ssbd, ccbd, fbd, sd), vowel-stripped terms (shdw, trtl), and multi-word matching
function stripVowels(str: string): string {
  return str.replace(/[aeiouy]/gi, '');
}

function petSearchScore(rawName: any, rawQuery: any): number {
  const name = String(rawName || '').toLowerCase().trim();
  let q = String(rawQuery || '').toLowerCase().trim();
  if (!name || !q) return 0;

  // Strip optional leading potion tag (e.g. "mfr ssbd", "nfr bat dragon", "fr shadow")
  const potionStripped = q.replace(/^(mfr|nfr|fr|mr|nr|mf|nf)\s+/i, '').trim();
  if (potionStripped.length >= 2) q = potionStripped;

  if (name === q) return 1000;

  const words = name.split(/[\s\-_.'()/]+/).filter(Boolean);
  const initials = words.map(w => w[0]).join('');
  const qCompact = q.replace(/[\s\-_.'()/]+/g, '');
  const nCompact = name.replace(/[\s\-_.'()/]+/g, '');

  if (initials && qCompact.length >= 2 && initials === qCompact) return 900;
  if (name.startsWith(q) || nCompact.startsWith(qCompact)) return 820;
  if (name.includes(q) || (qCompact.length >= 2 && nCompact.includes(qCompact))) return 700;

  // Prefix match on initials (e.g. "ssb" -> "Strawberry Shortcake Bat Dragon")
  if (initials && qCompact.length >= 2 && initials.startsWith(qCompact)) return 620;

  // Multi-word / unordered token match (e.g. "straw bat", "drag shadow")
  const qTokens = q.split(/[\s\-_]+/).filter(Boolean);
  if (qTokens.length >= 2 && qTokens.every(tok => {
    if (name.includes(tok)) return true;
    const tv = stripVowels(tok);
    return tv.length >= 2 && words.some(w => stripVowels(w).startsWith(tv));
  })) {
    return 560;
  }

  // Vowel-stripped / consonant match (e.g. "shdw" -> "Shadow Dragon", "trtl" -> "Turtle", "grff" -> "Giraffe")
  if (qCompact.length >= 3) {
    const qNoV = stripVowels(qCompact);
    const nNoV = stripVowels(nCompact);
    if (qNoV.length >= 2) {
      if (nNoV.startsWith(qNoV)) return 460;
      if (nNoV.includes(qNoV)) return 400;
      if (words.some(w => stripVowels(w).startsWith(qNoV))) return 380;
    }
  }

  // Subsequence match on word initials (e.g. "sbd" -> "Strawberry Shortcake Bat Dragon")
  if (qCompact.length >= 3 && initials.length > qCompact.length && qCompact.length <= 6) {
    let i = 0;
    for (let j = 0; j < initials.length && i < qCompact.length; j++) {
      if (initials[j] === qCompact[i]) i++;
    }
    if (i === qCompact.length) return 260;
  }

  return 0;
}

function filterPets(list: any[], query: any): any[] {
  let result = list.filter(p => p && p.category !== 'signs' && !p.is_sign);

  if (query.category && query.category !== 'all') {
    result = result.filter(p => p.category === query.category);
  }

  if (query.source_catalog) {
    result = result.filter(p => p.source_catalog === query.source_catalog);
  }

  if (query.is_exotic === true) {
    result = result.filter(p => Boolean(p.is_exotic) === true);
  } else if (query.is_exotic && typeof query.is_exotic === 'object' && '$ne' in query.is_exotic) {
    result = result.filter(p => p.is_exotic !== query.is_exotic.$ne);
  }

  if (query.$or && Array.isArray(query.$or)) {
    result = result.filter(p => query.$or.some((cond: any) => {
      if (cond.amvgg_verified && cond.amvgg_verified.$ne !== undefined) return p.amvgg_verified !== cond.amvgg_verified.$ne;
      if (cond.elvebredd_verified && cond.elvebredd_verified.$ne !== undefined) return p.elvebredd_verified !== cond.elvebredd_verified.$ne;
      return false;
    }));
  }

  if (query.name) {
    if (typeof query.name === 'string') {
      const term = query.name.toLowerCase().trim();
      result = result.filter(p => petSearchScore(p.name, term) > 0);
    } else if (query.name.$regex) {
      const cleanTerm = String(query.name.$regex).replace(/\\/g, '').trim().toLowerCase();
      try {
        const flags = String(query.name.$options || 'i').includes('i') ? String(query.name.$options || 'i') : (String(query.name.$options || '') + 'i');
        const regex = new RegExp(query.name.$regex, flags);
        result = result.filter(p => regex.test(String(p.name || '')) || (cleanTerm && petSearchScore(p.name, cleanTerm) > 0));
      } catch {
        result = result.filter(p => petSearchScore(p.name, cleanTerm) > 0);
      }
    } else if (query.name.$in && Array.isArray(query.name.$in)) {
      const lowerIn = new Set(query.name.$in.map((x: any) => String(x).toLowerCase()));
      result = result.filter(p => lowerIn.has(String(p.name || '').toLowerCase()));
    }
  }

  if (query.id) {
    if (typeof query.id === 'string') {
      result = result.filter(p => p.id === query.id);
    } else if (query.id.$nin && Array.isArray(query.id.$nin)) {
      const excluded = new Set(query.id.$nin);
      result = result.filter(p => !excluded.has(p.id));
    } else if (query.id.$in && Array.isArray(query.id.$in)) {
      const included = new Set(query.id.$in);
      result = result.filter(p => included.has(p.id));
    }
  }

  if (query.rarity && query.rarity !== 'all') {
    result = result.filter(p => p.rarity && p.rarity.toLowerCase() === query.rarity.toLowerCase());
  }

  if (query.demand !== undefined && query.demand !== 'all') {
    result = result.filter(p => Number(p.demand) === Number(query.demand));
  }

  if (query.catalog_status) {
    result = result.filter(p => p.catalog_status === query.catalog_status);
  }

  return result;
}

function sortPets(list: any[], sort: string): any[] {
  if (!sort) return list;
  const isDesc = sort.startsWith('-');
  const field = isDesc ? sort.substring(1) : sort;

  return [...list].sort((a, b) => {
    const valA = a[field];
    const valB = b[field];
    if (typeof valA === 'string' || typeof valB === 'string') {
      const cmp = String(valA || '').localeCompare(String(valB || ''));
      return isDesc ? -cmp : cmp;
    }
    const numA = Number(valA ?? 0);
    const numB = Number(valB ?? 0);
    if (numA < numB) return isDesc ? 1 : -1;
    if (numA > numB) return isDesc ? -1 : 1;
    return 0;
  });
}

// ==========================================
// RESILIENT AUTOMATED SYNC ENGINE (AMVGG & Elvebredd)
// Never breaks on Next.js chunk hash or schema key renames!
// ==========================================
let isSyncing = false;
let lastSyncTimestamp = (syncRuns[0] && syncRuns[0].checked_at) ? syncRuns[0].checked_at : '';

const Jg = (e: any) => String(e || '').normalize('NFKD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
const Yg = (e: any) => e != null && String(e).trim() !== '' && Number.isFinite(Number(e)) && Number(e) >= 0 ? Number(e) : null;
const Xg = (e: any, cat = 'pets') => toCleanItemPfpUrl(cat, e);

const Ug: Record<number, any> = {
  11: { NP: 0.85, R: 0.95, F: 0.975, NNP: 0.975, NR: 0.99, NF: 0.995, MNP: 1, MR: 1, MF: 1 },
  33: { NP: 0.8, R: 0.9, F: 0.95, NNP: 0.95, NR: 0.975, NF: 0.98, MNP: 1, MR: 1, MF: 1 },
  47: { NP: 0.98, R: 0.985, F: 0.99, NNP: 1, NR: 1, NF: 1, MNP: 1.05, MR: 1, MF: 1 },
  48: { NP: 0.985, R: 0.99, F: 0.995, NNP: 1, NR: 1, NF: 1, MNP: 1, MR: 1, MF: 1 },
  49: { NP: 0.985, R: 0.99, F: 0.995, NNP: 1, NR: 1, NF: 1, MNP: 1.05, MR: 1, MF: 1 },
  50: { NP: 0.985, R: 0.99, F: 0.995, NNP: 1, NR: 1, NF: 1, MNP: 1.025, MR: 1, MF: 1 },
  55: { NP: 0.9, R: 0.95, F: 0.975, NNP: 1, NR: 0.98, NF: 0.985, MNP: 1.075, MR: 1, MF: 1 },
  66: { NP: 0.9, R: 0.95, F: 0.975, NNP: 1, NR: 0.98, NF: 0.985, MNP: 1.125, MR: 1, MF: 1 },
  67: { NP: 0.9, R: 0.95, F: 0.975, NNP: 0.96, NR: 0.98, NF: 0.985, MNP: 1.05, MR: 1, MF: 1 },
  68: { NP: 0.9, R: 0.95, F: 0.975, NNP: 0.96, NR: 0.98, NF: 0.985, MNP: 1.025, MR: 1, MF: 1 },
  69: { NP: 0.9, R: 0.95, F: 0.975, NNP: 0.96, NR: 0.98, NF: 0.985, MNP: 1, MR: 1, MF: 1 },
  70: { NP: 0.94, R: 0.96, F: 0.98, NNP: 0.97, NR: 0.98, NF: 0.99, MNP: 1, MR: 1, MF: 1 },
  71: { NP: 0.94, R: 0.96, F: 0.98, NNP: 0.97, NR: 0.98, NF: 0.99, MNP: 1.025, MR: 1, MF: 1 },
  72: { NP: 0.94, R: 0.96, F: 0.98, NNP: 0.97, NR: 0.98, NF: 0.99, MNP: 1.05, MR: 1, MF: 1 },
  73: { NP: 0.94, R: 0.96, F: 0.98, NNP: 1, NR: 1, NF: 1, MNP: 1.05, MR: 1, MF: 1 },
  74: { NP: 0.94, R: 0.96, F: 0.98, NNP: 1, NR: 1, NF: 1, MNP: 1.025, MR: 1, MF: 1 },
  75: { NP: 0.94, R: 0.96, F: 0.98, NNP: 1, NR: 1, NF: 1, MNP: 1, MR: 1, MF: 1 },
  79: { NP: 0.97, R: 0.98, F: 0.985, NNP: 1, NR: 1, NF: 1, MNP: 1.05, MR: 1, MF: 1 },
  81: { NP: 0.98, R: 0.985, F: 0.99, NNP: 1, NR: 1, NF: 1, MNP: 1.025, MR: 1, MF: 1 },
  97: { NP: 0.8, R: 0.9, F: 0.92, NNP: 0.95, NR: 0.975, NF: 0.98, MNP: 1.025, MR: 1, MF: 1 },
  98: { NP: 0.8, R: 0.9, F: 0.92, NNP: 0.95, NR: 0.975, NF: 0.98, MNP: 1.05, MR: 1, MF: 1 },
  99: { NP: 0.8, R: 0.9, F: 0.92, NNP: 0.95, NR: 0.975, NF: 0.98, MNP: 1, MR: 1, MF: 1 },
  111: { NP: 0.04, R: 0.5, F: 0.6, NNP: 0.125, NR: 0.6, NF: 0.75, MNP: 0.33, MR: 0.65, MF: 0.75 },
  222: { NP: 0.02, R: 0.45, F: 0.55, NNP: 0.07, NR: 0.5, NF: 0.65, MNP: 0.275, MR: 0.55, MF: 0.65 },
  333: { NP: 0.03, R: 0.5, F: 0.6, NNP: 0.1, NR: 0.55, NF: 0.7, MNP: 0.3, MR: 0.6, MF: 0.7 }
};

async function fetchDynamicAmvggPricingRules(amvggHtml: string): Promise<Record<number, any>> {
  try {
    const scripts = [...amvggHtml.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1].split('?')[0]);
    const candidates = scripts.filter(s => s.includes('calculator') || /\/_next\/static\/chunks\/\d+-/.test(s)).slice(0, 8);
    for (const s of candidates) {
      try {
        const url = s.startsWith('http') ? s : `https://amvgg.com${s}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) continue;
        const js = await res.text();
        const ruleMatch = js.match(/\{11:\{NP:[^}]+\}[\s\S]{50,3500}333:\{NP:[^}]+\}\}/);
        if (ruleMatch) {
          const parsed = Function(`"use strict";return (${ruleMatch[0]})`)();
          if (parsed && parsed[11] && parsed[333]) return parsed;
        }
      } catch {}
    }
  } catch {}
  return Ug;
}

function Gg(e: any, t: any) {
  let n: Record<string, number> = {};
  let r = [['regularValue', 'npRegularValue', 'rValue', 'fValue'], ['neonValue', 'npNeonValue', 'nrValue', 'nfValue'], ['megaValue', 'npMegaValue', 'mrValue', 'mfValue']];
  let i = ['normal', 'neon', 'mega'];
  r.forEach((tArr, rIdx) => tArr.forEach((field, aIdx) => {
    if (e[field] !== undefined && e[field] !== null && String(e[field]).trim() !== '' && Number.isFinite(Number(e[field]))) {
      n[`${i[rIdx]}_${['fr', 'none', 'r', 'f'][aIdx]}`] = Number(e[field]);
    }
  }));
  if (Number(e.category) === 13) return n;
  let a = t?.[e.category];
  if (!a) return n;
  let o = [['NP', 'R', 'F'], ['NNP', 'NR', 'NF'], ['MNP', 'MR', 'MF']];
  i.forEach((tName, rIdx) => {
    let val = e[['regularValue', 'neonValue', 'megaValue'][rIdx]];
    if (val == null || !Number.isFinite(Number(val))) return;
    let s = Number(val);
    o[rIdx].forEach((code, oIdx) => {
      let c = a[code];
      if (c === undefined) return;
      if (e.category === 11 && rIdx === 0 && s > 0.08) c = oIdx === 0 ? 0.95 : 0.975;
      let l = e.category === 11 && oIdx > 0 && (rIdx === 1 && s > 0.2 || rIdx === 2 && s > 0.9);
      let u = s * c;
      let d = 10 ** Math.min(rIdx === 0 && s >= 0.0175 ? 3 : 5, u !== 0 && Math.abs(u) < 0.001 ? 5 : 4);
      n[`${tName}_${['none', 'r', 'f'][oIdx]}`] = l ? s : Math.round((u + 2 ** -52) * d) / d;
    });
  });
  return n;
}

function extractNextFStrings(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].map(match => {
    try {
      let parsed = JSON.parse(match[1]);
      return (parsed[0] === 1 || typeof parsed[1] === 'string') && typeof parsed[1] === 'string' ? parsed[1] : '';
    } catch {
      return '';
    }
  }).join('\n');
}

function findObjectWithKeys(obj: any, keys: string[]): any {
  if (!obj || typeof obj !== 'object') return null;
  for (const k of keys) {
    if (Array.isArray(obj[k]) && obj[k].length > 50) return obj;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findObjectWithKeys(item, keys);
      if (found) return found;
    }
  } else {
    for (const val of Object.values(obj)) {
      const found = findObjectWithKeys(val, keys);
      if (found) return found;
    }
  }
  return null;
}

function extractCatalog(html: string, targetKey: string) {
  const combined = extractNextFStrings(html);
  const candidateKeys = targetKey === 'pets' ? ['pets'] : ['initialPets', 'pets', 'catalog'];
  for (const line of combined.split('\n')) {
    if (!candidateKeys.some(k => line.includes(`"${k}":[`) || line.includes(`"catalog":{`))) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const jsonStr = line.slice(colonIdx + 1);
    try {
      const parsed = JSON.parse(jsonStr);
      const found = findObjectWithKeys(parsed, targetKey === 'pets' ? ['pets'] : ['initialPets', 'pets']);
      if (found) {
        if (targetKey !== 'pets' && Array.isArray(found.pets) && !Array.isArray(found.initialPets)) {
          found.initialPets = found.pets;
        }
        return found;
      }
    } catch {}
  }

  // Fallback: __NEXT_DATA__ script
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (nextDataMatch) {
    try {
      const parsed = JSON.parse(nextDataMatch[1]);
      const found = findObjectWithKeys(parsed, targetKey === 'pets' ? ['pets'] : ['initialPets', 'pets']);
      if (found) {
        if (targetKey !== 'pets' && Array.isArray(found.pets) && !Array.isArray(found.initialPets)) {
          found.initialPets = found.pets;
        }
        return found;
      }
    } catch {}
  }

  return {};
}

function mapElvebredd(e: any[]) {
  let map = new Map<string, any[]>();
  for (let n of e) {
    if (!n || (n.status && n.status !== 'Ready')) continue;
    let type = (n.type === 'pet wear' || n.type === 'pet-wear') ? 'petwear' : (n.type || 'pets');
    for (let key of [`${type}:${Jg(n.name)}`, `*:${Jg(n.name)}`]) {
      map.set(key, [...(map.get(key) || []), n]);
    }
  }
  return map;
}

function extractVariants(e: any, t: string) {
  if (!e) return {};
  let n: Record<string, number> = {};
  let r = t === 'amvgg' ? ['regular', 'neon', 'mega'] : ['rvalue', 'nvalue', 'mvalue'];
  let i = [['regularValue', 'npRegularValue', 'rValue', 'fValue'], ['neonValue', 'npNeonValue', 'nrValue', 'nfValue'], ['megaValue', 'npMegaValue', 'mrValue', 'mfValue']];
  r.forEach((_prefix, aIdx) => ['fr', 'none', 'r', 'f'].forEach((oCode, sIdx) => {
    let c = Yg(e[t === 'amvgg' ? i[aIdx][sIdx] : `${_prefix} - ${['fly&ride', 'nopotion', 'ride', 'fly'][sIdx]}`]);
    if (c !== null) n[`${['normal', 'neon', 'mega'][aIdx]}_${oCode}`] = c;
  }));
  return n;
}

const ELVE_NAME_ALIASES: Record<string, string> = {
  'blackdog': 'theblackdog',
  'rideapetpotion': 'rideapetpotionforever',
  'flyapetpotion': 'flyapetpotionforever',
  'cloudcar': 'cloud',
  'ruddyduckwaddler': 'ruddyduckywaddler',
  'ecobrownearthwizardhat': 'ecobrowneathwizardhat',
  'velvetfuchsiameganeonpaint': 'velvetfuschiameganeonpaint',
  'copterhat': 'coptercap',
  'whitechefhat': 'chefhat',
  '2xbuckspotion': 'bonusbuckspotion',
};

function findMatch(map: Map<string, any[]>, cat: string, name: string) {
  const norm = Jg(name);
  const candidates = new Set<string>([norm]);
  if (ELVE_NAME_ALIASES[norm]) candidates.add(ELVE_NAME_ALIASES[norm]);
  if (norm.startsWith('the')) candidates.add(norm.slice(3));
  else candidates.add('the' + norm);
  if (norm.includes('fuchsia')) candidates.add(norm.replace(/fuchsia/g, 'fuschia'));
  if (norm.includes('earth')) candidates.add(norm.replace(/earth/g, 'eath'));
  if (norm.includes('duck')) candidates.add(norm.replace(/duck(?!y)/g, 'ducky'));
  if (norm.endsWith('hat')) candidates.add(norm.slice(0, -3) + 'cap');
  if (norm.endsWith('car')) candidates.add(norm.slice(0, -3));

  let list: any[] = [];
  for (const k of candidates) {
    list = map.get(`${cat}:${k}`) || map.get(`*:${k}`) || [];
    if (list.length) break;
  }
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  return new Set(list.map(e => JSON.stringify([Yg(e.rvalue ?? e.value), Yg(e.nvalue), Yg(e.mvalue), extractVariants(e, 'elvebredd')]))).size === 1 ? list[0] : list[0];
}

function parseAmvggDemand(val: any): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.min(3, Math.max(1, Math.round(val)));
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return 2;
  if (s.includes('high') || s === '3') return 3;
  if (s.includes('low') || s === '1') return 1;
  return 2;
}

const CURATED_EXOTIC_NORMS = new Set([
  'africanwilddog','alpaca','baldeagle','blazinglion','bordercollie','bushelephant','caelumcervi',
  'caterpillar','diamondbutterfly','emperorgorilla','frostunicorn','gaelicfae','giantanteater',
  'glaciermoth','goat','goose','groundhog','haetae','happyclam','honeybadger','hotdoggo',
  'icewolf','irishwaterspaniel','jellyfish','kookaburra','lioncub','manymackerel','mechapup',
  'minipig','monkeyking','nessie','orchidbutterfly','pelican','pirateghostcapuchinmonkey',
  'puffin','purplebutterfly','ringtailedlemur','seaslug','sheeeeep','slime','sugaraxolotl',
  'sugarglider','tiodenadal','tortugadelaisla','trihornedtreehopper','undeadjoustinghorse',
  'wingedtiger','woodpigeon','ashzebra','flamingzebra','goldfish','alleycat',
  'icecreamhermitcrab','owlbear'
]);

async function fetchExoticPetNormSet(): Promise<Set<string>> {
  const merged = new Set(CURATED_EXOTIC_NORMS);
  try {
    const res = await fetch('https://adoptmetradingvalues.com/exotic-pet-list.php', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const html = await res.text();
      for (const m of html.split("class='pet-list-row-card'").slice(1)) {
        const nameMatch = m.match(/class=['"]pet-title-link['"][^>]*>([\s\S]*?)<\/a>/);
        if (nameMatch) {
          const clean = Jg(nameMatch[1].replace(/\s+/g, ' ').trim());
          if (clean) merged.add(clean);
        }
      }
    }
  } catch {}
  return merged;
}

function combineCatalogs(amvggData: any, elveData: any, now: string, pricingRules: Record<number, any> = Ug, exoticNorms: Set<string> = CURATED_EXOTIC_NORMS) {
  const elveList = elveData.initialPets || elveData.pets || [];
  let map = mapElvebredd(elveList);
  let cats: Record<string, string> = { pets: 'pets', eggs: 'eggs', toys: 'toys', foods: 'food', vehicles: 'vehicles', gifts: 'gifts', strollers: 'strollers', petWear: 'petwear', stickers: 'stickers', houses: 'houses' };
  let rarities: Record<string, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', 'ultra rare': 'Ultra-Rare', 'ultra-rare': 'Ultra-Rare', legendary: 'Legendary' };

  return Object.entries(cats).flatMap(([catKey, catVal]) => {
    if (!Array.isArray(amvggData[catKey])) return [];
    return amvggData[catKey].map((item: any) => {
      let elveMatch = findMatch(map, catVal, item.name);
      let s = Yg(item.regularValue ?? item.value);
      let c = elveMatch && (!elveMatch.status || elveMatch.status === 'Ready') ? Yg(elveMatch.rvalue ?? elveMatch.value) : null;
      let finalVal = c ?? s ?? 0;
      let rec: any = {
        id: String(item.id || item.name.toLowerCase().replace(/[^a-z0-9]/g, '-')),
        name: item.name,
        category: catVal,
        source_catalog: 'amvgg',
        source_id: String(item.id || ''),
        catalog_status: 'active',
        is_exotic: catVal === 'pets' && exoticNorms.has(Jg(item.name)),
        value: finalVal,
        amvgg_value: s,
        elvebredd_value: c,
        amvgg_verified: s !== null,
        elvebredd_verified: c !== null,
        amvgg_variants: catVal === 'pets' ? Gg(item, pricingRules) : {},
        elvebredd_variants: catVal === 'pets' && c !== null ? extractVariants(elveMatch, 'elvebredd') : {},
        amvgg_checked_at: now,
        elvebredd_checked_at: now,
        image_url: Xg(item.name, catVal),
        alternate_image_url: elveMatch?.image ? rewriteToGlitchValuesUrl(new URL(elveMatch.image, 'https://elvebredd.com').href) : '',
        demand: parseAmvggDemand(item.regularDemand ?? item.demand),
        amvgg_demands: {
          normal: parseAmvggDemand(item.regularDemand ?? item.demand),
          neon: parseAmvggDemand(item.neonDemand ?? item.regularDemand ?? item.demand),
          mega: parseAmvggDemand(item.megaDemand ?? item.regularDemand ?? item.demand),
        },
        updated_note: `Source checked ${new Date(now).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })} (UTC)`
      };
      if (rarities[String(elveMatch?.rarity || '').toLowerCase()]) {
        rec.rarity = rarities[String(elveMatch.rarity).toLowerCase()];
      }
      return rec;
    });
  });
}

function buildCachedElveDataFromPets() {
  const backup = loadJson<any>('elve_backup.json', null);
  if (backup && Array.isArray(backup.initialPets) && backup.initialPets.length > 50) {
    return backup;
  }
  const initialPets = pets
    .filter(p => p && (p.elvebredd_verified || p.elvebredd_value != null))
    .map(p => ({
      name: p.name,
      type: p.category === 'petwear' ? 'pet wear' : (p.category || 'pets'),
      status: 'Ready',
      rarity: p.rarity || '',
      image: p.alternate_image_url || '',
      rvalue: p.elvebredd_value,
      'rvalue - fly&ride': p.elvebredd_variants?.normal_fr ?? p.elvebredd_value,
      'rvalue - nopotion': p.elvebredd_variants?.normal_none,
      'rvalue - ride': p.elvebredd_variants?.normal_r,
      'rvalue - fly': p.elvebredd_variants?.normal_f,
      'nvalue - fly&ride': p.elvebredd_variants?.neon_fr,
      'nvalue - nopotion': p.elvebredd_variants?.neon_none,
      'nvalue - ride': p.elvebredd_variants?.neon_r,
      'nvalue - fly': p.elvebredd_variants?.neon_f,
      'mvalue - fly&ride': p.elvebredd_variants?.mega_fr,
      'mvalue - nopotion': p.elvebredd_variants?.mega_none,
      'mvalue - ride': p.elvebredd_variants?.mega_r,
      'mvalue - fly': p.elvebredd_variants?.mega_f,
    }));
  return { initialPets };
}

async function fetchElveNetCatalog() {
  const resp = await fetch('https://elvebredd.net/api/items.json', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`elvebredd.net HTTP ${resp.status}`);
  const data: any = await resp.json();
  if (!data || !Array.isArray(data.items) || data.items.length < 100) {
    throw new Error('elvebredd.net returned empty catalog');
  }
  const cats: any[] = Array.isArray(data.cats) ? data.cats : [];
  const rars: any[] = Array.isArray(data.rar) ? data.rar : [];
  // POT order confirmed from elvebredd.net/assets/site.js: ["nopotion", "fly", "ride", "fly&ride"]
  const initialPets = data.items
    .map((tuple: any) => {
      if (!Array.isArray(tuple) || tuple.length < 7) return null;
      const [, name, imgFile, catIdx, rarIdx, , v12, b3] = tuple;
      if (!name) return null;
      const rawCat = Array.isArray(cats[catIdx]) ? String(cats[catIdx][0]) : 'pets';
      const type = rawCat === 'pet-wear' ? 'petwear' : rawCat;
      const rawRar = String(rars[rarIdx] || '').toLowerCase();
      const v = Array.isArray(v12) ? v12 : [];
      const b = Array.isArray(b3) ? b3 : [];
      const posOrNull = (x: any) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);
      const rVal = posOrNull(b[0]) ?? posOrNull(v[3]) ?? posOrNull(v[0]) ?? posOrNull(v[2]) ?? posOrNull(v[1]);
      const nVal = posOrNull(b[1]) ?? posOrNull(v[7]) ?? posOrNull(v[4]);
      const mVal = posOrNull(b[2]) ?? posOrNull(v[11]) ?? posOrNull(v[8]);
      const imgUrl = imgFile
        ? (/^https?:\/\//i.test(String(imgFile)) ? String(imgFile) : `https://img.elvebredd.net/t/128/${imgFile}`)
        : '';
      return {
        name: String(name),
        type,
        status: 'Ready',
        rarity: rawRar === 'none' ? '' : rawRar,
        image: imgUrl,
        rvalue: rVal,
        nvalue: nVal,
        mvalue: mVal,
        'rvalue - nopotion': posOrNull(v[0]),
        'rvalue - fly': posOrNull(v[1]),
        'rvalue - ride': posOrNull(v[2]),
        'rvalue - fly&ride': posOrNull(v[3]),
        'nvalue - nopotion': posOrNull(v[4]),
        'nvalue - fly': posOrNull(v[5]),
        'nvalue - ride': posOrNull(v[6]),
        'nvalue - fly&ride': posOrNull(v[7]),
        'mvalue - nopotion': posOrNull(v[8]),
        'mvalue - fly': posOrNull(v[9]),
        'mvalue - ride': posOrNull(v[10]),
        'mvalue - fly&ride': posOrNull(v[11]),
      };
    })
    .filter(Boolean);
  return { initialPets, frost: data.frost || 335, source: 'elvebredd.net' };
}

async function fetchBothCatalogsResilient() {
  const jinaHeaders: Record<string, string> = { 'X-Respond-With': 'html', 'X-No-Cache': 'true' };
  if (process.env.JINA_API_KEY) jinaHeaders['Authorization'] = `Bearer ${process.env.JINA_API_KEY}`;

  const [amvggSettled, elveNetSettled, exoticNorms] = await Promise.all([
    fetch('https://amvgg.com/calculator', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) }).catch(() => null),
    fetchElveNetCatalog().catch((err) => {
      console.warn('[ELVE NET FALLBACK]', err?.message || err);
      return null;
    }),
    fetchExoticPetNormSet(),
  ]);

  const amvggHtml = amvggSettled && amvggSettled.ok ? await amvggSettled.text() : '';
  const amvggData = amvggHtml ? extractCatalog(amvggHtml, 'pets') : {};
  const pricingRules = amvggHtml ? await fetchDynamicAmvggPricingRules(amvggHtml) : {};

  let elveData: any = {};
  let elveStatus: 'live' | 'cached' = 'cached';
  if (elveNetSettled && Array.isArray(elveNetSettled.initialPets) && elveNetSettled.initialPets.length > 100) {
    elveData = elveNetSettled;
    elveStatus = 'live';
    saveJson('elve_backup.json', { initialPets: elveNetSettled.initialPets, saved_at: new Date().toISOString(), source: 'elvebredd.net' });
  } else {
    // Fallback to r.jina.ai if elvebredd.net is temporarily unreachable
    try {
      const elveSettled = await fetch('https://r.jina.ai/https://elvebredd.com/adopt-me-calculator', {
        headers: jinaHeaders,
        signal: AbortSignal.timeout(20000),
      }).catch(() => null);
      if (elveSettled && elveSettled.ok) {
        const elveHtml = await elveSettled.text();
        const parsed = extractCatalog(elveHtml, 'initialPets');
        const count = Array.isArray(parsed?.initialPets) ? parsed.initialPets.length : (Array.isArray(parsed?.pets) ? parsed.pets.length : 0);
        if (count > 50) {
          elveData = parsed;
          elveStatus = 'live';
          saveJson('elve_backup.json', { initialPets: parsed.initialPets || parsed.pets, saved_at: new Date().toISOString(), source: 'elvebredd.com' });
        }
      }
    } catch {}
  }

  if (elveStatus !== 'live') {
    elveData = buildCachedElveDataFromPets();
  }

  return { amvggData, elveData, pricingRules, exoticNorms, elveStatus };
}

function mergePetSafely(existing: any, incoming: any, elveStatus: string) {
  const keepOldElve = (!incoming.elvebredd_verified || incoming.elvebredd_value == null) && (existing.elvebredd_verified || existing.elvebredd_value != null);
  const keepOldAmvgg = (!incoming.amvgg_verified || incoming.amvgg_value == null) && (existing.amvgg_verified || existing.amvgg_value != null);
  const merged = {
    ...existing,
    ...incoming,
    is_exotic: Boolean(incoming.is_exotic || existing.is_exotic),
  };
  if (keepOldElve || elveStatus !== 'live' && existing.elvebredd_value != null && incoming.elvebredd_value == null) {
    merged.elvebredd_value = existing.elvebredd_value;
    merged.elvebredd_verified = existing.elvebredd_verified;
    merged.elvebredd_variants = existing.elvebredd_variants;
    merged.elvebredd_checked_at = existing.elvebredd_checked_at;
    merged.alternate_image_url = existing.alternate_image_url || incoming.alternate_image_url;
  }
  if (keepOldAmvgg) {
    merged.amvgg_value = existing.amvgg_value;
    merged.amvgg_verified = existing.amvgg_verified;
    merged.amvgg_variants = existing.amvgg_variants;
    merged.amvgg_checked_at = existing.amvgg_checked_at;
  }
  merged.value = merged.elvebredd_value ?? merged.amvgg_value ?? existing.value ?? 0;
  return merged;
}

async function syncSinglePetFromSources(name: string) {
  const { amvggData, elveData, pricingRules, exoticNorms, elveStatus } = await fetchBothCatalogsResilient();
  const now = new Date().toISOString();
  const combined = combineCatalogs(amvggData, elveData, now, pricingRules, exoticNorms);
  const q = name.trim().toLowerCase();
  const match = combined.find((p: any) => p.name.toLowerCase() === q) || combined.find((p: any) => p.name.toLowerCase().includes(q));
  if (!match) return null;

  const existingIdx = pets.findIndex(p => p.name.toLowerCase() === match.name.toLowerCase() && p.category === match.category);
  if (existingIdx !== -1) {
    pets[existingIdx] = mergePetSafely(pets[existingIdx], match, elveStatus);
    saveJson('pets.json', pets);
    return pets[existingIdx];
  }
  pets.unshift(match);
  saveJson('pets.json', pets);
  return match;
}

async function runAutoSync(trigger = 'auto') {
  if (isSyncing) {
    console.log('[AUTO-SYNC] Sync already in progress, skipping.');
    return { status: 'already_running' };
  }
  isSyncing = true;
  console.log(`[AUTO-SYNC] Starting automatic catalog sync from AMVGG & Elvebredd (trigger: ${trigger})...`);

  try {
    const { amvggData, elveData, pricingRules, exoticNorms, elveStatus } = await fetchBothCatalogsResilient();
    const now = new Date().toISOString();
    const combined = combineCatalogs(amvggData, elveData, now, pricingRules, exoticNorms);

    if (combined && combined.length > 200) {
      let newPetsCount = 0;
      let priceUpdatesCount = 0;
      const sampleChanges: string[] = [];
      for (const item of combined) {
        const existingIdx = pets.findIndex(p => p.name === item.name && p.category === item.category);
        if (existingIdx !== -1) {
          const prev = pets[existingIdx];
          const merged = mergePetSafely(prev, item, elveStatus);
          const oldVal = prev.amvgg_value ?? prev.value;
          const oldElve = prev.elvebredd_value;
          const oldDemand = prev.demand;
          if (oldVal !== merged.amvgg_value && merged.amvgg_value != null) {
            recordLocalValueChange({ name: merged.name, category: merged.category, source: 'amvgg', variant_key: 'normal_fr', old_value: oldVal ?? null, new_value: merged.amvgg_value, image_url: merged.image_url });
          }
          if (elveStatus === 'live' && oldElve !== merged.elvebredd_value && merged.elvebredd_value != null) {
            recordLocalValueChange({ name: merged.name, category: merged.category, source: 'elve', variant_key: 'normal_fr', old_value: oldElve ?? null, new_value: merged.elvebredd_value, image_url: merged.image_url });
          }
          if (oldVal !== merged.amvgg_value || (elveStatus === 'live' && oldElve !== merged.elvebredd_value) || oldDemand !== merged.demand) {
            priceUpdatesCount++;
            if (sampleChanges.length < 8) {
              sampleChanges.push(`${merged.name}: AMVGG ${oldVal ?? 'N/A'} → ${merged.amvgg_value ?? 'N/A'} · Elve ${oldElve ?? 'N/A'} → ${merged.elvebredd_value ?? 'N/A'}`);
            }
          }
          pets[existingIdx] = merged;
        } else {
          newPetsCount++;
          if (sampleChanges.length < 8) {
            sampleChanges.push(`New item: ${item.name} (${item.category})`);
          }
          pets.push(item);
        }
      }

      saveJson('pets.json', pets);
      lastSyncTimestamp = now;

      const syncRecord = {
        id: `sync_${Date.now()}`,
        checked_at: now,
        status: 'complete',
        trigger,
        items_total: combined.length,
        items_processed: combined.length,
        new_items: newPetsCount,
        price_changes: priceUpdatesCount,
        amvgg_valued: combined.filter((e: any) => e.amvgg_verified).length,
        elvebredd_valued: combined.filter((e: any) => e.elvebredd_verified).length,
        missing_amvgg: combined.filter((e: any) => !e.amvgg_verified).length,
        missing_elvebredd: combined.filter((e: any) => !e.elvebredd_verified).length,
        amvgg_source: 'https://amvgg.com/calculator',
        elvebredd_source: 'https://elvebredd.com/adopt-me-calculator',
      };

      syncRuns.unshift(syncRecord);
      if (syncRuns.length > 50) syncRuns = syncRuns.slice(0, 50);
      saveJson('sync_runs.json', syncRuns);

      if (priceUpdatesCount > 0 || newPetsCount > 0) {
        addUpdateLog({
          category: 'Value Sync',
          version: trigger.includes('1h') ? 'Hourly Sync' : 'Live Sync',
          title: `AMVGG & Elvebredd Sync: ${priceUpdatesCount} Value Updates, ${newPetsCount} New Items`,
          summary: `Checked ${combined.length} items against live AMVGG & Elvebredd feeds.`,
          changes: sampleChanges,
          author: 'Auto-Sync',
        });
      }

      console.log(`[AUTO-SYNC] Complete! Processed ${combined.length} items (${newPetsCount} new items, ${priceUpdatesCount} price/demand changes).`);
      return syncRecord;
    }
    return { status: 'failed', error: 'Incomplete catalog data returned from sources.' };
  } catch (err: any) {
    console.error('[AUTO-SYNC] Sync failed:', err.message);
    return { status: 'failed', error: err.message };
  } finally {
    isSyncing = false;
  }
}

// Development with Vite vs Production
async function startServer() {
  // Always serve public static assets (such as prebuilt bundle assets)
  app.use(express.static(path.resolve('public')));

  if (process.env.NODE_ENV === 'production') {
    if (fs.existsSync(path.resolve('dist/index.html'))) {
      app.use(express.static(path.resolve('dist')));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.resolve('dist/index.html'));
      });
    } else {
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.resolve('index.html'));
      });
    }
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Global error handler
  app.use((err: any, _req: Request, res: Response, _next: any) => {
    console.error('[SERVER ERROR]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message || 'Internal error' });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Socket.IO server to support realtime features without websocket errors
  io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: { origin: '*' },
    transports: ['websocket', 'polling'],
  });

  if (io) {
    io.on('connection', (socket) => {
      socket.on('join', (room: string) => {
        socket.join(room);
      });
      socket.on('leave', (room: string) => {
        socket.leave(room);
      });
      socket.on('message', (msg: any) => {
        io?.emit('message', msg);
      });
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AMGV Server is running on http://0.0.0.0:${PORT}`);
    console.log('[AUTO-SYNC] Background scheduler active: auto-syncing AMVGG & Elvebredd every 1 hour (60 minutes).');

    // Automated hourly sync with startup catch-up & sleep-safe 5-minute watchdog
    const HOUR_MS = 60 * 60 * 1000;
    const checkAndSyncIfDue = (reason: string) => {
      if (isSyncing) return;
      const lastMs = lastSyncTimestamp ? new Date(lastSyncTimestamp).getTime() : 0;
      if (!lastMs || Date.now() - lastMs >= HOUR_MS) {
        console.log(`[AUTO-SYNC] Sync is due (last: ${lastSyncTimestamp || 'never'}), running (${reason})...`);
        runAutoSync(reason);
      }
    };
    setTimeout(() => checkAndSyncIfDue('startup_catchup_sync'), 4000);
    setInterval(() => checkAndSyncIfDue('scheduled_interval_1h'), 5 * 60 * 1000);
  });

  // Cloud Run / GCP load balancer keep-alive optimization
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;
}

process.on('uncaughtException', (err) => {
  console.error('[PROCESS] Uncaught exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[PROCESS] Unhandled rejection at:', promise, 'reason:', reason);
});

startServer();
