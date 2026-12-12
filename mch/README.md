# mch · 圣诞网站动态后台

前端是一个纯静态的粒子圣诞树页（`christmas.html`），后台是一个**零依赖 Node.js 服务**，
负责转速 / 亮度 / 音量 / 祝福语 / 音乐的配置下发，以及五星评价统计与音乐上传。

```
mch/
├── server.js                  后台服务（只用 Node 内置模块，无需 npm install）
├── admin.html                 后台控制台页面（由 server.js 在 /mch 提供，背景 tf/背景1.jpg，头像 tf/上学塔菲.jpg）
├── nginx-christmas-1224.conf  站点配置：1224 端口 + /api、/mch 反代
├── mch.service                systemd 服务单元
├── deploy.sh                  一键部署
└── README.md                  本文档
```

---

## 一、一键部署

把 `mch/` 目录、`christmas.html`、`cheese.woff2`（奶酪体字体）放在同一层，上传到服务器：

```powershell
scp -r .\mch root@你的服务器IP:/root/
scp .\christmas.html,.\cheese.woff2 root@你的服务器IP:/root/
```

服务器上执行：

```bash
cd /root/mch
sudo bash deploy.sh
```

脚本会依次完成：装 nginx → 装 Node.js → 发布静态页与字体 → 把后台装到 `/opt/mch` →
生成并启动 systemd 服务 `mch` → 写入站点配置 → 处理 SELinux/防火墙 → 自检 API 与页面 → 打印访问地址。

**别忘了在阿里云控制台放行端口**（服务器上做不到）：
ECS → 实例 → 安全组 → 配置规则 → 入方向 → 自定义 TCP，端口 `1224/1224`，源 `0.0.0.0/0`。

## 二、访问地址

| 用途 | 地址 | 说明 |
| --- | --- | --- |
| 网站 | `http://服务器IP:1224/` | 粒子圣诞树 |
| 后台 | `http://服务器IP:1224/mch` | 账号密码见下方「三、设置后台账号」 |

后台能做的事（访问次数统计已按要求移除）：

- **圣诞树亮度** 20–220（100 为基准），通过 CSS filter 作用于整个画面，不改动渲染逻辑
- **圣诞树亮度** 20–220（100 为基准），用 CSS filter 作用到画面，不改渲染逻辑
- **圣诞树亮度** 20–220（100 为基准）
- **旋转速度** 0–200（100 为基准），前端实时生效
- **音乐**：开关、音量 0–100、从 `tf/` 目录里选已有曲目、**上传新音乐**（≤20MB，自动切换为当前曲目）
- **祝福语**：填了就覆盖前端自动生成的那句；留空则按「来自 X 祝 Y 圣诞快乐」自动生成
- **评价统计**：平均分、好评（4-5★）/中评（3★）/差评（1-2★）数量、五星分布、最近 20 条明细，可一键清空

## 三、设置后台账号

```bash
nano /etc/systemd/system/mch.service
#   Environment=MCH_USER=你的用户名
#   Environment=MCH_PASSWORD=你的密码
systemctl daemon-reload && systemctl restart mch
```

## 四、目录与数据位置

| 内容 | 路径 |
| --- | --- |
| 后台程序 | `/opt/mch/server.js`、`/opt/mch/admin.html` |
| 数据文件 | `/opt/mch/data/settings.json`、`ratings.json` |
| 网站文件 | `/usr/share/nginx/html/christmas.html` |
| 字体 | `/usr/share/nginx/html/fonts/cheese.woff2` |
| 音乐 | `/usr/share/nginx/html/tf/*.mp3` |
| 日志 | `/var/log/mch.log`、`/var/log/mch.err.log`、`/var/log/nginx/christmas.*.log` |

数据是纯 JSON 文件、原子写入（先写 `.tmp` 再 rename），备份 `/opt/mch/data` 即可。

## 五、接口一览

| 方法 | 路径 | 鉴权 | 作用 |
| --- | --- | --- | --- |
| GET | `/api/settings` | 公开 | 前端取转速/音量/祝福语/当前音乐 |
| POST | `/api/rate` | 公开 | 提交 1–5 星评价 |
| POST | `/api/login` | — | 用户名+密码换 token（12h 有效） |
| GET | `/api/stats` | token | 统计面板数据 |
| POST | `/api/settings` | token | 改配置 |
| POST | `/api/music` | token | 上传音乐（base64） |
| POST | `/api/reset-ratings` | token | 清空评价 |

## 六、常用运维命令

```bash
systemctl status mch              # 服务状态
journalctl -u mch -n 50           # 或 tail -f /var/log/mch.err.log
systemctl restart mch             # 重启后台
nginx -t && systemctl reload nginx

# 改后台密码
sed -i 's/MCH_PASSWORD=.*/MCH_PASSWORD=你的新密码/;s/MCH_USER=.*/MCH_USER=你的新用户/' /etc/systemd/system/mch.service
systemctl daemon-reload && systemctl restart mch

# 备份数据
tar czf mch-data-$(date +%F).tar.gz -C /opt mch/data
```

## 七、安全说明（重要）

密码校验在**服务端**完成，token 为随机 48 位十六进制、内存保存 12 小时，


1. 目前是 **HTTP 明文**，密码和数据在公网上可被嗅探。要真正安全请上 HTTPS
   （阿里云免费证书或 certbot），并把站点配置的 `listen 1224` 改为 `listen 443 ssl`。
2. 上传音乐接口只校验扩展名，不校验内容类型。
3. 服务只监听 `127.0.0.1:3010`，外部无法绕过 nginx 直连，这点是好的。

如果只是自己用，当前强度够用；要对外公开建议至少加 HTTPS。

## 八、前端自检参数（不影响正常使用）

| 参数 | 作用 |
| --- | --- |
| `?fast=1` | 跳过开场，直接呈现成品 |
| `?orbit=0.5` | 跳到环绕动画的 50% 处 |
| `?to=名字` | 预填被祝福人 |
| `#tree` `#en` `#cn` | 直接进入对应形态 |

## 九、启用 HTTPS（申请到 SSL 证书后）

> 前提：证书只能签给**域名**，裸 IP 无法签发。请先有域名并解析（A 记录）到服务器公网 IP。

### 1. 证书放哪

阿里云控制台下载证书时，**服务器类型选 Nginx**，解压得到两个文件：

```
xxx.pem   （或 .crt，证书+中间证书链）
xxx.key   （私钥）
```

放到约定目录并收紧权限：

```bash
mkdir -p /etc/nginx/ssl
# 用 scp / 宝塔文件管理把两个文件传进去，改个好认的名字
mv xxx.pem /etc/nginx/ssl/xmas.pem
mv xxx.key /etc/nginx/ssl/xmas.key
chmod 644 /etc/nginx/ssl/xmas.pem
chmod 600 /etc/nginx/ssl/xmas.key      # 私钥必须 600
```

### 2. 改哪里

用本仓库的 `mch/nginx-christmas-ssl.conf` 复制过去，只改 3 处（文件里已标 `【改这里】`）：

```bash
cp nginx-christmas-ssl.conf /etc/nginx/conf.d/christmas-ssl.conf
nano /etc/nginx/conf.d/christmas-ssl.conf
#   server_name                 → 你的域名（3 个 server 块都要改）
#   ssl_certificate             → /etc/nginx/ssl/你的证书.pem
#   ssl_certificate_key         → /etc/nginx/ssl/你的私钥.key
```

### 3. ⚠️ 必须删掉旧的 1224 配置

旧文件 `christmas-1224.conf` 里也有 `listen 1224;`，和新配置**冲突**，
nginx 会直接报 `duplicate listen options`。二选一：

```bash
rm /etc/nginx/conf.d/christmas-1224.conf
```

（新配置已包含 1224 → https 的跳转，老链接不会失效。）

### 4. 放行端口 + 生效

阿里云安全组入方向再加一条 **TCP 443**（80 也建议开，用于跳转和证书续签）：

```bash
nginx -t && systemctl reload nginx
firewall-cmd --permanent --add-service=https && firewall-cmd --permanent --add-service=http && firewall-cmd --reload
```

### 5. 前端要不要改

**不用改。** 页面里音乐、字体、背景图、`/api/...` 全是相对路径，会自动跟随 https。
后台 Node 服务仍监听 `127.0.0.1:3010`（明文），由 nginx 在边缘终止 TLS，这是标准做法。

访问地址变成：

```
网站   https://你的域名/
后台   https://你的域名/mch
```

### 6. 验证与排错

```bash
nginx -t                                          # 配置语法
openssl x509 -in /etc/nginx/ssl/xmas.pem -noout -subject -dates   # 看域名和有效期
curl -Iv https://你的域名/ 2>&1 | grep -i 'SSL\|HTTP/'
```

| 报错 | 原因 |
| --- | --- |
| `cannot load certificate ... No such file` | 证书路径写错，注意区分 `.pem` 和 `.key` 别填反 |
| `SSL_do_handshake() failed` | 证书与私钥不匹配，重新下载同一张证书的两个文件 |
| `duplicate listen options for 0.0.0.0:1224` | 旧的 `christmas-1224.conf` 没删 |
| `unknown directive "http2"` | nginx 版本低于 1.25.1，删掉 `http2 on;`，把 `listen 443 ssl;` 改成 `listen 443 ssl http2;` |
| 浏览器提示证书不受信任 | 只传了 `.pem` 没带中间证书链，阿里云的 `.pem` 已包含，检查是否被截断 |

### 7. 证书到期

阿里云免费证书有效期较短（通常 3 个月，2024 年后部分为 1 年）。到期后重新下载，
覆盖 `/etc/nginx/ssl/` 里同名文件，再 `systemctl reload nginx` 即可，配置无需改动。
想自动续签可改用 certbot + Let's Encrypt（需要 80 端口公网可达）。
