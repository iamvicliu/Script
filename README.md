# 个人常用工具脚本

这里整理了平时自用的 Chrome/Edge 浏览器扩展、Mac 端 Raycast 与 Tinycast 脚本、Loon 插件、Linux 服务器运维脚本以及 Tampermonkey 油猴脚本，均基于 MIT 协议开源，与文中提及的网站、公司或游戏没有官方关联。

**快速导航**：[Chrome/Edge 浏览器扩展](#chromeedge-浏览器扩展) · [Mac 端 Raycast 与 Tinycast 脚本](#mac-端-raycast-与-tinycast-脚本) · [Loon 插件](#loon-插件) · [Linux 服务器运维](#linux-服务器运维) · [Tampermonkey 油猴脚本](#tampermonkey-油猴脚本)

## 使用前提醒与风险分级

- **先看说明再装**：每款工具均附有对应说明，涉及订单、支付、系统配置或个人隐私前，请先确认作用范围与开关设置。
- **风险与联网分级**：
  - 🟢 **低风险（纯本地运行）**：只在当前网页调整显示或排版，不联网、不读登录凭证、不改动电脑或账号状态。
  - 🟡 **中风险（会联网查公开数据或访问本地敏感信息）**：如查询论坛公开资料、拉取用户手工勾选的公开词库、读取当前网站登录 Cookie，或跨电脑同步扩展分组设置。
  - 🔴 **高风险（涉及订单下单、系统剪贴板或服务器根权限配置）**：如 7881 填单（默认关闭自动下单与自动支付，需按需在菜单开启）、Raycast / Tinycast 读取界面与剪贴板、Linux 服务器全系统初始化，用前务必核对当前设置与影响范围。
- **隐私承诺**：所有工具均不向任何第三方统计服务器上传你的账号密码、浏览记录或 Cookie；部分带「按需联网」的工具只会在你主动点击对应按钮时，向对应网站或开源词库拉取公开数据。

<details>
<summary>📖 新手安装指南 1：如何安装 Chrome/Edge 本地扩展（无需商店）</summary>

1. **整包下载仓库**：GitHub 无法单独下载子文件夹，请点击本页右上角绿色按钮 **`Code` → `Download ZIP`**，下载后完整解压到一个**不会被误删的固定文件夹**。
2. **载入浏览器**：在地址栏打开 `chrome://extensions/`（Edge 为 `edge://extensions/`）→ 打开右上角 **开发者模式** → 点击 **加载已解压的扩展程序** → 选中下面目录中对应的文件夹即可。
3. **重要提醒**：**不要删除或移动解压后的文件夹**（否则扩展会立即失效）；这类本地加载扩展不会自动更新，后续如需新版请重新下载覆盖后在扩展页点刷新按钮。

</details>

<details>
<summary>📖 新手安装指南 2：如何安装网页脚本（Tampermonkey / 油猴）</summary>

1. **安装脚本管理器**：在 Chrome、Edge 等浏览器安装 **Tampermonkey（油猴）** 扩展。
2. **开启关键权限（新版 Chrome / Edge 必看）**：
   - 打开浏览器扩展管理页 `chrome://extensions/`（Edge 为 `edge://extensions/`）；
   - 开启右上角 **开发者模式**，并点开 Tampermonkey 的 **详情**，确认勾选 **允许运行用户脚本（Allow User Scripts）**（否则所有脚本不会生效）。
3. **点击下方表格里的「安装」按钮**：油猴会自动弹出安装确认页，点击「安装」即可使用。

</details>

表中的「最后更新」按对应文件在仓库中的最新修改日期统计，截至 `2026-12-12`。

---

## Chrome/Edge 浏览器扩展

无需上架商店、**没有后台常驻进程**，可按页首「新手安装指南 1」解压仓库后在 `chrome://extensions/`（Edge 为 `edge://extensions/`）加载即装即用。

| 扩展 | 风险 | 用途 | 最后更新 | 说明与目录 |
| --- | :---: | --- | :---: | --- |
| 扩展管理器（筛选与分组） | 🟡 | 一键按开启中/已关闭/本地开发筛选与搜索扩展，支持置顶收藏与场景切换；**无任何第三方服务器联网**，场景分组仅随浏览器自身登录同步，支持导出/导入备份与批量确认 | 2026-11-29 | [说明](Chrome-extensions/extension-manager-mv3/README.md) · [打开目录](Chrome-extensions/extension-manager-mv3/) |
| Cookie 管理器（极简离线版） | 🟡 | **纯本地完全不联网**：查看、搜索、编辑、新增、清空与备份恢复当前网站 Cookie（支持受保护的登录凭证）；默认遮蔽收起态预览防旁人偷窥，禁止跨站导入，批量导出带确认 | 2026-11-29 | [说明](Chrome-extensions/cookie-manager-mv3/README.md) · [打开目录](Chrome-extensions/cookie-manager-mv3/) |

---

## Mac 端 Raycast 与 Tinycast 脚本

适用于 macOS 版 **Raycast**（在 Raycast 设置 → `Extensions` → `Script Commands` 中添加本仓库的 `Raycast/` 目录）或开源启动器 **Tinycast**。

| 脚本 | 风险 | 用途 | 最后更新 | 说明与脚本 |
| --- | :---: | --- | :---: | --- |
| AI 一键总结（Chrome / Gmail / Outlook） | 🔴 | 自动识别当前最前窗口：在 Chrome 普通网页调用「Ask Gemini」总结网页，在 Gmail 网页调用内置「问问 Gemini」侧边栏总结并翻译邮件，在 Outlook 展开右侧「Copilot」总结并完整翻译邮件；结束后完整还原原剪贴板（含图片、文件与密码隐私标记），需辅助功能权限与 Xcode 命令行工具 | 2026-12-11 | [说明](Raycast/README.md) · [查看脚本](Raycast/smart-ai-summarize.sh) |
| 默认浏览器快速切换（Finicky） | 🟢 | 通过原地修改 `~/.finicky.js` 中的 `defaultBrowser`，在 macOS 下零系统确认弹窗秒切 Chrome、Dia、Safari、Arc、Edge、Firefox，并支持查看当前状态 | 2026-12-07 | [说明](Raycast/README.md) · [查看脚本](Raycast/switch-browser.sh) |
| 批量打开分组网址 | 🟢 | 按分组一键通过系统默认浏览器打开一批常用网页；脚本与个人网址分离（网址存本机 `~/.config/open-urls/groups.json`），支持 `list` 查看分组与 `edit` 快速编辑 | 2026-12-11 | [说明](Raycast/README.md) · [查看脚本](Raycast/open-urls.sh) |

---

## Loon 插件

纯声明式原生 `.lpx` 插件，无外部脚本依赖。在 Loon 中点击「插件 → `+`」粘贴对应 Raw 链接即可安装。

| 插件 | 风险 | 用途 | 最后更新 | 说明与安装 |
| --- | :---: | --- | :---: | --- |
| 银行金融 防 VPN 检测 | 🟢 | 覆盖 138 个国内银行、支付清算、数字人民币与主流证券根域名，通过 `skip-proxy`、`real-ip`、`DIRECT` 与免 MitM 四层协同减少代理检测报警（改编自 [your98k/Rule-Hub](https://github.com/your98k/Rule-Hub)；建行 App 需配合 iOS 快捷指令自动化） | 2026-12-12 | [说明](Loon/README.md) · [Raw 链接](https://raw.githubusercontent.com/iamvicliu/Script/main/Loon/BankVPNGuard.lpx) |

---

## Linux 服务器运维

仅面向全新的 **Debian / Ubuntu** 服务器。执行前请务必先看清脚本将要改动的内容与回退步骤。

| 文件 | 风险 | 用途 | 最后更新 | 说明与脚本 |
| --- | :---: | --- | :---: | --- |
| VPS 初始化脚本 | 🔴 | 交互式引导完成 Debian / Ubuntu 系统更新、常用运维工具与 Python3 安装、开启 TCP BBR 加速、通过官方校验源安装 Docker（支持跳过）、规范设置上海时区与命令行历史时间；全部配置采用独立文件与幂等写法并附一键回退命令 | 2026-11-29 | [说明](Linux/README.md) · [查看脚本](Linux/VPS_Setup.sh) |

---

## Tampermonkey 油猴脚本

安装前请先装好 **Tampermonkey（油猴）** 并按页首「新手安装指南 2」开启权限。如同时列出 macOS 与 Windows 快捷键，请按自己电脑系统使用。

### 网页与开发辅助

| 工具 | 风险 | 用途 | 最后更新 | 安装与说明 |
| --- | :---: | --- | :---: | --- |
| 违禁词检查助手 | 🟡 | 按 `Option+Shift+W`（Win: `Alt+Shift+W`）或油猴菜单呼出：纯本地不限次检测广告法极限词、功效夸大词、权威承诺词与平台引流词；扩展开源词库仅在主动点下载时通过加密链接拉取 | 2026-11-29 | [说明](Tampermonkey/Banned-words-checker/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js) |
| 网页图片批量下载器 | 🟢 | 按 `Option+Shift+I`（Win: `Alt+Shift+I`）或油猴菜单呼出：提取当前网页图片与背景图，按宽高/格式筛选后手动勾选批量下载（默认不全选，超 20 张二次确认） | 2026-11-29 | [说明](Tampermonkey/Batch-image-downloader/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Batch-image-downloader/Batch-image-downloader.user.js) |
| XPath & CSS 选择器定位助手 | 🟢 | 按 `Option+X`（Win: `Alt+X`）或油猴菜单呼出：悬停高亮元素、点击锁定，一键提取并实时测试 XPath 与 CSS 表达式匹配数量 | 2026-11-29 | [说明](Tampermonkey/XPath-CSS-selector-inspector/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/XPath-CSS-selector-inspector/XPath-CSS-selector-inspector.user.js) |
| GitHub 增强套件 | 🟢 | Markdown 图片点击原地看大图、Releases 按系统筛选安装包并折叠长日志、公开/私有与 `Archived` 已归档仓库一眼区分、屏蔽易误触单键 `s` / `w`、仓库活跃度时间分级高亮、Stars 与仓库详情页显示所属 List 标签、列表直达 `Releases ↗`、公开仓库顶栏 `DeepWiki ↗`，全部可单独开关 | 2026-12-21 | [说明](Tampermonkey/GitHub-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/GitHub-enhancer/GitHub-enhancer.user.js) |
| Discourse 论坛用户信息辅助 | 🟡 | 在 linux.do、idcflare.com 等论坛帖子页展示注册天数、发帖数、回帖数与信任级别（自动查楼主、楼下按需点查，触发限流自动停手保护） | 2026-11-29 | [说明](Tampermonkey/Discourse-user-info-helper/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Discourse-user-info-helper/Discourse-user-info-helper.user.js) |
| 网页隐私打码助手 | 🟢 | 截图/录屏前**默认自动打码 IP**，设置可按需开启邮箱与手机号；按 `Option+Shift+M`（Win: `Alt+Shift+M`）可手动打码选中文字，支持点小眼睛看原文、单页（当前 URL）与全站永久不打码及复制脱敏 | 2026-12-18 | [说明](Tampermonkey/Page-privacy-mask/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Page-privacy-mask/Page-privacy-mask.user.js) |
| 网页纯文本转链接 | 🟢 | 自动把网页中的纯文本网址（`http/https/www`/常见裸域名）变成可点击链接，默认不碰邮箱且自动避开隐私打码区；支持三种外观风格、按需开启邮箱/磁力链接与按网站暂停 | 2026-12-06 | [说明](Tampermonkey/Text-to-link/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Text-to-link/Text-to-link.user.js) |
| 搜索引擎快捷跳转 | 🟢 | 仅在主流搜索引擎结果页运行的轻量切换栏（告别全网空跑）：一键带着当前搜索词在 Google、Bing、百度、GitHub、Reddit、V2EX、知乎、YouTube、B站、小红书间秒切 | 2026-12-06 | [说明](Tampermonkey/Search-engine-jump/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Search-engine-jump/Search-engine-jump.user.js) |
| AkileCloud Push 市场助手 | 🟢 | 在 AkileCloud Push 交易市场页把服务器卡片转为可排序的溢价与预算测算表格，并将刷新按钮移至搜索框旁，两项功能均可单独开关 | 2026-11-29 | [说明](Tampermonkey/AkileCloud-pushshop-helper/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/AkileCloud-pushshop-helper/AkileCloud-pushshop-helper.user.js) |
| WorkBuddy 国际版登录增强 | 🟢 | 纯页面显示调整：恢复 WorkBuddy 国际版登录页原本隐藏的 Google、GitHub 与 X 第三方登录按钮（不读密码、不代点登录） | 2026-10-18 | [说明](Tampermonkey/WorkBuddy-restore-third-party-login/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/WorkBuddy-restore-third-party-login/WorkBuddy-restore-third-party-login.user.js) |

### 《流放之路 2》辅助

| 工具 | 风险 | 用途 | 最后更新 | 安装与说明 |
| --- | :---: | --- | :---: | --- |
| PoEDB / POE2DB 多语言助手 | 🟡 | 在编年史网站提供简/繁/英多语言名称对照、三语搜索与复制功能 | 2026-11-29 | [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2DB-multilingual-helper.user.js) |
| POE2 NinjaBD 增强 | 🟡 | 把 poe.ninja 及镜像站公开角色页的装备、药剂、珠宝和技能整理为可复制表格，支持切换中文名称 | 2026-11-29 | [说明](Tampermonkey/POE2-NinjaBD-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-NinjaBD-enhancer/POE2-NinjaBD-enhancer.user.js) |
| POE2 WeGameBD 增强 | 🟡 | 把 WeGame BD 分享页的技能整理成可查看、筛选与复制的表格，支持多语言切换 | 2026-11-29 | [说明](Tampermonkey/POE2-WeGameBD-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-WeGameBD-enhancer/POE2-WeGameBD-enhancer.user.js) |
| POE2 名称词典（静态参考数据） | 🟢 | 公开中英文名称静态对照词典文件（留作人工查阅或备用参考） | 2026-07-08 | [查看](Tampermonkey/POE2-data/poe2-name-dict-v1.json) |

### 《暗黑破坏神 4》辅助

| 工具 | 风险 | 用途 | 最后更新 | 安装与说明 |
| --- | :---: | --- | :---: | --- |
| 暗黑核 D2Core BD 增强 | 🟢 | 为暗黑核 BD 页面增加全屏浏览、模块切换、BD 变体切换与巅峰盘保留 | 2026-11-29 | [说明](Tampermonkey/D4-D2Core-fullscreen-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/D4-D2Core-fullscreen-enhancer/D4-D2Core-fullscreen-enhancer.user.js) |

### 7881 游戏交易填单辅助

| 工具 | 风险 | 用途 | 最后更新 | 安装与说明 |
| --- | :---: | --- | :---: | --- |
| 7881 购买填单助手 | 🔴 | 自动勾选买家购买协议、优先选中“不购买安全服务”并确认“暂不购买”提醒（会保留防诈骗提示不跳过）；**自动下单与自动支付开关均保留，出厂默认关闭**，可在油猴菜单里随时开启/关闭并即时生效 | 2026-11-29 | [说明](Tampermonkey/7881-auto-order-form-helper.README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/7881-auto-order-form-helper.user.js) |

<details>
<summary>📦 历史归档脚本（早期自用编写，目标网站改版后可能已失效，仅供参考）</summary>

| 工具 | 用途 | 最后更新 | 查看 |
| --- | --- | :---: | --- |
| Offcloud 远程下载切换 | 自动选择 Offcloud 页面里 Remote 下拉框选项 | 2026-11-29 | [查看源码](Tampermonkey/Offcloud-Remote-Switch.js) |
| Pico 论坛标题整理 | 整理早期 Pico 论坛帖子、版块和个人主页标题 | 2026-11-29 | [查看源码](Tampermonkey/Pico.js) |

</details>

---

## 开源协议

本仓库全部脚本、扩展与说明文档均基于 [MIT 协议](LICENSE) 开源。
