# Loon 插件

自用及适配的 **Loon 原生插件（`.lpx`）**，纯声明式规则、零外部脚本、零隐私数据收集。

## 收录插件

| 插件 | 风险 | 适用版本 | 用途 | 安装链接 |
| --- | :---: | :---: | --- | --- |
| 银行金融 防 VPN 检测 | 🟢 | Loon 3.2.0+ | 覆盖 138 个国内银行、支付清算、数字人民币与主流证券根域名；四层协同（`skip-proxy` 跳过系统代理 + `real-ip` 返回真实 IP + `DIRECT` 强制直连 + `[MitM]` 全量排除解密），减少银行 App 代理检测与 SSL Pinning 报错（改编自 [your98k/Rule-Hub](https://github.com/your98k/Rule-Hub)） | [Raw 直链](https://raw.githubusercontent.com/iamvicliu/Script/main/Loon/BankVPNGuard.lpx) · [查看源码](BankVPNGuard.lpx) |

## 安装方式

1. 复制上方 **Raw 直链**：
   ```text
   https://raw.githubusercontent.com/iamvicliu/Script/main/Loon/BankVPNGuard.lpx
   ```
2. 打开 **Loon → 插件 → 右上角 `+` → 粘贴链接并安装启用**。
3. 启用后，请将已打开的银行 / 金融 App 彻底划掉重进一次。

> **实测提示**：对工行、农行、招行、云闪付等主流 App 有效；**中国建设银行 App** 会直接检测 iOS 系统 `utun` 虚拟网卡，任何分流规则均无法绕过，建议通过 iOS「快捷指令 → 个人自动化」配置打开建行时断开 Loon、关闭建行时恢复。
