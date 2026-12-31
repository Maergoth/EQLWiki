// Eye of Zomm shared scoring source. Refresh with ops/sync-equipment-scores.cjs.
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// <stdin>
var stdin_exports = {};
__export(stdin_exports, {
  CHARACTER_SLOTS: () => CHARACTER_SLOTS,
  characterStatLabel: () => characterStatLabel,
  rankUpgrades: () => rankUpgrades,
  upgradeBand: () => upgradeBand,
  upgradeChanges: () => upgradeChanges,
  upgradeGear: () => upgradeGear,
  validateStatWeights: () => validateStatWeights
});
module.exports = __toCommonJS(stdin_exports);

// app/character-item-card.js
var CHARACTER_ITEM_DETAIL_LIMITS = Object.freeze({ entries: 32, label: 60, value: 400, bytes: 8e3 });

// app/item-scaling.js
function scaledItemStats(item, tier) {
  if (tier !== 0) throw new Error("Base gear only");
  return __spreadValues({}, item.stats);
}

// app/wiki-identity.js
var clean = (value) => String(value != null ? value : "").slice(0, 512).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
var titleText = (value) => clean(value).replace(/&(?:nbsp|amp|quot|apos|lt|gt);/gi, (entity) => ({ "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" })[entity.toLowerCase()]).replace(/&#(x[0-9a-f]+|\d+);/gi, (entity, number) => {
  const code = number[0].toLowerCase() === "x" ? parseInt(number.slice(1), 16) : Number(number);
  return Number.isInteger(code) && code > 0 && code <= 1114111 && !(code >= 55296 && code <= 57343) ? String.fromCodePoint(code) : entity;
}).normalize("NFKC").replace(/_/g, " ").replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ").trim();
var normalizeWikiIdentity = (value) => titleText(value).toLowerCase();
function itemBaseIdentity(value) {
  const name = clean(value), match = name.match(/^(.+?)\s*\+(1[01]|[0-9])(?:\s*(\(Exaltation\)))?$/i);
  return match && match[1].trim() ? { name: match[1].trim() + (match[3] ? ` ${match[3]}` : ""), tier: Number(match[2]) } : { name, tier: null };
}
var itemExaltationBaseIdentity = (value) => itemBaseIdentity(value).name.replace(/\s*\(Exaltation\)$/i, "").trim();
var itemExportBaseIdentity = (value) => itemExaltationBaseIdentity(value).replace(/\s*\*$/u, "").trim();

// app/achievement-export.js
var ACHIEVEMENT_LIMITS = Object.freeze({ characters: 2 * 1024 * 1024, rows: 2e4, line: 4096, categories: 200, achievements: 3e3, objectives: 15e3, name: 240, objectiveText: 2048, progress: 1e9 });

// app/character-model.js
var CHARACTER_LIMITS = Object.freeze({ candidates: 1e3, evidence: 6, stats: 48, augments: 8, observationRefs: 6e3, removedObservations: 1e3, removedInstances: 100, storageBytes: 8 * 1024 * 1024, iconBytes: 24e3, rawStatBlock: 8192, rawStatLines: 60 });
var CHARACTER_STAT_KEYS = Object.freeze(["AC", "AC_MITIGATION", "AC_MITIGATION_SOFTCAP", "AC_EVASION", "HP", "MP", "END", "ATK", "ATK_OFFENSE", "ATK_ACCURACY", "STR", "STA", "AGI", "DEX", "WIS", "INT", "CHA", "SV_MAGIC", "SV_FIRE", "SV_COLD", "SV_POISON", "SV_DISEASE", "HP_REGEN", "MANA_REGEN", "END_REGEN", "HASTE", "ACCURACY", "AVOIDANCE", "COMBAT_EFFECTS", "STRIKETHROUGH", "STUN_RESIST", "DAMAGE_SHIELD", "DAMAGE_SHIELD_MITIGATION", "DOT_SHIELDING", "MELEE_SHIELDING", "SPELL_SHIELDING"]);
var STAT_LABELS = Object.freeze({
  MP: "Mana",
  END: "Endurance",
  ATK: "Attack",
  AC_MITIGATION: "Mitigation AC",
  AC_MITIGATION_SOFTCAP: "AC softcap",
  AC_EVASION: "Evasion AC",
  ATK_OFFENSE: "Offense",
  ATK_ACCURACY: "Accuracy",
  SV_MAGIC: "Magic resist",
  SV_FIRE: "Fire resist",
  SV_COLD: "Cold resist",
  SV_POISON: "Poison resist",
  SV_DISEASE: "Disease resist",
  SV_CORRUPTION: "Void resist",
  ATTACK_SPEED: "Attack speed %",
  DMG_BONUS: "Damage bonus",
  BACKSTAB_DMG: "Backstab dmg",
  HP_REGEN: "HP regen",
  MANA_REGEN: "Mana regen",
  END_REGEN: "End. regen",
  ACCURACY: "Accuracy bonus",
  AVOIDANCE: "Avoidance",
  COMBAT_EFFECTS: "Combat effects",
  STRIKETHROUGH: "Strikethrough",
  STUN_RESIST: "Stun resist",
  DAMAGE_SHIELD: "Damage shield",
  DAMAGE_SHIELD_MITIGATION: "Damage shield mitigation",
  DOT_SHIELDING: "DoT shielding",
  MELEE_SHIELDING: "Melee shielding",
  SPELL_SHIELDING: "Spell shielding"
});
var characterStatLabel = (key2) => STAT_LABELS[key2] || String(key2 || "").replace(/_/g, " ");
var CHARACTER_SLOTS = Object.freeze([
  ["charm", "Charm", "CHARM"],
  ["ear1", "Left ear", "EAR"],
  ["head", "Head", "HEAD"],
  ["face", "Face", "FACE"],
  ["ear2", "Right ear", "EAR"],
  ["neck", "Neck", "NECK"],
  ["shoulders", "Shoulders", "SHOULDERS"],
  ["arms", "Arms", "ARMS"],
  ["back", "Back", "BACK"],
  ["wrist1", "Left wrist", "WRIST"],
  ["wrist2", "Right wrist", "WRIST"],
  ["range", "Range", "RANGE"],
  ["hands", "Hands", "HANDS"],
  ["primary", "Primary", "PRIMARY"],
  ["secondary", "Secondary", "SECONDARY"],
  ["finger1", "Left finger", "FINGER"],
  ["finger2", "Right finger", "FINGER"],
  ["chest", "Chest", "CHEST"],
  ["legs", "Legs", "LEGS"],
  ["feet", "Feet", "FEET"],
  ["waist", "Waist", "WAIST"],
  ["ammo", "Ammo", "AMMO"],
  ["any1", "Any slot 1", "UNIVERSAL"],
  ["any2", "Any slot 2", "UNIVERSAL"]
].map(([id, label, kind]) => Object.freeze(__spreadValues({ id, label, kind }, kind === "UNIVERSAL" ? { universal: true } : {}))));
var SLOT_BY_ID = new Map(CHARACTER_SLOTS.map((slot) => [slot.id, slot]));
var SLOT_KINDS = new Set(CHARACTER_SLOTS.filter((slot) => !slot.universal).map((slot) => slot.kind));
var clean2 = (value, limit = 240) => String(value != null ? value : "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().replace(/\s+/g, " ").slice(0, limit);
function characterBaseItemName(value) {
  return clean2(value).replace(/(?:\s*\+(?:1[01]|[0-9]))+\s*$/u, "").trim();
}
var INVENTORY_SLOTS = new Set(CHARACTER_SLOTS.filter((slot) => slot.id !== "charm").map((slot) => slot.id));
function characterSlotKinds(value) {
  const values2 = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,|;]/) : [];
  return [...new Set(values2.slice(0, 30).map((slot) => clean2(slot, 40).toUpperCase().replace(/_/g, " ")).map((slot) => {
    var _a;
    return { EARS: "EAR", WRISTS: "WRIST", FINGERS: "FINGER", RANGED: "RANGE", POWERSOURCE: "POWER SOURCE" }[slot] || ((_a = SLOT_BY_ID.get(slot.toLowerCase())) == null ? void 0 : _a.kind) || slot;
  }).filter((slot) => slot === "ANY" || SLOT_KINDS.has(slot)))];
}
var OBSERVATION_STATS = Object.freeze({
  ac: "AC",
  acMitigation: "AC_MITIGATION",
  acMitigationSoftcap: "AC_MITIGATION_SOFTCAP",
  acEvasion: "AC_EVASION",
  attackOffense: "ATK_OFFENSE",
  attackAccuracy: "ATK_ACCURACY",
  hp: "HP",
  mana: "MP",
  endurance: "END",
  str: "STR",
  sta: "STA",
  agi: "AGI",
  dex: "DEX",
  wis: "WIS",
  int: "INT",
  cha: "CHA",
  resistPoison: "SV_POISON",
  resistMagic: "SV_MAGIC",
  resistDisease: "SV_DISEASE",
  resistFire: "SV_FIRE",
  resistCold: "SV_COLD",
  resistCorruption: "SV_CORRUPTION",
  weight: "WT",
  damage: "DMG",
  damageBonus: "DMG_BONUS",
  backstabDamage: "BACKSTAB_DMG",
  delay: "DELAY",
  hpCurrent: "HP_CURRENT",
  hpMaximum: "HP_MAXIMUM",
  manaCurrent: "MP_CURRENT",
  manaMaximum: "MP_MAXIMUM",
  enduranceCurrent: "END_CURRENT",
  enduranceMaximum: "END_MAXIMUM",
  attack: "ATK",
  attackMelee: "ATK_MELEE",
  attackRanged: "ATK_RANGED",
  attackSpeed: "ATTACK_SPEED",
  haste: "HASTE",
  hpRegen: "HP_REGEN",
  manaRegen: "MANA_REGEN",
  enduranceRegen: "END_REGEN",
  accuracy: "ACCURACY",
  avoidance: "AVOIDANCE",
  combatEffects: "COMBAT_EFFECTS",
  strikeThrough: "STRIKETHROUGH",
  stunResist: "STUN_RESIST",
  damageShield: "DAMAGE_SHIELD",
  damageShieldMitigation: "DAMAGE_SHIELD_MITIGATION",
  dotShielding: "DOT_SHIELDING",
  meleeShielding: "MELEE_SHIELDING",
  spellShielding: "SPELL_SHIELDING",
  velocity: "VELOCITY",
  primaryDps: "PRIMARY_DPS",
  secondaryDps: "SECONDARY_DPS",
  rangedDps: "RANGED_DPS"
});

// app/contribution-choice-picker.js
var CONTRIBUTION_CLASSES = Object.freeze([
  ["WAR", "Warrior"],
  ["CLR", "Cleric"],
  ["PAL", "Paladin"],
  ["RNG", "Ranger"],
  ["SHD", "Shadow Knight"],
  ["DRU", "Druid"],
  ["MNK", "Monk"],
  ["BRD", "Bard"],
  ["ROG", "Rogue"],
  ["SHM", "Shaman"],
  ["NEC", "Necromancer"],
  ["WIZ", "Wizard"],
  ["MAG", "Magician"],
  ["ENC", "Enchanter"],
  ["BST", "Beastlord"],
  ["BER", "Berserker"]
].map(([value, label]) => Object.freeze({ value, label })));
var CONTRIBUTION_SLOTS = Object.freeze([
  ["CHARM", "Charm"],
  ["EAR", "Ear"],
  ["HEAD", "Head"],
  ["FACE", "Face"],
  ["NECK", "Neck"],
  ["SHOULDERS", "Shoulders"],
  ["ARMS", "Arms"],
  ["BACK", "Back"],
  ["WRIST", "Wrist"],
  ["RANGE", "Range"],
  ["HANDS", "Hands"],
  ["PRIMARY", "Primary"],
  ["SECONDARY", "Secondary"],
  ["FINGER", "Finger"],
  ["CHEST", "Chest"],
  ["LEGS", "Legs"],
  ["FEET", "Feet"],
  ["WAIST", "Waist"],
  ["AMMO", "Ammo"],
  ["POWER SOURCE", "Power Source"],
  ["ANY", "Any slot"]
].map(([value, label]) => Object.freeze({ value, label })));
var classCodes = CONTRIBUTION_CLASSES.map((choice) => choice.value);

// app/character-class-picker.js
var codes = new Set(CONTRIBUTION_CLASSES.map((choice) => choice.value));
var aliases = CONTRIBUTION_CLASSES.flatMap((choice) => [choice.value, choice.label, choice.label.replace(/\s+/g, "")].map((name) => [name.toLowerCase(), choice.value]));
var aliasCodes = new Map(aliases);
var classPattern = new RegExp("\\b(?:" + [...aliasCodes.keys()].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|") + ")\\b", "gi");
function parseClasses(value) {
  const selected = [], unrecognized = [];
  for (const entry of Array.isArray(value) ? value : [value]) {
    const text = typeof entry === "string" ? entry : entry == null ? "" : JSON.stringify(entry);
    const remaining = text.replace(/^Classes?\s*:\s*/i, "").replace(classPattern, (match) => {
      const code = aliasCodes.get(match.toLowerCase().replace(/\s+/g, " "));
      if (code && !selected.includes(code)) selected.push(code);
      return code ? " " : match;
    });
    for (const word of remaining.split(/[\s,;|/]+/).filter(Boolean)) if (!unrecognized.includes(word)) unrecognized.push(word);
  }
  return { codes: selected, unrecognized };
}

// app/contribution-era.js
var CONTRIBUTION_ERA_CUTOVER_AT = "2026-12-08T00:01:38Z";
var cutoff = Date.parse(CONTRIBUTION_ERA_CUTOVER_AT);
var stamp = (value) => typeof value === "number" ? new Date(value).getTime() : value instanceof Date ? value.getTime() : typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
var eraAt = (at) => at >= cutoff ? "Kunark Era" : "Classic Era";
function getCurrentContributionEra(now = Date.now()) {
  const at = stamp(now);
  return eraAt(Number.isFinite(at) ? at : Date.now());
}
function defaultBrowseEra(packCurrentEra, now = Date.now()) {
  const value = typeof packCurrentEra === "string" ? packCurrentEra.trim().replace(/ Era$/, "") : "";
  const later = ["Kunark", "Velious", "Luclin", "Planes of Power", "Legacy of Ykesha", "Lost Dungeons of Norrath", "Gates of Discord", "Omens of War"];
  if (later.includes(value)) return value;
  return getCurrentContributionEra(now).replace(/ Era$/, "");
}

// app/item-browse.js
var PLAYABLE_CLASSES = /* @__PURE__ */ new Set([
  "WAR",
  "CLR",
  "PAL",
  "RNG",
  "SHD",
  "DRU",
  "MNK",
  "BRD",
  "ROG",
  "SHM",
  "NEC",
  "WIZ",
  "MAG",
  "ENC",
  "BST",
  "BER"
]);
function itemMatchesClasses(item, selectedClasses = []) {
  const selected = selectedClasses.map((value) => String(value).trim().toUpperCase()).filter((code) => PLAYABLE_CLASSES.has(code));
  if (!selected.length) return true;
  const classes = ((item == null ? void 0 : item.classes) || []).map((value) => String(value).trim().toUpperCase());
  if (classes.includes("NONE")) return false;
  if (classes.includes("ALL")) {
    const exclusionLine = ((item == null ? void 0 : item.displayLines) || []).find((line) => /^\s*Class:\s*ALL\s+EXCEPT\b/i.test(line));
    if (!exclusionLine) return true;
    const tail = exclusionLine.replace(/^\s*Class:\s*ALL\s+EXCEPT\b/i, "").toUpperCase();
    const excluded = new Set((tail.match(/\b[A-Z]{3}\b/g) || []).filter((code) => PLAYABLE_CLASSES.has(code)));
    return selected.some((code) => !excluded.has(code));
  }
  const allowed = classes.filter((code) => PLAYABLE_CLASSES.has(code));
  return !allowed.length || selected.some((code) => allowed.includes(code));
}

// app/upgrade-gear.js
var positions = CHARACTER_SLOTS.filter((slot) => slot.id !== "ammo");
var eras = ["Classic", "Kunark", "Velious", "Luclin", "Planes of Power", "Legacy of Ykesha", "Lost Dungeons of Norrath", "Gates of Discord", "Omens of War"];
var eraIndex = (era) => eras.indexOf(String(era || "").trim().replace(/ Era$/, ""));
var list = (value) => Array.isArray(value) ? value : [];
var key = (name) => normalizeWikiIdentity(characterBaseItemName(name));
var token = (value) => String(value || "").toUpperCase().replace(/[\s_-]/g, "");
var races = { HUMAN: "HUM", BARBARIAN: "BAR", ERUDITE: "ERU", WOODELF: "ELF", HIGHELF: "HIE", DARKELF: "DEF", HALFELF: "HEF", DWARF: "DWF", TROLL: "TRL", OGRE: "OGR", HALFLING: "HFL", GNOME: "GNM", IKSAR: "IKS", VAHSHIR: "VAH", FROGLOK: "FRG", DRAKKIN: "DRK" };
var raceCode = (value) => races[token(value)] || token(value);
function raceAllowed(rule, race) {
  if (!rule || /^all$/i.test(rule)) return true;
  if (!race || /^none$/i.test(rule)) return false;
  const except = /^all\s+except\b/i.test(rule);
  const codes2 = rule.replace(/^all\s+except\b/i, "").replace(/\b(wood|high|half|dark)\s+elf\b|\bvah\s+shir\b/gi, raceCode).split(/[\s,;|/]+/).filter(Boolean).map(raceCode);
  return codes2.length > 0 && (except ? !codes2.includes(race) : codes2.includes(race));
}
function combatStats(stats, lines) {
  const labels = { attack: "ATK", atk: "ATK", accuracy: "ACCURACY", avoidance: "AVOIDANCE", haste: "HASTE" };
  const extra = /* @__PURE__ */ new Map();
  for (const line of lines) {
    if (!/\b(?:attack|atk|accuracy|avoidance|haste|sv\.\s*(?:magic|cold|disease|fire|poison)):/i.test(line)) continue;
    if (!/^(?:(?:str|sta|agi|dex|wis|int|cha|hp|ac|mana|hp regen|sv (?:magic|cold|disease|fire|poison|void)|attack|atk|accuracy|avoidance|haste|sv\.\s*(?:magic|cold|disease|fire|poison)):\s*[+-]?\d+(?:\.\d+)?%?(?:\s+|$))+$/i.test(line)) continue;
    for (const [, name, n] of line.matchAll(/\b(attack|atk|accuracy|avoidance|haste|sv\.\s*(?:magic|cold|disease|fire|poison)):\s*([+-]?\d+(?:\.\d+)?)/gi)) {
      const k = labels[name.toLowerCase()] || name.toUpperCase().replace(/^SV\.\s*/, "SV_");
      extra.set(k, extra.has(k) && extra.get(k) !== Number(n) ? null : Number(n));
    }
  }
  for (const [k, v] of extra) if (!Object.hasOwn(stats, k) && v !== null) stats[k] = v;
}
function baseGear(item) {
  var _a, _b;
  const name = characterBaseItemName((item == null ? void 0 : item.name) || (item == null ? void 0 : item.wikiTitle));
  if (!name || /\(Exaltation\)$/i.test(name) || item.itemRole === "exaltation") return null;
  const lines = list(item.displayLines).filter((line) => typeof line === "string").map((line) => line.trim());
  const details = list(item.details);
  const detail = (label) => {
    var _a2;
    return (_a2 = details.find((row) => {
      var _a3;
      return ((_a3 = row == null ? void 0 : row.label) == null ? void 0 : _a3.toLowerCase()) === label;
    })) == null ? void 0 : _a2.value;
  };
  const flags = lines.filter((line) => !line.includes(":")).concat(detail("flags") || "").join(" ");
  if (/\b(?:AUGMENTATION|CONSUMABLE|FOOD|DRINK)\b/i.test(flags)) return null;
  const slots = characterSlotKinds(item.slots);
  const classes = list(item.classes).map(token);
  const skill = String(item.skill || detail("skill") || lines.find((line) => /^Skill:/i.test(line)) || "").replace(/^Skill:\s*/i, "").replace(/\s+(?:Atk\s+|Attack\s+)?Delay:.*/i, "").trim();
  const twoHanded = item.twoHanded === true || /^(?:2H\b|(?:two|2)[ -]?hand)/i.test(skill);
  const lore = item.lore === true || item.loreEquipped === true || /\bLORE\b/i.test(flags);
  const raceRule = String(list(item.races).join(" ") || detail("race") || lines.find((line) => /^Race:/i.test(line)) || "").replace(/^Race:\s*/i, "").trim();
  const levelText = (_b = (_a = item.requiredLevel) != null ? _a : detail("required level")) != null ? _b : lines.find((line) => /^Required level\b/i.test(line));
  const requiredLevel = levelText == null ? 0 : Number(String(levelText).replace(/^Required level(?:\s+of)?\s*:?\s*/i, "").replace(/\.$/, ""));
  const stats = scaledItemStats(item, 0, { fraction: 0, amplified: false });
  combatStats(stats, lines);
  if (!Object.keys(stats).some((stat) => stat !== "WT" && Number.isFinite(stats[stat]))) return null;
  if (stats.DMG > 0 !== stats.DELAY > 0) return null;
  const availability = /\bGM[ -]event\b/i.test(item.notes || "") && !/\bpossibly\b/i.test(item.notes) ? "event" : item.available === false || item.unavailable === true || /^(?:This item )?(?:no longer (?:obtainable|available|drops)|unobtainable)(?:[.!]|$)/i.test(item.notes || "") ? "legacy" : "";
  const wikiTitle = item.wikiTitle || name;
  const hasEffect = item.hasEffect === true || lines.some((line) => /^(?:[\w -]+ )?Effect\s*:\s*(?!none\b)\S/i.test(line)) || details.some((row) => /^(?:[\w -]+ )?Effect$/i.test((row == null ? void 0 : row.label) || "") && /^(?!none\b)\S/i.test(String(row.value || "").trim()));
  return { item, name, wikiTitle, key: key(wikiTitle), classes, slots, stats, skill, twoHanded, lore, raceRule, requiredLevel, availability, hasEffect };
}
var cache = /* @__PURE__ */ new WeakMap();
function indexFor(pack) {
  var _a, _b, _c;
  const items = list(pack == null ? void 0 : pack.items), version = ((_a = pack == null ? void 0 : pack.meta) == null ? void 0 : _a.manifestVersion) || ((_b = pack == null ? void 0 : pack.meta) == null ? void 0 : _b.version);
  const prior = cache.get(items);
  if (prior && prior.length === items.length && prior.version === version) return prior;
  const records = [], byName = /* @__PURE__ */ new Map(), titles = /* @__PURE__ */ new Map();
  for (const item of items) {
    if (!item || !list(item.slots).length || item.tier > 0 || /\+(?:[1-9]|1[01])\s*$/.test(item.name)) continue;
    const gear = baseGear(item);
    if (!gear) continue;
    for (const value of [gear.name, gear.wikiTitle, ...list(item.aliases)]) {
      const alias = key(value);
      if (!alias) continue;
      if (byName.has(alias) && ((_c = byName.get(alias)) == null ? void 0 : _c.wikiTitle) !== gear.wikiTitle) byName.set(alias, null);
      else byName.set(alias, gear);
    }
    titles.set(gear.wikiTitle, gear);
    records.push(gear);
  }
  const index = { records, byName, titles, version, length: items.length };
  cache.set(items, index);
  return index;
}
function equippedGear(card, index) {
  var _a, _b, _c, _d;
  const identity = card == null ? void 0 : card.catalogIdentity;
  if (!card || (identity == null ? void 0 : identity.ambiguousWeapon) || card.ambiguousWeapon || (identity == null ? void 0 : identity.match) === "fuzzy" || card.wikiMatch === "suggested") return null;
  const title = (identity == null ? void 0 : identity.wikiTitle) || card.wikiTitle;
  const name = characterBaseItemName(title || card.name || ((_a = card.inventoryOrigin) == null ? void 0 : _a.baseName));
  if ((identity == null ? void 0 : identity.match) !== "manual" && index.byName.has(key(name + " (final)")) && ((_b = index.byName.get(key(name))) == null ? void 0 : _b.stats.DMG)) return null;
  if (title && index.titles.has(title)) return index.titles.get(title);
  if (index.byName.has(key(name))) return index.byName.get(key(name));
  if (/[^*]\*$/.test(name)) return index.byName.get(key(itemExportBaseIdentity(name))) || null;
  const measuredBase = ((_c = card.observedTier) != null ? _c : card.tier) === 0 && card.augmentStatus === "none" && !((_d = card.augments) == null ? void 0 : _d.length) && card.observedStatsComplete === true && ![card.name, card.observedName].some((name2) => /\+(?:[1-9]|1[01])\s*$/.test(name2));
  const stats = card.baseStatsComplete === true ? card.baseStats : measuredBase ? card.observedStats : null;
  return stats ? baseGear(__spreadProps(__spreadValues({}, card), { stats, displayLines: [], details: [], cardDetails: [] })) : null;
}
function upgradeGear({
  pack,
  snapshot,
  classes = ((_a) => (_a = snapshot == null ? void 0 : snapshot.metadata) == null ? void 0 : _a.classes)(),
  race = ((_b) => (_b = snapshot == null ? void 0 : snapshot.metadata) == null ? void 0 : _b.race)(),
  level = ((_c) => (_c = snapshot == null ? void 0 : snapshot.metadata) == null ? void 0 : _c.level)(),
  era = ((_d) => (_d = pack == null ? void 0 : pack.meta) == null ? void 0 : _d.currentEra)(),
  eraAllowed,
  emptySlots = []
} = {}) {
  var _a2, _b2, _c2, _d2;
  const index = indexFor(pack), selected = parseClasses(classes).codes.slice(0, 3);
  const currentLevel = Number(level) > 0 ? Number(level) : null, currentRace = raceCode(race);
  const limit = eraIndex(era) >= 0 ? eraIndex(era) : eraIndex(defaultBrowseEra((_a2 = pack == null ? void 0 : pack.meta) == null ? void 0 : _a2.currentEra));
  const equipment = (snapshot == null ? void 0 : snapshot.equipment) || {}, pending = (snapshot == null ? void 0 : snapshot.pendingEquipment) || {}, inventory = snapshot == null ? void 0 : snapshot.inventoryExport;
  const cards = new Map(list(snapshot == null ? void 0 : snapshot.candidates).map((card) => [card.id, card]));
  const imported = Object.keys(equipment).filter((id) => id !== "charm" && equipment[id]).length;
  const verifiedEmpty = (inventory == null ? void 0 : inventory.importedAt) != null && inventory.emptyEquipmentCount === 23 - imported;
  const worn = /* @__PURE__ */ new Set();
  for (const id of Object.values(equipment)) {
    const card = cards.get(id);
    if (card) worn.add(key(card.wikiTitle || card.name));
  }
  const slots = positions.map((slot) => {
    const id = equipment[slot.id] || pending[slot.id], card = cards.get(id);
    const base = equipment[slot.id] ? equippedGear(card, index) : null;
    const current = base ? __spreadProps(__spreadValues({}, base), { slotId: slot.id }) : null;
    if (current) worn.add(current.key);
    return __spreadProps(__spreadValues({}, slot), {
      current,
      equipped: Boolean(id),
      empty: !id && (verifiedEmpty && slot.id !== "charm" || emptySlots.includes(slot.id)),
      unresolved: id && !current ? (card == null ? void 0 : card.name) || "Unknown item" : "",
      options: []
    });
  });
  const primary = slots.find((slot) => slot.id === "primary"), secondary = slots.find((slot) => slot.id === "secondary");
  const byKind = /* @__PURE__ */ new Map(), universal = slots.filter((slot) => slot.universal);
  for (const slot of slots) {
    if (!byKind.has(slot.kind)) byKind.set(slot.kind, []);
    byKind.get(slot.kind).push(slot);
  }
  const seen = /* @__PURE__ */ new Set(), eligible = /* @__PURE__ */ new Set();
  if (selected.length) for (const gear of index.records) {
    const { item, classes: classes2, slots: kinds } = gear;
    if (gear.availability || !classes2.length || classes2.includes("NONE")) continue;
    if (!classes2.includes("ALL") && !selected.some((code) => classes2.includes(code))) continue;
    if (!itemMatchesClasses(item, selected) || !raceAllowed(gear.raceRule, currentRace)) continue;
    if (!Number.isFinite(gear.requiredLevel) || gear.requiredLevel > (currentLevel != null ? currentLevel : 0)) continue;
    const eraPosition = eraIndex(item.era);
    if (item.era && (eraPosition < 0 || eraPosition > limit || eraAllowed && !eraAllowed(item.era))) continue;
    if (item.consumable || /^Throwing/i.test(gear.skill) || kinds.every((kind) => kind === "AMMO")) continue;
    if (worn.has(gear.key)) eligible.add(gear);
    if (seen.has(gear.key) || gear.lore && worn.has(gear.key)) continue;
    seen.add(gear.key);
    const targets = kinds.includes("ANY") ? slots : [...kinds.flatMap((kind) => byKind.get(kind) || []), ...universal];
    for (const slot of targets) {
      if (slot.unresolved || ((_b2 = slot.current) == null ? void 0 : _b2.key) === gear.key) continue;
      if (slot.universal) {
        slot.options.push(gear);
        continue;
      }
      if (gear.twoHanded && slot.id !== "primary") continue;
      if (slot === secondary && primary.unresolved) continue;
      const other = gear.twoHanded ? secondary : slot === secondary && ((_c2 = primary.current) == null ? void 0 : _c2.twoHanded) ? primary : null;
      if (other == null ? void 0 : other.unresolved) continue;
      if (other && !other.current && !other.empty && !((_d2 = primary.current) == null ? void 0 : _d2.twoHanded)) continue;
      slot.options.push((other == null ? void 0 : other.current) ? __spreadProps(__spreadValues({}, gear), { displaced: [other.current], displacedSlots: [other.id] }) : gear);
    }
  }
  for (const slot of slots) {
    if (slot.current) slot.currentEligible = eligible.has(index.titles.get(slot.current.wikiTitle)) && (slot.universal || slot.current.slots.includes(slot.kind) || slot.current.slots.includes("ANY"));
  }
  return { slots, classes: selected, race: currentRace, level: currentLevel };
}

// app/upgrade-priorities.js
var UPGRADE_EVIDENCE = Object.freeze({
  "url": "https://eqlwiki.com/Player_List",
  "date": "2026-12-29",
  "catalog": "wiki-20261225T223436Z",
  "profiles": 25,
  "equipped": 567,
  "universal": 50,
  "excluded": 27,
  "items": 490,
  "classes": {
    "WAR": 3,
    "PAL": 6,
    "SHD": 6,
    "RNG": 6,
    "BRD": 5,
    "ROG": 4,
    "MNK": 9,
    "BER": 2,
    "BST": 1,
    "CLR": 3,
    "DRU": 5,
    "SHM": 9,
    "NEC": 5,
    "WIZ": 2,
    "MAG": 3,
    "ENC": 6
  }
});
var UPGRADE_PRIORITIES = Object.freeze({
  WAR: Object.freeze({
    HP: 1,
    AC: 5.148,
    MP: 0,
    END: 0.694,
    STR: 1.749,
    STA: 2.465,
    AGI: 1.659,
    DEX: 1.521,
    WIS: 0,
    INT: 0,
    CHA: 0.114,
    HASTE: 3.213,
    RATIO: 309.968,
    HP_REGEN: 11.921,
    MANA_REGEN: 0,
    ATK: 1.7,
    ACCURACY: 2,
    AVOIDANCE: 3.5,
    SV_MAGIC: 1.7,
    SV_FIRE: 1.419,
    SV_COLD: 1.384,
    SV_DISEASE: 1.136,
    SV_POISON: 1.154,
    SV_CORRUPTION: 1.453,
    BACKSTAB_DMG: 0,
    END_REGEN: 6.794,
    ATTACK_SPEED: 3.213
  }),
  PAL: Object.freeze({
    HP: 1,
    AC: 4.71,
    MP: 0.496,
    END: 0.494,
    STR: 1.412,
    STA: 2.194,
    AGI: 1.517,
    DEX: 1.169,
    WIS: 0.999,
    INT: 0,
    CHA: 0.22,
    HASTE: 2.648,
    RATIO: 251.932,
    HP_REGEN: 10.891,
    MANA_REGEN: 12.807,
    ATK: 1.3,
    ACCURACY: 1.7,
    AVOIDANCE: 3.2,
    SV_MAGIC: 1.706,
    SV_FIRE: 1.37,
    SV_COLD: 1.375,
    SV_DISEASE: 1.139,
    SV_POISON: 1.148,
    SV_CORRUPTION: 1.409,
    BACKSTAB_DMG: 0,
    END_REGEN: 4.68,
    ATTACK_SPEED: 2.648
  }),
  SHD: Object.freeze({
    HP: 1,
    AC: 4.722,
    MP: 0.501,
    END: 0.485,
    STR: 1.641,
    STA: 2.138,
    AGI: 1.529,
    DEX: 1.194,
    WIS: 0,
    INT: 0.964,
    CHA: 0.112,
    HASTE: 2.871,
    RATIO: 267.128,
    HP_REGEN: 10.906,
    MANA_REGEN: 12.592,
    ATK: 1.4,
    ACCURACY: 1.8,
    AVOIDANCE: 3.2,
    SV_MAGIC: 1.719,
    SV_FIRE: 1.389,
    SV_COLD: 1.346,
    SV_DISEASE: 1.149,
    SV_POISON: 1.173,
    SV_CORRUPTION: 1.406,
    BACKSTAB_DMG: 0,
    END_REGEN: 4.653,
    ATTACK_SPEED: 2.871
  }),
  RNG: Object.freeze({
    HP: 1,
    AC: 3.38,
    MP: 0.394,
    END: 0.593,
    STR: 1.74,
    STA: 1.771,
    AGI: 1.404,
    DEX: 2.264,
    WIS: 0.881,
    INT: 0,
    CHA: 0.111,
    HASTE: 3.507,
    RATIO: 352.815,
    HP_REGEN: 8.935,
    MANA_REGEN: 10.363,
    ATK: 2,
    ACCURACY: 2.6,
    AVOIDANCE: 2.2,
    SV_MAGIC: 1.72,
    SV_FIRE: 1.369,
    SV_COLD: 1.363,
    SV_DISEASE: 1.124,
    SV_POISON: 1.162,
    SV_CORRUPTION: 1.421,
    BACKSTAB_DMG: 0,
    END_REGEN: 5.623,
    ATTACK_SPEED: 3.507
  }),
  BRD: Object.freeze({
    HP: 1,
    AC: 3.367,
    MP: 0.198,
    END: 0.489,
    STR: 1.184,
    STA: 1.806,
    AGI: 1.399,
    DEX: 1.922,
    WIS: 0,
    INT: 0.317,
    CHA: 1.108,
    HASTE: 2.727,
    RATIO: 256.59,
    HP_REGEN: 9.928,
    MANA_REGEN: 4.225,
    ATK: 1.2,
    ACCURACY: 1.6,
    AVOIDANCE: 2.4,
    SV_MAGIC: 1.694,
    SV_FIRE: 1.37,
    SV_COLD: 1.381,
    SV_DISEASE: 1.139,
    SV_POISON: 1.149,
    SV_CORRUPTION: 1.41,
    BACKSTAB_DMG: 0,
    END_REGEN: 4.631,
    ATTACK_SPEED: 2.727
  }),
  ROG: Object.freeze({
    HP: 1,
    AC: 3.068,
    MP: 0,
    END: 0.694,
    STR: 2.263,
    STA: 1.645,
    AGI: 1.613,
    DEX: 2.043,
    WIS: 0,
    INT: 0,
    CHA: 0.11,
    HASTE: 3.921,
    RATIO: 397.769,
    HP_REGEN: 8.951,
    MANA_REGEN: 0,
    ATK: 2.3,
    ACCURACY: 2.7,
    AVOIDANCE: 2,
    SV_MAGIC: 1.644,
    SV_FIRE: 1.391,
    SV_COLD: 1.363,
    SV_DISEASE: 1.102,
    SV_POISON: 1.135,
    SV_CORRUPTION: 1.411,
    BACKSTAB_DMG: 8.347,
    END_REGEN: 6.743,
    ATTACK_SPEED: 3.921
  }),
  MNK: Object.freeze({
    HP: 1,
    AC: 3.471,
    MP: 0,
    END: 0.713,
    STR: 2.048,
    STA: 1.776,
    AGI: 1.911,
    DEX: 1.812,
    WIS: 0,
    INT: 0,
    CHA: 0.11,
    HASTE: 3.728,
    RATIO: 390.994,
    HP_REGEN: 8.932,
    MANA_REGEN: 0,
    ATK: 2.1,
    ACCURACY: 2.5,
    AVOIDANCE: 2.7,
    SV_MAGIC: 1.66,
    SV_FIRE: 1.382,
    SV_COLD: 1.343,
    SV_DISEASE: 1.121,
    SV_POISON: 1.145,
    SV_CORRUPTION: 1.407,
    BACKSTAB_DMG: 0,
    END_REGEN: 6.779,
    ATTACK_SPEED: 3.728
  }),
  BER: Object.freeze({
    HP: 1,
    AC: 3.188,
    MP: 0,
    END: 0.821,
    STR: 2.396,
    STA: 1.871,
    AGI: 1.291,
    DEX: 1.931,
    WIS: 0,
    INT: 0,
    CHA: 0.108,
    HASTE: 3.973,
    RATIO: 418.694,
    HP_REGEN: 9.956,
    MANA_REGEN: 0,
    ATK: 2.3,
    ACCURACY: 2.6,
    AVOIDANCE: 2,
    SV_MAGIC: 1.684,
    SV_FIRE: 1.39,
    SV_COLD: 1.364,
    SV_DISEASE: 1.148,
    SV_POISON: 1.169,
    SV_CORRUPTION: 1.414,
    BACKSTAB_DMG: 0,
    END_REGEN: 7.922,
    ATTACK_SPEED: 3.973
  }),
  BST: Object.freeze({
    HP: 1,
    AC: 3.27,
    MP: 0.602,
    END: 0.49,
    STR: 1.524,
    STA: 1.662,
    AGI: 1.63,
    DEX: 1.711,
    WIS: 1.118,
    INT: 0,
    CHA: 0.111,
    HASTE: 3,
    RATIO: 295.782,
    HP_REGEN: 9.971,
    MANA_REGEN: 14.902,
    ATK: 1.7,
    ACCURACY: 2,
    AVOIDANCE: 2.2,
    SV_MAGIC: 1.678,
    SV_FIRE: 1.353,
    SV_COLD: 1.329,
    SV_DISEASE: 1.097,
    SV_POISON: 1.124,
    SV_CORRUPTION: 1.416,
    BACKSTAB_DMG: 0,
    END_REGEN: 4.676,
    ATTACK_SPEED: 3
  }),
  CLR: Object.freeze({
    HP: 1,
    AC: 3.611,
    MP: 0.987,
    END: 0.108,
    STR: 0.431,
    STA: 1.656,
    AGI: 0.864,
    DEX: 0.311,
    WIS: 1.571,
    INT: 0,
    CHA: 0.228,
    HASTE: 0.496,
    RATIO: 50.955,
    HP_REGEN: 8.939,
    MANA_REGEN: 24.112,
    ATK: 0.3,
    ACCURACY: 0.4,
    AVOIDANCE: 1.8,
    SV_MAGIC: 1.673,
    SV_FIRE: 1.389,
    SV_COLD: 1.367,
    SV_DISEASE: 1.15,
    SV_POISON: 1.161,
    SV_CORRUPTION: 1.432,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.045,
    ATTACK_SPEED: 0.496
  }),
  DRU: Object.freeze({
    HP: 1,
    AC: 2.664,
    MP: 0.893,
    END: 0.107,
    STR: 0.429,
    STA: 1.46,
    AGI: 0.871,
    DEX: 0.319,
    WIS: 1.447,
    INT: 0,
    CHA: 0.333,
    HASTE: 0.409,
    RATIO: 40.531,
    HP_REGEN: 8.953,
    MANA_REGEN: 20.711,
    ATK: 0.2,
    ACCURACY: 0.3,
    AVOIDANCE: 1.6,
    SV_MAGIC: 1.68,
    SV_FIRE: 1.41,
    SV_COLD: 1.385,
    SV_DISEASE: 1.108,
    SV_POISON: 1.154,
    SV_CORRUPTION: 1.424,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.024,
    ATTACK_SPEED: 0.409
  }),
  SHM: Object.freeze({
    HP: 1,
    AC: 3.075,
    MP: 0.782,
    END: 0.21,
    STR: 0.656,
    STA: 1.837,
    AGI: 0.976,
    DEX: 0.547,
    WIS: 1.324,
    INT: 0,
    CHA: 0.226,
    HASTE: 0.824,
    RATIO: 86.962,
    HP_REGEN: 15.906,
    MANA_REGEN: 18.994,
    ATK: 0.5,
    ACCURACY: 0.6,
    AVOIDANCE: 1.9,
    SV_MAGIC: 1.7,
    SV_FIRE: 1.392,
    SV_COLD: 1.349,
    SV_DISEASE: 1.118,
    SV_POISON: 1.141,
    SV_CORRUPTION: 1.419,
    BACKSTAB_DMG: 0,
    END_REGEN: 2.051,
    ATTACK_SPEED: 0.824
  }),
  NEC: Object.freeze({
    HP: 1,
    AC: 2.458,
    MP: 0.777,
    END: 0.108,
    STR: 0,
    STA: 1.653,
    AGI: 0.25,
    DEX: 0,
    WIS: 0,
    INT: 1.257,
    CHA: 0.224,
    HASTE: 0.31,
    RATIO: 35.686,
    HP_REGEN: 14.886,
    MANA_REGEN: 17.629,
    ATK: 0.2,
    ACCURACY: 0.3,
    AVOIDANCE: 1.6,
    SV_MAGIC: 1.694,
    SV_FIRE: 1.403,
    SV_COLD: 1.386,
    SV_DISEASE: 1.113,
    SV_POISON: 1.159,
    SV_CORRUPTION: 1.422,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.025,
    ATTACK_SPEED: 0.31
  }),
  WIZ: Object.freeze({
    HP: 1,
    AC: 2.349,
    MP: 1.022,
    END: 0.107,
    STR: 0,
    STA: 1.468,
    AGI: 0.25,
    DEX: 0,
    WIS: 0,
    INT: 1.632,
    CHA: 0.113,
    HASTE: 0.198,
    RATIO: 25.473,
    HP_REGEN: 7.946,
    MANA_REGEN: 24.905,
    ATK: 0.1,
    ACCURACY: 0.2,
    AVOIDANCE: 1.5,
    SV_MAGIC: 1.671,
    SV_FIRE: 1.393,
    SV_COLD: 1.371,
    SV_DISEASE: 1.121,
    SV_POISON: 1.146,
    SV_CORRUPTION: 1.414,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.026,
    ATTACK_SPEED: 0.198
  }),
  MAG: Object.freeze({
    HP: 1,
    AC: 2.467,
    MP: 0.891,
    END: 0.108,
    STR: 0,
    STA: 1.45,
    AGI: 0.25,
    DEX: 0,
    WIS: 0,
    INT: 1.397,
    CHA: 0.114,
    HASTE: 0.297,
    RATIO: 30.472,
    HP_REGEN: 7.958,
    MANA_REGEN: 21.978,
    ATK: 0.2,
    ACCURACY: 0.3,
    AVOIDANCE: 1.5,
    SV_MAGIC: 1.695,
    SV_FIRE: 1.374,
    SV_COLD: 1.339,
    SV_DISEASE: 1.115,
    SV_POISON: 1.134,
    SV_CORRUPTION: 1.453,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.045,
    ATTACK_SPEED: 0.297
  }),
  ENC: Object.freeze({
    HP: 1,
    AC: 2.675,
    MP: 0.912,
    END: 0.11,
    STR: 0,
    STA: 1.55,
    AGI: 0.25,
    DEX: 0,
    WIS: 0,
    INT: 1.283,
    CHA: 1.323,
    HASTE: 0.304,
    RATIO: 30.637,
    HP_REGEN: 8.954,
    MANA_REGEN: 22.27,
    ATK: 0.2,
    ACCURACY: 0.3,
    AVOIDANCE: 1.8,
    SV_MAGIC: 1.699,
    SV_FIRE: 1.351,
    SV_COLD: 1.36,
    SV_DISEASE: 1.128,
    SV_POISON: 1.139,
    SV_CORRUPTION: 1.409,
    BACKSTAB_DMG: 0,
    END_REGEN: 1.052,
    ATTACK_SPEED: 0.304
  })
});

// app/upgrade-scores.js
var record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var sameFields = (value, template) => record(value) && Object.keys(value).length === Object.keys(template).length && Object.keys(template).every((key2) => Object.hasOwn(value, key2));
function validateStatWeights(raw) {
  if (!sameFields(raw, { schemaVersion: 1, revisionId: 1, weights: null }) || raw.schemaVersion !== 1 || !Number.isSafeInteger(raw.revisionId) || raw.revisionId <= 0 || !sameFields(raw.weights, UPGRADE_PRIORITIES)) return null;
  const weights = {};
  for (const [code, template] of Object.entries(UPGRADE_PRIORITIES)) {
    const stats = raw.weights[code];
    if (!sameFields(stats, template) || stats.ATTACK_SPEED !== stats.HASTE) return null;
    const row = {};
    for (const key2 of Object.keys(template)) {
      const value = stats[key2];
      if (!Number.isFinite(value) || value < 0 || value > 1e4) return null;
      row[key2] = value;
    }
    if (!Object.values(row).some((value) => value > 0)) return null;
    weights[code] = Object.freeze(row);
  }
  return Object.freeze({ revisionId: raw.revisionId, weights: Object.freeze(weights) });
}
function blendedWeights(classes, priorities = UPGRADE_PRIORITIES) {
  const rows = [...new Set(classes)].filter((c) => Object.hasOwn(priorities, c)).map((c) => priorities[c]);
  const weights = {};
  for (const key2 of new Set(rows.flatMap((row) => Object.keys(row)))) {
    if (key2 === "ATTACK_SPEED") continue;
    const [first = 0, second = 0, third = 0] = rows.map((row) => row[key2]).filter(Number.isFinite).sort((a, b) => b - a);
    weights[key2] = key2 === "MP" ? (first + second) / 2 : (75 * first + 15 * second + 10 * third) / 100;
  }
  return weights;
}
var TOLERANCE = 5;
function upgradeBand(percent, best = false, open = false) {
  if (best) return "best";
  if (open) return "open";
  if (percent >= 35) return "extraordinary";
  if (percent >= 15) return "significant";
  if (percent === null || percent > TOLERANCE) return "upgrade";
  if (percent < -TOLERANCE) return "downgrade";
  return "sidegrade";
}
var haste = (gear) => {
  var _a, _b;
  return Math.max(0, (_b = (_a = gear == null ? void 0 : gear.stats.HASTE) != null ? _a : gear == null ? void 0 : gear.stats.ATTACK_SPEED) != null ? _b : 0);
};
var isHand = (id) => id === "primary" || id === "secondary";
function values(gear, weights, hands, ranged) {
  const { stats } = gear, result = {};
  for (const [key2, value] of Object.entries(stats)) {
    if (!hands && key2 === "BACKSTAB_DMG" && stats.DMG > 0) continue;
    if (key2 !== "HASTE" && key2 !== "RATIO" && Number.isFinite(weights[key2]) && weights[key2] && value && Number.isFinite(value)) result[key2] = value;
  }
  if (ranged && stats.DMG > 0 && stats.DELAY > 0 && weights.RATIO) result.RATIO = stats.DMG / stats.DELAY;
  return result;
}
var skills = {
  // DW growth/cap at 50/final cap, double attack start/cap, triple attack
  BRD: [5, 210, 210],
  BST: [5, 210, 210],
  MNK: [7, 252, 252, 15, 250, true],
  WAR: [5, 210, 240, 15, 245, true],
  ROG: [6, 210, 245, 16, 240, true],
  RNG: [5, 210, 240, 20, 235, true],
  BER: [0, 0, 0, 15, 250, true],
  SHD: [0, 0, 0, 20, 235],
  PAL: [0, 0, 0, 20, 235]
};
function combatModel(classes, level) {
  const lvl = Math.min(80, Math.max(1, Math.floor(Number(level) || 50)));
  let dual = 0, da = 0, triple = 0, melee = false;
  for (const cls of classes) {
    if (!Object.hasOwn(skills, cls)) continue;
    melee = true;
    const [growth, cap, max, start, limit, ta] = skills[cls];
    dual = Math.max(dual, lvl <= 50 ? Math.min(growth * lvl + 5, cap) : Math.min(cap + (lvl - 50) * 5, max));
    if (lvl >= start) da = Math.max(da, (lvl + Math.min(lvl * 5, limit)) / 500);
    if (ta && lvl >= 46) triple = 100 / 900;
  }
  return { lvl, melee, ranger: classes.includes("RNG"), primary: 1 + da + da * triple, secondary: (1 + da) * dual / 400 };
}
function handRating(model, gear, hand) {
  const { DMG: d, DELAY: t } = gear.stats;
  if (!(d > 0 && t > 0)) return 0;
  if (hand === "secondary") return 2 * d / t * model.secondary;
  const { lvl } = model;
  const bonus = lvl < 28 ? 0 : (gear.twoHanded ? 1.1 : 0.8) * Math.max(lvl, d) * Math.min(t, 50) / 40 * lvl / 100;
  return (2 * d + bonus) / t * model.primary;
}
function pieceScore(items, weights, retainedHaste, slot, model) {
  const hands = isHand(slot.id), ranged = slot.id === "range" && model.ranger;
  const stats = {}, points = {};
  let score = 0;
  function add(key2, value, amount) {
    stats[key2] = (stats[key2] || 0) + value;
    points[key2] = (points[key2] || 0) + amount;
    score += amount;
  }
  const bestHaste = items.reduce((best, item) => Math.max(best, haste(item)), retainedHaste);
  const fastest = bestHaste > retainedHaste && items.find((item) => haste(item) === bestHaste);
  for (const item of items) {
    const start = score, weapon = hands && item.stats.DMG > 0 && item.stats.DELAY > 0;
    const fields = values(item, weights, hands, ranged);
    if (item === fastest && weights.HASTE) fields.HASTE = bestHaste - retainedHaste;
    for (const [key2, value] of Object.entries(fields)) {
      add(key2, value, weights[key2] * value * (weapon && model.melee ? 0.25 : 1));
    }
    if (weapon && weights.RATIO) {
      const rating = handRating(model, item, item.slotId || slot.id);
      add("HAND_RATING", rating, rating * weights.RATIO * (model.melee ? 1 : 0.25));
    }
    if (item.hasEffect && score > start) {
      const allowance = (score - start) * 0.05;
      add("EFFECT", allowance, allowance);
    }
  }
  return { stats, points, score };
}
function scoreSwap(slot, option, weights, worn, model) {
  const replaced = [slot.current, ...option.displaced || []].filter(Boolean);
  const hands = isHand(slot.id);
  const beforeItems = hands ? [.../* @__PURE__ */ new Set([...worn.filter((g) => isHand(g.slotId)), ...replaced])] : replaced;
  const afterItems = hands ? [...beforeItems.filter((g) => !replaced.includes(g)), option] : [option];
  const retained = worn.reduce((best, item) => beforeItems.includes(item) ? best : Math.max(best, haste(item)), 0);
  const before = pieceScore(beforeItems, weights, retained, slot, model);
  const after = pieceScore(afterItems, weights, retained, slot, model);
  const gain = after.score - before.score;
  return { before, after, gain, retained, replaced };
}
function upgradeChanges({ before, after }) {
  return [.../* @__PURE__ */ new Set([...Object.keys(before.stats), ...Object.keys(after.stats)])].map((key2) => {
    const from = before.stats[key2] || 0, to = after.stats[key2] || 0;
    return { key: key2, from, to, delta: to - from, points: (after.points[key2] || 0) - (before.points[key2] || 0) };
  }).filter((s) => s.delta !== 0 || Math.abs(s.points) > epsilon).sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || a.key.localeCompare(b.key));
}
var epsilon = 1e-7;
function rankUpgrades(gear, { locks = [], includeDowngrades = false, priorities = UPGRADE_PRIORITIES } = {}) {
  var _a;
  const weights = blendedWeights(gear.classes, priorities);
  const model = combatModel(gear.classes, gear.level);
  const worn = gear.slots.map((slot) => slot.current).filter(Boolean);
  const rows = [], skipped = [], bestWorn = /* @__PURE__ */ new Set();
  for (const slot of gear.slots) {
    if (locks.includes(slot.id) || !slot.current && !slot.empty) {
      skipped.push({ slot, reason: locks.includes(slot.id) ? "Locked" : slot.unresolved ? "Base unavailable" : "Not imported" });
      continue;
    }
    const options = [];
    let best = 0, baseline = 0;
    for (const option of slot.options) {
      if ((_a = option.displacedSlots) == null ? void 0 : _a.some((id) => locks.includes(id))) continue;
      const swap = scoreSwap(slot, option, weights, worn, model);
      baseline = Math.max(baseline, swap.before.score);
      const open = !swap.replaced.length;
      let percent = !open && swap.before.score > epsilon ? 100 * (Math.abs(swap.gain) < epsilon ? 0 : swap.gain) / swap.before.score : null;
      if (percent !== null && Math.abs(Math.abs(percent) - TOLERANCE) < epsilon) percent = Math.sign(percent) * TOLERANCE;
      if (!includeDowngrades && (swap.after.score <= 0 && swap.gain <= epsilon || swap.gain < -epsilon && (percent === null || percent < -TOLERANCE))) continue;
      const row = __spreadProps(__spreadValues({}, swap), { slot, option, open, weights, percent });
      best = Math.max(best, swap.gain);
      options.push(row);
    }
    if (!slot.options.length && slot.currentEligible) {
      const retained = worn.reduce((n, item) => item === slot.current ? n : Math.max(n, haste(item)), 0);
      baseline = pieceScore([slot.current], weights, retained, slot, model).score;
    }
    const top = baseline + best;
    const qualifies = (gain) => top > epsilon && best - gain <= top * TOLERANCE / 100 + epsilon;
    if (slot.currentEligible && qualifies(0)) bestWorn.add(slot.id);
    for (const row of options) {
      row.best = qualifies(row.gain);
      row.wornBest = bestWorn.has(slot.id);
      row.band = upgradeBand(row.percent, row.best, row.open);
      if (!row.best && !row.open && row.percent === null && row.gain <= epsilon) {
        row.band = row.gain < -epsilon ? "downgrade" : "sidegrade";
      }
      rows.push(row);
    }
  }
  rows.sort((a, b) => Number(a.open) - Number(b.open) || b.gain - a.gain || a.option.name.localeCompare(b.option.name));
  return { rows, skipped, weights, bestWorn };
}
