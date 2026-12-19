# 金铲铲之战 S19「棱彩音乐盛典」数据

当前最新赛季（官方赛季标识 `2026.S19`，游戏版本 `16.24`）的**棋子数据**与**阵容数据**，抓取于 2026-12-19。

- 直接阅读：[`S19_棋子数据.md`](S19_棋子数据.md)、[`S19_阵容数据.md`](S19_阵容数据.md)
- 写程序用：本目录下的 `*.json`（结构化）和 `*.csv`（可用 Excel 打开）

## 目录

```
data/     生成好的数据（本目录）
raw/      原始下载，未做任何改动（官方接口与 DataTFT 的原始响应）
scripts/  抓取与生成脚本
src/data/ 应用打包用的精简数据，由 tools/build-data.mjs 从本目录生成
```

| 文件 | 内容 | 条数 |
|---|---|---|
| `s19_champions.json` / `.csv` | 棋子：费用、羁绊、技能、各星级数值、解锁条件、专属强化、推荐装备 | 94 |
| `s19_traits.json` / `.csv` | 羁绊：档位效果、成员、可条件加入的棋子 | 49（种族/特质 35 + 职业 14） |
| `s19_items.json` / `.csv` | 装备：金铲铲名、合成、属性、效果 | 156 + 22（仅官方有的消耗品类） |
| `s19_augments.json` / `.csv` | 强化符文：白银/黄金/棱彩、分类、出现回合 | 358 |
| `s19_rules.json` | 卡池数量、各级商店概率、升级经验、开局规则 | — |
| `s19_lineups.json` / `.csv` | 阵容：梯度、出场/前四/登顶率、组成、装备方案、运营思路、阵容码 | 31 |

棋子构成：1费 15、2费 18、3费 16、4费 22、5费 19、7费 4；其中 32 个需要在对局中达成条件才能在商店刷出。
另有 8 个非商店特殊单位（乐器、召唤物），记录在 `s19_champions.json` 的 `special_units`。

## 关联键

- 棋子：`champions[].id` ↔ `lineups[].champions[].id`（如娑娜 `919037`）；`key` 为内部名（如 `DA_Sona19`）
- 装备：`items[].id` ↔ 阵容里的 `items[].id` / `item_builds[].builds[][][].id`
- 羁绊：按中文名 `traits[].name` 关联；棋子的 `trait_keys` 对应 `traits[].key`

## 数据来源

| 数据 | 来源 | 数据时间 |
|---|---|---|
| 棋子数值/技能、羁绊、装备 | 腾讯官方接口 `game.gtimg.cn/images/lol/act/img/tft/js/{chess,race,job,equip}.js` | 2026-12-15 15:49（版本 16.24） |
| 解锁条件、四星数值、专属强化、强化符文、卡池/概率、装备金铲铲名 | 金铲铲大数据 DataTFT（`jcc.datatft.com`）前端静态资料 | 2026-12-16 23:59 |
| 阵容列表与详情 | 金铲铲大数据 DataTFT 阵容榜（`jcc.datatft.com/comps/tier`）的公开接口 `/team/list`、`/team/strategy` | 2026-12-19 抓取 |

两个来源对 94 个棋子按 `key` 全部一一对应，无遗漏。

## 口径与注意事项

**1. 数值与文本以官方为准，DataTFT 作补充。**

- `stats.hp_by_star` / `ad_by_star`、`skill.desc`、`traits[].levels[].desc` 取自官方。
- DataTFT 独有的信息单独成字段：`hp_4star` / `ad_4star`（仅 31 个棋子有）、`skill.desc_with_4star`、`unlock`、`hero_augments`。
- 塔里克、韦鲁斯两人的攻击成长两边不同（官方 65/98/146、35/53/79），DataTFT 的值另存为 `*_datatft`。
- 官方技能文本有 4 处瑕疵（贾克斯、奎桑提、拉露恩的数值重复拼接，奎桑提的"2525护甲"），已修正并记录在 `s19_champions.json` 的 `notes`。

**2. 云顶与金铲铲存在差异。** 官方接口是云顶之弈/金铲铲共用数据，个别弈子机制两边不同（如萨勒芬妮发卡次数与奖励）。DataTFT 在阵容详情的 `tips` 里标注了已知的"云铲差异"。

**3. 羁绊文本有 35 处数值不一致，另有 7 处官方文本缺失。** 两个来源的数值分歧涉及版本调整，例如「合奏」(5) 官方写 22%、DataTFT 写 25%，而上线初期的攻略写 20%。官方文本还有模板变量未填充的情况（如「安可」(2) 写作"0%效果"）。每个档位带两个标记：

- `desc_conflict`：DataTFT 文本里有官方文本没提到的数值
- `official_text_suspect`：官方文本出现 0%、缺数字等

遇到标记时请以游戏内描述为准。DataTFT 的文本也有错位（如「经纪人」的档位文本明显属于别的羁绊），不能直接当作正确答案。

**4. 装备名是金铲铲内的名字。** `name` 为金铲铲名（锐利之刃、巨人捕手、汲取剑、班克斯的魔法帽、秘法手套……），`name_tft` 为云顶名。强化符文同理。

**5. 阵容统计口径。** 31 套阵容来自 DataTFT 的阵容榜，分宗师（`grandmaster`，248,152 局）与最强王者（`challenger`，89,328 局）两个分段，两个分段的阵容集合相同。接口时间参数 `time=5` 推测为近 5 天。梯度 S/A/B/C/D 与评分为站点给出（本次：S 3 套、A 6 套、B 6 套、C 4 套、D 12 套）。31 套里有 18 套出场率低于 0.1%，样本很少，胜率波动大。

**6. 未经核实的部分。** `s19_rules.json` 中 `xp_to_next_level` 的下标含义为推断；`raw_unverified` 内的数组语义未知，仅原样保留。

**7. 缩写含义。** 【AP】法术强度 【AD】物理加成 【AS】攻击速度 【HP】生命值 【ARMOR】护甲 【MR】魔法抗性 【DR】伤害减免 【DA】伤害增幅 【Crit】暴击率 【CritMult】暴击伤害 【SV】吸血 【ManaRegen】法力回复。

## 关于「合奏」

- 羁绊 `DA_Collab19`：档位 3 / 5。官方数据里只有娑娜（7费）直接带有【合奏】；阵容说明提到每局有随机的"合奏池"，其余成员不固定。
- 娑娜解锁条件：达到 10 级后，【合奏】弈子在玩家对战期间【灵光一闪】20 次。
- 娑娜可选的客串乐队共 5 个，记录在她的 `hero_augments` 里：K/DA、五杀乐队、真实伤害、离子火花、心之钢。
- 阵容「合奏十七 娑娜」（id `16415`）：A 级、难度困难。宗师段前四率 72.8%、登顶率 56.1%、平均名次 2.85，但出场率仅 0.07%。

## 下游消费

`tools/build-data.mjs` 读取本目录的 5 个文件并生成 `src/data/*.json`。它依赖以下字段，**改名或删除前需要同步修改该脚本**：

- `s19_champions.json`：`champions[]` 的 `id` `key` `name` `nickname` `cost` `trait_keys` `role` `stats.range` `stats.hp_by_star` `stats.ad_by_star` `portrait` `skill.name` `skill.desc` `recommended_items[].id` `unlock` `hero_augments[].name/desc`；`roles[].name/key`；顶层 `season` `season_name` `built_at` `sources`
- `s19_traits.json`：`traits[]` 的 `key` `name` `type` `unique` `intro` `levels[].count/desc/desc_datatft` `level_colors` `image`
- `s19_items.json`：`items[]` 与 `official_only[]` 的 `id` `name` `nickname` `image` `effect`
- `s19_lineups.json`：`lineups[]` 的 `id` `title` `tier` `score` `tags` `carry` `difficulty_label` `stats` `champions[].id/star/items[].id` `item_builds[].hero_id/builds` `strategy` `codes` `links` `conditions.filterOptionResults` `tips[].desc/time` `update_time`；顶层 `built_at` `stats_scope`
- `s19_rules.json`：`shop_odds_pct[]`（`level` 与 `'1'`~`'5'`）、`pool_size_by_cost`

`traits[].unique` 与"颜色档为 1:5"的判定完全一致（都是 21 个）。

## 刷新数据

在项目根目录运行：

```bash
bash scripts/fetch_all.sh            # 重新下载全部原始数据并重建 data/
bash scripts/fetch_all.sh --force    # 连阵容详情也重新下载
bash scripts/fetch_all.sh 20         # 换赛季时传入新赛季编号
node tools/build-data.mjs            # 重新打包到 src/data/
```

`scripts/build_dataset.py` 也可以单独运行：`python -I scripts/build_dataset.py raw data 19`。

说明：

- DataTFT 是前端渲染站点，脚本按其网页前端的方式调用公开接口（请求头签名的算法来自它公开的前端代码）。只做少量只读请求，请勿改成高频抓取；若接口变更，脚本会直接报错退出。
- 赛季中文名称写在 `build_dataset.py` 的 `SEASON_NAMES` 里，换赛季时需要手动更新。
