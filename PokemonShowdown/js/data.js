const API = "https://pokeapi.co/api/v2";
const MAX_POKEMON = 386;
const MAX_MOVE_ID = 354;
const LEVEL = 50;

const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];

const TYPE_NAMES = {
  normal: "Normal", fire: "Fuego", water: "Agua", electric: "Eléctrico", grass: "Planta", ice: "Hielo",
  fighting: "Lucha", poison: "Veneno", ground: "Tierra", flying: "Volador", psychic: "Psíquico", bug: "Bicho",
  rock: "Roca", ghost: "Fantasma", dragon: "Dragón", dark: "Siniestro", steel: "Acero", fairy: "Hada", typeless: "???"
};

const TYPE_COLORS = {
  normal: "#A8A77A", fire: "#EE8130", water: "#6390F0", electric: "#F7D02C", grass: "#7AC74C", ice: "#96D9D6",
  fighting: "#C22E28", poison: "#A33EA1", ground: "#E2BF65", flying: "#A98FF3", psychic: "#F95587", bug: "#A6B91A",
  rock: "#B6A136", ghost: "#735797", dragon: "#6F35FC", dark: "#705746", steel: "#B7B7CE", fairy: "#D685AD", typeless: "#68A090"
};

const TYPE_CHART = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 }
};

function typeEffectiveness(moveType, defenderTypes) {
  const row = TYPE_CHART[moveType] || {};
  return defenderTypes.reduce((total, t) => total * (row[t] ?? 1), 1);
}

const API_STAT = {
  "hp": "hp", "attack": "atk", "defense": "def", "special-attack": "spa", "special-defense": "spd",
  "speed": "spe", "accuracy": "acc", "evasion": "eva"
};

const STAT_ORDER = ["hp", "atk", "def", "spa", "spd", "spe"];
const STAT_SHORT = { hp: "PS", atk: "Atq", def: "Def", spa: "AtE", spd: "DfE", spe: "Vel", acc: "Pre", eva: "Eva" };
const STAT_NAMES = {
  atk: "el Ataque", def: "la Defensa", spa: "el Ataque Especial", spd: "la Defensa Especial",
  spe: "la Velocidad", acc: "la Precisión", eva: "la Evasión"
};

const CLASS_NAMES = { physical: "Físico", special: "Especial", status: "Estado" };

const STATUS_LABELS = {
  brn: { text: "QUE", color: "#EE8130" }, par: { text: "PAR", color: "#d4b000" }, psn: { text: "ENV", color: "#A33EA1" },
  tox: { text: "TOX", color: "#7b2a79" }, slp: { text: "DOR", color: "#8a8a9a" }, frz: { text: "CON", color: "#5fb8c9" }
};

const STATUS_MESSAGES = {
  brn: n => `¡${n} se ha quemado!`,
  par: n => `¡${n} está paralizado! Quizás no pueda moverse.`,
  psn: n => `¡${n} ha sido envenenado!`,
  tox: n => `¡${n} ha sido gravemente envenenado!`,
  slp: n => `¡${n} se ha dormido!`,
  frz: n => `¡${n} ha sido congelado!`
};

const AILMENTS = { paralysis: "par", sleep: "slp", freeze: "frz", burn: "brn", poison: "psn" };

const GEN3_VERSION_GROUPS = new Set(["red-blue", "yellow", "gold-silver", "crystal", "ruby-sapphire", "emerald", "firered-leafgreen", "colosseum", "xd"]);

const SELF_TARGETS = new Set(["user", "users-field", "user-and-allies", "user-or-ally", "ally", "all-allies"]);
const CHARGE_MOVES = new Set(["solar-beam", "sky-attack", "razor-wind", "skull-bash", "fly", "dig", "dive", "bounce"]);
const RECHARGE_MOVES = new Set(["hyper-beam", "blast-burn", "hydro-cannon", "frenzy-plant"]);
const SELF_KO_MOVES = new Set(["self-destruct", "explosion"]);

const FIXED_DAMAGE = {
  "seismic-toss": () => LEVEL,
  "night-shade": () => LEVEL,
  "dragon-rage": () => 40,
  "sonic-boom": () => 20,
  "super-fang": (user, target) => Math.max(1, Math.floor(target.hp / 2)),
  "psywave": (user, target, rng) => Math.max(1, Math.floor(LEVEL * (0.5 + rng()))),
  "endeavor": (user, target) => Math.max(1, target.hp - user.hp)
};

const STATUS_PICKS = [
  "swords-dance", "dragon-dance", "calm-mind", "bulk-up", "thunder-wave", "toxic", "will-o-wisp", "spore",
  "sleep-powder", "hypnosis", "recover", "soft-boiled", "milk-drink", "leech-seed", "agility", "stun-spore",
  "synthesis", "moonlight", "morning-sun", "slack-off", "amnesia", "growth", "rest", "confuse-ray", "glare"
];

const STRUGGLE = {
  id: 165, slug: "struggle", name: "Forcejeo", type: "typeless", cls: "physical", power: 50, accuracy: null, pp: 1,
  priority: 0, target: "selected-pokemon", category: "damage", ailment: "none", ailmentChance: 0, critRate: 0,
  drain: 0, healing: 0, flinch: 0, minHits: null, maxHits: null, statChance: 0, stats: []
};
