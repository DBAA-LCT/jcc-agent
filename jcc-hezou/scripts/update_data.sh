#!/usr/bin/env bash
# 一键更新阵容/战力数据：抓权威 dataj.cc 当前版本 + 官方棋子/DataTFT 合奏组 → 重建数据 → 构建页面。
# 金铲铲更新或热补后跑一次即可；脚本会对比权威阵容榜指纹，没变化就跳过重建。
#
# Usage:
#   bash scripts/update_data.sh              # 抓最新数据，有变化才重建
#   bash scripts/update_data.sh --force      # 强制重建（哪怕数据没变）
#   bash scripts/update_data.sh --check      # 只检查是否有更新，不抓不重建
#   bash scripts/update_data.sh --rebuild    # 跳过抓取，只用现有 raw/ 重建（抓取成功但转换失败时用）
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

force=0
check_only=0
rebuild_only=0
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    --check) check_only=1 ;;
    --rebuild) rebuild_only=1 ;;
    *) echo "未知参数: $arg" >&2; exit 1 ;;
  esac
done

authoritative="$root/raw/dataj/rank.json"
version_file="$root/raw/dataj/version.json"
snapshot="$root/.workbuddy/data-snapshot.json"
mkdir -p "$root/.workbuddy"

# 用权威阵容榜的指纹判断数据是否变化：版本 + 阵容 id/评级/统计
fingerprint() {
  if [ ! -f "$authoritative" ] || [ ! -f "$version_file" ]; then echo "NO_DATA"; return; fi
  python -I - "$authoritative" "$version_file" <<'PY'
import json, sys, hashlib
try:
    ver = json.load(open(sys.argv[2], encoding="utf-8"))["gameVersion"]
    data = json.load(open(sys.argv[1], encoding="utf-8"))["data"]
except Exception:
    print("NO_DATA"); raise SystemExit
rows = [
    (c.get("compId"), c.get("tier"), str(c.get("pickRate")), str(c.get("top4Rate")),
     str(c.get("topRate")), str(c.get("avgPlacement")), str(c.get("sampleCount")))
    for c in data
]
print(ver + ":" + hashlib.sha256(repr(sorted(rows)).encode()).hexdigest())
PY
}

before="$(fingerprint)"
if [ "$check_only" -eq 1 ]; then
  echo "当前权威阵容数据指纹: $before"
  if [ -f "$snapshot" ]; then
    checked="$(python -I -c "import json,sys;print(json.load(open(sys.argv[1],encoding='utf-8'))['checkedAt'])" "$snapshot" 2>/dev/null || true)"
  else
    checked="从未"
  fi
  echo "最近一次检查时间: ${checked:-从未}"
  exit 0
fi

if [ "$rebuild_only" -eq 1 ]; then
  echo "== 跳过抓取，用现有 raw/ 重建 =="
else
  echo "== 1/5 抓取权威阵容榜（dataj.cc） =="
  bash "$root/scripts/fetch_dataj.sh"
  echo "== 抓取官方棋子与 DataTFT 合奏组 =="
  bash "$root/scripts/fetch_all.sh" 19 --force
fi

after="$(fingerprint)"
if [ "$before" = "$after" ] && [ "$force" -eq 0 ] && [ "$rebuild_only" -eq 0 ]; then
  echo "权威阵容数据无变化（指纹 $after），跳过重建。"
  echo "如需强制重建：bash scripts/update_data.sh --force"
else
  echo "检测到数据变化: $before → $after"
  echo "== 2/5 重建 data/（官方棋子与合奏组） =="
  python -I "$root/scripts/build_dataset.py" "$root/raw" "$root/data" 19

  echo "== 3/5 重建前端 src/data/ =="
  node "$root/tools/build-data.mjs"

  echo "== 4/5 接入权威阵容主源（dataj.cc） =="
  python -I "$root/scripts/build_comps_dataj.py"

  echo "== 5/5 构建页面 =="
  npm run build
fi

# 记录本次检查时间，哪怕数据没变
python -I - "$snapshot" "$after" <<'PY'
import json, sys
from datetime import datetime, timedelta, timezone
cst = timezone(timedelta(hours=8))
json.dump({"checkedAt": datetime.now(cst).strftime("%Y-%m-%d %H:%M:%S %z"),
           "fingerprint": sys.argv[2]},
          open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=2)
PY
echo "完成。刷新浏览器即可看到最新权威数据。"
