#!/bin/bash
# Debian / Ubuntu VPS 初始化脚本
# 变更项：非交互系统升级、常用基础工具、Python3/pip、TCP BBR 拥塞控制、Docker（GPG 验签官方仓库，可选跳过）、Asia/Shanghai 时区、Shell history 时间戳

set -euo pipefail

AUTO_YES=0
SKIP_DOCKER=0

usage() {
  cat <<'EOF'
用法：bash VPS_Setup.sh [选项]

选项：
  -y, --yes         跳过确认直接执行
      --skip-docker 不安装 Docker
  -h, --help        显示帮助信息
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    -y|--yes)
      AUTO_YES=1
      ;;
    --skip-docker)
      SKIP_DOCKER=1
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "未知参数：$1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

run_root() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    echo "错误：需要 root 权限或已安装 sudo。" >&2
    exit 1
  fi
}

# 1. 仅支持 Debian / Ubuntu
if [ ! -r /etc/os-release ]; then
  echo "错误：找不到 /etc/os-release，无法识别操作系统。" >&2
  exit 1
fi
# shellcheck disable=SC1091
. /etc/os-release
OS_ID="${ID:-}"
OS_LIKE="${ID_LIKE:-}"
case "$OS_ID" in
  debian|ubuntu) ;;
  *)
    if [[ " $OS_LIKE " != *" debian "* && " $OS_LIKE " != *" ubuntu "* ]]; then
      echo "错误：当前系统为 ${PRETTY_NAME:-$OS_ID}，本脚本仅支持 Debian 或 Ubuntu。" >&2
      exit 1
    fi
    ;;
esac

echo "检测到系统：${PRETTY_NAME:-$OS_ID} (${VERSION_CODENAME:-unknown})"
echo "即将执行以下系统修改："
echo "  1) 非交互更新系统软件包（保留现有本地配置文件）"
echo "  2) 安装 vim / git / curl / screen / htop / vnstat / net-tools / dnsutils / unzip / ca-certificates / gnupg / python3 / python3-pip"
echo "  3) 写入 /etc/sysctl.d/99-vps-setup-bbr.conf 启用 FQ + BBR"
if [ "$SKIP_DOCKER" -eq 0 ]; then
  echo "  4) 通过 Docker 官方 GPG 验签软件源安装 docker-ce"
else
  echo "  4) 已指定 --skip-docker，跳过 Docker 安装"
fi
echo "  5) 将系统时区设为 Asia/Shanghai（符号链接方式，不覆盖 UTC 基准文件）"
echo "  6) 写入 /etc/profile.d/vps-setup-history.sh 为命令行历史添加时间戳"

if [ "$AUTO_YES" -ne 1 ]; then
  if [ -t 0 ]; then
    read -r -p "确认继续执行？[y/N] " answer
    case "$answer" in
      [yY]|[yY][eE][sS]) ;;
      *)
        echo "已取消操作，系统未做任何更改。"
        exit 0
        ;;
    esac
  else
    echo "错误：非交互环境下请使用 -y / --yes 参数明确确认执行。" >&2
    exit 1
  fi
fi

APT_ENV=(env DEBIAN_FRONTEND=noninteractive)
APT_OPTS=(
  -y
  -o Dpkg::Options::="--force-confdef"
  -o Dpkg::Options::="--force-confold"
)

echo "—————————— 1/6 更新系统软件包..."
run_root "${APT_ENV[@]}" apt-get update
run_root "${APT_ENV[@]}" apt-get upgrade "${APT_OPTS[@]}"
run_root "${APT_ENV[@]}" apt-get autoremove -y

echo "—————————— 2/6 安装常用基础工具与 Python 3..."
run_root "${APT_ENV[@]}" apt-get install "${APT_OPTS[@]}" \
  vim git curl screen htop vnstat net-tools dnsutils unzip \
  ca-certificates gnupg python3 python3-pip

echo "—————————— 3/6 启用 TCP BBR（幂等独立配置）..."
BBR_CONF="/etc/sysctl.d/99-vps-setup-bbr.conf"
run_root tee "$BBR_CONF" >/dev/null <<'EOF'
# Managed by VPS_Setup.sh
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
EOF
run_root sysctl -p "$BBR_CONF"
CURRENT_CC="$(sysctl -n net.ipv4.tcp_congestion_control || true)"
echo "当前 TCP 拥塞控制算法：${CURRENT_CC:-未知}"

if [ "$SKIP_DOCKER" -eq 0 ]; then
  echo "—————————— 4/6 通过官方 GPG 验签源安装 Docker..."
  if [ -z "${VERSION_CODENAME:-}" ]; then
    echo "错误：/etc/os-release 缺少 VERSION_CODENAME，无法自动配置 Docker 仓库。" >&2
    exit 1
  fi
  DOCKER_REPO_OS="$OS_ID"
  if [ "$DOCKER_REPO_OS" != "debian" ] && [ "$DOCKER_REPO_OS" != "ubuntu" ]; then
    if [[ " $OS_LIKE " == *" ubuntu "* ]]; then
      DOCKER_REPO_OS="ubuntu"
    else
      DOCKER_REPO_OS="debian"
    fi
  fi
  run_root install -m 0755 -d /etc/apt/keyrings
  TMP_KEY="$(mktemp)"
  trap 'rm -f "$TMP_KEY"' EXIT
  curl -fsSL "https://download.docker.com/linux/${DOCKER_REPO_OS}/gpg" -o "$TMP_KEY"
  run_root install -m 0644 "$TMP_KEY" /etc/apt/keyrings/docker.asc
  rm -f "$TMP_KEY"
  trap - EXIT
  ARCH="$(dpkg --print-architecture)"
  echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${DOCKER_REPO_OS} ${VERSION_CODENAME} stable" \
    | run_root tee /etc/apt/sources.list.d/docker.list >/dev/null
  run_root "${APT_ENV[@]}" apt-get update
  run_root "${APT_ENV[@]}" apt-get install "${APT_OPTS[@]}" \
    docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  echo "—————————— 4/6 已跳过 Docker 安装"
fi

echo "—————————— 5/6 设置系统时区为 Asia/Shanghai..."
if command -v timedatectl >/dev/null 2>&1 && timedatectl set-timezone Asia/Shanghai 2>/dev/null; then
  true
else
  run_root ln -sfn /usr/share/zoneinfo/Asia/Shanghai /etc/localtime
  echo "Asia/Shanghai" | run_root tee /etc/timezone >/dev/null
fi
date -R

echo "—————————— 6/6 配置历史命令时间戳（幂等独立配置）..."
run_root tee /etc/profile.d/vps-setup-history.sh >/dev/null <<'EOF'
# Managed by VPS_Setup.sh
export HISTTIMEFORMAT="%F %T "
EOF
run_root chmod 0644 /etc/profile.d/vps-setup-history.sh

cat <<'EOF'

初始化完成。回退方法：
- 关闭 BBR 配置：sudo rm -f /etc/sysctl.d/99-vps-setup-bbr.conf && sudo sysctl --system
- 取消历史时间戳：sudo rm -f /etc/profile.d/vps-setup-history.sh
- 恢复 UTC 时区：sudo timedatectl set-timezone Etc/UTC
- 卸载 Docker：sudo apt-get purge -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin && sudo rm -f /etc/apt/sources.list.d/docker.list /etc/apt/keyrings/docker.asc
EOF
