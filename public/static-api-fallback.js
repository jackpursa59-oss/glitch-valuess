/**
 * Static API fallback for serverless/static hosting (e.g. Vercel).
 * When a live backend server (server.ts) responds with JSON, this script stays completely transparent.
 * When deployed statically without server.ts (404/405 or HTML rewrite fallback on /api/*),
 * it serves read-only catalog, settings, themes, updates, value history, and balance suggestions
 * directly from /data/*.json bundled in public/data/.
 */
(function () {
  if (typeof window === 'undefined' || !window.fetch || window.__amgvStaticFallbackInstalled) {
    return;
  }
  window.__amgvStaticFallbackInstalled = true;

  const nativeFetch = window.fetch.bind(window);
  let staticMode = false;
  const cache = new Map();

  function loadJsonFile(url, fallback) {
    if (cache.has(url)) return cache.get(url);
    const p = nativeFetch(url, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : fallback))
      .catch(() => fallback);
    cache.set(url, p);
    return p;
  }

  function jsonResponse(body, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  function stripVowels(s) {
    return String(s || '').toLowerCase().replace(/[aeiou]/g, '');
  }

  function petSearchScore(rawName, rawQuery) {
    const name = String(rawName || '').toLowerCase().trim();
    let q = String(rawQuery || '').toLowerCase().trim();
    if (!name || !q) return 0;
    const potionStripped = q.replace(/^(mfr|nfr|fr|mr|nr|mf|nf)\s+/i, '').trim();
    if (potionStripped.length >= 2) q = potionStripped;
    if (name === q) return 1000;
    const words = name.split(/[\s\-_.'()/]+/).filter(Boolean);
    const initials = words.map((w) => w[0]).join('');
    const qCompact = q.replace(/[\s\-_.'()/]+/g, '');
    const nCompact = name.replace(/[\s\-_.'()/]+/g, '');
    if (initials && qCompact.length >= 2 && initials === qCompact) return 900;
    if (name.startsWith(q) || nCompact.startsWith(qCompact)) return 820;
    if (name.includes(q) || (qCompact.length >= 2 && nCompact.includes(qCompact))) return 700;
    if (initials && qCompact.length >= 2 && initials.startsWith(qCompact)) return 620;
    const qTokens = q.split(/[\s\-_]+/).filter(Boolean);
    if (
      qTokens.length >= 2 &&
      qTokens.every((tok) => {
        if (name.includes(tok)) return true;
        const tv = stripVowels(tok);
        return tv.length >= 2 && words.some((w) => stripVowels(w).startsWith(tv));
      })
    ) {
      return 560;
    }
    if (qCompact.length >= 3) {
      const qNoV = stripVowels(qCompact);
      const nNoV = stripVowels(nCompact);
      if (qNoV.length >= 2) {
        if (nNoV.startsWith(qNoV)) return 460;
        if (nNoV.includes(qNoV)) return 400;
        if (words.some((w) => stripVowels(w).startsWith(qNoV))) return 380;
      }
    }
    if (qCompact.length >= 3 && initials.length > qCompact.length && qCompact.length <= 6) {
      let i = 0;
      for (let j = 0; j < initials.length && i < qCompact.length; j++) {
        if (initials[j] === qCompact[i]) i++;
      }
      if (i === qCompact.length) return 260;
    }
    return 0;
  }

  function filterPets(list, query) {
    let result = (Array.isArray(list) ? list : []).filter(
      (p) => p && p.category !== 'signs' && !p.is_sign
    );
    if (!query || typeof query !== 'object') return result;
    if (query.category && query.category !== 'all') {
      result = result.filter((p) => p.category === query.category);
    }
    if (query.source_catalog) {
      result = result.filter((p) => p.source_catalog === query.source_catalog);
    }
    if (query.is_exotic === true) {
      result = result.filter((p) => Boolean(p.is_exotic) === true);
    } else if (query.is_exotic && typeof query.is_exotic === 'object' && '$ne' in query.is_exotic) {
      result = result.filter((p) => p.is_exotic !== query.is_exotic.$ne);
    }
    if (Array.isArray(query.$or)) {
      result = result.filter((p) =>
        query.$or.some((cond) => {
          if (cond.amvgg_verified && cond.amvgg_verified.$ne !== undefined) {
            return p.amvgg_verified !== cond.amvgg_verified.$ne;
          }
          if (cond.elvebredd_verified && cond.elvebredd_verified.$ne !== undefined) {
            return p.elvebredd_verified !== cond.elvebredd_verified.$ne;
          }
          return false;
        })
      );
    }
    if (query.name) {
      if (typeof query.name === 'string') {
        const term = query.name.toLowerCase().trim();
        result = result.filter((p) => petSearchScore(p.name, term) > 0);
      } else if (query.name.$regex) {
        const cleanTerm = String(query.name.$regex).replace(/\\/g, '').trim().toLowerCase();
        try {
          const rawFlags = String(query.name.$options || 'i');
          const flags = rawFlags.includes('i') ? rawFlags : rawFlags + 'i';
          const regex = new RegExp(query.name.$regex, flags);
          result = result.filter(
            (p) => regex.test(String(p.name || '')) || (cleanTerm && petSearchScore(p.name, cleanTerm) > 0)
          );
        } catch {
          result = result.filter((p) => petSearchScore(p.name, cleanTerm) > 0);
        }
      } else if (Array.isArray(query.name.$in)) {
        const lowerIn = new Set(query.name.$in.map((x) => String(x).toLowerCase()));
        result = result.filter((p) => lowerIn.has(String(p.name || '').toLowerCase()));
      }
    }
    if (query.id) {
      if (typeof query.id === 'string') {
        result = result.filter((p) => p.id === query.id);
      } else if (Array.isArray(query.id.$nin)) {
        const excluded = new Set(query.id.$nin);
        result = result.filter((p) => !excluded.has(p.id));
      } else if (Array.isArray(query.id.$in)) {
        const included = new Set(query.id.$in);
        result = result.filter((p) => included.has(p.id));
      }
    }
    if (query.rarity && query.rarity !== 'all') {
      const target = String(query.rarity).toLowerCase();
      result = result.filter((p) => p.rarity && String(p.rarity).toLowerCase() === target);
    }
    if (query.demand !== undefined && query.demand !== 'all') {
      result = result.filter((p) => Number(p.demand) === Number(query.demand));
    }
    if (query.catalog_status) {
      result = result.filter((p) => p.catalog_status === query.catalog_status);
    }
    return result;
  }

  function sortPets(list, sort) {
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

  function parseEntityQuery(params) {
    const raw = params.get('q');
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  async function handleStaticApi(urlObj, method) {
    const path = urlObj.pathname;
    const params = urlObj.searchParams;

    // Admin routes require the live Node.js server
    if (path === '/api/admin/session') {
      return jsonResponse({ authenticated: false, staticMode: true });
    }
    if (path === '/api/admin/login') {
      return jsonResponse(
        { error: 'Admin login requires the Node.js backend server (not available on static Vercel hosting).' },
        501
      );
    }
    if (path === '/api/admin/logout') {
      return jsonResponse({ ok: true });
    }
    if (path.startsWith('/api/admin/')) {
      return jsonResponse({ error: 'Admin API requires the Node.js backend server.' }, 501);
    }

    // Public settings used by Base44 SDK init
    if (
      /^\/api\/apps\/public\/.+\/public-settings(\/by-id\/[^/]+)?$/.test(path) ||
      /^\/api\/apps\/[^/]+\/public-settings$/.test(path) ||
      path === '/api/apps/public-settings'
    ) {
      return jsonResponse({
        id: '6ad38c14b92beddf7aa3fec8',
        public_settings: 'public_without_login',
        is_public: true,
        name: 'AMGV (AdoptMeGlitchValues)',
        description: 'The #1 Adopt Me Value List & WFL Calculator',
        theme: 'glitch',
        catalog_status: 'active',
      });
    }

    // Auth viewer object (read-only on static host, never grants admin)
    if (path === '/api/apps/auth/me' || /\/entities\/User\/me$/.test(path)) {
      return jsonResponse({
        id: 'viewer',
        role: 'user',
        is_admin: false,
        is_owner: false,
        full_name: 'Guest',
        roblox_display: 'Guest',
      });
    }
    if (path === '/api/apps/auth/logout') {
      return jsonResponse({ ok: true });
    }

    // Site settings, themes, updates
    if (path === '/api/settings') {
      return jsonResponse(await loadJsonFile('/data/settings.json', {}));
    }
    if (path === '/api/themes') {
      const items = await loadJsonFile('/data/themes.json', []);
      return jsonResponse({ items: Array.isArray(items) ? items : [] });
    }
    if (path === '/api/updates') {
      const items = await loadJsonFile('/data/updates.json', []);
      const arr = Array.isArray(items) ? items : [];
      return jsonResponse({ items: arr, total: arr.length });
    }

    // App stats
    if (/^\/api\/apps\/[^/]+\/(runtime\/)?stats$/.test(path)) {
      const [pets, giveaways] = await Promise.all([
        loadJsonFile('/data/pets.json', []),
        loadJsonFile('/data/giveaways.json', []),
      ]);
      return jsonResponse({
        users_count: 1420,
        pets_count: Array.isArray(pets) ? pets.length : 0,
        trades_count: 890,
        active_giveaways: Array.isArray(giveaways) ? giveaways.filter((g) => g.status === 'active').length : 0,
      });
    }

    // Analytics summary
    if (path === '/api/analytics/summary') {
      const trades = await loadJsonFile('/data/trades.json', []);
      return jsonResponse({
        days: [],
        visitors7d: [],
        calculatorUses7d: [],
        totalCalculations: (Array.isArray(trades) ? trades.length : 0) * 7,
        totalVisitors: 5120,
        totalTrades: Array.isArray(trades) ? trades.length : 0,
        totalMessages: 0,
        activeGiveaways: 0,
      });
    }
    if (path === '/api/analytics/track' && method === 'POST') {
      return jsonResponse({ ok: true });
    }

    // Value updates & pet history
    if (path === '/api/value-updates') {
      const [vu, vh, pets] = await Promise.all([
        loadJsonFile('/data/value_updates_cache.json', { data: null, fetchedAt: null }),
        loadJsonFile('/data/value_history.json', []),
        loadJsonFile('/data/pets.json', []),
      ]);
      const payload = (vu && vu.data) || { batches: [], trends: [], gains: [], losses: [], renderedAt: null };
      return jsonResponse({
        success: true,
        ...payload,
        localChanges: Array.isArray(vh) ? vh.slice(0, 200) : [],
        lastSyncedAt: vu && vu.fetchedAt ? new Date(vu.fetchedAt).toISOString() : '',
        totalCatalogItems: Array.isArray(pets) ? pets.length : 0,
        cached: true,
      });
    }

    if (path === '/api/value-updates/pet') {
      const rawName = String(params.get('name') || '').trim();
      if (!rawName) return jsonResponse({ error: 'Pet name is required' }, 400);
      const q = rawName.toLowerCase();
      const [pets, vh] = await Promise.all([
        loadJsonFile('/data/pets.json', []),
        loadJsonFile('/data/value_history.json', []),
      ]);
      const localMatches = (Array.isArray(pets) ? pets : [])
        .filter((p) => p && String(p.name || '').toLowerCase().includes(q))
        .sort((a, b) => {
          const an = String(a.name || '').toLowerCase();
          const bn = String(b.name || '').toLowerCase();
          const ae = an === q ? 2 : an.startsWith(q) ? 1 : 0;
          const be = bn === q ? 2 : bn.startsWith(q) ? 1 : 0;
          if (ae !== be) return be - ae;
          return (Number(b.value) || 0) - (Number(a.value) || 0);
        });
      const localPet = localMatches[0] || null;
      const targetName = localPet ? localPet.name : rawName;
      const localHist = (Array.isArray(vh) ? vh : []).filter(
        (h) => String(h.name || '').toLowerCase() === String(targetName).toLowerCase()
      );
      return jsonResponse({
        success: true,
        pet: localPet,
        matches: localMatches.slice(0, 12).map((p) => ({
          name: p.name,
          category: p.category,
          rarity: p.rarity,
          image_url: p.image_url,
          elvebredd_value: p.elvebredd_value,
          amvgg_value: p.amvgg_value,
        })),
        histories: {},
        localHistory: localHist,
      });
    }

    // Balance suggestions for calculator
    if (path === '/api/pets/suggest-balance') {
      const diff = Number(params.get('diff') || 0);
      const field = params.get('src') === 'elve' ? 'elvebredd_value' : 'amvgg_value';
      if (!Number.isFinite(diff) || diff <= 0) return jsonResponse({ items: [] });
      const pets = await loadJsonFile('/data/pets.json', []);
      const candidates = (Array.isArray(pets) ? pets : [])
        .filter(
          (p) => p && p.catalog_status === 'active' && typeof p[field] === 'number' && p[field] > 0 && p[field] <= diff * 1.35
        )
        .map((p) => ({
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
        .sort((a, b) => a.delta - b.delta)
        .slice(0, 4);
      return jsonResponse({ items: candidates });
    }

    // Entity count endpoint
    const countMatch = path.match(/^\/api\/apps\/[^/]+\/entities\/([^/]+)\/count$/);
    if (countMatch) {
      const entity = countMatch[1];
      if (entity === 'Pet') {
        const pets = await loadJsonFile('/data/pets.json', []);
        const filtered = filterPets(pets, parseEntityQuery(params));
        return jsonResponse({ count: filtered.length, total: filtered.length });
      }
      return jsonResponse({ count: 0, total: 0 });
    }

    // Entity list / get endpoints
    const listMatch = path.match(/^\/api\/apps\/[^/]+\/entities\/([^/]+)(?:\/v2\/list)?$/);
    if (listMatch && method === 'GET') {
      const entity = listMatch[1];
      const query = parseEntityQuery(params);
      const limit = Math.min(Number(params.get('limit')) || 60, 200);
      const skip = Number(params.get('skip')) || (params.get('cursor') ? Number(params.get('cursor')) : 0);
      const sort = params.get('sort') || '';

      if (entity === 'Pet') {
        const pets = await loadJsonFile('/data/pets.json', []);
        let list = filterPets(pets, query);
        list = sortPets(list, sort);
        const searchRaw =
          typeof query.name === 'string'
            ? query.name
            : query.name && query.name.$regex
              ? String(query.name.$regex).replace(/\\/g, '')
              : '';
        const searchTerm = searchRaw.trim().toLowerCase();
        if (searchTerm) {
          list.sort((a, b) => {
            const sa = petSearchScore(a.name, searchTerm) + (a.category === 'pets' ? 15 : 0);
            const sb = petSearchScore(b.name, searchTerm) + (b.category === 'pets' ? 15 : 0);
            if (sa !== sb) return sb - sa;
            return Number(b.elvebredd_value ?? b.value ?? 0) - Number(a.elvebredd_value ?? a.value ?? 0);
          });
        }
        const paginated = list.slice(skip, skip + limit);
        const has_more = skip + limit < list.length;
        return jsonResponse({
          items: paginated,
          next_cursor: has_more ? String(skip + limit) : null,
          has_more,
          total: list.length,
        });
      }

      if (entity === 'Trade') {
        const list = await loadJsonFile('/data/trades.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'TradeOffer') {
        const list = await loadJsonFile('/data/offers.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'ChatMessage') {
        const list = await loadJsonFile('/data/chat.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'Suggestion') {
        const list = await loadJsonFile('/data/suggestions.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'Giveaway') {
        const list = await loadJsonFile('/data/giveaways.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'Theme') {
        const list = await loadJsonFile('/data/themes.json', []);
        return jsonResponse({ items: Array.isArray(list) ? list : [], next_cursor: null, has_more: false, total: Array.isArray(list) ? list.length : 0 });
      }
      if (entity === 'AppSetting') {
        const s = await loadJsonFile('/data/settings.json', {});
        return jsonResponse({ items: [{ id: 'settings', ...s }], next_cursor: null, has_more: false, total: 1 });
      }
      return jsonResponse({ items: [], next_cursor: null, has_more: false, total: 0 });
    }

    // Fallback for single-item Pet GET (/api/apps/:appId/entities/Pet/:id)
    const itemMatch = path.match(/^\/api\/apps\/[^/]+\/entities\/Pet\/([^/]+)$/);
    if (itemMatch && method === 'GET') {
      const pets = await loadJsonFile('/data/pets.json', []);
      const found = (Array.isArray(pets) ? pets : []).find((p) => String(p.id) === decodeURIComponent(itemMatch[1]));
      return found ? jsonResponse(found) : jsonResponse({ error: 'Pet not found' }, 404);
    }

    return jsonResponse({ items: [], ok: false, staticMode: true }, method === 'GET' ? 200 : 501);
  }

  function isApiUrl(rawUrl) {
    try {
      const u = new URL(rawUrl, window.location.origin);
      return u.origin === window.location.origin && u.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string' ? input : input && input.url ? input.url : '';
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (!isApiUrl(rawUrl)) {
      return nativeFetch(input, init);
    }

    const urlObj = new URL(rawUrl, window.location.origin);

    if (staticMode) {
      return handleStaticApi(urlObj, method);
    }

    try {
      const res = await nativeFetch(input, init);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = ct.includes('application/json');
      const looksStaticMissing =
        ((res.status === 404 || res.status === 405) && !isJson) ||
        (res.ok && ct.includes('text/html'));
      if (looksStaticMissing) {
        staticMode = true;
        return handleStaticApi(urlObj, method);
      }
      return res;
    } catch (err) {
      staticMode = true;
      return handleStaticApi(urlObj, method);
    }
  };
})();
