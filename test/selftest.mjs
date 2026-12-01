#!/usr/bin/env node
/** 不依赖主站：把 JSON-RPC 喂给 server.mjs，核对 tools/list 和每个工具的 tools/call。 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(resolve(root, "plugin.json"), "utf8"));
const scenes = JSON.parse(readFileSync(resolve(root, "materials/scenes.json"), "utf8"));

let failed = 0;

function check(cond, message) {
  if (!cond) {
    failed += 1;
    console.error(`失败：${message}`);
  }
}

function rpc(calls) {
  const lines = calls.map((item) => JSON.stringify(item));
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ["server.mjs"], { cwd: root });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      err += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`server 退出 ${code}\n${err}`));
        return;
      }
      const messages = out.split("\n").filter(Boolean).map((line) => JSON.parse(line));
      resolvePromise(messages);
    });
    child.stdin.write(`${lines.join("\n")}\n`);
    child.stdin.end();
  });
}

function call(id, name, arguments_) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: arguments_ } };
}

function resultOf(messages, id) {
  const msg = messages.find((item) => item.id === id);
  if (!msg?.result) throw new Error(`没有 id ${id} 的结果：${JSON.stringify(msg)}`);
  return msg.result;
}

function textOf(result) {
  return result.content?.[0]?.text ?? "";
}

const requests = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hot-board", version: "0.8.0" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
  { jsonrpc: "2.0", id: 9, method: "nope" },
  call(10, "roll_dice", { notation: "1d20" }),
  call(11, "roll_dice", { notation: "2d6+3" }),
  call(12, "roll_dice", { notation: "1d20+2", mode: "advantage" }),
  call(13, "roll_dice", { notation: "1d20", mode: "disadvantage" }),
  call(14, "roll_dice", { notation: "2d6", mode: "advantage" }),
  call(15, "roll_dice", { notation: "1d7" }),
  call(16, "get_scene", { scene: "c1" }),
  call(17, "get_scene", { scene: "c9", flags: { bloodOlmsSlain: 1, viaLadder: true } }),
  call(18, "get_scene", { scene: "nope" }),
  call(19, "move_to_scene", { from: "c1", to: "c2" }),
  call(20, "move_to_scene", { from: "c1", to: "c9" }),
  call(21, "move_to_scene", { from: "c10a", to: "c10b" }),
  call(22, "move_to_scene", { from: "c10a", to: "c10b", opened: true }),
  call(23, "lookup_rule", { query: "优势" }),
  call(24, "lookup_rule", { query: "短休" }),
  call(25, "lookup_rule", { query: "完全不存在的词条xyz" }),
  call(26, "show_scene", { scene: "c1" }),
  call(27, "show_scene", { scene: "nope" }),
  call(28, "show_choices", { prompt: "接下来你打算做什么？", options: [{ label: "顺着鞋印往东", value: "我顺着鞋印往东下坡" }, { label: "先看看箱子" }] }),
  call(29, "show_choices", { options: [{ label: "一" }, { label: "二" }, { label: "三" }, { label: "四" }, { label: "五" }, { label: "六" }, { label: "七" }] }),
  call(30, "create_character", { name: "阿兰" }),
  call(31, "create_character", { name: "阿兰", method: "array", abilities: { 力量: 8, 敏捷: 14, 体质: 15, 智力: 12, 感知: 13, 魅力: 10 } }),
  call(32, "create_character", { name: "阿兰", method: "roll" }),
  call(33, "create_character", { name: "阿兰", abilities: { 力量: 15, 敏捷: 15, 体质: 15, 智力: 15, 感知: 15, 魅力: 15 } }),
  call(34, "get_scene", { scene: "c11", flags: { batsHome: true } }),
];

for (let i = 0; i < 12; i += 1) requests.push(call(100 + i, "show_scene", { scene: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10a", "c10b", "c11"][i] }));

const messages = await rpc(requests);
const byId = new Map(messages.map((msg) => [msg.id, msg]));
check(messages.length === requests.filter((item) => item.id !== undefined).length, "带 id 的请求应各有一条响应，通知不回复");

const init = resultOf(messages, 1);
check(init.serverInfo?.name === "dungeon", "initialize 的 serverInfo.name");
check(init.protocolVersion === "2025-06-18", "protocolVersion");

const listed = resultOf(messages, 2).tools;
check(Array.isArray(listed) && listed.length === manifest.tools.length, "tools/list 数量与 plugin.json 一致");
manifest.tools.forEach((tool, index) => {
  const got = listed[index];
  check(got?.name === tool.name, `工具顺序 ${tool.name}`);
  check(got?.description === tool.description, `${tool.name} 的 description 与清单一致`);
  check(typeof got?.description === "string" && got.description.length > 0, `${tool.name} 说明非空`);
  check(got?.inputSchema && typeof got.inputSchema === "object" && !Array.isArray(got.inputSchema), `${tool.name} 的 inputSchema 是对象`);
  check(JSON.stringify(got?.inputSchema ?? "").length <= 8000, `${tool.name} 的 inputSchema 不超过 8000 字符`);
});

const unknown = byId.get(9);
check(unknown?.error?.code === -32601, "未知方法返回 -32601");

function assertDice(result, { count, sides, modifier, mode }) {
  check(result.isError !== true, `掷骰不应失败：${textOf(result)}`);
  const card = result.card;
  check(card?.type === "dice", "骰子卡片");
  check(Array.isArray(card?.rolls) && card.rolls.length === (mode ? 1 : count), "骰子颗数");
  check(card.rolls.every((n) => Number.isInteger(n) && n >= 1 && n <= sides), "点数落在面数内");
  const sum = card.rolls.reduce((acc, n) => acc + n, 0) + card.modifier;
  check(card.total === sum && card.modifier === modifier, `合计对得上：${JSON.stringify(card)}`);
  check(!/\d+d\d+/.test(textOf(result)), `对玩家的文字不含骰子算式：${textOf(result)}`);
  if (mode) {
    const matched = textOf(result).match(/点数是 (\d+) 和 (\d+)/);
    check(matched, "优势或劣势写出两颗点数");
    if (matched) {
      const a = Number(matched[1]);
      const b = Number(matched[2]);
      const kept = mode === "advantage" ? Math.max(a, b) : Math.min(a, b);
      check(card.rolls[0] === kept, "卡片上的点数是按规则留下的那一颗");
      check(textOf(result).includes(mode === "advantage" ? "较高" : "较低"), "文字说明取高或取低");
    }
  }
}

assertDice(resultOf(messages, 10), { count: 1, sides: 20, modifier: 0 });
assertDice(resultOf(messages, 11), { count: 2, sides: 6, modifier: 3 });
assertDice(resultOf(messages, 12), { count: 1, sides: 20, modifier: 2, mode: "advantage" });
assertDice(resultOf(messages, 13), { count: 1, sides: 20, modifier: 0, mode: "disadvantage" });
check(resultOf(messages, 14).isError === true && !resultOf(messages, 14).card, "伤害骰不能带优势");
check(resultOf(messages, 15).isError === true && !resultOf(messages, 15).card, "非法面数要失败");

const camp = textOf(resultOf(messages, 16));
check(camp.includes("【营地】c1") && camp.includes("对玩家朗读：") && camp.includes("不要朗读："), "营地同时有朗读和主持人段");
check(!camp.includes("暗处有东西在呼吸") && !camp.includes("月牙形的石头"), "当前场景不带出后面房间的原文");
check((camp.match(/【/g) || []).length === 1, "一次只返回一个场景标题");

const lair = textOf(resultOf(messages, 17));
check(lair.includes("【滴水的泥室】c9") && lair.includes("还剩 2 只") && lair.includes("醒着"), "当前巢穴按 flags 说明剩余只数");
check(resultOf(messages, 18).isError === true && !textOf(resultOf(messages, 18)).includes("c10b"), "未知场景不列出全部 id");

const moved = textOf(resultOf(messages, 19));
check(resultOf(messages, 19).isError !== true && moved.includes("已从 c1 走到 c2") && moved.includes("蓝苔"), "沿出口可以进蓝口");
const blocked = textOf(resultOf(messages, 20));
check(resultOf(messages, 20).isError === true && !blocked.includes("暗处有东西在呼吸"), "不能抄近路，也不泄露目的地");
const sealed = textOf(resultOf(messages, 21));
check(resultOf(messages, 21).isError === true && !sealed.includes("月牙形的石头"), "泥墙没挖开不能进圆室");
check(textOf(resultOf(messages, 22)).includes("月牙形的石头") && resultOf(messages, 22).isError !== true, "挖开后才进入圆室");

check(textOf(resultOf(messages, 23)).includes("【优势与劣势】") && textOf(resultOf(messages, 23)).includes("较高"), "查得到优势");
check(textOf(resultOf(messages, 24)).includes("【休息】") && textOf(resultOf(messages, 24)).includes("一个小时"), "短休查到休息");
check(textOf(resultOf(messages, 25)).includes("没有对上"), "查不到时要说明");

const image = resultOf(messages, 26);
check(image.isError !== true && image.card?.type === "image" && image.card.asset === "scenes/c1.png", "营地图片卡片");
const png = readFileSync(resolve(root, "assets", image.card.asset));
check(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), "图片是 PNG");
check(resultOf(messages, 27).isError === true && !resultOf(messages, 27).card, "没有的场景不返回图片");

const choice = resultOf(messages, 28);
check(choice.isError !== true && choice.card?.type === "choice" && choice.card.options.length === 2, "选项卡片");
check(choice.card.options[1].value === undefined, "value 与 label 相同时不重复放");
check(textOf(choice).includes("用户也可以直接打字"), "选项不禁止打字");
check(resultOf(messages, 29).isError === true && !resultOf(messages, 29).card, "超过 6 个选项要拒绝");

const made = textOf(resultOf(messages, 30));
const state = JSON.parse(made.slice(made.lastIndexOf("\n") + 1));
check(state.name === "阿兰" && state.scene === "c1" && state.hp === 10 && state.maxHp === 10 && state.ac === 12, "预设角色的生命、护甲和场景");
check(state.inventory.length === 3 && state.abilities.敏捷 === 15 && state.flags.bloodOlmsSlain === 0, "背包、属性和 flags");
const assigned = JSON.parse(textOf(resultOf(messages, 31)).split("\n").pop());
check(assigned.abilities.体质 === 15 && assigned.maxHp === 10, "标准数组可重分配");
const rolled = JSON.parse(textOf(resultOf(messages, 32)).split("\n").pop());
check(Object.values(rolled.abilities).every((n) => n >= 3 && n <= 18), "掷出来的属性在三颗骰子范围内");
check(resultOf(messages, 33).isError === true, "重复的标准数组要拒绝");

const emptyWell = textOf(resultOf(messages, 34));
const aloud = emptyWell.split("看得见、闻得到：")[0];
check(aloud.includes("帆布是空的") && !aloud.includes("白胡子"), "蝙蝠回家后井底的朗读不再描写老人躺在那里");

for (let i = 0; i < 12; i += 1) {
  const shown = resultOf(messages, 100 + i);
  check(shown.card?.type === "image" && shown.isError !== true, `场景图片 ${shown.card?.asset}`);
}

const ids = Object.keys(scenes);
check(ids.length === 12, "场景数据是 12 个");
for (const id of ids) {
  for (const exit of scenes[id].exits) {
    check(scenes[exit.to]?.exits.some((item) => item.to === id), `${id} 到 ${exit.to} 有回路`);
  }
}

if (failed) {
  console.error(`自测失败 ${failed} 项`);
  process.exit(1);
}
console.log(`自测通过：tools/list ${listed.length} 个工具，场景 ${ids.length} 个，每个工具都调用过。`);
