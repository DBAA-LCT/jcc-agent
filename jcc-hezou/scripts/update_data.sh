#!/usr/bin/env bash
# 一键更新阵容/战力数据：抓 DataTFT 最新阵容 → 重建 data/ → 重建前端 src/data/ → 构建页面。
# 金铲铲更新或热补后跑一次即可；脚本会对比新旧阵容战力，没变化就跳过重建。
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

list_gm="$root/raw/datatft_comps_gm_t5/list.json"
snapshot="$root/.workbuddy/data-snapshot.json"
mkdir -p "$root/.workbuddy"

# 用阵容列表的指纹判断数据是否变化：id + 登场率 + 前四率 + 登顶率 + 平均名次
fingerprint() {
  if [ ! -f "$list_gm" ]; then echo "NO_DATA"; return; fi
  python -I - "$list_gm" <<'PY'
import json, sys, hashlib
try:
    data = json.load(open(sys.argv[1], encoding="utf-8"))["data"]["list"]
except Exception:
    print("NO_DATA"); raise SystemExit
rows = []
for c in data:
    rows.append((c.get("id"), str(c.get("playRate")), str(c.get("top4")),
                 str(c.get("won")), str(c.get("place")), str(c.get("score")),
                 str(c.get("tier"))))
print(hashlib.sha256(repr(sorted(rows)).encode()).hexdigest())
PY
}

before="$(fingerprint)"
if [ "$check_only" -eq 1 ]; then
  echo "当前阵容数据指纹: $before"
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
  echo "== 1/4 抓取最新阵容与数据 =="
  bash "$root/scripts/fetch_all.sh" 19 --force
fi

after="$(fingerprint)"
if [ "$before" = "$after" ] && [ "$force" -eq 0 ] && [ "$rebuild_only" -eq 0 ]; then
  echo "阵容战力数据无变化（指纹 $after），跳过重建。"
  echo "如需强制重建：bash scripts/update_data.sh --force"
else
  echo "检测到数据变化: $before → $after"
  echo "== 2/4 重建 data/ =="
  python -I "$root/scripts/build_dataset.py" "$root/raw" "$root/data" 19

  echo "== 3/4 重建前端 src/data/ =="
  node "$root/tools/build-data.mjs"

  echo "== 4/4 构建页面 =="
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
echo "完成。刷新浏览器即可看到最新数据。"
