# 🎄 粒子圣诞树 · Merry Christmas

一个**零依赖**的圣诞祝福网页 + 动态后台。

打开页面时只有一颗粒子星星，轻轻一点，它便沿螺旋一路绕上树顶、炸成星星、同时响起音乐，
整棵圣诞树随之点亮。写下朋友的名字，祝福会以奶酪体流光浮现在树旁。

- 纯 Canvas 手写 3D 投影，**没有 Three.js、没有 CDN、没有贴图**
- 树由螺旋缎带 + 金丝带 + 挂饰 + 粒子五角星构成，可 morph 成 `Merry Christmas` / `圣诞快乐`
- 下雪、星野、上升火星、叠加辉光与拖尾
- 音乐用 `<audio>` 播放你自己的 mp3（也可换成本地合成音）
- 配套 Node 后台：改亮度 / 转速 / 音量 / 祝福语 / 换音乐，并统计五星评价
- 单页 HTML 即可运行，后台可选

> 效果预览：把 `christmas.html` 直接双击用浏览器打开也能跑（只是读不到后台配置）。

---

## 目录

```
.
├── christmas.html              前端主页面（单文件，CSS/JS/字体全部内联或本地引用）
├── cheese.woff2                奶酪体（站酷庆科黄油体）子集字体
├── tf/                         ⚠️ 素材目录，内容不入库，见 tf/README.md
│   └── README.md               需要准备哪些素材、放在哪
└── mch/                        动态后台（可选，不用后台也能跑纯静态站）
    ├── server.js               零依赖 Node 服务：配置下发 + 评价统计 + 音乐上传
    ├── admin.html              后台控制台页面（由 server.js 在 /mch 提供）
    ├── nginx-christmas-1224.conf  nginx 站点配置（1224 端口 + /api /mch 反代）
    ├── mch.service             systemd 服务单元
    ├── deploy.sh               一键部署脚本
    └── README.md               后台接口与运维细节
```

---

## 一、快速开始（阿里云 Linux，3 步）

### 1. 上传文件

把 `christmas.html`、`cheese.woff2`、`mch/` 整个目录传到服务器，例如 `/root/`：

```bash
# 在你本地执行（Windows 可用 scp / WinSCP / 宝塔文件管理）
scp christmas.html cheese.woff2 root@服务器IP:/root/
scp -r mch root@服务器IP:/root/
```

### 2. 准备素材

按 [tf/README.md](tf/README.md) 把三个文件放到服务器 `/usr/share/nginx/html/tf/`：

```
最好的我.mp3    背景音乐
背景1.jpg       后台页面背景
上学塔菲.jpg    后台头像
```

### 3. 部署

```bash
cd /root/mch
sudo bash deploy.sh
```

脚本会自动：装 nginx → 装 Node.js → 发布站点与字体 → 后台装到 `/opt/mch` →
注册 systemd 服务 → 写 nginx 配置 → 处理 SELinux/防火墙 → 自检并打印地址。

### 4. ⚠️ 设置后台账号（公开仓库里是占位符）

```bash
nano /etc/systemd/system/mch.service
#   Environment=MCH_USER=你的用户名
#   Environment=MCH_PASSWORD=你的密码

systemctl daemon-reload && systemctl restart mch
```

### 5. 放行端口（只能在阿里云控制台做）

ECS → 实例 → **安全组** → 配置规则 → **入方向** → 手动添加：

| 协议类型 | 端口范围 | 授权对象 |
| --- | --- | --- |
| 自定义 TCP | `1224/1224` | `0.0.0.0/0` |

### 6. 访问

```
网站   http://服务器IP:1224/
后台   http://服务器IP:1224/mch
```

---

## 二、不用后台，纯静态部署（更简单）

只想要网页、不要统计和配置面板的话：

```bash
mkdir -p /usr/share/nginx/html/fonts /usr/share/nginx/html/tf
cp christmas.html  /usr/share/nginx/html/
cp cheese.woff2    /usr/share/nginx/html/fonts/
# 素材放 /usr/share/nginx/html/tf/
```

`/etc/nginx/conf.d/christmas-1224.conf` 用下面这段最小配置即可（去掉 `/api`、`/mch` 两段）：

```nginx
server {
    listen 1224;
    server_name _;
    root /usr/share/nginx/html;
    index christmas.html;
    charset utf-8;

    location ~* \.(css|js|png|jpe?g|gif|webp|svg|ico|woff2?)$ {
        expires 7d;
        access_log off;
    }
    location / { try_files $uri $uri/ /christmas.html; }
}
```

```bash
nginx -t && systemctl reload nginx
```

前端读不到 `/api/settings` 时会**静默降级**，用内置默认值正常工作。

---

## 三、后台能做什么

| 功能 | 说明 |
| --- | --- |
| **树亮度** | 20–220，通过 CSS `filter` 作用到画布，不改渲染逻辑 |
| **旋转速度** | 0–200，0 即静止 |
| **音乐** | 开关、音量 0–100、从 `tf/` 选已有曲目、上传新音乐（≤20MB，自动设为当前曲目） |
| **祝福语** | 覆盖自动生成的那句；留空则按「来自 X 祝 Y 圣诞快乐」自动生成 |
| **访客评价** | 平均分、好评(4-5★)/中评(3★)/差评(1-2★)、五星分布、最近 20 条、一键清空 |

数据是纯 JSON 文件，原子写入 `/opt/mch/data/`，备份这个目录就够了。

---

## 四、自定义

### 配色（5 套主题，右上 ◐ 循环切换）

在 `christmas.html` 里搜 `var THEMES`，每个主题包含粒子色板、标题色、强调色：

```js
{ name:'星尘粉', title:'#f7dfe9', accent:'#ffd479',
  pal:[[255,244,248],[255,196,222], ... ] }   // 8 个槽位：主/浅/点缀/金/暖/白/尘埃/深
```

改 `pal` 里的 RGB 即可，粒子按槽位取色，主题切换瞬间生效。

### 树的形状

| 参数 | 位置 | 作用 |
| --- | --- | --- |
| `TURNS = 7.2` | 第 2 节几何 | 螺旋圈数，越大越密 |
| `coneR(t)` | 同上 | 锥面半径剖面，控制胖瘦 |
| `N` | `resize()` 内 | 粒子总数（按屏幕面积自动算） |
| `STAR_R / STAR_Y` | 第 4 节 | 树顶星大小与高度 |

### 文案

- 标题：`<h1>Merry Christmas</h1>`
- 开场提示：`.start` 元素的文字
- 祝福语规则：`greetString()` 函数
- 第三个形态的文字：`cnText()`，默认 `圣诞快乐 · 名字`

### 开场流程

`PHASE` 状态机：`idle`（一颗粒子星星）→ `orbit`（沿螺旋上行）→ `done`（点亮全树 + 放音乐）。
关键函数：`startOrbit()` / `finishOrbit()` / `skipIntro()`。

调试用 URL 参数：

| 参数 | 作用 |
| --- | --- |
| `?fast=1` | 跳过开场直接看成品 |
| `#tree` `#en` `#cn` | 直接进入对应形态 |

---

## 五、实现原理（简述）

**3D 投影**：粒子存世界坐标 `(x,y,z)`，每帧绕 Y 轴自转、绕 X 轴俯仰，再透视除法
`persp = FOV/(FOV+rz)`，最后 `fillRect` 画点。为性能去掉了深度排序——因为用叠加混合
（`globalCompositeOperation='lighter'`）时绘制顺序不影响结果。

**螺旋树**：`coneR(t)` 给出锥面半径，`t*TAU*TURNS` 给出角度，三股错相的 helix 叠出厚度。

**文字形态**：离屏 canvas 用 900 字重画出文字，`getImageData` 逐像素扫描，取实际墨迹包围盒
归一化到 `[-0.5, 0.5]`，再把粒子弹性插值到这些点上。文字形态**关掉辉光**、缩短拖尾，
否则笔画会被光晕糊掉——这是踩过的坑。

**拖尾**：每帧不清屏，而是用 `destination-out` 擦掉上一帧的一部分（透明画布才能同时透出背景）。

**粒子星星**：预渲染 40 张五角星精灵（星形路径 + 描边 + 两层径向光晕），开场和烟花都用它。

**自适应降级**：统计帧耗时，掉帧时降低辉光强度与粒子数，保证低端机也能跑。

---

## 六、常见问题

| 现象 | 原因与解决 |
| --- | --- |
| 浏览器一直转圈 / 连不上 | **安全组没放行 1224**（最常见）。再查 `ss -lntp \| grep 1224` |
| 页面 404 | `christmas.html` 没直接放在 `/usr/share/nginx/html/` 下，多套了一层目录 |
| 403 Forbidden | 权限或 SELinux：`chown -R nginx:nginx /usr/share/nginx/html`、`restorecon -R /usr/share/nginx/html` |
| 标题不是手写体 | `fonts/cheese.woff2` 路径或文件名不对，F12 → Network 看是否 404 |
| 音乐没声 | ① 浏览器禁止自动播放，需先点一下页面（本项目已设计为点击开场时才起播）② `tf/` 下文件名不一致 |
| 后台 502 | `systemctl status mch` 看日志；多半是 node 没装，或 service 里 `ExecStart` 的 node 路径不对 |
| 后台登不进去 | 检查 `/etc/systemd/system/mch.service` 里的 `MCH_USER` / `MCH_PASSWORD`，改后要 `daemon-reload` |
| 改了设置前端没变 | 前端在**加载时**读一次配置，刷新页面即可 |
| 手机上树很小 | 移动端 DPR 与 `SCALE` 已按屏幕收敛，可在 `resize()` 里调 `SCALE` 系数 |
| 想换端口 | 同时改 nginx 的 `listen` 和安全组端口 |

---

## 七、安全提醒

1. **务必改掉默认账号密码**（仓库里是 `changeme` / `change-me`），否则任何人都能进后台。
2. 目前是 **HTTP 明文**，账号密码在公网可被嗅探。对外公开强烈建议上 HTTPS：
   阿里云免费证书或 certbot，把 `listen 1224` 改为 `listen 443 ssl` 并配置证书路径。
3. 后台密码校验在**服务端**（`crypto.timingSafeEqual` 定时安全比较），token 随机 48 位、12 小时过期，
   Node 服务只监听 `127.0.0.1:3010`，外部无法绕过 nginx 直连。
4. 上传音乐接口只校验扩展名和大小，不做内容类型校验——请只给自己信任的人访问后台。

---

## 八、许可

代码以 [MIT](LICENSE) 授权。

字体（站酷庆科黄油体、Sacramento）均为 **SIL Open Font License 1.1**，可免费商用。

`tf/` 目录下的音乐与图片素材**不在本仓库授权范围内**，也未包含在仓库中，
请自行准备并取得相应授权。
