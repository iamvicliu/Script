# Raycast / Tinycast 脚本命令（macOS）

这里整理了自用的 macOS 快捷脚本命令，兼容 [Raycast](https://www.raycast.com/) 与开源启动器 [Tinycast](https://github.com/abue-ammar/tinycast)，绑定全局快捷键后即可一键触发。

## 脚本一览

| 脚本 | 用途 | 依赖工具 |
| --- | --- | --- |
| [AI 一键总结（Chrome / Gmail / Outlook）](smart-ai-summarize.sh) | 自动识别当前最前窗口：在 Chrome 普通网页点击右上角「Ask Gemini」总结网页；在 Gmail 网页展开内置「问问 Gemini」侧边栏总结并翻译邮件；在 Microsoft Outlook 展开右侧「Copilot」总结并翻译邮件 | Google Chrome / Gmail / Microsoft Outlook、Xcode 命令行工具、辅助功能权限 |
| [默认浏览器快速切换](switch-browser.sh) | 通过修改 `~/.finicky.js` 中的默认浏览器配置，在 macOS 下实现零系统确认弹窗秒切默认浏览器（支持 Chrome、Dia、Safari、Arc、Edge、Firefox 或查看当前状态） | [Finicky](https://github.com/johnste/finicky) |
| [批量打开分组网址](open-urls.sh) | 按分组一键通过当前系统默认浏览器批量打开一批常用网页；代码与私人网址配置分离，网址保存在本机 `~/.config/open-urls/groups.json` | 无额外依赖 |

---

## 一、AI 一键总结（Chrome / Gmail / Outlook）

### 使用前提（缺一不可）

1. **仅支持 macOS**，需安装 Raycast 或 Tinycast，以及 Google Chrome（开启右上角 Ask Gemini 或登录已开通 Gemini 的 Gmail）和/或 Microsoft Outlook（开启右侧 Copilot）。
2. **命令行编译环境**：首次运行会自动编译内置的原生界面辅助程序（按代码内容哈希缓存到 `~/.cache/`），电脑需已安装 Xcode 命令行工具：
   ```bash
   xcode-select --install
   ```
3. **辅助功能权限**：打开 **系统设置 → 隐私与安全性 → 辅助功能**，确保勾选你正在使用的启动器（**Raycast** 或 **Tinycast**）。

### 自定义提示词

- 打开 [`smart-ai-summarize.sh`](smart-ai-summarize.sh)，直接修改顶部的 `CHROME_PROMPT`、`GMAIL_PROMPT` 与 `OUTLOOK_PROMPT` 三行即可立即生效，**无需重新编译**。
- 如使用 Chrome Beta / Canary 等变体，可在运行前设置环境变量 `CHROME_BUNDLE_ID`。

### 安全与耗时说明

- **运行耗时**：需等待侧边栏弹出并聚焦输入框，单次执行通常约 `0.6–1.5 秒`。
- **防误发保护**：如果未在规定时间内定位到目标输入框，或中途你切换到了其他软件窗口，脚本会**立即中止且绝不发送粘贴和回车**，防止误把文本发到聊天框或终端里。
- **剪贴板完整保护**：发送前会完整备份当前剪贴板中的所有条目与格式（包括图片、富文本、文件以及 1Password 等软件添加的密码隐私隐藏标记），并在临时写入提示词时打上防历史记录标记；发送完成后自动恢复原本的剪贴板内容。
- **权限范围**：仅读取当前 Chrome / Outlook 窗口的界面元素位置并模拟粘贴回车，不联网、不读取账号密码或邮件/网页表单数据。

---

## 二、默认浏览器快速切换（Finicky）

### 使用前提

1. **仅支持 macOS**，需安装并启用 [Finicky](https://github.com/johnste/finicky) 作为系统默认浏览器。
2. 若 `~/.finicky.js` 尚不存在，脚本首次运行时会自动生成一份基础配置。

### 用法示例

- 传参切换：`switch-browser.sh chrome`、`switch-browser.sh dia`、`switch-browser.sh safari`、`switch-browser.sh arc`、`switch-browser.sh edge`、`switch-browser.sh firefox`
- 查看当前默认浏览器：`switch-browser.sh status`（不带参数默认执行状态查询）
- 在 Tinycast / Raycast 中可为常用浏览器分别绑定独立命令（如传入参数 `chrome`、`safari` 等），实现一句话或快捷键无弹窗切换。

---

## 三、批量打开分组网址（open-urls.sh）

### 配置与特点

- 配置文件默认位于 `~/.config/open-urls/groups.json`（首次运行自动生成示例模板，可用环境变量 `OPEN_URLS_CONFIG` 自定义路径）。
- 脚本本身不包含任何个人网址，可放心同步或公开分享；日常增删网址只改本地配置文件即可。

### 常用命令

- **批量打开整组**：`open-urls.sh <分组名>`（逐个调用系统默认浏览器打开该分组下的全部 `http/https` 网址）
- **查看所有分组**：`open-urls.sh list`（不带参数默认执行列表查询）
- **编辑配置文件**：`open-urls.sh edit`（用系统默认文本编辑器打开 `~/.config/open-urls/groups.json`）
- 适合在 **Tinycast / Raycast** 中按分组分别绑定快捷命令或全局快捷键，一键打开整组网页。

---

## 安装与设置快捷键

1. 把本仓库下载到本地固定目录后，在启动器中添加脚本：
   - **Raycast**：打开 **设置 → `Extensions` → `Script Commands`**，点击 **`Add Directories`** 选中本仓库的 `Raycast/` 文件夹。
   - **Tinycast**：在设置中通过自定义命令或导入 Raycast 脚本目录添加对应 `.sh` 文件。
2. 为对应命令绑定顺手的全局快捷键即可使用。

## 常见问题

- **提示“未授予辅助功能权限”**：去系统设置「辅助功能」里确认勾选的是当前正在运行的启动器（Raycast 或 Tinycast）；如果升级过软件，建议先取消勾选再重新勾选一次。
- **Chrome 提示未找到 Ask Gemini / 超时**：先确认当前 Chrome 窗口右上角有 Ask Gemini 按钮，且侧栏不是处于已经打开的状态（已打开时再按可能会把它关掉）。
- **Outlook 提示未找到底部输入框**：确认当前处于 Outlook 主窗口（已选中某封邮件）且账号已启用 Copilot 侧边栏。

## 开源协议

基于 [MIT 协议](../LICENSE) 开源，个人自用维护，与 Google / Microsoft / Raycast / Tinycast / Finicky 无官方关联。
