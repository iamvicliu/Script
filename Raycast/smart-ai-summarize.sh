#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title AI 一键总结（Chrome / Outlook）
# @raycast.mode silent

# Optional parameters:
# @raycast.icon ⚡
# @raycast.packageName AI 助手
# @raycast.description 自动识别当前窗口：在 Chrome 网页调用 Ask Gemini 总结网页，在 Gmail 网页调用内置 Gemini 总结并翻译邮件，在 Outlook 调用 Copilot 总结并翻译邮件

set -euo pipefail

# 如需修改默认提示词，直接改下面三行即可（无需重新编译，立即生效）
CHROME_PROMPT='请用简体中文总结当前页面：先用1-2句话给出核心结论，再用3-5条列出关键要点，最后补充值得注意的细节或行动建议。'
GMAIL_PROMPT='请先用简体中文总结当前这封邮件：先用1-2句话给出核心结论，再用3-5条列出关键要点与需要我处理的事项；如果原邮件是外文，请在下方附上完整简体中文翻译（保留原有分段与关键信息，不要遗漏）。'
OUTLOOK_PROMPT='请先用简体中文总结当前这封邮件：先用1-2句话给出核心结论，再用3-5条列出关键要点与需要我处理的事项；然后在下方附上这封邮件的完整简体中文翻译（保留原有分段与关键信息，不要遗漏）。'

CHROME_SWIFT_CODE="$(cat <<'CHROME_SWIFT'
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
let gmailPromptText = args.count >= 4 && !args[3].isEmpty ? args[3] : promptText

// 1. 校验辅助功能权限
if !AXIsProcessTrusted() {
    fputs("请在「系统设置 → 隐私与安全性 → 辅助功能」勾选 Raycast 或 Tinycast\n", stderr)
    exit(1)
}

// 2. 查找正在运行的 Chrome 实例
guard let chrome = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first else {
    fputs("请先打开 Google Chrome\n", stderr)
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
    var fallbackTopRight: AXUIElement?

    func walk(_ el: AXUIElement, _ depth: Int) {
        if depth > 12 || exactTopRight != nil { return }
        let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
        if role == "AXWebArea" { return }

        if role == kAXButtonRole || role == "AXButton" {
            let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
            let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
            let label = "\(t) \(d)"
            let hasGemini = label.localizedCaseInsensitiveContains("gemini")
            let isAskGemini = label.localizedCaseInsensitiveContains("ask gemini") ||
                              label.localizedCaseInsensitiveContains("open gemini") ||
                              label.localizedCaseInsensitiveContains("向 gemini 提问")

            if hasGemini {
                let pos = pointAttr(el, kAXPositionAttribute)
                let inTopRight: Bool = {
                    guard let pos, winSize.width > 0 && winSize.height > 0 else { return false }
                    let relX = pos.x - winOrigin.x
                    let relY = pos.y - winOrigin.y
                    return relX >= winSize.width * 0.45 && relY <= 180
                }()
                if inTopRight && isAskGemini {
                    exactTopRight = el
                    return
                }
                if inTopRight && fallbackTopRight == nil {
                    fallbackTopRight = el
                }
            }
        }

        if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
            for k in kids {
                walk(k, depth + 1)
                if exactTopRight != nil { return }
            }
        }
    }

    walk(win, 0)
    return exactTopRight ?? fallbackTopRight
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

// 3. 动态解析当前输入法中指定字符对应的键码（非 QWERTY 布局也准确）
func keyCodeForChar(_ targetLower: UniChar, fallback: CGKeyCode) -> CGKeyCode {
    guard let inputSource = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
          let rawLayout = TISGetInputSourceProperty(inputSource, kTISPropertyUnicodeKeyLayoutData) else {
        return fallback
    }
    let layoutData = unsafeBitCast(rawLayout, to: CFData.self)
    guard let bytePtr = CFDataGetBytePtr(layoutData) else { return fallback }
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
        if status == noErr && length == 1 && chars[0] == targetLower {
            return CGKeyCode(code)
        }
    }
    return fallback
}

func clickPoint(_ pt: CGPoint) {
    let origLoc = CGEvent(source: nil)?.location
    let src = CGEventSource(stateID: .hidSystemState)
    if let move = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: pt, mouseButton: .left),
       let down = CGEvent(mouseEventSource: src, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left),
       let up = CGEvent(mouseEventSource: src, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left) {
        down.setIntegerValueField(.mouseEventClickState, value: 1)
        up.setIntegerValueField(.mouseEventClickState, value: 1)
        move.post(tap: .cghidEventTap)
        usleep(40_000)
        down.post(tap: .cghidEventTap)
        usleep(40_000)
        up.post(tap: .cghidEventTap)
        if let orig = origLoc {
            usleep(30_000)
            if let restoreMove = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: orig, mouseButton: .left) {
                restoreMove.post(tap: .cghidEventTap)
            }
        }
    }
}

func findGmailWebArea(_ win: AXUIElement) -> AXUIElement? {
    var result: AXUIElement?
    func walk(_ el: AXUIElement, _ depth: Int) {
        if depth > 15 || result != nil { return }
        let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
        if role == "AXWebArea" {
            let rawUrl = attr(el, "AXURL")
            let urlStr: String = {
                if let u = rawUrl as? URL { return u.absoluteString }
                if let s = rawUrl as? String { return s }
                return ""
            }()
            if urlStr.localizedCaseInsensitiveContains("mail.google.com") {
                result = el
                return
            }
            return
        }
        if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
            for k in kids {
                walk(k, depth + 1)
                if result != nil { return }
            }
        }
    }
    walk(win, 0)
    return result
}

func findGmailGeminiInput(_ webArea: AXUIElement, winOrigin: CGPoint, winSize: CGSize) -> AXUIElement? {
    var found: AXUIElement?
    func walk(_ el: AXUIElement, _ depth: Int) {
        if depth > 30 || found != nil { return }
        let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
        if role == "AXTable" || role == "AXOutline" { return }
        if role == "AXTextArea" {
            let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
            let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
            let ph = (attr(el, "AXPlaceholderValue") as? String) ?? ""
            if "\(t) \(d) \(ph)".localizedCaseInsensitiveContains("gemini") {
                if let pos = pointAttr(el, kAXPositionAttribute),
                   let sz = sizeAttr(el, kAXSizeAttribute),
                   winSize.width > 0 {
                    let rx = pos.x - winOrigin.x
                    let ry = pos.y - winOrigin.y
                    if rx >= winSize.width * 0.45 && ry >= 150 && sz.width >= 50 && sz.height >= 15 {
                        found = el
                        return
                    }
                }
            }
        }
        if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
            for k in kids {
                walk(k, depth + 1)
                if found != nil { return }
            }
        }
    }
    walk(webArea, 0)
    return found
}

func findGmailGeminiButton(_ webArea: AXUIElement, winOrigin: CGPoint, winSize: CGSize) -> AXUIElement? {
    var found: AXUIElement?
    func walk(_ el: AXUIElement, _ depth: Int) {
        if depth > 28 || found != nil { return }
        let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
        if role == "AXTable" || role == "AXOutline" { return }
        if role == "AXButton" {
            let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
            let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
            if "\(t) \(d)".localizedCaseInsensitiveContains("gemini") {
                if let pos = pointAttr(el, kAXPositionAttribute),
                   winSize.width > 0 {
                    let rx = pos.x - winOrigin.x
                    let ry = pos.y - winOrigin.y
                    if rx >= winSize.width * 0.45 && ry >= 55 && ry <= 260 {
                        found = el
                        return
                    }
                }
            }
        }
        if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
            for k in kids {
                walk(k, depth + 1)
                if found != nil { return }
            }
        }
    }
    walk(webArea, 0)
    return found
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

// 若当前激活标签页为 Gmail，优先使用 Gmail 网页内置「问问 Gemini」侧边栏
if let gmailWeb = findGmailWebArea(win) {
    let winOrigin = pointAttr(win, kAXPositionAttribute) ?? .zero
    let winSize = sizeAttr(win, kAXSizeAttribute) ?? .zero

    var inputEl = findGmailGeminiInput(gmailWeb, winOrigin: winOrigin, winSize: winSize)
    if inputEl == nil {
        // 等待刚从启动器切回 Chrome 后窗口激活稳定
        let activeDeadline = CFAbsoluteTimeGetCurrent() + 0.3
        while !isFrontChrome() && CFAbsoluteTimeGetCurrent() < activeDeadline {
            usleep(30_000)
        }
        guard isFrontChrome() else {
            fputs("Chrome 未处于前台，安全取消发送\n", stderr)
            exit(1)
        }

        guard let gmailBtn = findGmailGeminiButton(gmailWeb, winOrigin: winOrigin, winSize: winSize),
              let bPos = pointAttr(gmailBtn, kAXPositionAttribute),
              let bSize = sizeAttr(gmailBtn, kAXSizeAttribute) else {
            fputs("未找到 Gmail 右上角「问问 Gemini」按钮\n", stderr)
            exit(1)
        }

        let btnCenter = CGPoint(x: bPos.x + bSize.width / 2, y: bPos.y + bSize.height / 2)
        clickPoint(btnCenter)

        let gmailStart = CFAbsoluteTimeGetCurrent()
        let gmailDeadline = gmailStart + 3.5
        var retriedClick = false
        while CFAbsoluteTimeGetCurrent() < gmailDeadline {
            if !isFrontChrome() {
                fputs("已切离 Chrome，安全取消发送\n", stderr)
                exit(1)
            }
            usleep(100_000)
            if let found = findGmailGeminiInput(gmailWeb, winOrigin: winOrigin, winSize: winSize) {
                inputEl = found
                break
            }
            // 若首击仅用于激活网页视图，1.0 秒后自动补点一次按钮中心
            if !retriedClick && (CFAbsoluteTimeGetCurrent() - gmailStart) >= 1.0 {
                retriedClick = true
                clickPoint(btnCenter)
            }
        }
    }

    guard let targetInput = inputEl, isFrontChrome() else {
        fputs("未找到 Gmail Gemini 输入框，请确认侧边栏可用后重试\n", stderr)
        exit(1)
    }

    AXUIElementSetAttributeValue(targetInput, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    if let iPos = pointAttr(targetInput, kAXPositionAttribute),
       let iSize = sizeAttr(targetInput, kAXSizeAttribute) {
        clickPoint(CGPoint(x: iPos.x + min(60, iSize.width / 2), y: iPos.y + iSize.height / 2))
    }
    usleep(120_000)

    guard isFrontChrome() else {
        fputs("发送前 Chrome 失去焦点，已安全中止发送\n", stderr)
        exit(1)
    }

    let pb = NSPasteboard.general
    let (savedItems, skippedTooLarge) = backupPasteboard(pb)
    let transientType = NSPasteboard.PasteboardType("org.nspasteboard.TransientType")
    let promptItem = NSPasteboardItem()
    promptItem.setString(gmailPromptText, forType: .string)
    promptItem.setData(Data(), forType: transientType)

    pb.clearContents()
    pb.writeObjects([promptItem])
    let expectedChangeCount = pb.changeCount

    defer {
        if !skippedTooLarge && pb.changeCount == expectedChangeCount {
            restorePasteboard(pb, items: savedItems)
        }
    }

    usleep(30_000)
    guard isFrontChrome() else {
        fputs("发送前 Chrome 失去焦点，已安全中止发送\n", stderr)
        exit(1)
    }

    sendKey(keyCodeForChar(97, fallback: 0), flags: .maskCommand) // Cmd + A
    usleep(50_000)
    sendKey(keyCodeForChar(118, fallback: 9), flags: .maskCommand) // Cmd + V
    usleep(120_000)

    guard isFrontChrome() else {
        fputs("粘贴后 Chrome 失去焦点，已中止回车发送\n", stderr)
        exit(1)
    }
    sendKey(36) // Return
    usleep(220_000)

    print("已发送邮件总结与翻译指令给 Gmail Gemini")
    exit(0)
}

guard let btn = findGeminiButton(win) else {
    fputs("未找到 Chrome 右上角 Ask Gemini 按钮\n", stderr)
    exit(1)
}

// 点击 Ask Gemini 按钮并确认系统返回成功
let prevFocus = asAXElement(attr(axApp, kAXFocusedUIElementAttribute))
let pressResult = AXUIElementPerformAction(btn, kAXPressAction as CFString)
if pressResult != .success {
    fputs("无法点击 Ask Gemini 按钮，请切回 Chrome 后重试\n", stderr)
    exit(1)
}

// 轮询等待 Ask Gemini 侧边栏输入框获得焦点（最多等 1.2 秒）
let deadline = CFAbsoluteTimeGetCurrent() + 1.2
var ready = false
usleep(220_000)
while CFAbsoluteTimeGetCurrent() < deadline {
    if !isFrontChrome() {
        fputs("已切离 Chrome，安全取消发送\n", stderr)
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
    fputs("Ask Gemini 未就绪（可能刚收起侧栏），已取消发送\n", stderr)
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

let vKeyCode = keyCodeForChar(118, fallback: 9)
sendKey(vKeyCode, flags: .maskCommand)
usleep(120_000)

guard isFrontChrome() else {
    fputs("粘贴后 Chrome 失去焦点，已中止回车发送\n", stderr)
    exit(1)
}
sendKey(36) // Return
usleep(180_000)

print("已发送总结指令给 Ask Gemini")
CHROME_SWIFT
)"

OUTLOOK_SWIFT_CODE="$(cat <<'OUTLOOK_SWIFT'
import Cocoa
import ApplicationServices
import Carbon

let args = CommandLine.arguments
guard args.count >= 2 else {
    fputs("缺少提示词参数\n", stderr)
    exit(1)
}
let promptText = args[1]
let bundleId = args.count >= 3 && !args[2].isEmpty ? args[2] : "com.microsoft.Outlook"

// 1. 校验辅助功能权限
if !AXIsProcessTrusted() {
    fputs("请在「系统设置 → 隐私与安全性 → 辅助功能」勾选 Raycast 或 Tinycast\n", stderr)
    exit(1)
}

// 2. 查找正在运行的 Microsoft Outlook
guard let outlook = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first else {
    fputs("请先打开 Microsoft Outlook\n", stderr)
    exit(1)
}

if !outlook.isActive {
    outlook.activate()
    usleep(100_000)
}

let outlookPid = outlook.processIdentifier
let axApp = AXUIElementCreateApplication(outlookPid)

func isFrontOutlook() -> Bool {
    guard let front = NSWorkspace.shared.frontmostApplication else { return false }
    return front.processIdentifier == outlookPid
}

func asAXElement(_ obj: AnyObject?) -> AXUIElement? {
    guard let raw = obj, CFGetTypeID(raw) == AXUIElementGetTypeID() else { return nil }
    return (raw as! AXUIElement)
}

func attr(_ el: AXUIElement, _ key: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(el, key as CFString, &v) == .success ? v : nil
}

func pointAttr(_ el: AXUIElement, _ key: String) -> CGPoint? {
    guard let raw = attr(el, key), CFGetTypeID(raw) == AXValueGetTypeID() else { return nil }
    var pt = CGPoint.zero
    return AXValueGetValue(raw as! AXValue, .cgPoint, &pt) ? pt : nil
}

func sizeAttr(_ el: AXUIElement, _ key: String) -> CGSize? {
    guard let raw = attr(el, key), CFGetTypeID(raw) == AXValueGetTypeID() else { return nil }
    var sz = CGSize.zero
    return AXValueGetValue(raw as! AXValue, .cgSize, &sz) ? sz : nil
}

func centerOf(_ el: AXUIElement) -> CGPoint? {
    guard let p = pointAttr(el, kAXPositionAttribute),
          let s = sizeAttr(el, kAXSizeAttribute),
          s.width > 1 && s.height > 1 else { return nil }
    return CGPoint(x: p.x + s.width / 2.0, y: p.y + s.height / 2.0)
}

struct SidebarNodes {
    var topRightButton: AXUIElement?
    var bottomInput: AXUIElement?
    var bottomSend: AXUIElement?
}

func findSidebarNodes(needSend: Bool = false) -> SidebarNodes {
    var nodes = SidebarNodes()
    let wins = (attr(axApp, kAXWindowsAttribute) as? [AXUIElement]) ?? []

    for win in wins {
        let winOrigin = pointAttr(win, kAXPositionAttribute) ?? .zero
        let winSize = sizeAttr(win, kAXSizeAttribute) ?? .zero
        guard winSize.width > 100 && winSize.height > 100 else { continue }
        let rightEdgeThreshold = winOrigin.x + winSize.width * 0.5

        func done() -> Bool {
            if needSend {
                return nodes.bottomSend != nil
            }
            return nodes.bottomInput != nil
        }

        func walk(_ el: AXUIElement, _ depth: Int) {
            if depth > 8 || done() { return }

            let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
            // 跳过网页正文和左侧邮件列表等大容器
            if role == "AXWebArea" || role == "AXTable" || role == "AXOutline" ||
               role == "AXList" || role == "AXRow" || role == "AXScrollBar" || role == "AXMenuBar" {
                return
            }

            // 剪枝完全位于窗口左半屏的子树（不剪右侧 AXScrollArea，兼容全新欢迎页与聊天页）
            if depth >= 2,
               let p = pointAttr(el, kAXPositionAttribute),
               let s = sizeAttr(el, kAXSizeAttribute),
               s.width > 0 && (p.x + s.width) < rightEdgeThreshold {
                return
            }

            if role == "AXButton" {
                if let pos = pointAttr(el, kAXPositionAttribute) {
                    let relX = pos.x - winOrigin.x
                    let relY = pos.y - winOrigin.y
                    if relX >= winSize.width * 0.5 {
                        let id = (attr(el, kAXIdentifierAttribute) as? String) ?? ""
                        if id == "CopilotAutoIDSendButton" && relY >= 200 {
                            nodes.bottomSend = el
                        } else if !needSend && nodes.topRightButton == nil && relY <= 220 {
                            let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
                            let d = (attr(el, kAXDescriptionAttribute) as? String) ?? ""
                            let h = (attr(el, kAXHelpAttribute) as? String) ?? ""
                            if "\(t) \(d) \(h)".localizedCaseInsensitiveContains("copilot") {
                                nodes.topRightButton = el
                            }
                        }
                    }
                }
            } else if !needSend && (role == "AXTextArea" || role == "AXTextField") {
                if let pos = pointAttr(el, kAXPositionAttribute) {
                    let relX = pos.x - winOrigin.x
                    let relY = pos.y - winOrigin.y
                    // 锁定侧边栏内的输入框（兼容全新对话居中与已聊天沉底两种位置，避开顶部悬停框）
                    if relX >= winSize.width * 0.5 && relY >= 200 {
                        let id = (attr(el, kAXIdentifierAttribute) as? String) ?? ""
                        let t = (attr(el, kAXTitleAttribute) as? String) ?? ""
                        let h = (attr(el, kAXHelpAttribute) as? String) ?? ""
                        if id == "input_text_view" || "\(t) \(h)".localizedCaseInsensitiveContains("message copilot") {
                            nodes.bottomInput = el
                        }
                    }
                }
            }

            if done() { return }
            if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] {
                for k in kids {
                    walk(k, depth + 1)
                    if done() { return }
                }
            }
        }

        walk(win, 0)
        if done() { break }
    }
    return nodes
}

func clickAndRestoreMouse(at pt: CGPoint) {
    let orig = CGEvent(source: nil)?.location
    CGWarpMouseCursorPosition(pt)
    if let move = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: pt, mouseButton: .left),
       let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left),
       let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left) {
        move.post(tap: .cghidEventTap)
        usleep(20_000)
        down.post(tap: .cghidEventTap)
        usleep(20_000)
        up.post(tap: .cghidEventTap)
        usleep(20_000)
    }
    if let orig = orig {
        CGWarpMouseCursorPosition(orig)
    }
}

func keyCodeForChar(_ targetLower: UniChar, fallback: CGKeyCode) -> CGKeyCode {
    guard let inputSource = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
          let rawLayout = TISGetInputSourceProperty(inputSource, kTISPropertyUnicodeKeyLayoutData) else {
        return fallback
    }
    let layoutData = unsafeBitCast(rawLayout, to: CFData.self)
    guard let bytePtr = CFDataGetBytePtr(layoutData) else { return fallback }
    let layoutPtr = UnsafeRawPointer(bytePtr).assumingMemoryBound(to: UCKeyboardLayout.self)
    let targetUpper = targetLower - 32

    for code in 0..<128 {
        var deadKeyState: UInt32 = 0
        var length: Int = 0
        var chars = [UniChar](repeating: 0, count: 4)
        let status = UCKeyTranslate(
            layoutPtr, UInt16(code), UInt16(kUCKeyActionDown), 0,
            UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysBit),
            &deadKeyState, chars.count, &length, &chars
        )
        if status == noErr && length == 1 && (chars[0] == targetLower || chars[0] == targetUpper) {
            return CGKeyCode(code)
        }
    }
    return fallback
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

// 完整备份与还原剪贴板（含图片、富文本与 1Password 隐私标记）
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

var nodes = findSidebarNodes()

// 3. 如果底部输入框尚未出现，则点击右上角 Copilot 按钮展开侧边栏
if nodes.bottomInput == nil {
    guard let copilotBtn = nodes.topRightButton else {
        fputs("未找到 Outlook 右上角 Copilot 按钮\n", stderr)
        exit(1)
    }
    let pressErr = AXUIElementPerformAction(copilotBtn, kAXPressAction as CFString)
    if pressErr != .success {
        if let c = centerOf(copilotBtn) {
            clickAndRestoreMouse(at: c)
        } else {
            fputs("无法点击 Copilot 按钮，请切回 Outlook 后重试\n", stderr)
            exit(1)
        }
    }

    let deadline = CFAbsoluteTimeGetCurrent() + 3.0
    usleep(120_000)
    while CFAbsoluteTimeGetCurrent() < deadline {
        if !isFrontOutlook() {
            fputs("已切离 Outlook，安全取消发送\n", stderr)
            exit(1)
        }
        nodes = findSidebarNodes()
        if nodes.bottomInput != nil {
            break
        }
        usleep(40_000)
    }
}

guard let bottomInput = nodes.bottomInput, isFrontOutlook() else {
    fputs("未找到 Copilot 底部输入框，请确认侧边栏可用后重试\n", stderr)
    exit(1)
}

// 4. 聚焦底部输入框（先尝试无鼠标 AX 聚焦，未命中再轻点输入框并还原鼠标）
AXUIElementSetAttributeValue(bottomInput, kAXFocusedAttribute as CFString, kCFBooleanTrue)
usleep(40_000)
let focusedNow = asAXElement(attr(axApp, kAXFocusedUIElementAttribute))
if focusedNow == nil || !CFEqual(focusedNow!, bottomInput) {
    if let c = centerOf(bottomInput) {
        clickAndRestoreMouse(at: c)
        usleep(40_000)
    }
}

guard isFrontOutlook() else {
    fputs("已切离 Outlook，安全取消发送\n", stderr)
    exit(1)
}

// 5. 备份剪贴板并写入临时提示词
let pb = NSPasteboard.general
let (savedItems, skippedTooLarge) = backupPasteboard(pb)
let transientType = NSPasteboard.PasteboardType("org.nspasteboard.TransientType")
let promptItem = NSPasteboardItem()
promptItem.setString(promptText, forType: .string)
promptItem.setData(Data(), forType: transientType)

pb.clearContents()
pb.writeObjects([promptItem])
let expectedChangeCount = pb.changeCount

defer {
    if !skippedTooLarge && pb.changeCount == expectedChangeCount {
        restorePasteboard(pb, items: savedItems)
    }
}

usleep(20_000)

// 6. 全选覆盖粘贴（避免残留误触符号）
sendKey(keyCodeForChar(97, fallback: 0), flags: .maskCommand) // Cmd + A
usleep(25_000)
sendKey(keyCodeForChar(118, fallback: 9), flags: .maskCommand) // Cmd + V
usleep(90_000)

guard isFrontOutlook() else {
    fputs("粘贴后已切离 Outlook，安全取消发送\n", stderr)
    exit(1)
}

// 7. 优先直接点击已缓存的底部发送按钮，否则定向快查发送按钮或回退回车
var sendBtn = nodes.bottomSend
if sendBtn == nil {
    sendBtn = findSidebarNodes(needSend: true).bottomSend
}
var sent = false
if let btn = sendBtn {
    let enabled = (attr(btn, kAXEnabledAttribute) as? Bool) ?? true
    if enabled && AXUIElementPerformAction(btn, kAXPressAction as CFString) == .success {
        sent = true
    }
}
if !sent {
    sendKey(36) // Return
}
usleep(100_000)

print("已发送邮件总结与翻译指令给 Copilot")
OUTLOOK_SWIFT
)"

run_swift_helper() {
  local cache_dir="$1"
  local swift_code="$2"
  local prompt_text="$3"
  local bundle_id="$4"
  local extra_arg="${5:-}"

  mkdir -p "$cache_dir"
  chmod 700 "$cache_dir"

  local src_hash
  src_hash="$(printf '%s' "$swift_code" | shasum -a 256 | cut -c1-12)"
  local bin_path="$cache_dir/helper-$src_hash"

  if [ ! -x "$bin_path" ]; then
    if ! command -v swiftc >/dev/null 2>&1; then
      echo "缺少系统编译组件，请在终端运行 xcode-select --install 后重试" >&2
      exit 1
    fi
    local tmp_src tmp_swift tmp_bin
    tmp_src="$(mktemp "$cache_dir/src.XXXXXX")"
    tmp_swift="${tmp_src}.swift"
    tmp_bin="$(mktemp "$cache_dir/bin.XXXXXX")"
    cleanup_tmp() {
      rm -f "$tmp_src" "$tmp_swift" "$tmp_bin" 2>/dev/null || true
    }
    trap cleanup_tmp EXIT
    printf '%s\n' "$swift_code" > "$tmp_swift"
    chmod 600 "$tmp_swift"
    swiftc -O "$tmp_swift" -o "$tmp_bin"
    chmod 700 "$tmp_bin"
    rm -f "$cache_dir"/helper-* "$cache_dir"/helper-v* "$cache_dir"/*.swift 2>/dev/null || true
    mv -f "$tmp_bin" "$bin_path"
    cleanup_tmp
    trap - EXIT
  fi

  exec "$bin_path" "$prompt_text" "$bundle_id" "$extra_arg"
}

get_front_bundle_id() {
  lsappinfo info -only bundleid "$(lsappinfo front)" 2>/dev/null \
    | sed -n 's/.*"bundleID"="\([^"]*\)".*/\1/p; s/.*bundleID="\([^"]*\)".*/\1/p' \
    | head -n 1
}

FRONT_APP="$(get_front_bundle_id)"

# 若触发瞬间启动器（Raycast / Tinycast）尚未完全收起，短暂等待后重读前台应用
for _ in 1 2; do
  case "$FRONT_APP" in
    ""|com.raycast.macos|com.abueammar.tinycast|com.abueammar.tinycast.*)
      sleep 0.08
      FRONT_APP="$(get_front_bundle_id)"
      ;;
    *)
      break
      ;;
  esac
done

case "$FRONT_APP" in
  com.google.Chrome|com.google.Chrome.beta|com.google.Chrome.canary|com.google.Chrome.dev)
    run_swift_helper "${HOME}/.cache/raycast-ask-gemini" "$CHROME_SWIFT_CODE" "$CHROME_PROMPT" "$FRONT_APP" "$GMAIL_PROMPT"
    ;;
  com.microsoft.Outlook)
    run_swift_helper "${HOME}/.cache/raycast-outlook-copilot" "$OUTLOOK_SWIFT_CODE" "$OUTLOOK_PROMPT" "$FRONT_APP"
    ;;
  *)
    echo "请在 Chrome 或 Outlook 窗口中使用" >&2
    exit 1
    ;;
esac
