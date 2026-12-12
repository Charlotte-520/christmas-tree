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
