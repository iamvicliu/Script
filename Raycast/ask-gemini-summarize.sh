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

# 如需修改默认总结指令，直接改下面这一行即可（无需重新编译，立即生效）
PROMPT="请用简体中文总结当前页面：先用1-2句话给出核心结论，再用3-5条列出关键要点，最后补充值得注意的细节或行动建议。"

CACHE_DIR="$HOME/.cache/raycast-ask-gemini"
BIN_PATH="$CACHE_DIR/helper-v2"
SRC_PATH="$CACHE_DIR/helper-v2.swift"

if [ ! -x "$BIN_PATH" ]; then
  mkdir -p "$CACHE_DIR"
  cat <<'SWIFT' > "$SRC_PATH"
import Cocoa
import ApplicationServices

let args = CommandLine.arguments
guard args.count >= 2 else {
    fputs("缺少提示词参数\n", stderr)
    exit(1)
}
let promptText = args[1]

guard let chrome = NSRunningApplication.runningApplications(withBundleIdentifier: "com.google.Chrome").first else {
    fputs("Google Chrome 未运行\n", stderr)
    exit(1)
}

if !chrome.isActive {
    chrome.activate(options: .activateIgnoringOtherApps)
    usleep(80_000)
}

let axApp = AXUIElementCreateApplication(chrome.processIdentifier)

func attr(_ el: AXUIElement, _ key: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(el, key as CFString, &v) == .success ? v : nil
}

func getFrontWindow() -> AXUIElement? {
    if let w = attr(axApp, kAXFocusedWindowAttribute) {
        return (w as! AXUIElement)
    }
    if let wins = attr(axApp, kAXWindowsAttribute) as? [AXUIElement], let first = wins.first {
        return first
    }
    return nil
}

func findGeminiButton(_ el: AXUIElement, _ depth: Int) -> AXUIElement? {
    if depth > 10 { return nil }
    let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
    if role == "AXWebArea" { return nil }
    if role == "AXButton" {
        let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
        let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
        if t.localizedCaseInsensitiveContains("gemini") || d.localizedCaseInsensitiveContains("gemini") {
            return el
        }
    }
    if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
        for k in kids {
            if let hit = findGeminiButton(k, depth + 1) { return hit }
        }
    }
    return nil
}

func focusedRole() -> String {
    guard let el = attr(axApp, kAXFocusedUIElementAttribute) else { return "" }
    return (attr(el as! AXUIElement, kAXRoleAttribute) as? String) ?? ""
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

guard let win = getFrontWindow() else {
    fputs("未找到打开的 Chrome 窗口\n", stderr)
    exit(1)
}

guard let btn = findGeminiButton(win, 0) else {
    fputs("未找到右上角 Ask Gemini 按钮\n", stderr)
    exit(1)
}

// 备份原剪贴板纯文本
let pb = NSPasteboard.general
let prevText = pb.string(forType: .string)

// 点击 Ask Gemini 按钮
let prevFocus = attr(axApp, kAXFocusedUIElementAttribute)
AXUIElementPerformAction(btn, kAXPressAction as CFString)

// 轮询等待输入框获得焦点（最多等 1.2 秒，通常 250~450ms 即就绪）
let deadline = CFAbsoluteTimeGetCurrent() + 1.2
var ready = false
usleep(220_000)
while CFAbsoluteTimeGetCurrent() < deadline {
    let curFocus = attr(axApp, kAXFocusedUIElementAttribute)
    let r = focusedRole()
    let focusChanged = (curFocus != nil) && (prevFocus == nil || !CFEqual(curFocus!, prevFocus!))
    if focusChanged && (r == "AXTextArea" || r == "AXTextField" || r == "AXGroup" || r == "AXWebArea") {
        ready = true
        break
    }
    usleep(40_000)
}
if ready {
    usleep(100_000)
}

// 写入提示词、粘贴并回车
pb.clearContents()
pb.setString(promptText, forType: .string)
usleep(30_000)

sendKey(9, flags: .maskCommand) // Cmd + V
usleep(80_000)
sendKey(36) // Return
usleep(160_000)

// 还原原剪贴板内容
if let prev = prevText {
    pb.clearContents()
    pb.setString(prev, forType: .string)
}

print("已发送总结指令给 Ask Gemini")
SWIFT
  swiftc -O "$SRC_PATH" -o "$BIN_PATH"
fi

exec "$BIN_PATH" "$PROMPT"
