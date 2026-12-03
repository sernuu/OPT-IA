const CACHE_KEY = "minishowdown-cache-v1";
const store = { list: [], moves: {}, pokemon: {} };

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) Object.assign(store, JSON.parse(raw));
  } catch (e) {}
}

function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(store));
  } catch (e) {}
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function getJson(url, tries = 3) {
  let lastError;
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (e) {
      lastError = e;
    }
    await wait(400 * (i + 1));
  }
  throw lastError;
}

async function runPool(items, limit, worker, onProgress) {
  let next = 0;
  let done = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
      done++;
      if (onProgress) onProgress(done, items.length);
    }
  });
  await Promise.all(runners);
}

function idFromUrl(url) {
  return Number(url.split("/").filter(Boolean).pop());
}

function prettyName(slug) {
  const special = {
    "nidoran-f": "Nidoran♀", "nidoran-m": "Nidoran♂", "mr-mime": "Mr. Mime",
    "farfetchd": "Farfetch'd", "ho-oh": "Ho-Oh", "deoxys-normal": "Deoxys"
  };
  if (special[slug]) return special[slug];
  return slug.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
}

function trimMove(m) {
  const meta = m.meta || {};
  const spanish = (m.names || []).find(n => n.language.name === "es");
  return {
    id: m.id,
    slug: m.name,
    name: spanish ? spanish.name : prettyName(m.name),
    type: m.type.name,
    cls: m.damage_class ? m.damage_class.name : "status",
    power: m.power,
    accuracy: m.accuracy,
    pp: m.pp || 5,
    priority: m.priority || 0,
    target: m.target ? m.target.name : "selected-pokemon",
    category: meta.category ? meta.category.name : null,
    ailment: meta.ailment ? meta.ailment.name : "none",
    ailmentChance: meta.ailment_chance || 0,
    critRate: meta.crit_rate || 0,
    drain: meta.drain || 0,
    healing: meta.healing || 0,
    flinch: meta.flinch_chance || 0,
    minHits: meta.min_hits || null,
    maxHits: meta.max_hits || null,
    statChance: meta.stat_chance || 0,
    stats: (m.stat_changes || []).map(s => ({ stat: API_STAT[s.stat.name], change: s.change })).filter(s => s.stat)
  };
}

async function loadBaseData(onProgress) {
  loadCache();
  if (store.list.length < MAX_POKEMON) {
    const list = await getJson(`${API}/pokemon?limit=${MAX_POKEMON}`);
    const typesById = {};
    await runPool(TYPES, 6, async type => {
      const data = await getJson(`${API}/type/${type}`);
      for (const entry of data.pokemon) {
        const id = idFromUrl(entry.pokemon.url);
        if (id > MAX_POKEMON) continue;
        typesById[id] = typesById[id] || [];
        typesById[id][entry.slot - 1] = type;
      }
    }, (done, total) => onProgress(done, total, "Tipos"));
    store.list = list.results.map(p => {
      const id = idFromUrl(p.url);
      return { id, slug: p.name, name: prettyName(p.name), types: (typesById[id] || ["normal"]).filter(Boolean) };
    });
    saveCache();
  }
  const missing = [];
  for (let id = 1; id <= MAX_MOVE_ID; id++) if (!store.moves[id]) missing.push(id);
  if (missing.length) {
    try {
      await runPool(missing, 20, async id => {
        store.moves[id] = trimMove(await getJson(`${API}/move/${id}`));
      }, (done, total) => onProgress(done, total, "Movimientos"));
    } finally {
      saveCache();
    }
  }
}

async function getPokemon(id) {
  if (store.pokemon[id]) return store.pokemon[id];
  const p = await getJson(`${API}/pokemon/${id}`);
  const stats = {};
  for (const s of p.stats) stats[API_STAT[s.stat.name]] = s.base_stat;
  const moves = [...new Set(
    p.moves
      .filter(m => m.version_group_details.some(v => GEN3_VERSION_GROUPS.has(v.version_group.name)))
      .map(m => idFromUrl(m.move.url))
      .filter(moveId => moveId <= MAX_MOVE_ID)
  )];
  const data = {
    id,
    slug: p.name,
    name: prettyName(p.name),
    types: [...p.types].sort((a, b) => a.slot - b.slot).map(t => t.type.name),
    stats,
    moves
  };
  store.pokemon[id] = data;
  saveCache();
  return data;
}
