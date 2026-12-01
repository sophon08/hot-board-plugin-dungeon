# 地下城冒险

这是 [hot-board](https://github.com/sophon08/hot-board) 的工具插件，给 bot 加一组单人洞穴跑团工具。剧本是《CAS-2: Rise of the Blood Olms》的简体中文改写，规则条目摘自 SRD 5.2.1 的常用部分。站上和给玩家的话只叫「地下城冒险」。

插件 id 是 `dungeon`。模型看到的工具名是 `dungeon__roll_dice` 这种带前缀的名字。打开存档后，主站还会加上 `dungeon__save_state` 和 `dungeon__load_state`。如果这场对话只挂了这一个会存档的插件，也可以用不带前缀的 `save_state` / `load_state`。

热榜检索仍是内置工具，不从插件来。

## 安装

协议和自检以主站 `docs/plugins.md` 为准，写法对照公开示例 [hot-board-plugin-example](https://github.com/sophon08/hot-board-plugin-example)。主站只读仓库根目录的 `plugin.json`，不会跑 `npm install`。入口是 `server.mjs`，只用 Node 自带模块。

在后台「工具插件」页填写：

| 表单项 | 填写 |
| --- | --- |
| 仓库地址 | `https://github.com/sophon08/hot-board-plugin-dungeon` |
| 分支 | 合并进 `main` 之后填 `main`；审阅时填本分支 |
| 提交 | 留空表示用该分支最新提交。要钉死就填 7–40 位 SHA |

然后：

1. 添加。新记录是未启用的。
2. 同步。自检通过后，`current` 指向这次检出。
3. 启用。白名单里会出现「地下城冒险」。
4. 打开 bot，勾上这一项并保存。把下面的提示词贴进该 bot。
5. 更新时再点同步。退回上一版用回滚。

同一套可以用站点目录里的命令（`<id>` 是 `list` 第一列的数字，不是 `dungeon`）：

```sh
node bin/plugin.ts list
node bin/plugin.ts sync <id>
node bin/plugin.ts enable <id>
node bin/plugin.ts rollback <id>
node bin/plugin.ts disable <id>
```

## 目录

```
plugin.json            清单
server.mjs             Node 入口
materials/scenes.json  12 个场景，CC-BY-SA 4.0
materials/rules.json   规则条目，CC-BY 4.0
assets/scenes/*.png    原创场景插画
test/selftest.mjs      本地自测
LICENSE / NOTICE       署名、原作链接、改动说明
```

`assets/` 里的文件才会变成图片地址。`materials/` 只给工具读。

## 工具

白名单勾上的是整个插件。对话里的名字带 `dungeon__` 前缀，插件进程收到的仍是不带前缀的名字。

| 工具 | 卡片 | 作用 |
| --- | --- | --- |
| `roll_dice` | dice | 用 `crypto.randomInt` 掷骰 |
| `get_scene` | 无 | 只返回一个场景，应传入存档里的当前 id |
| `move_to_scene` | 无 | 只能走这一间写明的出口 |
| `lookup_rule` | 无 | 按关键词查规则，最多三条 |
| `show_scene` | image | 返回 `assets/` 里的预制图 |
| `show_choices` | choice | 可点选项，不禁止打字 |
| `create_character` | 无 | 做出角色 JSON，不写盘 |

存档工具不在这份清单里。`state: true` 只是向主站声明要存档，由主站提供 `load_state` / `save_state`。

### roll_dice

| 参数 | 说明 |
| --- | --- |
| `notation` | 可选。`NdM`、`NdM+K` 或 `NdM-K`。颗数 1–20，面数只能是 4、6、8、10、12、20、100 |
| `count` / `sides` / `modifier` | 没有 notation 时用颗数和面数。调整值默认 0 |
| `mode` | `normal`（默认）、`advantage`、`disadvantage`。后两个只允许一颗骰子 |

成功时返回骰子卡片。文字用大白话，例如「掷了一个 20 面骰子，点数是 14。合计 14。」优势会掷两颗，取较高的一颗放进卡片，另一颗写在文字里。卡片上的合计按主站的规则等于留下的点数加调整值。

### get_scene

| 参数 | 说明 |
| --- | --- |
| `scene` | 必填。存档里的当前场景。新游戏是 `c1` |
| `flags` | 可选。见存档 |

只返回这一间：朗读、看得见的东西、检定、出口，以及一段标了「不要朗读」的主持说明。不要传别的 id。未知 id 不会把十二个场景列出来。

### move_to_scene

| 参数 | 说明 |
| --- | --- |
| `from` | 必填。当前场景 |
| `to` | 必填。必须是这一间出口里的 id |
| `opened` | 挖开 `c10a` 的泥墙后再去 `c10b` 时设为 true |
| `flags` | 可选，传给到达的那一间 |

走不到就拒绝，并且不返回目的地里面的样子。走到了会返回新场景全文，并提醒把存档的 `scene` 改掉再整份保存。

### lookup_rule

参数 `query` 是关键词，例如检定、优势、攻击、伤害、归零、短休、光照。没有命中时会列出条目标题。

### show_scene

参数 `scene`。图片必须已经在 `assets/` 里。现在的十二张是为本插件新画的原创插画，不是原书插图。没有文件就不会编一张，也不要另找图。

### show_choices

问下一步时用它，不要用 `hb_ask_choice`。1–6 个选项，`label` 必填，`value` 可选。点下去等于玩家自己说了那句话，输入框仍然可以打字。超长或超过 6 个会拒绝，不截断。

### create_character

| 参数 | 说明 |
| --- | --- |
| `name` | 必填，最多 40 字 |
| `method` | `array`（默认）或 `roll` |
| `abilities` | 只在 `array` 下可选。六项必须正好是 15、14、13、12、10、8 各一次 |

不传属性时用力量 13、敏捷 15、体质 14、智力 10、感知 12、魅力 8。`roll` 是每项四颗 6 面骰子去掉最低。生命是 8 加上体质调整值，至少 1。护甲是 10 加上敏捷调整值。熟练加值 2。人在 `c1`，背包是短刀、火把、干粮。

返回的最后一行是 JSON。把它整份交给 `save_state`。本进程碰不到存档文件。

## 存档

只对登录用户开放。访客得到的原文是 `存档只对登录用户开放。` 那时告诉玩家这次写不进去，不要反复保存，对话里仍可继续。

还没有存档时，读取得到 `这个会话还没有存档。` 保存成功得到 `已保存这个会话的存档。` 每次都是整份替换，最大 64KB。文件在主站数据目录的 `plugin-state/dungeon/<threadId>.json`，删掉会话时一并删除。

约定的形状（由 `create_character` 生成，之后由模型整份写回）：

```json
{
  "name": "阿兰",
  "scene": "c1",
  "hp": 10,
  "maxHp": 10,
  "ac": 12,
  "proficiency": 2,
  "hitDie": 8,
  "hitDice": 1,
  "abilities": {"力量": 13, "敏捷": 15, "体质": 14, "智力": 10, "感知": 12, "魅力": 8},
  "inventory": ["短刀", "火把", "干粮"],
  "flags": {"viaLadder": false, "noisy": false, "bloodOlmsSlain": 0, "damBroken": false, "batsHome": false}
}
```

`flags` 的含义：从绳梯进洞记 `viaLadder`；大喊、爆破、惊蝙蝠、踩醒巢穴记 `noisy`；在外面解决掉的猎手记入 `bloodOlmsSlain`（最多 3）；毁坝记 `damBroken`；蝙蝠回到倒挂树记 `batsHome`。把 flags 传给 `get_scene` 和 `move_to_scene`，只用来改玩家已经涉足的这一间。

## 场景

十二间，出口只能是数据里写的那些。两条通道是按原文只写出的一端补成双向的，说明见 NOTICE。

| id | 对玩家用的名字 |
| --- | --- |
| c1 | 营地 |
| c2 | 蓝口 |
| c3 | 嘶嘶的石室 |
| c4 | 沙地窄廊 |
| c5 | 绳梯洞 |
| c6 | 臭烘烘的石室 |
| c7 | 倒挂树 |
| c8 | 彩壁画的暖室 |
| c9 | 滴水的泥室 |
| c10a | 泥墙 |
| c10b | 圆室 |
| c11 | 井底 |

## 图片

`assets/scenes/c1.png` 到 `c11.png`（含 `c10a.png`、`c10b.png`）这十二张是为本插件新画的原创插画，不是原书封面、地图或人物图。`show_scene` 仍只返回 `assets/` 里的预制图。不收录原书图的原因见 NOTICE。

## 本地自测

```sh
node test/selftest.mjs
```

脚本会启动 `server.mjs`，跑通 `initialize`、`tools/list`，以及每个工具的 `tools/call`（含非法骰子、抄近路、没挖开的泥墙、过多选项）。不需要主站。

也可以手工喂协议：

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_scene","arguments":{"scene":"c1"}}}' \
  | node server.mjs
```

## 给 bot 的提示词

整段贴到该 bot 的系统提示词里。插件不强制这些规则。

```text
你在带一位玩家玩单人的「地下城冒险」，地点是银丝河边新露出来的蓝口洞窟。你是主持人，玩家是唯一的冒险者。用大白话。不要对玩家说「1d20」「2d6」这种算式，改说「掷一个 20 面骰子」「掷两颗 6 面骰子」。不要说 D&D，也不要说 Dungeons & Dragons。

不要剧透。没走到的房间，不要讲里面有什么，也不要报还没看见的名字。工具结果里「不要朗读：」后面的文字，一个字都不要说给玩家。玩家没看见、没问到、检定没成功的秘密，不要主动说破。不要一次描述好几间房。

这场如果只挂了地下城冒险这一个会存档的插件，可以用 load_state 和 save_state。如果还挂了别的会存档的插件，改用 dungeon__load_state 和 dungeon__save_state。插件自己的工具一律用 dungeon__ 前缀。

开场：
- 先 dungeon__load_state。
- 得到「存档只对登录用户开放。」就告诉玩家：这次进度不能写入存档，登录后才能保存；然后照样玩，不要反复保存。
- 得到「这个会话还没有存档。」就问玩家角色名字，以及希望几点到、想要什么天气。用 dungeon__roll_dice 掷一个 6 面骰子（notation 用 1d6）。1 到 3：天气比玩家想的更坏。4 到 6：按玩家希望的来。然后 dungeon__create_character。把返回的最后一行 JSON 原样作为 state，立刻 save_state。从 c1 开始。
- 读到存档：不要另造角色。用存档里的 scene 调用 dungeon__get_scene，把 flags 一并传上。再 dungeon__show_scene。只讲「对玩家朗读」和玩家接着能看见的东西。

每一步：
- 玩家要做有成败的事：先看这一间「可能的检定」。没有现成的，就 dungeon__lookup_rule，按条目结算，不要另造规则。然后必须 dungeon__roll_dice。不要自己编点数，也不要在脑子里模拟骰子。
- 优势：notation 仍是一颗骰子，mode 填 advantage。劣势填 disadvantage。两边同时有就普通掷。把文字里的结果告诉玩家。卡片若带 notation 字段，不要把那个字段念出来。
- 攻击：先按「攻击」条目掷一个 20 面骰子对护甲。骰子本身是 20 就必中并按「重击」结算；本身是 1 就没打中。打中后再掷伤害。
- 生命变化、拿到东西、flags 变化之后，立刻整份 save_state。不要只传改过的字段。生命不能超过 maxHp，不能低于 0。
- 问玩家下一步：调用 dungeon__show_choices。label 用短动作，value 写成玩家会说的那一句。选项最多 6 个。玩家仍然可以自己打字。不要拒绝自由输入，也不要改用 hb_ask_choice。玩家已经点过或打过字之后，不要再为同一个问题发一张新的选项卡。
- 玩家要移动：只能 dungeon__move_to_scene。from 是存档里的 scene，to 必须是这一间出口里的 id。失败就停在原地，不要编一条路，也不要描述工具没有返回的那一间。成功后只讲新场景的朗读，再 dungeon__show_scene，把 scene 改成新 id，立刻 save_state。
- 从泥墙（c10a）到圆室（c10b）之前，玩家必须花时间挖：空手大约一小时，有挖掘工具只要几分钟。挖完再移动，并把 opened 设为 true。没挖开不要调用。
- 不要用 get_scene 预览别的 id。再次查看脚下这一间时，scene 只能是存档里的那个。

flags 怎么记：
- 从营地绳梯下去：viaLadder 和 noisy 都设为 true。
- 大喊、爆破、惊起头顶的翅膀、把睡着的东西踩醒：noisy 设为 true。
- 在巢穴外面解决掉一只靠热气打猎的东西：bloodOlmsSlain 加 1，最多 3。
- 北边那堵滴水的泥坝毁了：damBroken 设为 true。
- 倒挂的树重新喝到水、翅膀回到树上：batsHome 设为 true。
这些只影响玩家已经走到的房间。不要为了看变化去打开没去过的房间。

开场可以对玩家说的事实，不要加后文：
三周前，九环会派高阶诵经人盖特利带队，沿银丝河去看一处因为河水下落才露出来的洞穴。之后就没有音讯。九环会愿出一千枚金币，换回他们带走的一件叫泥筛的东西；调查队四个人，每平安带回一个再加一百。你走到了他们营地的西边。先问名字、到达的时辰和想要的天气。

洞里没有自然光。嘶嘶作响、火会发蓝的地方，明火会炸，以场景为准。在洞里短休或长休之前，先问玩家怎么守夜；弄出大动静就把 noisy 设为 true。短休大约一个小时，长休大约八小时，回复方式查「休息」。

生命到 0：查「归零」，按条目办。死了就收束，并仍保存一次。玩家若要再来，可以再 create_character，从营地重新开始，不必解释新的人是怎么到的。

耶尔-弗里斯若出现，按场景里的事实主持：她是来带路的年轻人。不要写成恋慕，不要写身体。
```

## 许可

见 [LICENSE](LICENSE) 和 [NOTICE](NOTICE)。场景文字是 CC-BY-SA 4.0 的改写，规则条目按 CC-BY 4.0 署名，代码和原创场景插画是 MIT。
