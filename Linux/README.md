# Linux VPS 初始化脚本（仅支持 Debian / Ubuntu）

用于在全新的 Debian 或 Ubuntu 云服务器上一次性完成基础环境准备。运行前会先列出全部改动并等待确认（也支持静默参数跳过确认）。

## 脚本会修改哪些地方

1. **更新系统软件包**：以非交互安全模式更新软件列表并升级已安装包，保留已有本地配置文件，清理无用依赖。
2. **安装常用运维工具与 Python 3**：安装 `vim`、`git`、`curl`、`screen`、`htop`、`vnstat`、`net-tools`、`dnsutils`、`unzip`、`ca-certificates`、`gnupg`、`python3`、`python3-pip`。
3. **开启 TCP BBR 拥塞控制**：把配置单独写入 `/etc/sysctl.d/99-vps-setup-bbr.conf`，避免重复追加污染系统文件。
4. **安装 Docker（可选跳过）**：下载 Docker 官方签名公钥进行 GPG 校验并配置对应系统软件源，再用 `apt-get` 安装（不再使用未验签的一键脚本）。
5. **设置上海时区（`Asia/Shanghai`）**：使用系统标准命令或软链接方式设置，绝不覆写 `/usr/share/zoneinfo` 原始基准文件。
6. **命令行历史显示时间**：在 `/etc/profile.d/vps-setup-history.sh` 中导出 `HISTTIMEFORMAT`。

## 先看代码再运行（推荐用法）

建议先把脚本下载到本地看一眼确认无误再执行，**不建议直接管道运行未查看的远端脚本**：

```bash
wget -O VPS_Setup.sh https://raw.githubusercontent.com/iamvicliu/Script/main/Linux/VPS_Setup.sh
less VPS_Setup.sh   # 先看一眼脚本内容，按 q 退出查看
sudo bash VPS_Setup.sh
```

> 如果你的服务器没有装 `wget`，也可以改用 `curl -fsSLO https://raw.githubusercontent.com/iamvicliu/Script/main/Linux/VPS_Setup.sh` 下载。

### 常用参数

- `-y` / `--yes`：跳过交互确认，直接执行（适合自动化批量部署）
- `--skip-docker`：不安装 Docker，只做基础环境、BBR 与时区设置
- `-h` / `--help`：查看用法帮助

示例（不装 Docker 且跳过确认）：

```bash
sudo bash VPS_Setup.sh --skip-docker -y
```

## 如何完整回退（取消本脚本改动）

本脚本把所有可变配置都放在独立小文件里，随时可按需单条还原：

```bash
# 关闭本脚本配置的 BBR
sudo rm -f /etc/sysctl.d/99-vps-setup-bbr.conf && sudo sysctl --system

# 取消命令行历史时间戳
sudo rm -f /etc/profile.d/vps-setup-history.sh

# 恢复为世界协调时间 UTC
sudo timedatectl set-timezone Etc/UTC

# 如不再需要 Docker，可彻底移除
sudo apt-get purge -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo rm -f /etc/apt/sources.list.d/docker.list /etc/apt/keyrings/docker.asc
```

## 开源协议

基于 [MIT 协议](../LICENSE) 开源。
