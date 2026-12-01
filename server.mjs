#!/usr/bin/env node
/** 地下城冒险：stdio JSON-RPC，只用 Node 内置模块。存档由主站代管，本进程不写盘。 */
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { normalize, resolve, sep } from "node:path";

const ROOT = import.meta.dirname;
const SIDES = new Set([4, 6, 8, 10, 12, 20, 100]);
const ABILITIES = ["力量", "敏捷", "体质", "智力", "感知", "魅力"];
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

function loadJson(name) {
  const full = resolve(ROOT, "materials", name);
  return JSON.parse(readFileSync(full, "utf8"));
}

const SCENES = loadJson("scenes.json");
const RULES = loadJson("rules.json");
const SCENE_ORDER = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10a", "c10b", "c11"];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function modifier(score) {
  return Math.floor((Number(score) - 10) / 2);
}

function formatMod(n) {
  if (n === 0) return "";
  return n > 0 ? `+${n}` : String(n);
}

function rollNotation(raw) {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(String(raw ?? "").replace(/\s+/g, ""));
  if (!m) return null;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3]) : 0;
  if (count < 1 || count > 20 || !SIDES.has(sides) || mod < -100 || mod > 100) return null;
  const rolls = [];
  for (let i = 0; i < count; i += 1) rolls.push(randomInt(1, sides + 1));
  const total = rolls.reduce((sum, n) => sum + n, 0) + mod;
  const notation = `${count}d${sides}${formatMod(mod)}`;
  return { notation, rolls, modifier: mod, total, sides, count };
}

function faceWords(sides, count) {
  const face = `${sides} 面`;
  if (count === 1) return `一个 ${face}骰子`;
  return `${count} 颗 ${face}骰子`;
}

function speakNormal(rolled) {
  const points = rolled.rolls.join("、");
  const mod = rolled.modifier === 0
    ? ""
    : rolled.modifier > 0
      ? `调整值加 ${rolled.modifier}。`
      : `调整值减 ${Math.abs(rolled.modifier)}。`;
  return `掷了 ${faceWords(rolled.sides, rolled.count)}，点数是 ${points}。${mod}合计 ${rolled.total}。`;
}

function speakKeep(mode, sides, first, extra, kept, mod, total) {
  const word = mode === "advantage" ? "优势" : "劣势";
  const which = mode === "advantage" ? "较高" : "较低";
  const modText = mod === 0 ? "" : mod > 0 ? `再加上调整值 ${mod}，` : `再减去 ${Math.abs(mod)}，`;
  return `${word}：掷了两个 ${sides} 面骰子，点数是 ${first} 和 ${extra}。按规则取${which}的 ${kept}。${modText}用来结算的结果是 ${total}。`;
}

function rollDice(args) {
  const mode = args?.mode == null || args.mode === "" ? "normal" : args.mode;
  if (mode !== "normal" && mode !== "advantage" && mode !== "disadvantage") {
    return { isError: true, text: "mode 只能是 normal、advantage 或 disadvantage。" };
  }
  let notation = args?.notation;
  if (notation == null || notation === "") {
    if (args?.count == null || args?.sides == null) {
      return { isError: true, text: "要给 notation，例如一个 20 面骰子写成 1d20；或同时给 count 和 sides。" };
    }
    const mod = args.modifier == null ? 0 : args.modifier;
    notation = `${args.count}d${args.sides}${formatMod(Number(mod) || 0)}`;
  }
  const rolled = rollNotation(notation);
  if (!rolled) {
    return { isError: true, text: "骰子没认出来。颗数 1 到 20，面数只能是 4、6、8、10、12、20、100，调整值在 -100 到 100 之间。" };
  }
  if (mode === "normal") {
    return {
      text: speakNormal(rolled),
      card: { type: "dice", notation: rolled.notation, rolls: rolled.rolls, modifier: rolled.modifier, total: rolled.total },
    };
  }
  if (rolled.count !== 1) {
    return { isError: true, text: "优势和劣势只加在一颗决定成败的骰子上。伤害骰不要带优势或劣势。" };
  }
  const extra = randomInt(1, rolled.sides + 1);
  const first = rolled.rolls[0];
  const kept = mode === "advantage" ? Math.max(first, extra) : Math.min(first, extra);
  const total = kept + rolled.modifier;
  const cardNotation = `1d${rolled.sides}${formatMod(rolled.modifier)}`;
  return {
    text: speakKeep(mode, rolled.sides, first, extra, kept, rolled.modifier, total),
    card: { type: "dice", notation: cardNotation, rolls: [kept], modifier: rolled.modifier, total },
  };
}

function assetPath(raw) {
  if (typeof raw !== "string") return null;
  const rel = raw.trim().replace(/\\/g, "/");
  if (!rel || rel.startsWith("/") || rel.split("/").some((part) => part === "" || part === "." || part === "..")) return null;
  if (!/^[a-zA-Z0-9_./-]+$/.test(rel)) return null;
  const ext = rel.split(".").pop()?.toLowerCase() ?? "";
  if (!["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return null;
  const root = resolve(ROOT, "assets");
  const full = normalize(resolve(root, rel));
  if (full !== root && !full.startsWith(root + sep)) return null;
  if (!existsSync(full)) return null;
  return rel;
}

function sceneOf(raw) {
  if (typeof raw !== "string") return null;
  const id = raw.trim();
  if (!Object.prototype.hasOwnProperty.call(SCENES, id)) return null;
  return { id, ...SCENES[id] };
}

function flagsOf(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const n = Number(src.bloodOlmsSlain);
  return {
    viaLadder: Boolean(src.viaLadder),
    noisy: Boolean(src.noisy),
    bloodOlmsSlain: Number.isInteger(n) && n > 0 ? Math.min(n, 3) : 0,
    damBroken: Boolean(src.damBroken),
    batsHome: Boolean(src.batsHome),
  };
}

function readAloud(scene, flags) {
  if (flags.batsHome && scene.readAloudBatsHome) return scene.readAloudBatsHome;
  if (scene.id === "c9" && flags.damBroken && scene.readAloudDamBroken) return scene.readAloudDamBroken;
  return scene.readAloud;
}

function wardenText(scene, flags) {
  const lines = [scene.warden];
  if (scene.id === "c9") {
    const left = 3 - flags.bloodOlmsSlain;
    const awake = flags.viaLadder || flags.noisy;
    lines.push(`按传入的 flags，这里还剩 ${left} 只。${awake ? "它们醒着，并且在戒备。" : "玩家若是从蓝口进来且没有大动静，它们睡着；从绳梯下来或已经弄出动静，则醒着。"}`);
    if (flags.damBroken) lines.push("坝已经毁了。不要再把墙说成完好的。");
  }
  if (scene.id === "c6" && flags.batsHome) lines.push("蝙蝠已经离开。不要再描述头顶的尖叫声。");
  if (scene.id === "c11" && flags.batsHome) lines.push("老人不在井底。不要描述他正躺在帆布上。");
  return lines.join("\n");
}

function formatScene(scene, flags) {
  const lines = [`【${scene.title}】${scene.id}`, "对玩家朗读：", readAloud(scene, flags), "", "看得见、闻得到："];
  for (const clue of scene.clues) lines.push(`- ${clue.name}：${clue.text}`);
  if (scene.npcs?.length) {
    lines.push("", "在场：");
    for (const npc of scene.npcs) lines.push(`- ${npc.name}：${npc.text}`);
  }
  if (scene.checks?.length) {
    lines.push("", "可能的检定（对玩家用这段里的大白话，点数必须来自 roll_dice）：");
    for (const check of scene.checks) lines.push(`- ${check.name}：${check.text}`);
  }
  lines.push("", "出口（只能走到这些 id；hint 可以告诉玩家，不要添出口之外的房间）：");
  for (const exit of scene.exits) {
    const gate = exit.gate === "dig" ? " 泥墙还在时不能走，挖开后调用 move_to_scene 要带 opened 为 true。" : "";
    lines.push(`- ${exit.to}｜${exit.label}。${exit.hint}${gate}`);
  }
  lines.push("", "不要朗读：", wardenText(scene, flags), "上面这段不要告诉玩家，也不要拿去描述别的房间。");
  return lines.join("\n");
}

function getScene(args) {
  const scene = sceneOf(args?.scene);
  if (!scene) return { isError: true, text: "没有这个场景。新游戏从 c1 开始，之后只查询存档里的 scene，不要把别的 id 传进来。" };
  return { text: formatScene(scene, flagsOf(args?.flags)) };
}

function moveToScene(args) {
  const from = sceneOf(args?.from);
  if (!from) return { isError: true, text: "没有出发的场景。from 用存档里的 scene。新游戏是 c1。" };
  const toId = typeof args?.to === "string" ? args.to.trim() : "";
  const exit = from.exits.find((item) => item.to === toId);
  if (!exit) {
    const options = from.exits.map((item) => `${item.label}（${item.to}）`).join("、");
    return { isError: true, text: `从【${from.title}】走不到那里。现在能走的是：${options}。没有返回目的地里面的样子。` };
  }
  if (exit.gate === "dig" && args?.opened !== true) {
    return { isError: true, text: "泥墙还堵着。空手大约要一个小时，有挖掘工具只要几分钟。挖开之后再移动，并把 opened 设为 true。墙后面的样子先不要讲。" };
  }
  const to = sceneOf(exit.to);
  if (!to) return { isError: true, text: "出口指向了不存在的场景。" };
  const arrived = `已从 ${from.id} 走到 ${to.id}。请把存档里的 scene 改成 ${to.id}，立刻整份 save_state。\n\n${formatScene(to, flagsOf(args?.flags))}`;
  return { text: arrived };
}

function lookupRule(args) {
  const query = typeof args?.query === "string" ? args.query.trim().toLowerCase() : "";
  if (!query) return { isError: true, text: "要给一个关键词，例如：检定、优势、伤害、休息。" };
  const tokens = query.split(/\s+/).filter(Boolean);
  const scored = RULES.map((rule) => {
    const hay = `${rule.title}\n${rule.keywords.join("\n")}\n${rule.body}`.toLowerCase();
    const title = rule.title.toLowerCase();
    const keys = rule.keywords.map((item) => item.toLowerCase());
    let score = 0;
    for (const token of tokens) {
      if (title.includes(token)) score += 5;
      else if (keys.some((key) => key.includes(token))) score += 3;
      else if (hay.includes(token)) score += 1;
      else return { rule, score: 0 };
    }
    return { rule, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.rule.title.localeCompare(b.rule.title, "zh"));
  if (!scored.length) {
    const titles = RULES.map((rule) => rule.title).join("、");
    return { text: `没有对上的条目。可以查的是：${titles}。` };
  }
  const picked = scored.slice(0, 3);
  const lines = picked.map((item) => `【${item.rule.title}】\n${item.rule.body}`);
  if (scored.length > 3) {
    const rest = scored.slice(3).map((item) => item.rule.title).join("、");
    lines.push(`还有更多：${rest}。把关键词说窄一点可以单独查。`);
  }
  return { text: lines.join("\n\n") };
}

function showScene(args) {
  const scene = sceneOf(args?.scene);
  if (!scene) return { isError: true, text: "没有这个场景。新游戏从 c1 开始，之后只显示存档里的 scene。" };
  const asset = assetPath(scene.asset);
  if (!asset) return { isError: true, text: `【${scene.title}】还没有放进 assets 的图片，不能现画，也不要另找来路不明的图。` };
  return { text: `${scene.title}\n图片 ${asset}。这是预制的原创插画。`, card: { type: "image", asset, alt: scene.alt } };
}

const CHOICE_OPTIONS = 6;
const CHOICE_LABEL = 80;
const CHOICE_VALUE = 200;
const CHOICE_PROMPT = 200;

function oneLine(raw, max) {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || text.length > max) return null;
  return text;
}

function showChoices(args) {
  const options = args?.options;
  if (!Array.isArray(options) || options.length < 1 || options.length > CHOICE_OPTIONS) {
    return { isError: true, text: `选项需要 1–${CHOICE_OPTIONS} 个。` };
  }
  let prompt = "";
  if (args?.prompt != null && args.prompt !== "") {
    prompt = oneLine(args.prompt, CHOICE_PROMPT);
    if (!prompt) return { isError: true, text: `prompt 需要是不超过 ${CHOICE_PROMPT} 字的文字。` };
  }
  const cleaned = [];
  for (let i = 0; i < options.length; i += 1) {
    const item = options[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { isError: true, text: `第 ${i + 1} 个选项必须是对象。` };
    }
    const label = oneLine(item.label, CHOICE_LABEL);
    if (!label) return { isError: true, text: `第 ${i + 1} 个选项的 label 必填，且不超过 ${CHOICE_LABEL} 字。` };
    const row = { label };
    if (item.value != null && item.value !== "") {
      const value = oneLine(item.value, CHOICE_VALUE);
      if (!value) return { isError: true, text: `第 ${i + 1} 个选项的 value 需要是不超过 ${CHOICE_VALUE} 字的文字。` };
      if (value !== label) row.value = value;
    }
    cleaned.push(row);
  }
  const card = prompt ? { type: "choice", prompt, options: cleaned } : { type: "choice", options: cleaned };
  const head = prompt ? `${prompt}\n` : "";
  const lines = cleaned.map((opt) => (opt.value ? `${opt.label}（发出「${opt.value}」）` : opt.label));
  return { text: `${head}可点选项：${lines.join("、")}。用户也可以直接打字。`, card };
}

function abilityBlock(source) {
  const abilities = {};
  for (const name of ABILITIES) {
    const score = Number(source[name]);
    if (!Number.isInteger(score) || score < 1 || score > 20) return null;
    abilities[name] = score;
  }
  return abilities;
}

function rollAbilities() {
  const abilities = {};
  for (const name of ABILITIES) {
    const dice = [0, 0, 0, 0].map(() => randomInt(1, 7));
    dice.sort((a, b) => a - b);
    abilities[name] = dice[1] + dice[2] + dice[3];
  }
  return abilities;
}

function createCharacter(args) {
  const name = oneLine(args?.name, 40);
  if (!name) return { isError: true, text: "要给角色名字，不超过 40 字。" };
  const method = args?.method == null || args.method === "" ? "array" : args.method;
  if (method !== "array" && method !== "roll") return { isError: true, text: "method 只能是 array 或 roll。" };
  let abilities;
  let how;
  if (method === "roll") {
    if (args?.abilities != null) return { isError: true, text: "roll 不要再传 abilities，六项属性由骰子决定。" };
    abilities = rollAbilities();
    how = "六项属性各掷四颗 6 面骰子，去掉最低的一颗。";
  } else if (args?.abilities == null) {
    abilities = { 力量: 13, 敏捷: 15, 体质: 14, 智力: 10, 感知: 12, 魅力: 8 };
    how = "用了预设分配：力量 13、敏捷 15、体质 14、智力 10、感知 12、魅力 8。玩家要换的话，把 15、14、13、12、10、8 重新分配后再调用一次，method 仍用 array，并传入 abilities。";
  } else {
    abilities = abilityBlock(args.abilities);
    if (!abilities) return { isError: true, text: "abilities 要包含力量、敏捷、体质、智力、感知、魅力，每项是 1 到 20 的整数。" };
    const got = ABILITIES.map((key) => abilities[key]).sort((a, b) => a - b);
    const expect = [...STANDARD_ARRAY].sort((a, b) => a - b);
    if (got.some((n, i) => n !== expect[i])) {
      return { isError: true, text: "标准数组只能是 15、14、13、12、10、8，每项用一次。" };
    }
    how = "用了玩家分配的标准数组。";
  }
  const con = modifier(abilities.体质);
  const dex = modifier(abilities.敏捷);
  const maxHp = Math.max(1, 8 + con);
  const state = {
    name,
    scene: "c1",
    hp: maxHp,
    maxHp,
    ac: 10 + dex,
    proficiency: 2,
    hitDie: 8,
    hitDice: 1,
    abilities,
    inventory: ["短刀", "火把", "干粮"],
    flags: { viaLadder: false, noisy: false, bloodOlmsSlain: 0, damBroken: false, batsHome: false },
  };
  const mods = ABILITIES.map((key) => `${key} ${abilities[key]}（调整值 ${formatMod(modifier(abilities[key])) || "0"}）`).join("，");
  const text = [
    `${name} 准备好了。${how}`,
    `生命 ${maxHp}，护甲 ${state.ac}，熟练加值 2。生命骰是一颗 8 面骰子，现在有 1 颗。`,
    mods + "。",
    "背包里有短刀、火把、干粮。人在营地 c1。",
    "下面这份 state 请原样整份交给 save_state。本工具不写盘。访客会得到主站的「存档只对登录用户开放。」那时不要反复保存。",
    JSON.stringify(state),
  ].join("\n");
  return { text };
}

const TOOLS = [
  {
    name: "roll_dice",
    description: "用安全随机掷骰，并返回骰子卡片。notation 如 1d20、2d6+1。优势或劣势只用于一颗骰子，参数 mode 填 advantage 或 disadvantage。",
    inputSchema: {
      type: "object",
      properties: {
        notation: { type: "string", description: "骰子表达式，如 1d20 或 2d6+1。颗数 1–20，面数 4、6、8、10、12、20、100。" },
        count: { type: "integer", description: "没有 notation 时的颗数，1–20。" },
        sides: { type: "integer", description: "没有 notation 时的面数。" },
        modifier: { type: "integer", description: "调整值，-100–100。不写就是 0。" },
        mode: { type: "string", enum: ["normal", "advantage", "disadvantage"], description: "normal 为普通。advantage 取较高，disadvantage 取较低。只对一颗骰子。" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_scene",
    description: "只返回一个场景：玩家看得见的描述、线索、出口和检定。scene 必须是存档里的当前场景，不要拿它预览还没走到的房间。",
    inputSchema: {
      type: "object",
      properties: {
        scene: { type: "string", description: "存档里的当前场景 id。新游戏是 c1。" },
        flags: {
          type: "object",
          description: "存档 flags，用来改这一间已经发生过的事，例如 noisy、batsHome、damBroken、bloodOlmsSlain。",
          additionalProperties: true,
        },
      },
      required: ["scene"],
      additionalProperties: false,
    },
  },
  {
    name: "move_to_scene",
    description: "从当前场景沿剧本写明的出口走到相邻场景。没有这条出口就拒绝，并且不返回目的地的内容。",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "存档里的当前场景 id。" },
        to: { type: "string", description: "当前场景出口列表里的目的地 id。" },
        opened: { type: "boolean", description: "只有挖开泥墙后走到墙后那一间才设为 true。" },
        flags: { type: "object", description: "存档 flags，传给到达的那一间。", additionalProperties: true },
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_rule",
    description: "按关键词查阅地下城冒险的规则条目，例如检定、优势、攻击、伤害、休息。每次最多返回三条。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "关键词，例如 检定、优势、归零、短休。" },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "show_scene",
    description: "显示该场景在 assets 里的预制图片。没有对应文件就不返回图片。",
    inputSchema: {
      type: "object",
      properties: {
        scene: { type: "string", description: "存档里的当前场景 id。" },
      },
      required: ["scene"],
      additionalProperties: false,
    },
  },
  {
    name: "show_choices",
    description: "把一组可点选项交给用户。用户仍可自己打字。label 是按钮文字，value 是点下去发出的那句话；不写 value 就发 label。",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "可选提示，例如：接下来你打算做什么？" },
        options: {
          type: "array",
          description: "1–6 个选项。每项 label 必填，value 可选。",
          items: {
            type: "object",
            properties: {
              label: { type: "string", description: "按钮文字，最多 80 字" },
              value: { type: "string", description: "点下去发出的用户消息，最多 200 字。不写就发 label" },
            },
            required: ["label"],
            additionalProperties: false,
          },
        },
      },
      required: ["options"],
      additionalProperties: false,
    },
  },
  {
    name: "create_character",
    description: "创建一名一级冒险者，给出生命、六项属性、护甲、背包和起始场景。不写盘。请把返回的 state 整份交给主站存档。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "角色名，最多 40 字。" },
        method: { type: "string", enum: ["array", "roll"], description: "array 用标准数组，roll 为每项属性掷四颗 6 面骰子去掉最低。" },
        abilities: {
          type: "object",
          description: "method 为 array 时可选。六项必须正好是 15、14、13、12、10、8 各一次。",
          properties: {
            力量: { type: "integer" },
            敏捷: { type: "integer" },
            体质: { type: "integer" },
            智力: { type: "integer" },
            感知: { type: "integer" },
            魅力: { type: "integer" },
          },
          required: ["力量", "敏捷", "体质", "智力", "感知", "魅力"],
          additionalProperties: false,
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
];

function call(name, args) {
  if (name === "roll_dice") return rollDice(args);
  if (name === "get_scene") return getScene(args);
  if (name === "move_to_scene") return moveToScene(args);
  if (name === "lookup_rule") return lookupRule(args);
  if (name === "show_scene") return showScene(args);
  if (name === "show_choices") return showChoices(args);
  if (name === "create_character") return createCharacter(args);
  return { isError: true, text: `未知工具 ${name}` };
}

function validateData() {
  if (SCENE_ORDER.length !== 12) throw new Error("场景数不是 12");
  for (const id of SCENE_ORDER) {
    if (!SCENES[id]) throw new Error(`缺少场景 ${id}`);
    for (const exit of SCENES[id].exits) {
      if (!SCENES[exit.to]) throw new Error(`${id} 的出口 ${exit.to} 不存在`);
      const back = SCENES[exit.to].exits.some((item) => item.to === id);
      if (!back) throw new Error(`${id} → ${exit.to} 没有回路`);
    }
  }
  for (const rule of RULES) {
    if (!rule.id || !rule.title || !rule.body || !Array.isArray(rule.keywords)) throw new Error("规则条目不完整");
  }
}

validateData();

const rl = createInterface({ input: process.stdin });
rl.on("close", () => process.exit(0));
rl.on("line", (line) => {
  const text = line.trim();
  if (!text) return;
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return;
  }
  const { id, method } = msg;
  if (typeof method === "string" && method.startsWith("notifications/")) return;
  const reply = (result) => {
    if (id !== undefined) send({ jsonrpc: "2.0", id, result });
  };
  const fail = (message) => {
    if (id !== undefined) send({ jsonrpc: "2.0", id, error: { code: -32601, message } });
  };
  if (method === "initialize") {
    return reply({
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "dungeon", version: "0.1.0" },
    });
  }
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: TOOLS });
  if (method === "tools/call") {
    const out = call(msg.params?.name, msg.params?.arguments ?? {});
    return reply({
      content: [{ type: "text", text: out.text }],
      isError: Boolean(out.isError),
      ...(out.card ? { card: out.card } : {}),
    });
  }
  return fail(`method not found: ${method}`);
});
