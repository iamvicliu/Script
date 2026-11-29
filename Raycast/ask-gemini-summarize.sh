#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Ask Gemini 总结当前页
# @raycast.mode silent

# Optional parameters:
# @raycast.icon ✨
# @raycast.packageName Chrome 助手
# @raycast.description 一键唤起 Chrome 右上角 Ask Gemini，并自动发送中文结构化总结指令

set -euo pipefail

# 如需修改默认总结指令，直接改下面这一行即可（单引号防止意外变量展开）
PROMPT='请用简体中文总结当前页面：先用1-2句话给出核心结论，再用3-5条列出关键要点，最后补充值得注意的细节或行动建议。'
CHROME_BUNDLE_ID="${CHROME_BUNDLE_ID:-com.google.Chrome}"

CACHE_DIR="${HOME}/.cache/raycast-ask-gemini"
mkdir -p "$CACHE_DIR"
chmod 700 "$CACHE_DIR"

SWIFT_CODE="$(cat <<'SWIFT'
import Cocoa
import ApplicationServices
import Carbon

let args = CommandLine.arguments
guard args.count >= 2 else {
    fputs("缺少提示词参数\n", stderr)
    exit(1)
}
let promptText = args[1]
let bundleId = args.count >= 3 && !args[2].isEmpty ? args[2] : "com.google.Chrome"

// 1. 校验辅助功能权限
if !AXIsProcessTrusted() {
    fputs("未授予辅助功能权限：请前往「系统设置 → 隐私与安全性 → 辅助功能」勾选 Raycast 后重试。\n", stderr)
    exit(1)
}

// 2. 查找正在运行的 Chrome 实例
guard let chrome = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first else {
    fputs("未检测到正在运行的 Chrome（\(bundleId)）\n", stderr)
    exit(1)
}

if !chrome.isActive {
    chrome.activate()
    usleep(80_000)
}

let chromePid = chrome.processIdentifier
let axApp = AXUIElementCreateApplication(chromePid)

func isFrontChrome() -> Bool {
    guard let front = NSWorkspace.shared.frontmostApplication else { return false }
    return front.processIdentifier == chromePid
}

func asAXElement(_ obj: AnyObject?) -> AXUIElement? {
    guard let raw = obj, CFGetTypeID(raw) == AXUIElementGetTypeID() else {
        return nil
    }
    return (raw as! AXUIElement)
}

func attr(_ el: AXUIElement, _ key: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(el, key as CFString, &v) == .success ? v : nil
}

func pointAttr(_ el: AXUIElement, _ key: String) -> CGPoint? {
    guard let raw = attr(el, key), CFGetTypeID(raw) == AXValueGetTypeID() else { return nil }
    var pt = CGPoint.zero
    let axVal = raw as! AXValue
    return AXValueGetValue(axVal, .cgPoint, &pt) ? pt : nil
}

func sizeAttr(_ el: AXUIElement, _ key: String) -> CGSize? {
    guard let raw = attr(el, key), CFGetTypeID(raw) == AXValueGetTypeID() else { return nil }
    var sz = CGSize.zero
    let axVal = raw as! AXValue
    return AXValueGetValue(axVal, .cgSize, &sz) ? sz : nil
}

func getFrontWindow() -> AXUIElement? {
    if let w = asAXElement(attr(axApp, kAXFocusedWindowAttribute)) {
        return w
    }
    if let wins = attr(axApp, kAXWindowsAttribute) as? [AXUIElement], let first = wins.first {
        return first
    }
    return nil
}

func findGeminiButton(_ win: AXUIElement) -> AXUIElement? {
    let winOrigin = pointAttr(win, kAXPositionAttribute) ?? .zero
    let winSize = sizeAttr(win, kAXSizeAttribute) ?? .zero
    var exactTopRight: AXUIElement?
    var fallbackToolbar: AXUIElement?

    func walk(_ el: AXUIElement, _ depth: Int, _ inToolbar: Bool) {
        if depth > 12 || exactTopRight != nil { return }
        let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
        if role == "AXWebArea" { return }
        let nextToolbar = inToolbar || role == kAXToolbarRole || role == "AXToolbar"

        if role == kAXButtonRole || role == "AXButton" {
            let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
            let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
            let label = "\(t) \(d)"
            let hasGemini = label.localizedCaseInsensitiveContains("gemini")
            let isAskGemini = label.localizedCaseInsensitiveContains("ask gemini")

            if hasGemini {
                let pos = pointAttr(el, kAXPositionAttribute)
                let inTopRight: Bool = {
                    guard let pos, winSize.width > 0 && winSize.height > 0 else { return true }
                    let relX = pos.x - winOrigin.x
                    let relY = pos.y - winOrigin.y
                    return relX >= winSize.width * 0.45 && relY <= 180
                }()
                if nextToolbar && inTopRight && isAskGemini {
                    exactTopRight = el
                    return
                }
                if nextToolbar && inTopRight && fallbackToolbar == nil {
                    fallbackToolbar = el
                }
            }
        }

        if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
            for k in kids {
                walk(k, depth + 1, nextToolbar)
                if exactTopRight != nil { return }
            }
        }
    }

    walk(win, 0, false)
    return exactTopRight ?? fallbackToolbar
}

func focusedRole() -> String {
    guard let el = asAXElement(attr(axApp, kAXFocusedUIElementAttribute)) else { return "" }
    return (attr(el, kAXRoleAttribute) as? String) ?? ""
}

func isEditableFocusedElement() -> Bool {
    guard let el = asAXElement(attr(axApp, kAXFocusedUIElementAttribute)) else { return false }
    let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
    if role == "AXTextArea" || role == "AXTextField" {
        return true
    }
    if role == "AXGroup" || role == "AXWebArea" {
        return true
    }
    return false
}

// 3. 动态解析当前输入法中字符 'v' 对应的键码（非 QWERTY 布局也准确，失败回退 9）
func keyCodeForV() -> CGKeyCode {
    guard let inputSource = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
          let rawLayout = TISGetInputSourceProperty(inputSource, kTISPropertyUnicodeKeyLayoutData) else {
        return 9
    }
    let layoutData = unsafeBitCast(rawLayout, to: CFData.self)
    guard let bytePtr = CFDataGetBytePtr(layoutData) else { return 9 }
    let layoutPtr = UnsafeRawPointer(bytePtr).assumingMemoryBound(to: UCKeyboardLayout.self)

    for code in 0..<128 {
        var deadKeyState: UInt32 = 0
        var length: Int = 0
        var chars = [UniChar](repeating: 0, count: 4)
        let status = UCKeyTranslate(
            layoutPtr,
            UInt16(code),
            UInt16(kUCKeyActionDown),
            0,
            UInt32(LMGetKbdType()),
            OptionBits(kUCKeyTranslateNoDeadKeysBit),
            &deadKeyState,
            chars.count,
            &length,
            &chars
        )
        if status == noErr && length == 1 && (chars[0] == 118 || chars[0] == 86) {
            return CGKeyCode(code)
        }
    }
    return 9
}

func sendKey(_ keyCode: CGKeyCode, flags: CGEventFlags = []) {
    let src = CGEventSource(stateID: .hidSystemState)
    if let down = CGEvent(keyboardEventSource: src, virtualKey: keyCode, keyDown: true),
       let up = CGEvent(keyboardEventSource: src, virtualKey: keyCode, keyDown: false) {
        down.flags = flags
        up.flags = flags
        down.post(tap: .cghidEventTap)
        up.post(tap: .cghidEventTap)
    }
}

// 4. 完整备份剪贴板（保留图片/富文本/文件及 1Password ConcealedType 等隐私标记）
struct SavedPasteboardItem {
    let entries: [(NSPasteboard.PasteboardType, Data)]
}

let maxBackupBytes = 20 * 1024 * 1024
func backupPasteboard(_ pb: NSPasteboard) -> ([SavedPasteboardItem], Bool) {
    var saved: [SavedPasteboardItem] = []
    var totalBytes = 0
    var skippedTooLarge = false
    for item in pb.pasteboardItems ?? [] {
        var entries: [(NSPasteboard.PasteboardType, Data)] = []
        for t in item.types {
            if let data = item.data(forType: t) {
                if totalBytes + data.count > maxBackupBytes {
                    skippedTooLarge = true
                    continue
                }
                totalBytes += data.count
                entries.append((t, data))
            }
        }
        if !entries.isEmpty {
            saved.append(SavedPasteboardItem(entries: entries))
        }
    }
    return (saved, skippedTooLarge)
}

func restorePasteboard(_ pb: NSPasteboard, items: [SavedPasteboardItem]) {
    pb.clearContents()
    guard !items.isEmpty else { return }
    let restored: [NSPasteboardItem] = items.map { saved in
        let pbItem = NSPasteboardItem()
        for (t, data) in saved.entries {
            pbItem.setData(data, forType: t)
        }
        return pbItem
    }
    pb.writeObjects(restored)
}

guard let win = getFrontWindow() else {
    fputs("未找到打开的 Chrome 窗口\n", stderr)
    exit(1)
}

guard let btn = findGeminiButton(win) else {
    fputs("未找到 Chrome 右上角 Ask Gemini 按钮\n", stderr)
    exit(1)
}

// 点击 Ask Gemini 按钮并确认系统返回成功
let prevFocus = asAXElement(attr(axApp, kAXFocusedUIElementAttribute))
let pressResult = AXUIElementPerformAction(btn, kAXPressAction as CFString)
if pressResult != .success {
    fputs("触发 Ask Gemini 按钮失败（AXError: \(pressResult.rawValue)）\n", stderr)
    exit(1)
}

// 轮询等待 Ask Gemini 侧边栏输入框获得焦点（最多等 1.2 秒）
let deadline = CFAbsoluteTimeGetCurrent() + 1.2
var ready = false
usleep(220_000)
while CFAbsoluteTimeGetCurrent() < deadline {
    if !isFrontChrome() {
        fputs("等待 Ask Gemini 时 Chrome 失去焦点，已安全中止操作\n", stderr)
        exit(1)
    }
    let curFocus = asAXElement(attr(axApp, kAXFocusedUIElementAttribute))
    let focusChanged = (curFocus != nil) && (prevFocus == nil || !CFEqual(curFocus!, prevFocus!))
    if focusChanged && isEditableFocusedElement() {
        ready = true
        break
    }
    usleep(40_000)
}

// 严禁在超时未就绪时盲发粘贴或回车
guard ready, isFrontChrome() else {
    fputs("等待 Ask Gemini 输入框就绪超时（可能侧边栏刚被收起或未打开），已安全中止，未发送任何按键\n", stderr)
    exit(1)
}
usleep(100_000)

let pb = NSPasteboard.general
let (savedItems, skippedTooLarge) = backupPasteboard(pb)
var expectedChangeCount = pb.changeCount

// 写入临时提示词，附加 TransientType 尽量避免进入剪贴板历史工具
let transientType = NSPasteboard.PasteboardType("org.nspasteboard.TransientType")
let promptItem = NSPasteboardItem()
promptItem.setString(promptText, forType: .string)
promptItem.setData(Data(), forType: transientType)

pb.clearContents()
pb.writeObjects([promptItem])
expectedChangeCount = pb.changeCount

defer {
    // 仅当剪贴板未被用户外部修改时还原原内容
    if !skippedTooLarge && pb.changeCount == expectedChangeCount {
        restorePasteboard(pb, items: savedItems)
    }
}

usleep(30_000)

guard isFrontChrome() else {
    fputs("发送前 Chrome 失去焦点，已安全中止发送\n", stderr)
    exit(1)
}

let vKeyCode = keyCodeForV()
sendKey(vKeyCode, flags: .maskCommand)
usleep(120_000)

guard isFrontChrome() else {
    fputs("粘贴后 Chrome 失去焦点，已中止回车发送\n", stderr)
    exit(1)
}
sendKey(36) // Return
usleep(180_000)

print("已发送总结指令给 Ask Gemini")
SWIFT
)"

SRC_HASH="$(printf '%s' "$SWIFT_CODE" | shasum -a 256 | cut -c1-12)"
BIN_PATH="$CACHE_DIR/helper-$SRC_HASH"

if [ ! -x "$BIN_PATH" ]; then
  if ! command -v swiftc >/dev/null 2>&1; then
    echo "缺少 Swift 编译器（swiftc），请先在终端运行 xcode-select --install 完成命令行工具安装后再试。" >&2
    exit 1
  fi
  TMP_SRC="$(mktemp "$CACHE_DIR/src.XXXXXX")"
  TMP_SWIFT="${TMP_SRC}.swift"
  TMP_BIN="$(mktemp "$CACHE_DIR/bin.XXXXXX")"
  cleanup_tmp() {
    rm -f "$TMP_SRC" "$TMP_SWIFT" "$TMP_BIN" 2>/dev/null || true
  }
  trap cleanup_tmp EXIT
  printf '%s\n' "$SWIFT_CODE" > "$TMP_SWIFT"
  chmod 600 "$TMP_SWIFT"
  swiftc -O "$TMP_SWIFT" -o "$TMP_BIN"
  chmod 700 "$TMP_BIN"
  rm -f "$CACHE_DIR"/helper-* "$CACHE_DIR"/helper-v* "$CACHE_DIR"/*.swift 2>/dev/null || true
  mv -f "$TMP_BIN" "$BIN_PATH"
fi

exec "$BIN_PATH" "$PROMPT" "$CHROME_BUNDLE_ID"
