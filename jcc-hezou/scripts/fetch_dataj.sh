#!/usr/bin/env bash
# 从金铲铲大数据 dataj.cc 抓取当前版本权威阵容数据。
#
# Usage: fetch_dataj.sh [gameVersion]
#   不传版本号时自动探测最新 gameVersion（由 /comp 页面 hydration 提供）。
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/raw/dataj"
mkdir -p "$out/details"

UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
ver="${1:-}"

curl_get() {
  curl -sS -L -m 60 --compressed -A "$UA" "$1" -o "$2" -w "$3 http=%{http_code} bytes=%{size_download}\n"
}

if [ -z "$ver" ]; then
  curl_get "https://www.dataj.cc/comp" "$out/.comp.html" "comp.html"
  ver=$(python -I - "$out/.comp.html" "$out/version.json" <<'PY'
import json, re, sys
s = open(sys.argv[1], encoding='utf-8').read()
chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', s, re.S)
for c in chunks:
    raw = json.loads('"' + c + '"')
    m = re.search(r'"gameVersions":(\[.*?\]),"gameVersion"', raw)
    if m:
        vers = json.loads(m.group(1))
        latest = vers[0]
        with open(sys.argv[2], 'w', encoding='utf-8') as f:
            json.dump(latest, f, ensure_ascii=False, indent=2)
        print(latest['gameVersion'])
        break
else:
    raise SystemExit('无法从 dataj.cc 探测最新版本')
PY
)
  rm -f "$out/.comp.html"
fi
echo "版本: $ver"

curl_get "https://www.dataj.cc/api/web/comp/rank?setId=19&gameVersion=$ver" "$out/rank.json" "rank"

ids=$(python -I -c "import json,sys; print(' '.join(str(x['compId']) for x in json.load(open(sys.argv[1],encoding='utf-8'))['data']))" "$out/rank.json")
for id in $ids; do
  curl_get "https://www.dataj.cc/api/web/comp/$id?setId=19&gameVersion=$ver" "$out/details/$id.json" "detail/$id"
done

# 装备表：从 /equip 页面 SSR 的 initialRows 提取（equipId -> 中文名）
curl_get "https://www.dataj.cc/equip" "$out/.equip.html" "equip.html"
python -I - "$out/.equip.html" "$out/equips.json" <<'PY'
import json, re, sys
s = open(sys.argv[1], encoding='utf-8').read()
chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', s, re.S)
for c in chunks:
    raw = json.loads('"' + c + '"')
    if '"initialRows":' in raw and '"equipId":' in raw:
        start = raw.index('"initialRows":') + len('"initialRows":')
        rows, _ = json.JSONDecoder().raw_decode(raw[start:])
        with open(sys.argv[2], 'w', encoding='utf-8') as f:
            json.dump(rows, f, ensure_ascii=False, indent=2)
        print('equips:', len(rows))
        break
else:
    raise SystemExit('无法解析 dataj.cc 装备表')
PY
rm -f "$out/.equip.html"
echo "完成：$(echo $ids | wc -w) 套阵容详情"
