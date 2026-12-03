function estimatedPower(move) {
  if (FIXED_DAMAGE[move.slug]) return 70;
  if (move.power) return move.power;
  return move.cls === "status" ? 0 : 60;
}

function scoreMove(move, poke) {
  if (move.cls === "status") return 0;
  let score = estimatedPower(move) * (move.accuracy || 100) / 100;
  if (move.minHits) score *= (move.minHits + move.maxHits) / 2;
  if (poke.types.includes(move.type)) score *= 1.5;
  score *= move.cls === "physical" ? poke.stats.atk : poke.stats.spa;
  if (CHARGE_MOVES.has(move.slug) || RECHARGE_MOVES.has(move.slug)) score *= 0.55;
  if (SELF_KO_MOVES.has(move.slug)) score *= 0.2;
  if (move.category === "ohko") score *= 0.3;
  return score;
}

function pickMoves(poke) {
  const all = poke.moves.map(id => store.moves[id]).filter(Boolean);
  const attacks = all.filter(m => m.cls !== "status").sort((a, b) => scoreMove(b, poke) - scoreMove(a, poke));
  const chosen = [];
  const usedTypes = new Set();
  for (const m of attacks) {
    if (chosen.length >= 3) break;
    if (!usedTypes.has(m.type)) {
      chosen.push(m);
      usedTypes.add(m.type);
    }
  }
  const support = all.filter(m => STATUS_PICKS.includes(m.slug));
  if (support.length && Math.random() < 0.6) chosen.push(support[Math.floor(Math.random() * support.length)]);
  for (const m of [...attacks, ...all]) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(m)) chosen.push(m);
  }
  return chosen.slice(0, 4).map(m => m.id);
}

function baseStatTotal(poke) {
  return STAT_ORDER.reduce((sum, k) => sum + poke.stats[k], 0);
}

async function randomTeam(size) {
  const team = [];
  const used = new Set();
  let tries = 0;
  while (team.length < size && tries < 80) {
    tries++;
    const id = 1 + Math.floor(Math.random() * MAX_POKEMON);
    if (used.has(id)) continue;
    used.add(id);
    const poke = await getPokemon(id);
    if (baseStatTotal(poke) < 420 && tries < 60) continue;
    team.push({ id, moves: pickMoves(poke) });
  }
  return team;
}
