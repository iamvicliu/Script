#!/usr/bin/env bash
# 通过修改 ~/.finicky.js 的 defaultBrowser 实现 macOS 零弹窗快速切换默认浏览器
set -euo pipefail

CONFIG_FILE="$HOME/.finicky.js"
INPUT="${1:-status}"

# 规范化输入为 Finicky 识别的应用名
normalize_browser() {
  local raw
  raw="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  case "$raw" in
    chrome|"google chrome") echo "Google Chrome" ;;
    dia) echo "Dia" ;;
    safari) echo "Safari" ;;
    arc) echo "Arc" ;;
    edge|"microsoft edge") echo "Microsoft Edge" ;;
    firefox) echo "Firefox" ;;
    status|current) echo "__STATUS__" ;;
    *) echo "$1" ;;
  esac
}

if [[ ! -f "$CONFIG_FILE" ]]; then
  cat > "$CONFIG_FILE" <<'EOF'
// ~/.finicky.js
export default {
  defaultBrowser: "Google Chrome", // @managed-default-browser
  options: {
    checkForUpdates: true,
    logRequests: false,
  },
  handlers: [],
};
EOF
fi

TARGET="$(normalize_browser "$INPUT")"

if [[ "$TARGET" == "__STATUS__" ]]; then
  CURRENT="$(python3 -c '
import re, pathlib
text = pathlib.Path("'"$CONFIG_FILE"'").read_text(encoding="utf-8")
m = re.search(r"defaultBrowser:\s*\"([^\"]+)\"", text)
print(m.group(1) if m else "未知")
')"
  echo "当前 Finicky 默认浏览器：$CURRENT"
  osascript -e "display notification \"当前默认浏览器：$CURRENT\" with title \"Finicky\"" >/dev/null 2>&1 || true
  exit 0
fi

# 原地更新 defaultBrowser 行，保留其余自定义 handlers/rewrite 规则
python3 - "$CONFIG_FILE" "$TARGET" <<'PY'
import pathlib, re, sys

cfg = pathlib.Path(sys.argv[1])
target = sys.argv[2]
text = cfg.read_text(encoding="utf-8")
pattern = r'(defaultBrowser:\s*)"[^"]*"'
new_text, count = re.subn(pattern, lambda m: f'{m.group(1)}"{target}"', text, count=1)
if count == 0:
    raise SystemExit("未在 ~/.finicky.js 中找到 defaultBrowser 字段")
cfg.write_text(new_text, encoding="utf-8")
PY

# 确保 Finicky 在运行（静默后台启动，不抢焦点）
if ! pgrep -x "Finicky" >/dev/null 2>&1; then
  open -g -a "Finicky" >/dev/null 2>&1 || true
fi

echo "默认浏览器已切换为：$TARGET"
osascript -e "display notification \"已切换为：$TARGET\" with title \"默认浏览器\"" >/dev/null 2>&1 || true
