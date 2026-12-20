#!/usr/bin/env bash
# Call one public endpoint of the DataTFT (金铲铲大数据) site the same way its web client does.
#
# Usage: datatft_fetch.sh <endpoint> '<params-json>' <output-path>
# Example: datatft_fetch.sh /team/list '{"season":"19","tier":"grandmaster","time":5}' raw/out.json
set -euo pipefail

endpoint="$1"
params="$2"
out="$3"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

mkdir -p "$(dirname "$out")"

# curl must be started from this shell: network access from python child processes is blocked here.
args=()
while IFS= read -r line; do
  args+=(-H "$line")
done < <(python -I "$here/datatft_headers.py")

curl -sS -L -m 40 --compressed -X POST "https://api.datatft.com${endpoint}" \
  "${args[@]}" --data-binary "${params}" \
  -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" \
  -o "${out}" -w "http=%{http_code} bytes=%{size_download}\n"
