"""Build the 金铲铲之战 dataset (champions, traits, items, augments, rules, lineups) from the raw downloads.

Usage: python -I build_dataset.py <raw_dir> <out_dir> [season_no]

Inputs expected under <raw_dir> (see fetch_all.sh):
  tft_chess/chess.js, tft_race/race.js, tft_job/job.js, tft_equip/equip.js   official data (game.gtimg.cn)
  datatft_h5data<no>/h5-data-cn-<no>.json                                    DataTFT game data
  datatft_comps_<gm|ch>_t5/list.json                                         DataTFT lineup lists
  datatft_strategy_<id>/s.json                                               DataTFT lineup details
"""
import csv
import json
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

CST = timezone(timedelta(hours=8))
DATA_TFT_SITE = "https://jcc.datatft.com"
DATA_TFT_CDN = "https://static.datatft.com"
OFFICIAL_URL = "https://game.gtimg.cn/images/lol/act/img/tft/js/"

# Season number comes from the command line; the season name has no official English key, so it is kept here.
NO = "19"
SEASON_NAMES = {"19": "棱彩音乐盛典"}

LINEUP_LISTS = {"grandmaster": "gm", "challenger": "ch"}
LINEUP_TIME_WINDOW = 5
DIFFICULTY_LABEL = {1: "简单", 2: "中等", 3: "困难"}
AUGMENT_TIERS = [("silver", "白银"), ("gold", "黄金"), ("prismatic", "棱彩")]
AUGMENT_CATEGORY = {1: "经济", 2: "战力", 3: "装备", 4: "羁绊", 5: "专属", 6: "其他"}
ITEM_TYPE_LABEL = {
    "part": "基础装备",
    "common": "普通成装",
    "guangming": "光明装备",
    "aoen": "神器",
    "zhuanzhi": "纹章",
    "zhuanzhiJgg": "纹章(需金锅锅)",
    "zhuanzhi2": "纹章(不可合成)",
    "other": "其他",
    "remove": "消耗品",
}
# %i:xxx% placeholders stand for inline stat icons in the official trait text.
ICON_TOKENS = {
    "scaleHealth": "HP", "scaleAS": "AS", "scaleAD": "AD", "scaleAP": "AP",
    "scaleArmor": "ARMOR", "scaleMR": "MR", "scaleDR": "DR", "scaleDA": "DA",
    "scaleCrit": "Crit", "scaleCritMult": "CritMult", "scaleSV": "SV", "scaleManaRegen": "ManaRegen",
    "star": "★",
}
STRATEGY_KEYS = (("core", "核心思路"), ("open", "开局条件"), ("earlyDesc", "前期"), ("midDesc", "中期"), ("finalDesc", "成型"))

BR = re.compile(r"<br\s*/?>", re.I)
ICON = re.compile(r"%i:([A-Za-z0-9_]+)%")
BLOCK = re.compile(r"<(row|div|p|li)\b[^>]*>", re.I)
TAG = re.compile(r"<[^>]+>")
STAT_SPLIT = re.compile(r"【DIST】")
# The official skill text occasionally repeats a value run verbatim ("42/63/10042/63/100").
SLASH_DUP = re.compile(r"((?:\d+(?:\.\d+)?/){2,}\d+(?:\.\d+)?)\1")
# Official text glitches checked against DataTFT's copy of the same description.
OFFICIAL_TYPOS = {"获得2525护甲和魔法抗性": "获得25护甲和魔法抗性"}
COUNT_UNIT = "份个名位条把层次点团道支件种格星回"


def season():
    return "S" + NO


def prefix():
    return "s" + NO


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def clean(text):
    """Plain text from official/DataTFT markup: block tags and <br> become newlines, the rest is dropped."""
    text = text or ""
    text = ICON.sub(lambda m: "【%s】" % ICON_TOKENS.get(m.group(1), m.group(1)), text)
    text = BR.sub("\n", text)
    text = BLOCK.sub("\n", text)
    text = TAG.sub("", text)
    for k, v in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"')):
        text = text.replace(k, v)
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())


def fix_official(text, corrections, name):
    fixed = SLASH_DUP.sub(r"\1", text)
    for m in SLASH_DUP.finditer(text):
        corrections.append(f"{name}: '{m.group(0)}' → '{m.group(1)}'")
    for wrong, right in OFFICIAL_TYPOS.items():
        if wrong in fixed:
            fixed = fixed.replace(wrong, right)
            corrections.append(f"{name}: '{wrong}' → '{right}'(依 DataTFT 文本)")
    return fixed


def cell(text):
    """Markdown table cell: keep it on one line and escape pipes."""
    if text is None:
        return ""
    if isinstance(text, (list, tuple)):
        text = "、".join(str(t) for t in text)
    return str(text).replace("|", "\\|").replace("\n", "<br>")


def f2(value):
    """Format a nullable number to 2 decimals; new lineups may have no stats yet."""
    return f"{value:.2f}" if isinstance(value, (int, float)) else "—"


def to_int(value):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def to_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def nums(value):
    """'700/1260/2268' -> [700, 1260, 2268]; missing values are dropped"""
    out = []
    for part in str(value if value is not None else "").split("/"):
        if not part.strip():
            continue
        n = to_float(part)
        out.append(int(n) if n is not None and n.is_integer() else n)
    return out


def split_list(value):
    return [v for v in str(value or "").split(",") if v]


def norm_key(value):
    return re.sub(r"[^a-z0-9]", "", str(value).lower())


def key_numbers(text):
    """Balance numbers in a description: percentages and bare values, but not counts like '1个' or '2份'."""
    out = set()
    for m in re.finditer(r"(\d+(?:\.\d+)?)(%?)([" + COUNT_UNIT + r"]?)", text):
        value, pct, unit = m.groups()
        if pct or not unit:
            out.add(value + pct)
    return out


def by(entries, key_fn):
    return {key_fn(e): e for e in entries}


def write_json(path, doc):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
        f.write("\n")


def write_csv(path, header, rows):
    def fmt(v):
        if isinstance(v, (list, tuple)):
            return "、".join("" if x is None else str(x) for x in v)
        if isinstance(v, float) and v.is_integer():
            return int(v)
        return "" if v is None else v

    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows([[fmt(v) for v in row] for row in rows])


def write_md(path, lines):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


def meta(sources, notes=(), **extra):
    doc = {
        "season": season(),
        "season_name": SEASON_NAMES.get(NO),
        "built_at": datetime.now(CST).strftime("%Y-%m-%d %H:%M:%S %z"),
        "sources": sources,
    }
    doc.update(extra)
    if notes:
        doc["notes"] = list(notes)
    return doc


# ---------------------------------------------------------------- sources

def load_sources(raw):
    chess_doc = load(raw / "tft_chess/chess.js")
    sources = [
        {
            "name": "腾讯官方数据 game.gtimg.cn",
            "url": OFFICIAL_URL + "chess.js",
            "game_version": chess_doc["version"],
            "season_key": chess_doc["season"],
            "data_time": chess_doc["time"],
        },
    ]

    def game(key):
        return data[key + NO]

    data = load(raw / f"datatft_h5data{NO}" / f"h5-data-cn-{NO}.json")
    sources.append({
        "name": "金铲铲大数据 DataTFT",
        "url": DATA_TFT_SITE,
        "data_time": datetime.fromtimestamp(data["databaseUpdateTime"] / 1000, CST).strftime("%Y-%m-%d %H:%M:%S %z"),
    })
    return {
        "chess": chess_doc["data"],
        "races": load(raw / "tft_race/race.js")["data"],
        "jobs": load(raw / "tft_job/job.js")["data"],
        "equips": load(raw / "tft_equip/equip.js")["data"],
        "game": game,
        "sources": sources,
    }


# ---------------------------------------------------------------- champions

def build_champions(src, notes):
    official = {c["hero_EN_name"]: c for c in src["chess"]}
    # 热补偶尔会改官方表的 hero_EN_name（如 16.24 把阿狸改成 DA_19_Ahri、
    # 萨勒芬妮改成 DA_Seraphine19_Indie），而 DataTFT 仍用旧 key。
    # 按显示名兜底匹配，避免这两个棋子被跳过导致合奏组缺人。
    official_by_name = {c["displayName"]: c for c in src["chess"]}
    items = by(src["game"]("equips"), lambda e: e["equipId"])
    pinyin = {h["chessId"]: h.get("namePinyin") or "" for h in src["game"]("heros")}

    def item_name(i):
        it = items.get(to_int(i))
        return {"id": to_int(i), "name": (it.get("jccname") or it["name"]) if it else None}

    pool = {i + 1: n for i, n in enumerate(src["game"]("quantitys"))}
    champions, stat_mismatch, corrections = [], [], []
    for h in src["game"]("heros"):
        c = official.get(h["key"]) or official_by_name.get(h["displayName"])
        if c is None:
            notes.append(f"DataTFT 英雄 {h['displayName']}({h['key']}) 未在官方数据中找到，已跳过")
            continue
        if h["key"] not in official:
            notes.append(f"官方表已改 key：{h['displayName']} {h['key']} → {c['hero_EN_name']}（按名称兜底匹配）")
        hp, ad = nums(c["lifeData"]), nums(c["attackData"])
        hp4, ad4 = nums(h.get("lifeData2")), nums(h.get("attackData2"))
        if (hp4 and hp4[:len(hp)] != hp) or (ad4 and ad4[:len(ad)] != ad):
            stat_mismatch.append(f"{c['displayName']}: 官方 攻击{'/'.join(map(str, ad))}，DataTFT {'/'.join(map(str, ad4))}")
            extra = {"hp_by_star_datatft": hp4 or None, "ad_by_star_datatft": ad4 or None}
        elif hp4 and len(hp4) > len(hp) or ad4 and len(ad4) > len(ad):
            # DataTFT additionally lists the 4-star values for part of the roster.
            extra = {"hp_4star": hp4[len(hp)] if len(hp4) > len(hp) else None,
                     "ad_4star": ad4[len(ad)] if len(ad4) > len(ad) else None}
        else:
            extra = {}
        champions.append({
            "id": h["chessId"],
            "key": h["key"],
            "name": c["displayName"],
            "short_name": h.get("showName") or c["displayName"],
            "nickname": h.get("nickname") or None,
            "title": h.get("title") or None,
            "cost": int(c["price"]),
            "traits": split_list(c["races"]) + split_list(c["jobs"]),
            "trait_keys": split_list(c["raceIds"]) + split_list(c["jobIds"]),
            "role": c["chessRole"] or None,
            "skill": {
                "name": c["skillName"],
                "type": c["skillType"],
                "desc": fix_official(clean(c["skillIntroduce"]), corrections, c["displayName"]),
                "desc_with_4star": clean(h.get("skillDetail2")) or None,
                "image": c["skillImage"],
            },
            "stats": {
                "hp_by_star": hp,
                "ad_by_star": ad,
                "attack_speed": to_float(c["attackSpeed"]),
                "range": to_int(c["attackRange"]),
                "armor": to_int(c["armor"]),
                "magic_resist": to_int(c["spellBlock"]),
                "mana": to_int(c["magic"]),
                "start_mana": to_int(c["startMagic"]),
                "crit": to_int(c["crit"]),
                "crit_damage": to_int(c["crit_damage"]),
                "pool_size": pool.get(int(c["price"])),
                **extra,
            },
            "recommended_items": [item_name(i) for i in split_list(h.get("recEquip"))],
            "unlock": h.get("unlockDesc") or None,
            "hero_augments": [
                {"name": s.get("skillName"), "desc": clean(s.get("skillDetail")), "hex_id": s.get("hexId")}
                for s in h.get("specialSkills") or []
            ],
            "portrait": f"{DATA_TFT_CDN}/images/heros/default/{h['chessId']}.jpg",
            "official_id": c["TFTID"],
        })
    champions.sort(key=lambda x: (x["cost"], pinyin.get(x["id"], ""), x["name"]))
    hero_by_id = {c["id"]: c for c in champions}

    summons = {s["key"]: s["id"] for s in src["game"]("summons")}
    special_units = [
        {"name": c["displayName"], "key": c["hero_EN_name"], "skill": clean(c["skillIntroduce"]),
         "image": c["skillImage"], "datatft_id": summons.get(c["hero_EN_name"])}
        for c in src["chess"] if c["price"] == "0"
    ]
    roles = [
        {
            "name": r["name"],
            "key": r["key"],
            "desc": clean(r.get("desc")),
            "recommended_items": [
                {
                    "champions": [hero_by_id[i]["name"] if i in hero_by_id else None for i in s["heroes"]],
                    "items": [item_name(i) for i in s["items"]],
                }
                for s in r.get("recommendedItemSets") or []
            ],
        }
        for r in src["game"]("roles")
    ]
    by_cost = Counter(c["cost"] for c in champions)
    doc = meta(
        src["sources"],
        notes + [
            "hp_by_star/ad_by_star 为官方 1/2/3 星数值；hp_4star/ad_4star 来自 DataTFT，仅部分棋子有；与官方不一致时另存为 *_datatft",
            "skill.desc 为官方文本(1/2/3星数值)；skill.desc_with_4star 为 DataTFT 文本，含 4 星数值和【AP】/【AD】加成标注",
            "官方接口为云顶之弈/金铲铲共用，个别弈子存在云铲差异，阵容详情的 tips 中有标注",
        ] + ["已修正官方技能文本的重复数值: " + c for c in corrections],
        counts={
            "champions": len(champions),
            "by_cost": {str(k): by_cost[k] for k in sorted(by_cost)},
            "unlockable": sum(1 for c in champions if c["unlock"]),
            "with_hero_augment": sum(1 for c in champions if c["hero_augments"]),
            "special_units": len(special_units),
        },
    )
    doc["champions"] = champions
    doc["special_units"] = special_units
    doc["roles"] = roles
    return doc, stat_mismatch


# ---------------------------------------------------------------- traits

def build_traits(src, champions_doc, notes):
    hero_by_id = {c["id"]: c for c in champions_doc["champions"]}
    traits, conflicts = [], []
    for kind, label in (("race", "种族/特质"), ("job", "职业")):
        alt = by(src["game"](kind + "s"), lambda t: t["key"])
        for t in src[kind + "s"]:
            d = alt.get(t["characterid"])
            levels = []
            for count in sorted(t["level"], key=int):
                # The official text of class traits repeats the level as "(3) ..."; the count field already carries it.
                official_desc = re.sub(r"^\(%d\)\s*" % int(count), "", clean(t["level"][count]))
                alt_desc = clean(next((l["levelDesc"] for l in d["level"] if l["level"] == int(count)), None)) if d else None
                # A conflict is a balance number DataTFT shows that the official text does not mention at all.
                official_numbers = key_numbers(official_desc)
                alt_numbers = key_numbers(alt_desc or "")
                conflict = bool(alt_numbers) and not alt_numbers <= official_numbers
                suspect = bool(re.search(r"(?<![\d.])0%|持续秒|//", official_desc))
                levels.append({"count": int(count), "desc": official_desc, "desc_datatft": alt_desc,
                               "desc_conflict": conflict, "official_text_suspect": suspect})
                if conflict:
                    conflicts.append((t["name"], int(count), official_desc, alt_desc))
            members = [hero_by_id[i] for i in (d["heros"] if d else []) if i in hero_by_id]
            official_members = [c for c in champions_doc["champions"] if t["characterid"] in c["trait_keys"]]
            # DataTFT also lists units that can join the trait in game (Sona guests with any band, Seraphine's upgrades).
            conditional = [c for c in members if c not in official_members]
            traits.append({
                "name": t["name"],
                "key": t["characterid"],
                "type": kind,
                "type_label": label,
                "unique": "Trait" in t["characterid"],
                "intro": clean(t["introduce"]),
                "levels": levels,
                "level_colors": {int(k): int(v) for k, v in (p.split(":") for p in split_list(t[f"{kind}_color_list"]))},
                "champions": [
                    {"id": c["id"], "name": c["name"], "cost": c["cost"]}
                    for c in sorted(official_members, key=lambda c: (c["cost"], c["name"]))
                ],
                "conditional_members": [
                    {"id": c["id"], "name": c["name"], "cost": c["cost"]}
                    for c in sorted(conditional, key=lambda c: (c["cost"], c["name"]))
                ] or None,
                "aliases": sorted(set(d.get("otherNames", []))) if d else None,
                "image": t["imagePath"],
            })
    known = {t["key"] for t in traits}
    for d in src["game"]("races") + src["game"]("jobs"):
        if d["key"] not in known:
            notes.append(f"DataTFT 羁绊 {d['name']}({d['key']}) 未在官方数据中找到，已跳过")
    traits.sort(key=lambda t: (t["type"] != "race", t["unique"], -t["champions"][0]["cost"] if t["champions"] else 0, t["name"]))
    doc = meta(
        src["sources"],
        notes + [
            "levels[].desc 为官方文本；desc_datatft 为 DataTFT 文本，两者数值不一致时 desc_conflict=true",
            "官方文本存在模板变量未填充的情况(如出现 0%、缺数字)，此时 official_text_suspect=true，请以游戏内描述为准",
            "conditional_members 为 DataTFT 额外列出的可在对局中加入该羁绊的棋子(如娑娜可客串任意乐队)",
        ],
        counts={"race": sum(1 for t in traits if t["type"] == "race"), "job": sum(1 for t in traits if t["type"] == "job"),
                "unique": sum(1 for t in traits if t["unique"]),
                "levels_with_conflict": sum(1 for t in traits for l in t["levels"] if l["desc_conflict"]),
                "levels_with_suspect_text": sum(1 for t in traits for l in t["levels"] if l["official_text_suspect"])},
    )
    doc["traits"] = traits
    return doc, conflicts


# ---------------------------------------------------------------- items

def build_items(src, notes):
    game = src["game"]
    trait_by_id = {f"race_{t['raceId']}": t["name"] for t in game("races")}
    trait_by_id.update({f"job_{t['jobId']}": t["name"] for t in game("jobs")})
    official_by_key = {norm_key(e["englishName"]): e for e in src["equips"]}

    items = []
    for e in game("equips"):
        o = official_by_key.get(norm_key(e["key"]))
        items.append({
            "id": e["equipId"],
            "key": e["key"],
            "name": e.get("jccname") or e["name"],
            "name_tft": e["name"],
            "nickname": e.get("nickname") or None,
            "aliases": sorted(set(e.get("otherNames", []) + e.get("searchNames", {}).get("CN", []))) or None,
            "type": e["type2"],
            "type_label": ITEM_TYPE_LABEL.get(e["type2"], e["type2"]),
            "effect": clean(e.get("effect")),
            "stats": [s for s in STAT_SPLIT.split(e.get("effectAttr") or "") if s],
            "recipe": [to_int(i) for i in split_list(e.get("formula"))],
            "trait": trait_by_id.get(e.get("traitId")),
            "desc": clean(e.get("heroDesc")) or None,
            "image": o["imagePath"] if o else None,
            "official_name": o["name"] if o else None,
            "official_effect": clean(o["effect"]) if o else None,
            "official_type": o["type"] if o else None,
        })
    item_by_id = by(items, lambda i: i["id"])
    for i in items:
        i["recipe_names"] = [item_by_id[r]["name"] if r in item_by_id else None for r in i["recipe"]]

    official_only = []
    for o in src["equips"]:
        if norm_key(o["englishName"]) in {norm_key(i["key"]) for i in items}:
            continue
        official_only.append({
            "id": to_int(o["TFTID"]),
            "key": o["englishName"],
            "name": o["name"],
            "nickname": None,
            "aliases": split_list(o.get("keywords")) or None,
            "type": "official_only",
            "type_label": "官方独有",
            "effect": clean(o["effect"]),
            "stats": [],
            "recipe": [],
            "recipe_names": [],
            "recipe_keys": split_list(o.get("formula")),
            "trait": None,
            "desc": None,
            "image": o["imagePath"],
            "official_name": o["name"],
            "official_effect": clean(o["effect"]),
            "official_type": o["type"],
        })
    doc = meta(
        src["sources"],
        notes + [
            "name 为金铲铲内的装备名(死亡之刃→锐利之刃 等)，name_tft 为云顶之弈内的名字",
            "official_only 为 DataTFT 未收录、仅官方数据有的装备(复制器/拆卸器/棱彩任务等)，id 为官方 TFTID，不会出现在阵容数据中",
        ],
        counts={"total": len(items), "official_only": len(official_only), "by_type": dict(Counter(i["type_label"] for i in items))},
    )
    doc["items"] = items
    doc["official_only"] = official_only
    return doc


# ---------------------------------------------------------------- augments + rules

def build_augments(src):
    augments = []
    for tier, label in AUGMENT_TIERS:
        for h in src["game"]("hexs")[AUGMENT_TIERS.index((tier, label))]:
            augments.append({
                "tier": tier,
                "tier_label": label,
                "name": h.get("jccname") or h["name"],
                "name_tft": h["name"],
                "desc": clean(h.get("desc")),
                "rounds": h.get("round") or None,
                "categories": [AUGMENT_CATEGORY.get(c, str(c)) for c in h.get("type") or []],
                "hex_id": h.get("hexId"),
            })
    doc = meta(src["sources"], counts={tier: sum(1 for a in augments if a["tier"] == tier) for tier, _ in AUGMENT_TIERS})
    doc["augments"] = augments
    return doc


def build_rules(src):
    rates = src["game"]("rates")
    odds = []
    for li in range(len(rates) // 5):
        row = {"level": li + 2}
        for ci, r in enumerate(rates[li * 5: li * 5 + 5], start=1):
            row[str(ci)] = float(r.rstrip("%")) if r.endswith("%") else 0.0
        odds.append(row)
    regions = []
    for name, desc in src["game"]("regions")[0]["list"]:
        m = re.match(r"(.+?)（(\d+(?:\.\d+)?%)）$", name)
        regions.append({"name": m.group(1) if m else name, "probability": m.group(2) if m else None, "desc": desc})
    doc = meta(src["sources"], [
        "shop_odds_pct: 行为玩家等级 2~10，列 '1'~'5' 为对应费用棋子的出现概率(%)",
        "pool_size_by_cost: 卡池中每种棋子的数量(按费用)",
        "xp_to_next_level: 从 level 升到下一级所需经验，下标含义为推断值，未经官方核实",
        "regions: 开局规则效果，数据源字段名为 regions",
        "raw_unverified: 数据源中的原始数组，语义未经核实",
    ])
    doc.update({
        "pool_size_by_cost": {str(i + 1): n for i, n in enumerate(src["game"]("quantitys"))},
        "shop_odds_pct": odds,
        "xp_to_next_level": [{"level": i + 2, "xp": n} for i, n in enumerate(src["game"]("exps"))],
        "regions": regions,
        "raw_unverified": {"damages": src["game"]("damages"), "hps": src["game"]("hps"), "golds": src["game"]("golds")},
    })
    return doc


# ---------------------------------------------------------------- lineups

def build_lineups(src, raw, champions_doc, items_doc, traits_doc, notes):
    heroes = by(champions_doc["champions"], lambda c: c["id"])
    items_by_id = by(items_doc["items"], lambda i: i["id"])
    items_by_key = by(items_doc["items"], lambda i: i["key"])
    trait_type = {t["name"]: t["type"] for t in traits_doc["traits"]}

    def item_ref(i):
        it = items_by_id.get(to_int(i))
        return {"id": to_int(i), "name": it["name"] if it else None}

    lists = {}
    for tier, abbr in LINEUP_LISTS.items():
        data = load(raw / f"datatft_comps_{abbr}_t5" / "list.json")["data"]
        lists[tier] = {"games": int(data["count"]), "lineups": by(data["list"], lambda c: c["id"])}

    # 攻略锚点「合奏十七 娑娜」(16415) 可能在热补后跌出榜单；成员名单存档兜底，
    # 攻略文案/装备/阵容码仍按最新详情更新，避免 ANCHOR_COMP 退回到无关阵容。
    base_lineups = dict(lists["grandmaster"]["lineups"])
    anchor_path = raw.parent / "refs" / "anchor_16415.json"
    if 16415 not in base_lineups and anchor_path.exists():
        base_lineups[16415] = load(anchor_path)
        notes.append("合奏十七(16415) 已跌出榜单，使用存档成员名单 + 最新攻略详情")

    lineups, unresolved = [], Counter()
    for cid, base in base_lineups.items():
        detail_path = raw / f"datatft_strategy_{cid}" / "s.json"
        detail = load(detail_path)["data"] if detail_path.exists() else {}
        if not detail:
            notes.append(f"阵容 {base['title']}({cid}) 缺少详情文件")
        members = []
        for h in base["heros"]:
            hero = heroes.get(to_int(h["id"]))
            if hero is None:
                unresolved[f"hero {h['id']}"] += 1
                members.append({"id": to_int(h["id"]), "key": h.get("key"), "name": None, "short_name": None, "cost": None,
                                "star": h.get("stars"), "is_carry": False, "traits": [], "items": []})
                continue
            equips = []
            for k in h.get("tftEquips") or []:
                it = items_by_key.get(k)
                if it is None:
                    unresolved[f"item {k}"] += 1
                    equips.append({"id": None, "name": None})
                else:
                    equips.append({"id": it["id"], "name": it["name"]})
            members.append({
                "id": hero["id"], "key": hero["key"], "name": hero["name"], "short_name": hero["short_name"],
                "cost": hero["cost"], "star": h.get("stars"), "is_carry": h["id"] == base.get("heroId"),
                "traits": hero["traits"], "items": equips,
            })
        builds = []
        for e in detail.get("equips") or []:
            hero = heroes.get(to_int(e["heroId"]))
            builds.append({
                "hero_id": to_int(e["heroId"]),
                "hero_name": (hero["short_name"] or hero["name"]) if hero else None,
                "builds": [[item_ref(i) for i in b] for b in e["equips"]],
            })
        try:
            conditions = json.loads(detail.get("conditions")) if detail.get("conditions") else None
        except json.JSONDecodeError:
            conditions = detail.get("conditions")
        stats = {}
        for tier, tl in lists.items():
            row = tl["lineups"].get(cid)
            if row:
                stats[tier] = {"tier": row.get("tier"), "score": row.get("score"), "play_rate_pct": row.get("playRate"),
                               "top4_rate_pct": row.get("top4"), "win_rate_pct": row.get("won"), "avg_place": row.get("place")}
        trait_counts = Counter(t for m in members for t in m["traits"])
        lineups.append({
            "id": cid,
            "title": base["title"],
            "tier": base.get("tier"),
            "score": base.get("score"),
            "difficulty": base.get("difficulty"),
            "difficulty_label": DIFFICULTY_LABEL.get(base.get("difficulty")),
            "tags": base.get("tags") or [],
            "carry": (heroes.get(to_int(base.get("heroId"))) or {}).get("name"),
            "stats": stats,
            "champions": members,
            "trait_counts": [{"name": t, "count": n, "type": trait_type.get(t)} for t, n in trait_counts.most_common()],
            "item_builds": builds,
            "strategy": {k: clean(detail.get(k)) or None for k, _ in STRATEGY_KEYS},
            "codes": {"jcc": base.get("jccCode") or None, "jcc_en": base.get("jccCodeEn") or None, "tft": base.get("tftCode") or None},
            "links": {
                "team_builder": detail.get("teamUrl") or None,
                "early_team_builder": detail.get("earlyTeamUrl") or None,
                "datatft_page": f"{DATA_TFT_SITE}/comps/tier/{cid}",
            },
            "conditions": conditions,
            "tips": [{"desc": t.get("description"), "time": t.get("updateTime")} for t in detail.get("tips") or []],
            "update_time": detail.get("updateTime"),
        })
    order = {"S": 0, "A": 1, "B": 2, "C": 3, "D": 4}
    lineups.sort(key=lambda x: (order.get(x["tier"], 9), -(x["score"] or 0)))
    for k, v in unresolved.items():
        notes.append(f"阵容中有 {v} 个 {k} 未能解析")

    doc = meta(
        [{"name": "金铲铲大数据 DataTFT 阵容榜", "url": DATA_TFT_SITE + "/comps/tier"}],
        notes,
        stats_scope={
            "tier_lists": {t: {"games": tl["games"], "lineups": len(tl["lineups"])} for t, tl in lists.items()},
            "time_window_days": LINEUP_TIME_WINDOW,
            "note": "play_rate/top4_rate/win_rate 为百分比，avg_place 为平均名次；time_window_days 对应接口参数 time=5(推测为近5天)；"
                    "出场率极低的阵容样本少，数据波动大",
        },
        counts=dict(Counter(l["tier"] for l in lineups)),
    )
    doc["lineups"] = lineups
    return doc


# ---------------------------------------------------------------- csv

def export_csv(out, docs):
    champions_doc, traits_doc, items_doc, augments_doc, lineups_doc = docs
    p = out / (prefix() + "_")
    write_csv(p.with_name(p.name + "champions.csv"),
              ["费用", "棋子", "简称", "外号", "称号", "羁绊", "定位", "技能名", "技能说明(官方)", "技能说明(含4星,DataTFT)",
               "生命(1/2/3星)", "攻击(1/2/3星)", "生命(4星)", "攻击(4星)", "攻速", "射程", "护甲", "魔抗", "法力值", "初始法力",
               "暴击率", "暴击伤害", "卡池数量", "推荐装备", "解锁条件", "专属强化", "阵容用ID", "key"],
              [[c["cost"], c["name"], c["short_name"], c["nickname"], c["title"], c["traits"], c["role"], c["skill"]["name"],
                c["skill"]["desc"], c["skill"]["desc_with_4star"],
                "/".join(map(str, c["stats"]["hp_by_star"])), "/".join(map(str, c["stats"]["ad_by_star"])),
                c["stats"].get("hp_4star"), c["stats"].get("ad_4star"),
                c["stats"]["attack_speed"], c["stats"]["range"], c["stats"]["armor"], c["stats"]["magic_resist"],
                c["stats"]["mana"], c["stats"]["start_mana"], c["stats"]["crit"], c["stats"]["crit_damage"], c["stats"]["pool_size"],
                [i["name"] for i in c["recommended_items"]], c["unlock"], [a["name"] for a in c["hero_augments"]], c["id"], c["key"]]
               for c in champions_doc["champions"]])
    write_csv(p.with_name(p.name + "traits.csv"),
              ["类型", "羁绊", "专属", "棋子数", "档位", "各档效果(官方)", "各档效果(DataTFT)", "数值冲突档位", "官方文本可疑档位",
               "简介", "成员", "条件加入"],
              [[t["type_label"], t["name"], "是" if t["unique"] else "", len(t["champions"]), [l["count"] for l in t["levels"]],
                [f"({l['count']}) {l['desc']}" for l in t["levels"]], [f"({l['count']}) {l['desc_datatft']}" for l in t["levels"]],
                [l["count"] for l in t["levels"] if l["desc_conflict"]], [l["count"] for l in t["levels"] if l["official_text_suspect"]],
                t["intro"], [f"{c['name']}({c['cost']}费)" for c in t["champions"]],
                [f"{c['name']}({c['cost']}费)" for c in t["conditional_members"] or []]] for t in traits_doc["traits"]])
    write_csv(p.with_name(p.name + "items.csv"),
              ["ID", "装备", "云顶名", "外号", "类别", "合成", "属性", "效果", "对应羁绊", "key"],
              [[i["id"], i["name"], i["name_tft"], i["nickname"], i["type_label"], i["recipe_names"], i["stats"], i["effect"],
                i["trait"], i["key"]] for i in items_doc["items"]] +
              [[i["id"], i["name"], "", "", i["type_label"], i["recipe_keys"], [], i["effect"], "", i["key"]]
               for i in items_doc["official_only"]])
    write_csv(p.with_name(p.name + "augments.csv"),
              ["阶", "强化符文", "云顶名", "分类", "出现回合", "说明", "hex_id"],
              [[a["tier_label"], a["name"], a["name_tft"], a["categories"], a["rounds"], a["desc"], a["hex_id"]]
               for a in augments_doc["augments"]])
    write_csv(p.with_name(p.name + "lineups.csv"),
              ["梯度", "评分", "阵容", "难度", "标签", "主C", "出场率%", "前四率%", "登顶率%", "平均名次", "阵容组成", "主C装备",
               "阵容码", "核心思路"],
              [[l["tier"], l["score"], l["title"], l["difficulty_label"], l["tags"], l["carry"],
                l["stats"].get("grandmaster", {}).get("play_rate_pct"), l["stats"].get("grandmaster", {}).get("top4_rate_pct"),
                l["stats"].get("grandmaster", {}).get("win_rate_pct"), l["stats"].get("grandmaster", {}).get("avg_place"),
                [f"{m['name']}({m['cost']}费" + ("，追3星" if m["star"] == 3 else "") + ")" for m in l["champions"]],
                [i["name"] for m in l["champions"] if m["is_carry"] for i in m["items"]], l["codes"]["jcc"], l["strategy"]["core"]]
               for l in lineups_doc["lineups"]])


# ---------------------------------------------------------------- markdown

def md_champions(out, champions_doc, traits_doc, rules_doc):
    s = champions_doc["sources"]
    name = f"「{champions_doc['season_name']}」" if champions_doc["season_name"] else ""
    L = [f"# 金铲铲之战 {season()}{name}棋子数据", "",
         f"- 赛季：{season()}（官方赛季标识 `{s[0]['season_key']}`，游戏版本 `{s[0]['game_version']}`）",
         f"- 数据来源：腾讯官方数据（更新于 {s[0]['data_time']}）；金铲铲大数据 DataTFT（更新于 {s[1]['data_time']}）",
         f"- 文件生成时间：{champions_doc['built_at']}", ""]
    c = champions_doc["counts"]
    L += [f"共 **{c['champions']}** 个弈子：" + "、".join(f"{k}费 {v} 个" for k, v in c["by_cost"].items()) +
          f"。其中 **{c['unlockable']}** 个需要在对局中达成条件才能在商店刷出。", ""]
    for cost in sorted({c["cost"] for c in champions_doc["champions"]}):
        L += [f"## {cost} 费弈子", "", "| 棋子 | 羁绊 | 定位 | 技能 | 解锁条件 |", "|---|---|---|---|---|"]
        for ch in champions_doc["champions"]:
            if ch["cost"] != cost:
                continue
            shown = ch["name"] + (f"（{ch['short_name']}）" if ch["short_name"] != ch["name"] else "")
            L.append(f"| {cell(shown)} | {cell(ch['traits'])} | {cell(ch['role'])} | "
                     f"{cell('**' + ch['skill']['name'] + '**：' + ch['skill']['desc'])} | {cell(ch['unlock'] or '—')} |")
        L.append("")
    L += ["## 羁绊", ""]
    for label in ("种族/特质", "职业"):
        L += [f"### {label}", "", "| 羁绊 | 档位效果 | 成员 |", "|---|---|---|"]
        for t in traits_doc["traits"]:
            if t["type_label"] != label:
                continue
            parts = []
            for l in t["levels"]:
                part = f"({l['count']}) {cell(l['desc'])}"
                if l["official_text_suspect"]:
                    part += "<br>⚠ 官方文本疑有缺失"
                if l["desc_conflict"]:
                    part += f"<br>⚠ DataTFT 写法：{cell(l['desc_datatft'])}"
                parts.append(part)
            members = "、".join(f"{x['name']}({x['cost']})" for x in t["champions"]) or "—"
            if t["conditional_members"]:
                members += "；可条件加入：" + "、".join(f"{x['name']}({x['cost']})" for x in t["conditional_members"])
            shown = t["name"] + "（专属）" if t["unique"] else t["name"]
            L.append(f"| {cell(shown)} | {'<br>'.join(parts)} | {cell(members)} |")
        L.append("")
    L += ["## 特殊单位（非商店棋子）", "", "| 名称 | 说明 |", "|---|---|"]
    for u in champions_doc["special_units"]:
        L.append(f"| {cell(u['name'])} | {cell(u['skill'])} |")
    L += ["", "## 卡池与商店概率", "",
          "卡池中每种棋子的数量：" + "、".join(f"{k}费 {v}" for k, v in rules_doc["pool_size_by_cost"].items()), "",
          "| 玩家等级 | 1费 | 2费 | 3费 | 4费 | 5费 | 升级所需经验 |", "|---|---|---|---|---|---|---|"]
    xp = {x["level"]: x["xp"] for x in rules_doc["xp_to_next_level"]}
    for row in rules_doc["shop_odds_pct"]:
        L.append(f"| {row['level']} | {row['1']:g}% | {row['2']:g}% | {row['3']:g}% | {row['4']:g}% | {row['5']:g}% | {xp.get(row['level'], '—')} |")
    L += ["", "## 弈子详细数值", "",
          "生命/攻击按 1/2/3 星列出（官方数值）；4 星值来自 DataTFT，仅部分棋子有。", "",
          "【AP】法术强度 【AD】物理加成 【AS】攻击速度 【HP】生命值 【ARMOR】护甲 【MR】魔法抗性 【DR】伤害减免 【DA】伤害增幅。", "",
          "| 费用 | 棋子 | 生命 | 攻击 | 4星生命/攻击 | 攻速 | 射程 | 护甲 | 魔抗 | 法力 | 初始法力 | 推荐装备 | 解锁条件 |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for ch in champions_doc["champions"]:
        st = ch["stats"]
        four = "／".join(str(st[k]) for k in ("hp_4star", "ad_4star") if st.get(k) is not None) or "—"
        L.append(f"| {ch['cost']} | {ch['name']} | {'/'.join(map(str, st['hp_by_star']))} | {'/'.join(map(str, st['ad_by_star']))} | {four} | "
                 f"{st['attack_speed']} | {st['range']} | {st['armor']} | {st['magic_resist']} | {st['mana']} | {st['start_mana']} | "
                 f"{cell([i['name'] for i in ch['recommended_items']])} | {cell(ch['unlock'] or '—')} |")
    write_md(out / f"{season()}_棋子数据.md", L)


def md_lineups(out, lineups_doc):
    scope = lineups_doc["stats_scope"]
    name = f"「{lineups_doc['season_name']}」" if lineups_doc["season_name"] else ""
    L = [f"# 金铲铲之战 {season()}{name}阵容数据", "",
         f"- 数据来源：[金铲铲大数据 DataTFT 阵容榜]({DATA_TFT_SITE}/comps/tier)（公开接口 /team/list 与 /team/strategy）",
         f"- 文件生成时间：{lineups_doc['built_at']}",
         "- 统计口径：分段 " + "、".join(f"`{t}` {v['games']} 局" for t, v in scope["tier_lists"].items()) +
         "（grandmaster=宗师，challenger=最强王者）",
         f"- 时间窗口：接口参数 time={scope['time_window_days']}（推测为近 {scope['time_window_days']} 天）",
         "- 梯度 S/A/B/C/D 与评分为站点给出；出场率很低的阵容样本少，胜率波动大，仅供参考", "",
         "## 梯度总览", "",
         "| 梯度 | 评分 | 阵容 | 主C | 出场率 | 前四率 | 登顶率 | 平均名次 | 难度 | 标签 |",
         "|---|---|---|---|---|---|---|---|---|---|"]
    for l in lineups_doc["lineups"]:
        st = l["stats"].get("grandmaster", {})
        score = f"{l['score']:g}" if l["score"] is not None else ""
        L.append(f"| {l['tier']} | {score} | {cell(l['title'])} | {cell(l['carry'])} | {st.get('play_rate_pct')}% | "
                 f"{st.get('top4_rate_pct')}% | {st.get('win_rate_pct')}% | {f2(st.get('avg_place'))} | "
                 f"{cell(l['difficulty_label'])} | {cell(l['tags'])} |")
    L += ["", "## 阵容详情", ""]
    current = None
    for l in lineups_doc["lineups"]:
        if l["tier"] != current:
            current = l["tier"]
            L += [f"### {current} 级", ""]
        gm, ch = l["stats"].get("grandmaster", {}), l["stats"].get("challenger", {})
        L += [f"#### {l['title']}", "",
              f"- 主C：**{l['carry']}**　难度：{l['difficulty_label']}　标签：{'、'.join(l['tags']) or '—'}",
              f"- 宗师分段：出场 {gm.get('play_rate_pct')}%／前四 {gm.get('top4_rate_pct')}%／登顶 {gm.get('win_rate_pct')}%／平均名次 {f2(gm.get('avg_place'))}"
              + (f"　｜　最强王者分段：前四 {ch.get('top4_rate_pct')}%／登顶 {ch.get('win_rate_pct')}%／平均名次 {ch.get('avg_place'):.2f}"
                 if ch.get("avg_place") is not None else ""),
              "- 阵容：" + "、".join(f"{m['name'] or m['key']}({m['cost']}费" + ("，追3星" if m["star"] == 3 else "") + ")" for m in l["champions"]),
              "- 羁绊：" + "、".join(f"{t['name']}×{t['count']}" for t in l["trait_counts"]), ""]
        tips = [t for t in l["tips"] if t["desc"]]
        if tips:
            L += ["> " + "<br>".join(f"**提示（{t['time'][:10]}）**：{cell(t['desc'])}" for t in tips), ""]
        for k, label in STRATEGY_KEYS:
            if l["strategy"][k]:
                L += [f"- **{label}**：{l['strategy'][k]}"]
        if l["item_builds"]:
            L += ["", "| 携带者 | 方案一 | 方案二 | 方案三 |", "|---|---|---|---|"]
            for b in l["item_builds"]:
                cells = [cell(" + ".join(i["name"] or "?" for i in build)) for build in b["builds"]]
                cells += [""] * (3 - len(cells))
                L.append(f"| {cell(b['hero_name'])} | " + " | ".join(cells) + " |")
        L += ["", f"- 阵容码：`{l['codes']['jcc']}`",
              f"- 链接：[DataTFT 详情页]({l['links']['datatft_page']})" +
              (f"　[站位编辑器]({l['links']['team_builder']})" if l["links"]["team_builder"] else ""), ""]
    write_md(out / f"{season()}_阵容数据.md", L)


# ---------------------------------------------------------------- main

def main():
    global NO
    raw = Path(sys.argv[1])
    out = Path(sys.argv[2])
    if len(sys.argv) > 3:
        NO = sys.argv[3]
    out.mkdir(parents=True, exist_ok=True)

    notes = []
    src = load_sources(raw)
    champions_doc, stat_mismatch = build_champions(src, notes)
    traits_doc, conflicts = build_traits(src, champions_doc, notes)
    items_doc = build_items(src, notes)
    augments_doc = build_augments(src)
    rules_doc = build_rules(src)
    lineups_doc = build_lineups(src, raw, champions_doc, items_doc, traits_doc, notes)
    docs = (champions_doc, traits_doc, items_doc, augments_doc, lineups_doc)

    for name, doc in zip(("champions", "traits", "items", "augments", "rules", "lineups"),
                         (champions_doc, traits_doc, items_doc, augments_doc, rules_doc, lineups_doc)):
        write_json(out / f"{prefix()}_{name}.json", doc)
    export_csv(out, docs)
    md_champions(out, champions_doc, traits_doc, rules_doc)
    md_lineups(out, lineups_doc)

    print("champions:", champions_doc["counts"])
    print("traits:", traits_doc["counts"])
    print("items:", items_doc["counts"])
    print("augments:", augments_doc["counts"])
    print("lineups:", lineups_doc["counts"], lineups_doc["stats_scope"]["tier_lists"])
    print("official vs DataTFT stat differences:", stat_mismatch)
    print("trait levels whose numbers differ between official and DataTFT:", len(conflicts))
    for d in conflicts:
        print("   ", d[0], f"({d[1]})")
    print("notes:")
    for n in dict.fromkeys(notes):
        print("  -", n)


if __name__ == "__main__":
    main()
