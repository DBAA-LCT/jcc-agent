#!/usr/bin/env python3
"""
以 jcc.datatft.com（金铲铲 DataTFT 阵容评级）为主源重建通用阵容库。

输入：
  raw/datatft_rank/list.json            评级榜（当前版本 S/A/B/C/D + 版本号）
  raw/datatft_comps_gm_t5/list.json     高分段统计（登场率/前四/登顶/平均名次、标签、难度、阵容码）
  raw/datatft_strategy_<id>/s.json      每套阵容的攻略详情（出装方案、运营文案、队建链接）
  raw/dataj/rank.json + details/*.json  dataj.cc 实战站位（按成员重合度匹配继承，缺的棋子自动补位）
  src/data/units.json / items.json、data/s19_items.json（DataTFT 装备 key → 本地装备 id）
输出：
  src/data/comps.json（jcc 当前版本全部阵容）
  src/data/meta.json（lineupScope 更新为 jcc 口径）
"""
import json
import os
import re
from collections import Counter

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
raw = os.path.join(root, 'raw')
out = os.path.join(root, 'src', 'data')

DIFFICULTY_LABEL = {1: '简单', 2: '中等', 3: '困难'}
# 成员重合度达到这个 Jaccard 值才认为是同一套阵容，继承 dataj 实战站位
POSITION_MATCH_MIN = 0.6


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


units = load(os.path.join(out, 'units.json'))
unit_by_id = {u['id']: u for u in units}
unit_by_name = {u['name']: u for u in units}
trait_name = {t['key']: t['name'] for t in load(os.path.join(out, 'traits.json'))}
local_item_ids = {i['id'] for i in load(os.path.join(out, 'items.json'))}

# DataTFT 装备 key（DA_xxx）→ 本地装备 id（来自同一份游戏资料的构建产物）
s19_items = load(os.path.join(root, 'data', 's19_items.json'))['items']
item_by_key = {i['key']: i['id'] for i in s19_items if i.get('key') and i.get('id') in local_item_ids}


def is_front(u):
    rk = u.get('roleKey') or ''
    if re.search(r'Tank|Fighter', rk):
        return True
    # 近战专家（史密奇、努努）也放前排；娑娜是远程专家，不在此列
    return 'Specialist' in rk and (u.get('range') or 0) <= 1 and u.get('key') != 'DA_Sona19'


# ---------------------------------------------------------------- jcc 主数据
rank_doc = load(os.path.join(raw, 'datatft_rank', 'list.json'))['data']
version = rank_doc.get('version')
rank_order = [x['id'] for x in rank_doc['list']]
rank_tier = {x['id']: x['tier'] for x in rank_doc['list']}

list_doc = load(os.path.join(raw, 'datatft_comps_gm_t5', 'list.json'))['data']
games = int(list_doc['count'])
rows = {x['id']: x for x in list_doc['list']}

# ---------------------------------------------------------------- dataj 站位（匹配继承）
dataj = []
dj_rank_path = os.path.join(raw, 'dataj', 'rank.json')
if os.path.exists(dj_rank_path):
    for row in load(dj_rank_path)['data']:
        det_path = os.path.join(raw, 'dataj', 'details', f"{row['compId']}.json")
        if not os.path.exists(det_path):
            continue
        det = load(det_path)['data']
        members, pos = set(), {}
        for h in det.get('heroes', []):
            u = unit_by_name.get(h.get('heroName'))
            if u is None:
                continue
            members.add(u['id'])
            p = h.get('position')
            if p and ',' in p:
                r, c = (int(t) for t in p.split(',', 1))
                pos[u['id']] = (r - 1, c - 1)
        if members:
            dataj.append({'id': row['compId'], 'name': row.get('name'), 'members': members, 'pos': pos})


def match_positions(member_ids):
    """找成员最重合的 dataj 阵容，重合度够高就继承其真实站位。"""
    best = None
    for d in dataj:
        inter = len(member_ids & d['members'])
        if inter < 4:
            continue
        j = inter / len(member_ids | d['members'])
        if best is None or j > best[0]:
            best = (j, d)
    if best is None or best[0] < POSITION_MATCH_MIN:
        return None, 0.0
    _, d = best
    known = {mid: d['pos'][mid] for mid in member_ids if mid in d['pos']}
    return known, best[0]


ROW_PREF_FRONT = [1, 0, 2, 3]
ROW_PREF_BACK = [3, 2, 1, 0]
COL_PREF_FRONT = [3, 2, 4, 1, 5, 0, 6]
COL_PREF_BACK = [1, 5, 3, 2, 4, 0, 6]


def build_positions(member_ids, known):
    """已知站位保留，缺的棋子按前后排就近补到空位，保证 4×7 棋盘不重叠、不漏人。"""
    used = set(known.values())
    positions = [{'id': mid, 'row': r, 'col': c} for mid, (r, c) in known.items()]
    missing = sorted(
        (mid for mid in member_ids if mid not in known),
        key=lambda mid: (-(unit_by_id.get(mid, {}).get('cost') or 0), mid),
    )
    for mid in missing:
        u = unit_by_id.get(mid, {})
        front = is_front(u)
        rows = ROW_PREF_FRONT if front else ROW_PREF_BACK
        cols = COL_PREF_FRONT if front else COL_PREF_BACK
        placed = False
        for r in rows:
            for c in cols:
                if (r, c) not in used:
                    used.add((r, c))
                    positions.append({'id': mid, 'row': r, 'col': c})
                    placed = True
                    break
            if placed:
                break
    return positions


# ---------------------------------------------------------------- 逐套转换
comps = []
stats_summary = Counter()
matched_count = 0
missing_hero = Counter()

for cid in rank_order:
    row = rows.get(cid)
    if row is None:
        continue
    detail_path = os.path.join(raw, f'datatft_strategy_{cid}', 's.json')
    detail = load(detail_path)['data'] if os.path.exists(detail_path) else {}

    champions = []
    member_ids = set()
    trait_counts = Counter()
    for h in row.get('heros', []):
        u = unit_by_id.get(int(h['id']))
        if u is None:
            missing_hero[h['id']] += 1
            continue
        member_ids.add(u['id'])
        its = [item_by_key[k] for k in (h.get('tftEquips') or []) if k in item_by_key]
        champions.append({'id': u['id'], 'star': h.get('stars'), 'items': its})
        for t in u.get('traits', []):
            trait_counts[t] += 1
    if not champions:
        continue

    # 主 C：榜单给的 heroId；找不到就退到费用最高的棋子
    carry_unit = unit_by_id.get(int(row.get('heroId') or 0))
    if carry_unit is None:
        carry_unit = max((unit_by_id[c['id']] for c in champions), key=lambda u: (u.get('cost') or 0, u['id']))
    carry_id = carry_unit['id']

    # 出装备选：攻略详情里的 equips（每位英雄多套方案）；没有就用首件装兜底
    item_builds = []
    for e in detail.get('equips') or []:
        hid = int(e.get('heroId') or 0)
        builds = [[int(i) for i in b if int(i) in local_item_ids] for b in e.get('equips') or []]
        builds = [b for b in builds if b]
        if hid and builds:
            item_builds.append({'heroId': hid, 'builds': builds})
    if not item_builds:
        for ch in champions:
            if ch['items']:
                item_builds.append({'heroId': ch['id'], 'builds': [ch['items']]})

    tier = rank_tier.get(cid) or row.get('tier') or 'D'
    play = float(row.get('playRate') or 0)
    stat = {
        'tier': tier,
        'score': float(row.get('score') or 0),
        'play_rate_pct': play,
        'top4_rate_pct': float(row.get('top4') or 0),
        'win_rate_pct': float(row.get('won') or 0),
        'avg_place': float(row.get('place') or 0),
    }
    stats_summary[tier] += 1

    tags = [f'{tier}档', *(row.get('tags') or [])]
    if play >= 0.8:
        tags.append('热门')
    carry_cost = carry_unit.get('cost') or 0
    if carry_cost <= 2:
        tags.append('低费赌狗')
    elif carry_cost >= 5:
        tags.append('高费九五')
    else:
        tags.append('中费稳扎')

    known, sim = match_positions(member_ids)
    if known:
        matched_count += 1
    positions = build_positions(member_ids, known or {})

    traits = [trait_name.get(k, k) for k, _ in trait_counts.most_common() if trait_name.get(k)]
    diff = row.get('difficulty')

    comps.append({
        'id': cid,
        'title': row.get('title'),
        'tier': tier,
        'score': stat['score'],
        'tags': tags,
        'carry': carry_unit.get('key'),
        'difficulty': DIFFICULTY_LABEL.get(diff, str(diff) if diff is not None else None),
        'stats': {'grandmaster': stat, 'challenger': dict(stat)},
        'champions': champions,
        'itemBuilds': item_builds,
        'strategy': {
            k: (detail.get(k) or None) for k in ('core', 'open', 'earlyDesc', 'midDesc', 'finalDesc')
        },
        'core': [carry_id],
        'tips': [
            {'desc': t.get('description'), 'time': t.get('updateTime')}
            for t in (detail.get('tips') or [])
            if t.get('description')
        ],
        'updateTime': detail.get('updateTime') or rank_doc.get('updateTime'),
        'codes': {'jcc': row.get('jccCode') or None, 'tft': row.get('tftCode') or None},
        'links': {
            'datatft_page': f'https://jcc.datatft.com/comps/tier/{cid}',
            **({'team_builder': detail.get('teamUrl')} if detail.get('teamUrl') else {}),
        },
        'positions': positions,
        'sampleCount': round(games * play / 100),
        'traits': traits[:6],
    })

if not comps:
    raise SystemExit('没有生成任何阵容，检查 raw/datatft_rank 与 raw/datatft_comps_gm_t5 是否齐全')

save(os.path.join(out, 'comps.json'), comps)

# ---------------------------------------------------------------- meta 标注
meta_path = os.path.join(out, 'meta.json')
meta = load(meta_path)
meta['sources'] = [
    {
        'name': '金铲铲 DataTFT 阵容评级（jcc.datatft.com）',
        'url': 'https://jcc.datatft.com/comps/rank',
        'game_version': version,
        'data_time': rank_doc.get('updateTime'),
    },
    *[s for s in meta.get('sources', []) if 'jcc.datatft.com' not in s.get('url', '') and 'dataj.cc' not in s.get('url', '')],
]
scope = meta.setdefault('lineupScope', {})
scope.pop('tier_lists', None)
scope.pop('time_window_days', None)
scope['authoritativeVersion'] = version
scope['battleCount'] = games
scope['lineupSource'] = '金铲铲 DataTFT（jcc.datatft.com）'
scope['note'] = (
    'SABC 评级与均名/前四/登顶/出场率取自 jcc.datatft.com 当前版本高分段对局统计；'
    '站位在成员匹配时继承 dataj.cc 实战站位，缺失棋子按前后排自动补位。'
)
meta['lineupBuiltAt'] = rank_doc.get('updateTime') or meta.get('lineupBuiltAt')
save(meta_path, meta)

print(f"comps: {len(comps)} 套（jcc {version}，{games} 局），档位分布 {dict(stats_summary)}，"
      f"继承 dataj 实战站位 {matched_count} 套")
if missing_hero:
    print('未能映射的棋子:', dict(missing_hero))
