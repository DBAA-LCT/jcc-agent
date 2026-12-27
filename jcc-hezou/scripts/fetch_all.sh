#!/usr/bin/env bash
# Download every raw input of the dataset and rebuild data/.
#
# Usage: fetch_all.sh [season_no] [--force]
#   season_no  赛季编号(官方与 DataTFT 通用)，默认 19
#   --force    连已存在的阵容详情也重新下载
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
here="$root/scripts"
raw="$root/raw"
no=19
force=0
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    *) no="$arg" ;;
  esac
done

UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

# fetch <raw-subdir> <url> <filename>
fetch() {
  mkdir -p "$raw/$1"
  curl -sS -L -m 90 --compressed -A "$UA" -o "$raw/$1/$3" -w "$1/$3 http=%{http_code} bytes=%{size_download}\n" "$2"
}

echo "== 官方数据 =="
for name in chess race job equip; do
  fetch "tft_$name" "https://game.gtimg.cn/images/lol/act/img/tft/js/$name.js" "$name.js"
done

echo "== DataTFT 游戏资料(文件名带构建哈希，从前端入口一路找下去) =="
tmp="$raw/.datatft_lookup"
mkdir -p "$tmp"
curl -sS -L -m 60 --compressed -A "$UA" -o "$tmp/index.html" "https://jcc.datatft.com/comps"
index_js=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$tmp/index.html" | head -1)
curl -sS -L -m 60 --compressed -A "$UA" -o "$tmp/index.js" "https://jcc.datatft.com${index_js}"
load_js=$(grep -oE 'loadData-[A-Za-z0-9_-]+\.js' "$tmp/index.js" | head -1)
curl -sS -L -m 60 --compressed -A "$UA" -o "$tmp/loadData.js" "https://jcc.datatft.com/assets/$load_js"
data_json=$(grep -oE "h5-data-cn-${no}-[A-Za-z0-9_-]+\.json" "$tmp/loadData.js" | head -1)
rm -rf "$tmp"
if [ -z "$data_json" ]; then
  echo "找不到 DataTFT 的 S${no} 游戏资料文件名" >&2
  exit 1
fi
fetch "datatft_h5data$no" "https://jcc.datatft.com/assets/$data_json" "h5-data-cn-$no.json"

echo "== 阵容列表与详情 =="
ids=""
for tier in grandmaster challenger; do
  case "$tier" in grandmaster) abbr=gm ;; challenger) abbr=ch ;; esac
  list="$raw/datatft_comps_${abbr}_t5/list.json"
  bash "$here/datatft_fetch.sh" /team/list "{\"season\":\"$no\",\"tier\":\"$tier\",\"time\":5}" "$list"
  if [ "$tier" = grandmaster ]; then
    ids=$(python -I -c "import json,sys; print(' '.join(str(x['id']) for x in json.load(open(sys.argv[1], encoding='utf-8'))['data']['list']))" "$list")
  fi
done
# 16415「合奏十七 娑娜」是本工具的攻略锚点，热补后可能暂时跌出榜单，仍需保持详情最新
for id in $ids 16415; do
  detail="$raw/datatft_strategy_$id/s.json"
  if [ -f "$detail" ] && [ "$force" -eq 0 ]; then
    continue
  fi
  bash "$here/datatft_fetch.sh" /team/strategy "{\"season\":\"$no\",\"id\":$id}" "$detail"
  sleep 1
done

echo "== 生成数据文件 =="
python -I "$here/build_dataset.py" "$raw" "$root/data" "$no"
