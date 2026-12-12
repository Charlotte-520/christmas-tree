#!/usr/bin/env bash
# ==========================================================================
# 圣诞网站 · 一键部署（静态页 + mch 动态后台）
# 用法：把整个 mch 目录和 christmas.html 上传到服务器后，在 mch 目录里执行
#   sudo bash deploy.sh
# 适配：Alibaba Cloud Linux / CentOS / Rocky / Ubuntu / Debian
# ==========================================================================
set -euo pipefail

PORT=1224
API_PORT=3010
WEB_ROOT=/usr/share/nginx/html
SITE_DIR="$WEB_ROOT"
MCH_DIR=/opt/mch
SRC="$(cd "$(dirname "$0")" && pwd)"     # 本脚本所在目录（mch/）
PAGE="$SRC/../christmas.html"            # 站点页面（与 mch 同级）
[ -f "$PAGE" ] || PAGE="$SRC/christmas.html"

log(){ printf '\033[1;32m[deploy]\033[0m %s\n' "$*"; }
die(){ printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "请用 root 运行：sudo bash deploy.sh"

# ---------- 0. 检查源文件 ----------
[ -f "$SRC/server.js" ]   || die "缺少 server.js（应在 $SRC）"
[ -f "$SRC/admin.html" ]  || die "缺少 admin.html"
[ -f "$PAGE" ]            || die "缺少 christmas.html（应与 mch 目录同级）"

# ---------- 1. nginx ----------
if ! command -v nginx >/dev/null 2>&1; then
  log "安装 nginx…"
  if   command -v dnf >/dev/null 2>&1; then dnf install -y nginx
  elif command -v yum >/dev/null 2>&1; then yum install -y nginx
  elif command -v apt-get >/dev/null 2>&1; then apt-get update && apt-get install -y nginx
  else die "未识别包管理器，请手动安装 nginx"; fi
fi
log "nginx: $(nginx -v 2>&1)"

# ---------- 2. Node.js（后台运行时） ----------
if ! command -v node >/dev/null 2>&1; then
  log "未检测到 Node.js，开始安装…"
  if   command -v dnf >/dev/null 2>&1; then dnf module install -y nodejs:18 2>/dev/null || dnf install -y nodejs
  elif command -v yum >/dev/null 2>&1; then curl -fsSL https://rpm.nodesource.com/setup_18.x | bash - && yum install -y nodejs
  elif command -v apt-get >/dev/null 2>&1; then curl -fsSL https://deb.nodesource.com/setup_18.x | bash - && apt-get install -y nodejs
  fi
fi
command -v node >/dev/null 2>&1 || die "Node.js 安装失败，请手动安装后重试"
NODE_BIN="$(command -v node)"
log "node: $NODE_BIN ($($NODE_BIN -v))"

# ---------- 3. 发布静态站点 ----------
mkdir -p "$SITE_DIR/css" "$SITE_DIR/js" "$SITE_DIR/fonts" "$SITE_DIR/tf"
cp -f "$PAGE" "$SITE_DIR/christmas.html"
log "已发布 christmas.html → $SITE_DIR"

# 字体：奶酪体（若本地存在）。注意 set -e 下 && 链失败会中断脚本，必须 || true 兜底
for f in cheese.woff2; do
  if [ -f "$SRC/../$f" ]; then
    cp -f "$SRC/../$f" "$SITE_DIR/fonts/" && log "字体 → fonts/$f"
  else
    log "未找到 $f，跳过（页面会退回系统衬线体，不影响功能）"
  fi
done

# 音乐：若本地 tf/ 有文件则一并上传
if [ -d "$SRC/../tf" ]; then
  cp -f "$SRC/../tf/"* "$SITE_DIR/tf/" 2>/dev/null || true   # mp3 / 背景图 / 头像，有就带上
  log "音乐 → tf/"
fi

# ---------- 4. 部署 mch 后台 ----------
mkdir -p "$MCH_DIR/data"
cp -f "$SRC/server.js"   "$MCH_DIR/"
cp -f "$SRC/admin.html"  "$MCH_DIR/"
chown -R root:root "$MCH_DIR"
chmod 644 "$MCH_DIR/server.js" "$MCH_DIR/admin.html"
log "后台文件 → $MCH_DIR"

# ---------- 5. systemd 服务（写入 node 绝对路径） ----------
sed "s|/usr/bin/env node|$NODE_BIN|" "$SRC/mch.service" > /etc/systemd/system/mch.service
systemctl daemon-reload
systemctl enable mch >/dev/null 2>&1 || true
systemctl restart mch
sleep 1
if systemctl is-active --quiet mch; then
  log "mch 后台服务已运行"
else
  log "mch 启动失败，日志："; tail -20 /var/log/mch.err.log 2>/dev/null || true
  die "后台服务未能启动"
fi

# 自检 API
CODE=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$API_PORT/api/settings" || echo 000)
[ "$CODE" = "200" ] && log "API 自检 200 ✓" || log "API 自检返回 $CODE（检查 $API_PORT 占用）"

# ---------- 6. nginx 站点配置 ----------
cp -f "$SRC/nginx-christmas-1224.conf" /etc/nginx/conf.d/christmas-1224.conf
nginx -t

# SELinux：Enforcing 时放行非标端口与反代连接
if command -v getenforce >/dev/null 2>&1 && [ "$(getenforce 2>/dev/null || echo Disabled)" = "Enforcing" ]; then
  log "SELinux Enforcing，配置策略…"
  command -v semanage >/dev/null 2>&1 || { dnf install -y policycoreutils-python-utils >/dev/null 2>&1 || yum install -y policycoreutils-python-utils >/dev/null 2>&1 || true; }
  semanage port -a -t http_port_t -p tcp $PORT 2>/dev/null || semanage port -m -t http_port_t -p tcp $PORT 2>/dev/null || true
  setsebool -P httpd_can_network_connect 1 2>/dev/null || true
  restorecon -Rv "$WEB_ROOT" >/dev/null 2>&1 || true
fi

# 系统防火墙
if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port=$PORT/tcp >/dev/null; firewall-cmd --reload >/dev/null
  log "firewalld 已放行 $PORT/tcp"
elif command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow $PORT/tcp >/dev/null; log "ufw 已放行 $PORT/tcp"
fi

# ---------- 7. 启动 nginx ----------
systemctl enable nginx >/dev/null 2>&1 || true
if systemctl is-active --quiet nginx; then nginx -s reload; log "nginx 已重载";
else systemctl restart nginx; log "nginx 已启动"; fi

sleep 1
PCode=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/christmas.html" || echo 000)
ACode=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/settings" || echo 000)
MCode=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/mch" || echo 000)
log "页面 $PCode / API $ACode / 后台页 $MCode"

IP=$(curl -s --max-time 3 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
echo
log "部署完成 🎄"
log "  网站： http://$IP:$PORT/"
log "  后台： http://$IP:$PORT/mch   （账号密码请先编辑 /etc/systemd/system/mch.service 里的 MCH_USER / MCH_PASSWORD）"
echo
log "⚠️  还需在阿里云控制台放行端口（服务器上做不到）："
log "   ECS → 实例 → 安全组 → 配置规则 → 入方向 → 添加：自定义 TCP，端口 $PORT/$PORT，源 0.0.0.0/0"
echo
