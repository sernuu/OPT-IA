function aiScoreMove(battle, me, foe, move) {
  if (move.cls !== "status") {
    if (move.slug === "dream-eater" && foe.status !== "slp") return 0;
    const damage = battle.estimateDamage(me, foe, move);
    let score = Math.min(damage, foe.hp) / foe.maxHp * 100;
    if (damage >= foe.hp) score += 60;
    if (SELF_KO_MOVES.has(move.slug)) score *= me.hp / me.maxHp < 0.3 ? 1 : 0.2;
    if (RECHARGE_MOVES.has(move.slug) && damage < foe.hp) score *= 0.6;
    if (CHARGE_MOVES.has(move.slug)) score *= 0.6;
    return score;
  }
  const hpRatio = me.hp / me.maxHp;
  if (move.slug === "rest") return hpRatio < 0.4 ? 55 : 0;
  if (move.healing > 0) return hpRatio < 0.5 ? 60 : 0;
  const code = AILMENTS[move.ailment];
  if (code) {
    if (foe.status) return 0;
    if (move.slug === "thunder-wave" && typeEffectiveness("electric", foe.types) === 0) return 0;
    if (code === "brn" && foe.types.includes("fire")) return 0;
    if (code === "par" && foe.types.includes("electric")) return 0;
    if (code === "psn" && (foe.types.includes("poison") || foe.types.includes("steel"))) return 0;
    return code === "slp" ? 50 : 38;
  }
  if (move.ailment === "confusion") return foe.vol.confusion > 0 ? 0 : 18;
  if (move.ailment === "leech-seed") return foe.vol.leechSeed || foe.types.includes("grass") ? 0 : 28;
  if (move.stats.length) {
    const selfBoost = SELF_TARGETS.has(move.target);
    if (selfBoost) {
      const current = Math.max(...move.stats.map(s => me.boosts[s.stat] || 0));
      return hpRatio > 0.6 && current < 2 ? 32 : 4;
    }
    return 10;
  }
  return 1;
}

function matchupScore(candidate, foe) {
  const offense = Math.max(1, ...candidate.moves.filter(m => m.data.cls !== "status").map(m => {
    const stab = candidate.types.includes(m.data.type) ? 1.5 : 1;
    return typeEffectiveness(m.data.type, foe.types) * stab;
  }));
  const defense = Math.max(...foe.types.map(t => typeEffectiveness(t, candidate.types)));
  return offense - defense + candidate.hp / candidate.maxHp;
}

function aiChooseSwitch(battle, side) {
  const foe = battle.active(battle.foeOf(side));
  const options = battle.alive(side).filter(x => x.i !== battle.sides[side].active);
  if (!options.length) return battle.sides[side].active;
  options.sort((a, b) => matchupScore(b.b, foe) - matchupScore(a.b, foe));
  return options[0].i;
}

function aiChooseAction(battle) {
  const forced = battle.forcedAction("ai");
  if (forced) return forced;
  const me = battle.active("ai");
  const foe = battle.active("player");
  const usable = me.moves.map((m, i) => ({ m, i })).filter(x => x.m.pp > 0);
  if (!usable.length) return { type: "move", index: -1 };
  let best = usable[0];
  let bestScore = -1;
  for (const option of usable) {
    const score = aiScoreMove(battle, me, foe, option.m.data) * (0.85 + Math.random() * 0.3);
    if (score > bestScore) {
      bestScore = score;
      best = option;
    }
  }
  const threat = Math.max(...foe.types.map(t => typeEffectiveness(t, me.types)));
  const bench = battle.alive("ai").filter(x => x.i !== battle.sides.ai.active);
  if (threat >= 2 && bestScore < 45 && bench.length && Math.random() < 0.4) {
    const target = aiChooseSwitch(battle, "ai");
    if (matchupScore(battle.sides.ai.team[target], foe) > matchupScore(me, foe) + 1) {
      return { type: "switch", index: target };
    }
  }
  return { type: "move", index: best.i };
}
