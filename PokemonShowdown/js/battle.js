const SIDES = ["player", "ai"];

function calcStat(base, isHp) {
  const core = Math.floor((2 * base + 31 + 21) * LEVEL / 100);
  return isHp ? core + LEVEL + 10 : core + 5;
}

function stageMultiplier(stage) {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

function accuracyMultiplier(stage) {
  return stage >= 0 ? (3 + stage) / 3 : 3 / (3 - stage);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function emptyBoosts() {
  return { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
}

function emptyVolatile() {
  return { confusion: 0, flinch: false, leechSeed: false, charging: null, recharge: false };
}

function createBattler(entry) {
  const data = store.pokemon[entry.id];
  const stats = {};
  for (const k of STAT_ORDER) stats[k] = calcStat(data.stats[k], k === "hp");
  return {
    id: data.id,
    name: data.name,
    types: data.types,
    stats,
    maxHp: stats.hp,
    hp: stats.hp,
    moves: entry.moves.map(id => store.moves[id]).filter(Boolean).map(m => ({ data: m, pp: m.pp, maxPp: m.pp })),
    status: null,
    sleepTurns: 0,
    toxicCounter: 0,
    fainted: false,
    boosts: emptyBoosts(),
    vol: emptyVolatile()
  };
}

class Battle {
  constructor(playerTeam, aiTeam, rng = Math.random) {
    this.rng = rng;
    this.sides = {
      player: { team: playerTeam.map(createBattler), active: 0 },
      ai: { team: aiTeam.map(createBattler), active: 0 }
    };
    this.log = [];
    this.turn = 0;
    this.winner = null;
    this.needsSwitch = { player: false, ai: false };
  }

  active(side) {
    return this.sides[side].team[this.sides[side].active];
  }

  foeOf(side) {
    return side === "player" ? "ai" : "player";
  }

  nameOf(side) {
    const name = this.active(side).name;
    return side === "ai" ? `${name} rival` : name;
  }

  alive(side) {
    return this.sides[side].team.map((b, i) => ({ b, i })).filter(x => x.b.hp > 0);
  }

  snapshot() {
    const snap = {};
    for (const side of SIDES) {
      const b = this.active(side);
      snap[side] = { idx: this.sides[side].active, hp: b.hp, status: b.status };
    }
    return snap;
  }

  push(text) {
    this.log.push({ text, snap: this.snapshot() });
  }

  start() {
    this.log = [];
    this.push("¡Comienza el combate!");
    this.push(`¡El rival envía a ${this.active("ai").name}!`);
    this.push(`¡Adelante, ${this.active("player").name}!`);
  }

  forcedAction(side) {
    const b = this.active(side);
    if (b.vol.recharge) return { type: "recharge" };
    if (b.vol.charging !== null) return { type: "move", index: b.vol.charging };
    return null;
  }

  moveOf(side, action) {
    if (action.type !== "move") return null;
    if (action.index === -1) return STRUGGLE;
    return this.active(side).moves[action.index].data;
  }

  priorityOf(action) {
    const move = this.moveOf(action.side, action);
    return move ? move.priority : 0;
  }

  speedOf(side) {
    const b = this.active(side);
    let speed = b.stats.spe * stageMultiplier(b.boosts.spe);
    if (b.status === "par") speed *= 0.5;
    return speed;
  }

  runTurn(playerAction, aiAction) {
    this.log = [];
    this.turn++;
    this.push(`— Turno ${this.turn} —`);
    const actions = [{ side: "player", ...playerAction }, { side: "ai", ...aiAction }];
    for (const a of actions) if (a.type === "switch") this.switchIn(a.side, a.index, true);
    const queue = actions.filter(a => a.type !== "switch");
    const coin = this.rng() < 0.5 ? -1 : 1;
    queue.sort((x, y) => this.priorityOf(y) - this.priorityOf(x) || this.speedOf(y.side) - this.speedOf(x.side) || coin);
    for (const a of queue) {
      if (this.active(a.side).hp <= 0) continue;
      this.executeAction(a);
    }
    this.endOfTurn();
    this.resolveFaints();
  }

  executeAction(action) {
    const side = action.side;
    const user = this.active(side);
    if (action.type === "recharge") {
      user.vol.recharge = false;
      this.push(`${this.nameOf(side)} necesita recargar energía.`);
      return;
    }
    if (!this.canAct(side)) {
      user.vol.charging = null;
      return;
    }
    const slot = action.index === -1 ? null : user.moves[action.index];
    const move = slot ? slot.data : STRUGGLE;
    const continuing = user.vol.charging !== null;
    if (slot && !continuing) slot.pp = Math.max(0, slot.pp - 1);
    this.push(`${this.nameOf(side)} usó ${move.name}.`);
    if (CHARGE_MOVES.has(move.slug) && !continuing) {
      user.vol.charging = action.index;
      this.push(`¡${this.nameOf(side)} está cargando energía!`);
      return;
    }
    user.vol.charging = null;
    if (move.cls === "status") this.useStatusMove(side, move);
    else this.useDamagingMove(side, move);
    if (SELF_KO_MOVES.has(move.slug) && user.hp > 0) {
      user.hp = 0;
      this.checkFaint(side);
    }
  }

  canAct(side) {
    const b = this.active(side);
    const n = this.nameOf(side);
    if (b.vol.flinch) {
      this.push(`¡${n} retrocedió y no pudo atacar!`);
      return false;
    }
    if (b.status === "slp") {
      if (b.sleepTurns <= 0) {
        b.status = null;
        this.push(`¡${n} se ha despertado!`);
      } else {
        b.sleepTurns--;
        this.push(`${n} está dormido como un tronco.`);
        return false;
      }
    }
    if (b.status === "frz") {
      if (this.rng() < 0.2) {
        b.status = null;
        this.push(`¡${n} se ha descongelado!`);
      } else {
        this.push(`${n} está congelado.`);
        return false;
      }
    }
    if (b.status === "par" && this.rng() < 0.25) {
      this.push(`¡${n} está paralizado! No se puede mover.`);
      return false;
    }
    if (b.vol.confusion > 0) {
      b.vol.confusion--;
      if (b.vol.confusion === 0) {
        this.push(`¡${n} ya no está confuso!`);
      } else {
        this.push(`${n} está confuso.`);
        if (this.rng() < 1 / 3) {
          this.damage(side, this.confusionDamage(b));
          this.push("¡Está tan confuso que se hirió a sí mismo!");
          this.checkFaint(side);
          return false;
        }
      }
    }
    return true;
  }

  confusionDamage(b) {
    const atk = b.stats.atk * stageMultiplier(b.boosts.atk);
    const def = b.stats.def * stageMultiplier(b.boosts.def);
    const base = Math.floor(Math.floor(Math.floor(2 * LEVEL / 5 + 2) * 40 * atk / def) / 50) + 2;
    return Math.max(1, Math.floor(base * (85 + Math.floor(this.rng() * 16)) / 100));
  }

  hits(user, target, move) {
    if (move.accuracy == null) return true;
    const stage = clamp(user.boosts.acc - target.boosts.eva, -6, 6);
    return this.rng() * 100 < move.accuracy * accuracyMultiplier(stage);
  }

  rollHits(move) {
    if (!move.minHits) return 1;
    if (move.minHits === move.maxHits) return move.minHits;
    if (move.minHits === 2 && move.maxHits === 5) {
      const r = this.rng();
      return r < 0.35 ? 2 : r < 0.7 ? 3 : r < 0.85 ? 4 : 5;
    }
    return move.minHits + Math.floor(this.rng() * (move.maxHits - move.minHits + 1));
  }

  calcDamage(user, target, move, eff, options = {}) {
    if (FIXED_DAMAGE[move.slug]) {
      const rng = options.average ? () => 0.5 : this.rng;
      return { damage: FIXED_DAMAGE[move.slug](user, target, rng), crit: false };
    }
    const physical = move.cls === "physical";
    const critChances = [1 / 24, 1 / 8, 1 / 2, 1];
    const crit = !options.average && this.rng() < critChances[clamp(move.critRate, 0, 3)];
    let atkStage = physical ? user.boosts.atk : user.boosts.spa;
    let defStage = physical ? target.boosts.def : target.boosts.spd;
    if (crit) {
      atkStage = Math.max(0, atkStage);
      defStage = Math.min(0, defStage);
    }
    const atk = (physical ? user.stats.atk : user.stats.spa) * stageMultiplier(atkStage);
    const def = (physical ? target.stats.def : target.stats.spd) * stageMultiplier(defStage);
    const power = move.power || 60;
    let damage = Math.floor(Math.floor(Math.floor(2 * LEVEL / 5 + 2) * power * atk / def) / 50) + 2;
    if (crit) damage = Math.floor(damage * 1.5);
    const roll = options.average ? 92 : 85 + Math.floor(this.rng() * 16);
    damage = Math.floor(damage * roll / 100);
    if (user.types.includes(move.type)) damage = Math.floor(damage * 1.5);
    damage = Math.floor(damage * eff);
    if (physical && user.status === "brn") damage = Math.floor(damage / 2);
    return { damage: Math.max(1, damage), crit };
  }

  estimateDamage(user, target, move) {
    if (move.cls === "status") return 0;
    const eff = typeEffectiveness(move.type, target.types);
    if (eff === 0) return 0;
    if (move.category === "ohko") return target.hp * (move.accuracy || 30) / 100;
    const hits = move.minHits ? (move.minHits + move.maxHits) / 2 : 1;
    const { damage } = this.calcDamage(user, target, move, eff, { average: true });
    return damage * hits * (move.accuracy || 100) / 100;
  }

  useDamagingMove(side, move) {
    const user = this.active(side);
    const tSide = this.foeOf(side);
    const target = this.active(tSide);
    const tn = this.nameOf(tSide);
    if (target.hp <= 0) {
      this.push("¡Pero no había objetivo!");
      return;
    }
    if (move.slug === "dream-eater" && target.status !== "slp") {
      this.push("¡Pero falló!");
      return;
    }
    const eff = typeEffectiveness(move.type, target.types);
    if (eff === 0) {
      this.push(`No afecta a ${tn}…`);
      return;
    }
    if (!this.hits(user, target, move)) {
      this.push(`¡${tn} ha evitado el ataque!`);
      return;
    }
    if (move.category === "ohko") {
      this.damage(tSide, target.hp);
      this.push("¡Es un fulminante!");
      this.checkFaint(tSide);
      return;
    }
    const startHp = target.hp;
    const hits = this.rollHits(move);
    let total = 0;
    let count = 0;
    for (let i = 0; i < hits && target.hp > 0; i++) {
      const { damage, crit } = this.calcDamage(user, target, move, eff);
      const dealt = Math.min(damage, target.hp);
      this.damage(tSide, dealt);
      total += dealt;
      count++;
      if (crit) this.push("¡Un golpe crítico!");
    }
    if (!FIXED_DAMAGE[move.slug]) {
      if (eff > 1) this.push("¡Es súper eficaz!");
      if (eff < 1) this.push("No es muy eficaz…");
    }
    if (count > 1) this.push(`¡Ha golpeado ${count} veces!`);
    this.push(`(${tn} ha perdido el ${Math.max(1, Math.round((startHp - target.hp) / target.maxHp * 100))}% de su salud)`);
    if (target.status === "frz" && move.type === "fire" && target.hp > 0) {
      target.status = null;
      this.push(`¡${tn} se ha descongelado!`);
    }
    if (RECHARGE_MOVES.has(move.slug)) user.vol.recharge = true;
    this.checkFaint(tSide);
    if (move.drain > 0 && user.hp > 0) {
      this.heal(side, Math.max(1, Math.floor(total * move.drain / 100)));
      this.push(`¡${this.nameOf(side)} ha absorbido energía de ${tn}!`);
    }
    if (move.drain < 0) {
      this.damage(side, Math.max(1, Math.floor(total * -move.drain / 100)));
      this.push(`${this.nameOf(side)} también se ha hecho daño.`);
      this.checkFaint(side);
    }
    if (move.slug === "struggle") {
      this.damage(side, Math.max(1, Math.floor(user.maxHp / 4)));
      this.push(`${this.nameOf(side)} también se ha hecho daño.`);
      this.checkFaint(side);
    }
    if (target.hp > 0) {
      if (move.flinch && this.rng() * 100 < move.flinch) target.vol.flinch = true;
      if (move.ailment !== "none" && move.ailmentChance > 0 && this.rng() * 100 < move.ailmentChance) {
        this.inflict(tSide, move.ailment, move, true);
      }
      if (move.category === "damage+lower" && move.stats.length && this.rng() * 100 < (move.statChance || 100)) {
        this.applyBoosts(tSide, move.stats);
      }
    }
    if (move.category === "damage+raise" && move.stats.length && user.hp > 0 && this.rng() * 100 < (move.statChance || 100)) {
      this.applyBoosts(side, move.stats);
    }
  }

  useStatusMove(side, move) {
    const user = this.active(side);
    const n = this.nameOf(side);
    const tSide = SELF_TARGETS.has(move.target) ? side : this.foeOf(side);
    const target = this.active(tSide);
    if (move.slug === "rest") {
      if (user.hp === user.maxHp) {
        this.push("¡Pero falló!");
        return;
      }
      user.hp = user.maxHp;
      user.status = "slp";
      user.sleepTurns = 2;
      this.push(`¡${n} se ha dormido y ha recuperado toda su salud!`);
      return;
    }
    if (move.slug === "haze") {
      for (const s of SIDES) this.active(s).boosts = emptyBoosts();
      this.push("¡Se han anulado todos los cambios en las características!");
      return;
    }
    if (tSide !== side) {
      if (target.hp <= 0) {
        this.push("¡Pero no había objetivo!");
        return;
      }
      if (!this.hits(user, target, move)) {
        this.push(`¡${this.nameOf(tSide)} ha evitado el ataque!`);
        return;
      }
    }
    let handled = false;
    if (move.healing > 0) {
      handled = true;
      if (target.hp === target.maxHp) {
        this.push(`¡La salud de ${this.nameOf(tSide)} ya está al máximo!`);
      } else {
        this.heal(tSide, Math.floor(target.maxHp * move.healing / 100));
        this.push(`¡${this.nameOf(tSide)} ha recuperado salud!`);
      }
    }
    if (move.ailment !== "none") {
      if (move.slug === "thunder-wave" && typeEffectiveness("electric", target.types) === 0) {
        this.push(`No afecta a ${this.nameOf(tSide)}…`);
        handled = true;
      } else {
        handled = this.inflict(tSide, move.ailment, move, false) || handled;
      }
    }
    if (move.stats.length) {
      this.applyBoosts(tSide, move.stats);
      handled = true;
    }
    if (!handled) this.push("¡Pero no ha pasado nada!");
  }

  inflict(tSide, ailment, move, secondary) {
    const t = this.active(tSide);
    const n = this.nameOf(tSide);
    if (ailment === "confusion") {
      if (t.vol.confusion > 0) {
        if (!secondary) this.push(`¡${n} ya está confuso!`);
        return true;
      }
      t.vol.confusion = 2 + Math.floor(this.rng() * 4);
      this.push(`¡${n} se encuentra confuso!`);
      return true;
    }
    if (ailment === "leech-seed") {
      if (t.types.includes("grass")) this.push(`No afecta a ${n}…`);
      else if (t.vol.leechSeed) this.push(`¡${n} ya está infectado!`);
      else {
        t.vol.leechSeed = true;
        this.push(`¡${n} ha sido infectado por las drenadoras!`);
      }
      return true;
    }
    const code = AILMENTS[ailment];
    if (!code) return false;
    if (t.status) {
      if (!secondary) this.push("¡Pero falló!");
      return true;
    }
    const immune =
      (code === "brn" && t.types.includes("fire")) ||
      (code === "par" && t.types.includes("electric")) ||
      (code === "psn" && (t.types.includes("poison") || t.types.includes("steel"))) ||
      (code === "frz" && t.types.includes("ice"));
    if (immune) {
      if (!secondary) this.push(`No afecta a ${n}…`);
      return true;
    }
    const finalCode = code === "psn" && move.slug === "toxic" ? "tox" : code;
    t.status = finalCode;
    if (finalCode === "slp") t.sleepTurns = 1 + Math.floor(this.rng() * 3);
    if (finalCode === "tox") t.toxicCounter = 0;
    this.push(STATUS_MESSAGES[finalCode](n));
    return true;
  }

  applyBoosts(side, changes) {
    const b = this.active(side);
    const n = this.nameOf(side);
    for (const { stat, change } of changes) {
      const label = STAT_NAMES[stat];
      if (!label) continue;
      const capital = label[0].toUpperCase() + label.slice(1);
      const before = b.boosts[stat];
      const after = clamp(before + change, -6, 6);
      if (after === before) {
        this.push(`¡${capital} de ${n} no puede ${change > 0 ? "subir" : "bajar"} más!`);
        continue;
      }
      b.boosts[stat] = after;
      const diff = Math.abs(after - before);
      const extra = diff >= 3 ? " muchísimo" : diff === 2 ? " mucho" : "";
      this.push(`¡${capital} de ${n} ${change > 0 ? "ha subido" : "ha bajado"}${extra}!`);
    }
  }

  damage(side, amount) {
    const b = this.active(side);
    b.hp = Math.max(0, b.hp - amount);
  }

  heal(side, amount) {
    const b = this.active(side);
    b.hp = Math.min(b.maxHp, b.hp + amount);
  }

  checkFaint(side) {
    const b = this.active(side);
    if (b.hp <= 0 && !b.fainted) {
      b.fainted = true;
      b.vol = emptyVolatile();
      this.push(`¡${this.nameOf(side)} se ha debilitado!`);
    }
  }

  endOfTurn() {
    for (const side of SIDES) this.active(side).vol.flinch = false;
    for (const side of SIDES) {
      const b = this.active(side);
      if (b.hp <= 0) continue;
      const n = this.nameOf(side);
      if (b.status === "brn") {
        this.damage(side, Math.max(1, Math.floor(b.maxHp / 16)));
        this.push(`${n} se resiente de la quemadura.`);
      } else if (b.status === "psn") {
        this.damage(side, Math.max(1, Math.floor(b.maxHp / 8)));
        this.push(`${n} sufre los efectos del veneno.`);
      } else if (b.status === "tox") {
        b.toxicCounter = Math.min(15, b.toxicCounter + 1);
        this.damage(side, Math.max(1, Math.floor(b.maxHp * b.toxicCounter / 16)));
        this.push(`${n} sufre los efectos del veneno.`);
      }
      this.checkFaint(side);
      if (b.hp > 0 && b.vol.leechSeed) {
        const foeSide = this.foeOf(side);
        if (this.active(foeSide).hp > 0) {
          const amount = Math.min(b.hp, Math.max(1, Math.floor(b.maxHp / 8)));
          this.damage(side, amount);
          this.heal(foeSide, amount);
          this.push(`Las drenadoras restan salud a ${n}.`);
          this.checkFaint(side);
        }
      }
    }
  }

  resolveFaints() {
    const playerLeft = this.alive("player").length;
    const aiLeft = this.alive("ai").length;
    if (!playerLeft || !aiLeft) {
      this.winner = !playerLeft && !aiLeft ? "draw" : playerLeft ? "player" : "ai";
      this.push(this.winner === "player" ? "¡Has ganado el combate!" : this.winner === "ai" ? "Has perdido el combate…" : "¡Empate! No queda nadie en pie.");
      return;
    }
    if (this.active("ai").hp <= 0) this.switchIn("ai", aiChooseSwitch(this, "ai"), false);
    this.needsSwitch.player = this.active("player").hp <= 0;
  }

  switchIn(side, index, voluntary) {
    const old = this.active(side);
    if (voluntary && old.hp > 0) {
      this.push(side === "player" ? `¡${old.name}, vuelve!` : `El rival ha retirado a ${old.name}.`);
    }
    old.boosts = emptyBoosts();
    old.vol = emptyVolatile();
    old.toxicCounter = 0;
    this.sides[side].active = index;
    this.push(side === "player" ? `¡Adelante, ${this.active(side).name}!` : `¡El rival envía a ${this.active(side).name}!`);
  }

  replaceFainted(index) {
    this.log = [];
    this.switchIn("player", index, false);
    this.needsSwitch.player = false;
  }

  forfeit() {
    this.log = [];
    this.winner = "ai";
    this.push("Te has rendido.");
  }
}
