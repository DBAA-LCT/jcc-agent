#!/usr/bin/env python3
"""
把 dataj.cc 权威阵容数据转换成前端 Comp 结构。

注：通用阵容库的主源已切到 jcc.datatft.com（见 scripts/build_comps_jcc.py），
raw/dataj 的详情现在用于给 jcc 阵容继承实战站位。本脚本仅作旧版对照保留，
不要再单独运行覆盖 src/data/comps.json。

输入：raw/dataj/{version.json,rank.json,details/*.json,equips.json}
输出：src/data/comps.json（旧版 dataj 34 套，已不再作为主源）
"""
import json
import os
import sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
raw = os.path.join(root, 'raw', 'dataj')
out = os.path.join(root, 'src', 'data')


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


ver = load(os.path.join(raw, 'version.json'))
rank = load(os.path.join(raw, 'rank.json'))['data']
equips = load(os.path.join(raw, 'equips.json'))
units = load(os.path.join(out, 'units.json'))
items = load(os.path.join(out, 'items.json'))
anchor_path = os.path.join(out, 'anchor.json')

unit_by_name = {u['name']: u for u in units}
item_by_name = {i['name']: i['id'] for i in items}
equip_name = {str(e['equipId']): e['name'] for e in equips}
item_id = {eid: item_by_name.get(equip_name.get(eid, '')) for eid in equip_name}

# 拆出合奏专精锚点：合奏线依赖它的固定 10 人骨架与攻略原文，必须原样保留
if os.path.exists(anchor_path):
    anchor = load(anchor_path)
else:
    old_comps = load(os.path.join(out, 'comps.json'))
    anchor = next((c for c in old_comps if '合奏十七' in c['title']), None)
    if anchor is None:
        raise SystemExit('旧 comps.json 中找不到合奏十七锚点，无法拆分')
    save(anchor_path, anchor)

comps = []
for row in rank:
    cid = int(row['compId'])
    detail = load(os.path.join(raw, 'details', f"{row['compId']}.json"))['data']

    # 英雄按中文名映射到本地棋子 ID；召唤物/乐器等无法映射的直接跳过
    heroes = []
    for h in row['heroes']:
        u = unit_by_name.get(h['heroName'])
        if u is None:
            continue
        heroes.append((u, h))
    if not heroes:
        continue

    by_hero = {}
    for e in row['equips']:
        iid = item_id.get(str(e['equipId']))
        if iid is not None:
            by_hero.setdefault(str(e['heroId']), []).append(iid)

    # 真实站位坐标在详情接口的 heroes[].position 里
    pos_by_hero = {str(h['heroId']): h.get('position') for h in detail.get('heroes', [])}

    champions = []
    item_builds = []
    positions = []
    for u, h in heroes:
        its = by_hero.get(str(h['heroId']), [])
        champions.append({'id': u['id'], 'star': None, 'items': its})
        if its:
            item_builds.append({'heroId': u['id'], 'builds': [its]})
        pos = pos_by_hero.get(str(h['heroId']))
        if pos and ',' in pos:
            r, c = (int(x) for x in pos.split(',', 1))
            positions.append({'id': u['id'], 'row': r - 1, 'col': c - 1})

    # 主 C 优先级：isCarry > isCore > 费用最高
    carry = max(heroes, key=lambda x: (int(bool(x[1].get('isCarry'))), int(bool(x[1].get('isCore'))), x[0]['cost']))[0]
    core = [u['id'] for u, h in heroes if h.get('isCarry') or h.get('isCore')]
    if not core:
        core = [champions[0]['id']]

    play = float(row.get('pickRate') or 0)
    stat = {
        'tier': row.get('tier') or 'D',
        'score': 0,
        'play_rate_pct': play,
        'top4_rate_pct': float(row.get('top4Rate') or 0),
        'win_rate_pct': float(row.get('topRate') or 0),
        'avg_place': float(row.get('avgPlacement') or 0),
    }
    # dataj 为统一高分段样本，不分大师/宗师，两个字段填同一份权威数据以保证兼容
    tags = [stat['tier'] + '档']
    if play >= 0.8:
        tags.append('热门')
    if carry['cost'] <= 2:
        tags.append('低费赌狗')
    elif carry['cost'] >= 5:
        tags.append('高费九五')
    else:
        tags.append('中费稳扎')

    comps.append({
        'id': cid,
        'title': row['name'],
        'tier': stat['tier'],
        'score': 0,
        'tags': tags,
        'carry': carry['key'],
        'difficulty': None,
        'stats': {'grandmaster': stat, 'challenger': stat},
        'champions': champions,
        'itemBuilds': item_builds,
        'strategy': {},
        'core': core,
        'tips': [],
        'updateTime': ver.get('startTime'),
        'codes': {'jcc': detail.get('gameCode'), 'tft': None},
        'links': {'dataj_page': f"https://www.dataj.cc/comp/{row['compId']}"},
        'positions': positions,
        'sampleCount': row.get('sampleCount'),
        'traits': [t['name'] for t in row.get('traits', [])],
    })

save(os.path.join(out, 'comps.json'), comps)

# 在 meta.json 中标注权威阵容榜版本与样本，供页面展示数据时效
meta_path = os.path.join(out, 'meta.json')
meta = load(meta_path)
sources = [s for s in meta.get('sources', []) if 'datatft.com' not in s.get('url', '')]
meta['sources'] = [
    {
        'name': '金铲铲大数据 dataj.cc（权威阵容榜）',
        'url': 'https://www.dataj.cc/comp',
        'game_version': ver['gameVersion'],
        'data_time': ver.get('startTime'),
    },
    *sources,
    {
        'name': '金铲铲大数据 DataTFT（合奏攻略原文）',
        'url': 'https://jcc.datatft.com',
        'data_time': '2026-12-23 19:21:16 +0800',
    },
]
scope = meta.setdefault('lineupScope', {})
scope.pop('tier_lists', None)
scope.pop('time_window_days', None)
scope['authoritativeVersion'] = ver['gameVersion']
scope['battleCount'] = ver['battleCount']
scope['lineupSource'] = '金铲铲大数据 dataj.cc'
scope['note'] = 'SABC 与均名/前四/登顶/出场率均取自 dataj.cc 当前版本高分段对局统计；合奏专精攻略原文仍来自 DataTFT。'
meta['lineupBuiltAt'] = ver.get('startTime', meta.get('lineupBuiltAt'))
save(meta_path, meta)

print(f"comps: {len(comps)} 套（dataj {ver['gameVersion']}，{ver['battleCount']} 局），anchor: {anchor['title']}")
