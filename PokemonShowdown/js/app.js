const app = document.getElementById("app");
const overlay = document.getElementById("overlay");
const TEAM_KEY = "minishowdown-team-v1";
const STEP_DELAY = 600;

let team = loadTeam();
let battle = null;
let playing = false;
let filters = { text: "", type: "" };
let lastShown = { player: null, ai: null };

function loadTeam() {
  try {
    return JSON.parse(localStorage.getItem(TEAM_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveTeam() {
  try {
    localStorage.setItem(TEAM_KEY, JSON.stringify(team));
  } catch (e) {}
}

function typeBadge(type) {
  return `<span class="type" style="background:${TYPE_COLORS[type]}">${TYPE_NAMES[type] || type}</span>`;
}

function statusBadge(status) {
  const s = STATUS_LABELS[status];
  return s ? `<span class="status-badge" style="background:${s.color}">${s.text}</span>` : "";
}

function dex(id) {
  return "#" + String(id).padStart(3, "0");
}

function typeColors(types) {
  return `--c1:${TYPE_COLORS[types[0]]};--c2:${TYPE_COLORS[types[1] || types[0]]}`;
}

function showOverlay(html) {
  overlay.innerHTML = `<div class="modal">${html}</div>`;
  overlay.classList.remove("hidden");
}

function hideOverlay() {
  overlay.classList.add("hidden");
  overlay.innerHTML = "";
}

function flash(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

async function boot() {
  app.innerHTML = `
    <section class="loading">
      <h2>Cargando datos de PokéAPI…</h2>
      <div class="progress"><div id="bar"></div></div>
      <p id="load-text">Preparando…</p>
      <p class="muted">La primera vez tarda unos segundos. Después se guarda en tu navegador y carga al instante.</p>
    </section>`;
  try {
    await loadBaseData((done, total, label) => {
      document.getElementById("bar").style.width = `${Math.round(done / total * 100)}%`;
      document.getElementById("load-text").textContent = `${label}: ${done}/${total}`;
    });
    renderBuilder();
  } catch (e) {
    app.innerHTML = `
      <section class="loading">
        <h2>No se han podido descargar los datos</h2>
        <p class="muted">La primera vez necesitas conexión a internet para leer PokéAPI. (${e.message})</p>
        <button class="btn primary" id="retry">Reintentar</button>
      </section>`;
    document.getElementById("retry").onclick = boot;
  }
}

function renderBuilder() {
  battle = null;
  app.innerHTML = `
    <section class="builder">
      <div class="panel">
        <div class="panel-head">
          <h2>Pokédex</h2>
          <div class="filters">
            <input id="search" placeholder="Buscar por nombre o número" value="${filters.text}">
            <select id="type-filter">
              <option value="">Todos los tipos</option>
              ${TYPES.map(t => `<option value="${t}" ${filters.type === t ? "selected" : ""}>${TYPE_NAMES[t]}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="dex-grid" id="dex-grid"></div>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>Tu equipo <span id="team-count" class="muted"></span></h2>
          <div class="team-buttons">
            <button class="btn" id="random-team">Equipo aleatorio</button>
            <button class="btn" id="clear-team">Vaciar</button>
          </div>
        </div>
        <div class="team-list" id="team-list"></div>
        <button class="btn primary big" id="start">¡Combatir!</button>
      </div>
    </section>`;

  document.getElementById("search").addEventListener("input", e => {
    filters.text = e.target.value;
    renderDex();
  });
  document.getElementById("type-filter").addEventListener("change", e => {
    filters.type = e.target.value;
    renderDex();
  });
  document.getElementById("dex-grid").addEventListener("click", e => {
    const card = e.target.closest(".dex-card");
    if (card) addMember(Number(card.dataset.id), card);
  });
  document.getElementById("team-list").addEventListener("click", e => {
    const remove = e.target.closest("[data-remove]");
    if (!remove) return;
    team.splice(Number(remove.dataset.remove), 1);
    saveTeam();
    renderTeam();
  });
  document.getElementById("team-list").addEventListener("change", e => {
    const select = e.target.closest("select[data-member]");
    if (!select) return;
    team[Number(select.dataset.member)].moves[Number(select.dataset.slot)] = Number(select.value);
    saveTeam();
  });
  document.getElementById("random-team").addEventListener("click", generateRandomTeam);
  document.getElementById("clear-team").addEventListener("click", () => {
    team = [];
    saveTeam();
    renderTeam();
  });
  document.getElementById("start").addEventListener("click", startBattle);

  renderDex();
  renderTeam();
  ensureTeamLoaded();
}

async function ensureTeamLoaded() {
  const missing = team.filter(m => !store.pokemon[m.id]);
  if (!missing.length) return;
  try {
    await Promise.all(missing.map(m => getPokemon(m.id)));
    renderTeam();
  } catch (e) {
    flash("No se pudo cargar tu equipo guardado.");
  }
}

function renderDex() {
  const query = filters.text.trim().toLowerCase();
  const number = query.replace("#", "").replace(/^0+/, "");
  const list = store.list.filter(p =>
    (!filters.type || p.types.includes(filters.type)) &&
    (!query || p.name.toLowerCase().includes(query) || String(p.id) === number)
  );
  document.getElementById("dex-grid").innerHTML = list.map(p => `
    <button class="dex-card" data-id="${p.id}" style="${typeColors(p.types)}">
      <span class="dex-num">${dex(p.id)}</span>
      <span class="dex-name">${p.name}</span>
      <span class="types">${p.types.map(typeBadge).join("")}</span>
    </button>`).join("") || `<p class="muted">No hay resultados.</p>`;
}

async function addMember(id, card) {
  if (team.length >= 6) {
    flash("Tu equipo ya tiene 6 Pokémon.");
    return;
  }
  card.classList.add("busy");
  try {
    const poke = await getPokemon(id);
    team.push({ id, moves: pickMoves(poke) });
    saveTeam();
    renderTeam();
  } catch (e) {
    flash("No se pudo cargar ese Pokémon. Revisa tu conexión.");
  } finally {
    card.classList.remove("busy");
  }
}

function renderTeam() {
  document.getElementById("team-count").textContent = `(${team.length}/6)`;
  const list = document.getElementById("team-list");
  if (!team.length) {
    list.innerHTML = `<p class="muted empty">Pulsa un Pokémon de la Pokédex para añadirlo o genera un equipo aleatorio.</p>`;
    return;
  }
  list.innerHTML = team.map((member, i) => {
    const poke = store.pokemon[member.id];
    if (!poke) return `<article class="member"><p class="muted">Cargando…</p></article>`;
    const learnable = poke.moves.map(id => store.moves[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, "es"));
    const selects = [0, 1, 2, 3].map(slot => `
      <select data-member="${i}" data-slot="${slot}">
        ${member.moves[slot] ? "" : `<option value="">— vacío —</option>`}
        ${learnable.map(mv => `<option value="${mv.id}" ${mv.id === member.moves[slot] ? "selected" : ""}>${mv.name} · ${TYPE_NAMES[mv.type] || mv.type} · ${mv.power || "—"}</option>`).join("")}
      </select>`).join("");
    return `
      <article class="member" style="${typeColors(poke.types)}">
        <div class="member-head">
          <span class="dex-num">${dex(poke.id)}</span>
          <strong>${poke.name}</strong>
          <span class="types">${poke.types.map(typeBadge).join("")}</span>
          <button class="icon-btn" data-remove="${i}" title="Quitar del equipo">✕</button>
        </div>
        <div class="stats">${STAT_ORDER.map(k => `<span><small>${STAT_SHORT[k]}</small>${poke.stats[k]}</span>`).join("")}</div>
        <div class="move-selects">${selects}</div>
      </article>`;
  }).join("");
}

async function generateRandomTeam() {
  showOverlay(`<h2>Generando equipo…</h2><div class="spinner"></div>`);
  try {
    team = await randomTeam(6);
    saveTeam();
  } catch (e) {
    flash("No se pudo generar el equipo. Revisa tu conexión.");
  }
  hideOverlay();
  renderTeam();
}

async function startBattle() {
  if (!team.length) {
    flash("Añade al menos un Pokémon a tu equipo.");
    return;
  }
  showOverlay(`<h2>Buscando rival…</h2><p class="muted">Preparando un equipo aleatorio de ${team.length} Pokémon.</p><div class="spinner"></div>`);
  try {
    await Promise.all(team.map(m => getPokemon(m.id)));
    const rival = await randomTeam(team.length);
    const mine = team.map(m => ({ id: m.id, moves: [...new Set(m.moves.filter(Boolean))] }));
    battle = new Battle(mine, rival);
  } catch (e) {
    hideOverlay();
    flash("No se pudo preparar el combate. Revisa tu conexión.");
    return;
  }
  hideOverlay();
  lastShown = { player: null, ai: null };
  app.innerHTML = `
    <section class="battle">
      <div class="field" id="field"></div>
      <div class="battle-side">
        <div class="log" id="log"></div>
        <div class="controls" id="controls"></div>
      </div>
    </section>`;
  battle.start();
  await playLog();
}

function boostChips(b) {
  return Object.entries(b.boosts)
    .filter(([, v]) => v !== 0)
    .map(([k, v]) => `<span class="boost ${v > 0 ? "up" : "down"}">${STAT_SHORT[k]} ${v > 0 ? "+" : ""}${v}</span>`)
    .join("");
}

function renderField(snap) {
  const field = document.getElementById("field");
  if (!field) return;
  field.innerHTML = ["ai", "player"].map(side => {
    const s = snap[side];
    const b = battle.sides[side].team[s.idx];
    const pct = Math.max(0, Math.round(s.hp / b.maxHp * 100));
    const prev = lastShown[side];
    const samePokemon = prev && prev.idx === s.idx;
    const fromPct = samePokemon ? prev.pct : pct;
    const hit = samePokemon && s.hp < prev.hp;
    lastShown[side] = { idx: s.idx, hp: s.hp, pct };
    const color = pct > 50 ? "#4ade80" : pct > 20 ? "#facc15" : "#f87171";
    const isLive = s.idx === battle.sides[side].active;
    return `
      <div class="combatant ${side}">
        <div class="infobox">
          <div class="info-top"><strong>${b.name}</strong>${statusBadge(s.status)}<span class="lvl">Nv. ${LEVEL}</span></div>
          <div class="types">${b.types.map(typeBadge).join("")}</div>
          <div class="hpbar"><div style="width:${fromPct}%;background:${color}" data-target="${pct}"></div></div>
          <div class="hp-text">${side === "player" ? `${s.hp}/${b.maxHp} PS` : `${pct}%`}</div>
          <div class="boosts">${isLive ? boostChips(b) : ""}</div>
          <div class="roster">${battle.sides[side].team.map(m => `<span class="ball ${m.hp <= 0 ? "out" : ""}"></span>`).join("")}</div>
        </div>
        <div class="token ${s.hp <= 0 ? "fainted" : ""} ${hit ? "hit" : ""}" style="${typeColors(b.types)}">
          <span>${dex(b.id)}</span>
          <small>${b.name}</small>
        </div>
      </div>`;
  }).join("");
  requestAnimationFrame(() => requestAnimationFrame(() => {
    field.querySelectorAll("[data-target]").forEach(bar => { bar.style.width = bar.dataset.target + "%"; });
  }));
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function playLog() {
  playing = true;
  renderControls();
  const logEl = document.getElementById("log");
  for (const entry of battle.log) {
    const line = document.createElement("p");
    line.textContent = entry.text;
    if (entry.text.startsWith("—")) line.className = "turn";
    else if (entry.text.startsWith("(")) line.className = "minor";
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
    renderField(entry.snap);
    await sleep(entry.text.startsWith("—") ? 200 : STEP_DELAY);
  }
  battle.log = [];
  playing = false;
  renderField(battle.snapshot());
  renderControls();
  if (battle.winner) showResult();
}

function switchButtons(mode) {
  const side = battle.sides.player;
  const locked = mode === "normal" && battle.forcedAction("player");
  return `<div class="switches">${side.team.map((b, i) => {
    if (i === side.active) return "";
    const pct = Math.round(b.hp / b.maxHp * 100);
    return `
      <button class="switch-btn" data-switch="${i}" style="${typeColors(b.types)}" ${b.hp <= 0 || locked ? "disabled" : ""}>
        <strong>${b.name}</strong>
        <span class="mini-hp"><div style="width:${pct}%"></div></span>
        <span class="muted">${pct}% ${b.status ? STATUS_LABELS[b.status].text : ""}</span>
      </button>`;
  }).join("")}</div>`;
}

function renderControls() {
  const controls = document.getElementById("controls");
  if (!controls) return;
  if (playing) {
    controls.innerHTML = `<p class="waiting">⏳ Resolviendo turno…</p>`;
    return;
  }
  if (battle.winner) {
    controls.innerHTML = "";
    return;
  }
  const me = battle.active("player");
  const foe = battle.active("ai");
  if (battle.needsSwitch.player) {
    controls.innerHTML = `<h3>${me.name} se ha debilitado. Elige tu siguiente Pokémon:</h3>${switchButtons("forced")}`;
    controls.querySelectorAll("[data-switch]").forEach(btn => btn.addEventListener("click", async () => {
      battle.replaceFainted(Number(btn.dataset.switch));
      await playLog();
    }));
    return;
  }
  const forced = battle.forcedAction("player");
  let movesHtml;
  if (forced) {
    movesHtml = `<button class="btn primary" id="forced">Continuar</button>`;
  } else if (!me.moves.some(m => m.pp > 0)) {
    movesHtml = `<button class="move-btn" data-move="-1" style="--c:${TYPE_COLORS.typeless}"><strong>Forcejeo</strong><span>No quedan PP</span></button>`;
  } else {
    movesHtml = me.moves.map((m, i) => {
      const mv = m.data;
      const eff = mv.cls === "status" ? 1 : typeEffectiveness(mv.type, foe.types);
      return `
        <button class="move-btn" data-move="${i}" style="--c:${TYPE_COLORS[mv.type] || "#888"}" ${m.pp <= 0 ? "disabled" : ""}>
          <strong>${mv.name}</strong>
          <span>${TYPE_NAMES[mv.type] || mv.type} · ${CLASS_NAMES[mv.cls]} · ${mv.power || "—"} · Prec. ${mv.accuracy || "—"}</span>
          <span>PP ${m.pp}/${m.maxPp}${eff !== 1 ? ` · <b>×${eff}</b>` : ""}</span>
        </button>`;
    }).join("");
  }
  controls.innerHTML = `
    <h3>¿Qué debería hacer ${me.name}?</h3>
    <div class="moves">${movesHtml}</div>
    <h3>Cambiar de Pokémon</h3>
    ${switchButtons("normal")}
    <button class="link" id="forfeit">Rendirse</button>`;
  const forcedBtn = document.getElementById("forced");
  if (forcedBtn) forcedBtn.addEventListener("click", () => doTurn(forced));
  controls.querySelectorAll("[data-move]").forEach(btn => btn.addEventListener("click", () => doTurn({ type: "move", index: Number(btn.dataset.move) })));
  controls.querySelectorAll("[data-switch]").forEach(btn => btn.addEventListener("click", () => doTurn({ type: "switch", index: Number(btn.dataset.switch) })));
  document.getElementById("forfeit").addEventListener("click", async () => {
    battle.forfeit();
    await playLog();
  });
}

async function doTurn(action) {
  if (playing) return;
  battle.runTurn(action, aiChooseAction(battle));
  await playLog();
}

function showResult() {
  const title = battle.winner === "player" ? "¡Has ganado! 🏆" : battle.winner === "draw" ? "Empate 🤝" : "Has perdido… 💀";
  showOverlay(`
    <h2>${title}</h2>
    <p class="muted">Combate terminado en ${battle.turn} turnos.</p>
    <div class="row">
      <button class="btn primary" id="rematch">Otro combate</button>
      <button class="btn" id="back">Cambiar equipo</button>
    </div>`);
  document.getElementById("rematch").addEventListener("click", () => {
    hideOverlay();
    startBattle();
  });
  document.getElementById("back").addEventListener("click", () => {
    hideOverlay();
    renderBuilder();
  });
}

boot();
