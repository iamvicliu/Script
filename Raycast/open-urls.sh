#!/usr/bin/env bash
# 批量打开指定分组下的网址（通过系统默认浏览器打开，配置与脚本分离）
set -euo pipefail
export LANG="${LANG:-en_US.UTF-8}"
export LC_ALL="${LC_ALL:-en_US.UTF-8}"

CONFIG_FILE="${OPEN_URLS_CONFIG:-$HOME/.config/open-urls/groups.json}"
ACTION="${1:-list}"

# 首次使用时自动生成示例配置模板
ensure_config() {
  if [[ ! -f "$CONFIG_FILE" ]]; then
    mkdir -p "$(dirname "$CONFIG_FILE")"
    cat > "$CONFIG_FILE" <<'EOF'
{
  "example": [
    "https://example.com"
  ]
}
EOF
    chmod 600 "$CONFIG_FILE"
  fi
}

ensure_config

if [[ "$ACTION" == "edit" ]]; then
  open -t "$CONFIG_FILE"
  exit 0
fi

if [[ "$ACTION" == "list" ]]; then
  python3 - "$CONFIG_FILE" <<'PY'
import json, sys

cfg_path = sys.argv[1]
try:
    with open(cfg_path, "r", encoding="utf-8") as f:
        data = json.load(f)
except Exception as e:
    raise SystemExit(f"配置文件解析失败（请检查 JSON 格式）：{e}")

if not isinstance(data, dict):
    raise SystemExit("配置文件根节点必须是 JSON 对象（分组名 -> 网址列表）")

if not data:
    print("当前没有任何分组，可运行 edit 添加分组。")
    raise SystemExit(0)

for name, urls in data.items():
    count = len(urls) if isinstance(urls, list) else 0
    print(f"{name}: {count} 个网址")
PY
  exit 0
fi

# 读取指定分组下合法的 http/https 网址并逐行输出
URLS_OUTPUT="$(python3 - "$CONFIG_FILE" "$ACTION" <<'PY'
import json, sys

cfg_path, group = sys.argv[1], sys.argv[2]
try:
    with open(cfg_path, "r", encoding="utf-8") as f:
        data = json.load(f)
except Exception as e:
    raise SystemExit(f"配置文件解析失败（请检查 JSON 格式）：{e}")

if not isinstance(data, dict) or group not in data:
    available = "、".join(data.keys()) if isinstance(data, dict) and data else "无"
    raise SystemExit(f"未找到分组「{group}」（当前已有分组：{available}）")

items = data[group]
if not isinstance(items, list):
    raise SystemExit(f"分组「{group}」的值必须是网址数组")

valid = []
for raw in items:
    if not isinstance(raw, str):
        continue
    url = raw.strip()
    if url.startswith(("http://", "https://")):
        valid.append(url)

if not valid:
    raise SystemExit(f"分组「{group}」下没有可打开的 http/https 网址")

for url in valid:
    print(url)
PY
)"

COUNT=0
while IFS= read -r url; do
  [[ -z "$url" ]] && continue
  open "$url"
  COUNT=$((COUNT + 1))
  sleep 0.15
done <<< "$URLS_OUTPUT"

echo "已打开「${ACTION}」分组的 ${COUNT} 个网址"
osascript -e "display notification \"已打开「${ACTION}」分组（共 ${COUNT} 个网址）\" with title \"打开网址\"" >/dev/null 2>&1 || true
