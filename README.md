# 个人常用工具脚本

这里收集本人平时自用并持续整理的小工具。这些工具均为个人维护，与文中提到的网站、公司或游戏没有官方关联。使用前请先阅读对应说明；涉及账号、订单或支付的操作，请先确认页面和脚本设置。

使用提醒:
- 先阅读对应目录中的说明，再决定是否安装或运行。
- 网页改版后，部分浏览器脚本可能需要跟着更新。
- 脚本不会替你保存密码、验证码或登录凭证。
- 涉及订单、支付、系统配置或网络设置时，请先确认作用范围，并保留可回退的方法。

表中的“最后更新”按对应文件在 Git 中的最后一次修改日期统计，截至 2026-11-29。

# Tampermonkey油猴脚本

这一类是 Tampermonkey 用户脚本，用于给已有网页补充更顺手的功能。安装脚本前，需要先安装并启用 Tampermonkey 一类的用户脚本管理器。

### 工具辅助

| 工具 | 用途 | 最后更新 | 安装 |
| --- | --- | --- | --- |
| 违禁词检查助手（纯本地无限次） | 按 `Option+Shift+W` 或篡改猴菜单呼出：纯本地检测广告法极限词、功效夸大词、权威承诺词与平台引流词，支持输入框无损扫描、一键缓存开源词库（按上游提交时间查更新）与自定义词库 | 2026-11-29 | [说明](Tampermonkey/Banned-words-checker/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js) |
| 网页图片批量下载器（Fatkun 轻量替代） | 按 `Option+Shift+I` 或篡改猴菜单呼出：提取当前网页全部图片与背景图，按宽高/格式筛选并一键批量下载 | 2026-11-29 | [说明](Tampermonkey/Batch-image-downloader/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Batch-image-downloader/Batch-image-downloader.user.js) |
| XPath & CSS 选择器定位助手 | 按 `Option+X` 或篡改猴菜单呼出：悬停高亮网页元素，一键提取并测试 XPath 与 CSS 选择器匹配数 | 2026-11-29 | [说明](Tampermonkey/XPath-CSS-selector-inspector/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/XPath-CSS-selector-inspector/XPath-CSS-selector-inspector.user.js) |
| GitHub 增强套件 (GitHub Enhancer) | Markdown 图片点击原地看大图、Releases 按系统筛选安装包并折叠长日志、公开/私有仓库一眼区分、屏蔽易误触单键快捷键（s / w），四项均可单独开关 | 2026-11-24 | [说明](Tampermonkey/GitHub-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/GitHub-enhancer/GitHub-enhancer.user.js) |
| Discourse 论坛用户注册信息辅助 | 在 linux.do、idcflare.com 等 Discourse 论坛帖子页展示用户名旁注册天数、发帖数、回帖数与信任级别（自动查楼主、楼下按需点查、支持一键批量查看） | 2026-11-24 | [说明](Tampermonkey/Discourse-user-info-helper/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Discourse-user-info-helper/Discourse-user-info-helper.user.js) |
| 网页隐私打码助手 (IP / 邮箱 / 手机 / 选中打码) | 截图或录屏前自动给网页中的 IP、邮箱、手机号打码，支持点小眼睛查看/还原原文、手动选中任意文字打码、按站点暂停与复制局部脱敏 | 2026-11-24 | [说明](Tampermonkey/Page-privacy-mask/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Page-privacy-mask/Page-privacy-mask.user.js) |
| AkileCloud Push 市场助手 | 在 AkileCloud Push 交易市场将服务器列表转为可排序的溢价与预算计算表格，并将刷新按钮移至搜索框旁，两项功能均可单独开关 | 2026-11-24 | [说明](Tampermonkey/AkileCloud-pushshop-helper/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/AkileCloud-pushshop-helper/AkileCloud-pushshop-helper.user.js) |
| WorkBuddy 国际版登录增强 | 恢复 WorkBuddy 国际版登录页原本已有的 Google、GitHub 和 X 登录入口 | 2026-10-18 | [说明](Tampermonkey/WorkBuddy-restore-third-party-login/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/WorkBuddy-restore-third-party-login/WorkBuddy-restore-third-party-login.user.js) |
| Offcloud 远程下载切换 | 调整 Offcloud 页面中 Remote 功能的发送对象 | 2022-03-19 | [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Offcloud-Remote-Switch.js) |
| Pico 论坛标题整理 | 整理帖子、版块和个人主页的浏览器标题 | 2022-09-27 | [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Pico.js) |

### 《流放之路 2》辅助

| 工具 | 用途 | 最后更新 | 安装 |
| --- | --- | --- | --- |
| PoEDB / POE2DB 多语言助手 | 提供多语言名称显示、三语搜索和复制功能 | 2026-07-26 | [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2DB-multilingual-helper.user.js) |
| POE2 NinjaBD 增强 | 把 poe.ninja 公开角色页的装备、药剂、珠宝和技能整理成便于复制的表格，并支持名称语言切换 | 2026-07-07 | [说明](Tampermonkey/POE2-NinjaBD-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-NinjaBD-enhancer/POE2-NinjaBD-enhancer.user.js) |
| POE2 WeGameBD 增强 | 把 WeGame BD 分享页的技能信息整理成便于查看、筛选和复制的表格 | 2026-07-07 | [说明](Tampermonkey/POE2-WeGameBD-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-WeGameBD-enhancer/POE2-WeGameBD-enhancer.user.js) |
| POE2 名称词典 | 保存脚本使用的公开名称对照数据 | 2026-07-08 | [查看](Tampermonkey/POE2-data/poe2-name-dict-v1.json) |

### 《暗黑破坏神 4》辅助

| 工具 | 用途 | 最后更新 | 安装 |
| --- | --- | --- | --- |
| 暗黑核 D2Core BD 增强 | 为暗黑核 BD 页面增加全屏浏览、模块切换和变体切换 | 2026-09-29 | [说明](Tampermonkey/D4-D2Core-fullscreen-enhancer/README.md) · [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/D4-D2Core-fullscreen-enhancer/D4-D2Core-fullscreen-enhancer.user.js) |

### 7881填单辅助

| 工具 | 用途 | 最后更新 | 安装 |
| --- | --- | --- | --- |
| 7881 购买填单助手 | 按页面默认选项勾选购买协议、安全服务和确认提醒；按脚本设置可继续自动下单或支付 | 2026-11-24 | [安装](https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/7881-auto-order-form-helper.user.js) |

# Chrome 扩展（MV3 纯本地离线）

这一类是零后台常驻、零联网的 Manifest V3 浏览器扩展，可直接在 `chrome://extensions/` 开启开发者模式后点击「加载已解压的扩展程序」选中对应目录使用。

| 扩展 | 用途 | 最后更新 | 目录 |
| --- | --- | --- | --- |
| 扩展管理器 - 极简筛选与分组 | 一键筛选开启中/已关闭/本地开发扩展，支持实时搜索、置顶收藏、场景分组跨设备云同步（`chrome.storage.sync`）与批量开关/安全卸载 | 2026-11-29 | [说明](Chrome-extensions/extension-manager-mv3/README.md) · [查看目录](Chrome-extensions/extension-manager-mv3/) |
| Cookie 管理器（极简离线版） | 纯本地查看、搜索、编辑、新增、清理与剪贴板备份恢复当前网站 Cookie（完整支持 `HttpOnly`），支持一键复制全部与下载器格式 | 2026-11-29 | [说明](Chrome-extensions/cookie-manager-mv3/README.md) · [查看目录](Chrome-extensions/cookie-manager-mv3/) |

# Raycast 脚本命令（macOS）

这一类是适用于 macOS Raycast 的 Script Commands，可在 Raycast 设置 → Extensions → Script Commands 中添加 `Raycast/` 目录并绑定全局快捷键使用。

| 脚本 | 用途 | 最后更新 | 地址 |
| --- | --- | --- | --- |
| Ask Gemini 总结当前页 | 原生底层接口 ~50ms 定位 Chrome 右上角「Ask Gemini」，一键自动打开侧边栏、粘贴中文结构化总结指令并回车发送（自动还原原剪贴板） | 2026-11-29 | [查看脚本](Raycast/ask-gemini-summarize.sh) |

# 服务器运维

这一类用于新服务器的初始环境准备。脚本会修改系统软件、时区和网络参数，执行前应先阅读脚本，并确认目标系统与现有配置。

| 文件 | 用途 | 最后更新 | 地址 |
| --- | --- | --- | --- |
| VPS 初始化脚本 | 按上述说明执行系统初始化 | 2025-02-04 | [查看脚本](Linux/VPS_Setup.sh) · [下载运行](https://raw.githubusercontent.com/iamvicliu/Script/main/Linux/VPS_Setup.sh) |
