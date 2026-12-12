/* ==========================================================================
   mch —— 圣诞网站动态后台
   零依赖 Node.js 服务（仅内置模块），数据存 JSON 文件
   部署位置: /opt/mch/server.js      监听: 127.0.0.1:3010（由 nginx 反代）
   ========================================================================== */
'use strict';

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');

const ROOT       = __dirname;
const DATA_DIR   = path.join(ROOT, 'data');
const ADMIN_HTML = path.join(ROOT, 'admin.html');
const MUSIC_DIR  = process.env.MCH_MUSIC_DIR || '/usr/share/nginx/html/tf';
const PORT       = Number(process.env.MCH_PORT || 3010);

/* 后台账号：请用环境变量 MCH_USER / MCH_PASSWORD 设置，切勿使用默认值上线 */
const ADMIN_USER = process.env.MCH_USER     || 'changeme';
const ADMIN_PASS = process.env.MCH_PASSWORD || 'change-me';

/* ───────── 数据读写（原子写，避免并发写坏文件） ───────── */
const DEFAULTS = {
  settings: {
    speed: 100,          // 转速 0-200（100 = 基准）
    volume: 55,          // 音乐音量 0-100
    brightness: 100,     // 圣诞树亮度 20-220（100 = 基准）
    greet: '',           // 祝福语；空则前端按名字自动生成
    music: '最好的我.mp3',
    musicOn: true
  },
  ratings: { list: [], good: 0, bad: 0, neutral: 0, sum: 0, count: 0, avg: 0 },
  visits:  { total: 0, byDay: {} }
};

function ensureDirs(){
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}
function readJSON(name, fallback){
  try {
    const p = path.join(DATA_DIR, name + '.json');
    if (!fs.existsSync(p)) return JSON.parse(JSON.stringify(fallback));
    return Object.assign(JSON.parse(JSON.stringify(fallback)), JSON.parse(fs.readFileSync(p, 'utf8')));
  } catch (e) {
    console.error('[mch] 读取 ' + name + ' 失败:', e.message);
    return JSON.parse(JSON.stringify(fallback));
  }
}
function writeJSON(name, obj){
  ensureDirs();
  const p = path.join(DATA_DIR, name + '.json');
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, p);
}

let settings = readJSON('settings', DEFAULTS.settings);
let ratings  = readJSON('ratings',  DEFAULTS.ratings);
let visits   = readJSON('visits',   DEFAULTS.visits);

/* ───────── 登录态：内存 token，12 小时有效 ───────── */
const sessions = new Map();
function newToken(){
  const t = crypto.randomBytes(24).toString('hex');
  sessions.set(t, Date.now() + 12 * 3600 * 1000);
  return t;
}
function authed(req){
  const t = (req.headers['x-mch-token'] || '').trim();
  if (!t) return false;
  const exp = sessions.get(t);
  if (!exp) return false;
  if (Date.now() > exp){ sessions.delete(t); return false; }
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) if (now > v) sessions.delete(k);
}, 3600 * 1000).unref();

/* ───────── 工具 ───────── */
function send(res, code, body, headers){
  const h = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-MCH-Token',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
  }, headers || {});
  res.writeHead(code, h);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
function readBody(req, limit){
  return new Promise((resolve, reject) => {
    let size = 0;
    const cap = limit || 30 * 1024 * 1024;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > cap){ reject(new Error('文件过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function today(){
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function safeName(s){
  return String(s || '').replace(/[\/\\]/g, '').replace(/\.\./g, '').trim();
}
function listMusic(){
  try {
    return fs.readdirSync(MUSIC_DIR)
      .filter(f => /\.(mp3|m4a|aac|ogg|wav)$/i.test(f))
      .map(f => {
        const st = fs.statSync(path.join(MUSIC_DIR, f));
        return { name: f, size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch (e) { return []; }
}

/* ───────── 评价统计 ───────── */
function recomputeRatings(){
  let good = 0, bad = 0, neutral = 0, sum = 0;
  for (const r of ratings.list){
    const s = Number(r && r.stars) || 0;      /* 列表项是对象，必须取 .stars */
    if (s >= 4) good++;
    else if (s === 3) neutral++;
    else if (s >= 1) bad++;
    sum += s;
  }
  ratings.good = good;
  ratings.bad = bad;
  ratings.neutral = neutral;
  ratings.count = ratings.list.length;
  ratings.sum = sum;
  ratings.avg = ratings.count ? Math.round(sum / ratings.count * 100) / 100 : 0;
}

/* ───────── 路由 ───────── */
const routes = {};

/* 公开：前端取配置 */
routes['GET /api/settings'] = (req, res) => {
  /* 访问计数：前端每次加载都会请求本接口，因此在这里 +1 即可，
     不需要改动 christmas.html */
  try {
    const d = today();
    visits.total += 1;
    visits.byDay[d] = (visits.byDay[d] || 0) + 1;
    const keys = Object.keys(visits.byDay);
    if (keys.length > 120) keys.sort().slice(0, keys.length - 120).forEach(k => delete visits.byDay[k]);
    writeJSON('visits', visits);
  } catch (e) { console.error('[mch] 计数失败:', e.message); }

  send(res, 200, {
    speed: settings.speed,
    volume: settings.volume,
    brightness: settings.brightness,
    greet: settings.greet,
    music: settings.musicOn ? settings.music : '',
    musicOn: settings.musicOn
  });
};

/* 公开：显式 +1（前端不调用也无妨，保留便于手动统计） */
routes['POST /api/visit'] = (req, res) => {
  const d = today();
  visits.total += 1; visits.byDay[d] = (visits.byDay[d] || 0) + 1;
  writeJSON('visits', visits);
  send(res, 200, { ok: true, total: visits.total });
};

/* 公开：提交评价（1-5 星） */
routes['POST /api/rate'] = async (req, res) => {
  let body;
  try { body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}'); }
  catch (e) { return send(res, 400, { error: '数据格式不对' }); }
  const stars = Math.round(Number(body.stars));
  if (!(stars >= 1 && stars <= 5)) return send(res, 400, { error: '评分必须是 1-5' });
  ratings.list.push({ stars, at: Date.now(), ua: (req.headers['user-agent'] || '').slice(0, 120) });
  if (ratings.list.length > 5000) ratings.list = ratings.list.slice(-5000);
  recomputeRatings();
  writeJSON('ratings', ratings);
  send(res, 200, { ok: true, avg: ratings.avg });
};

/* 登录：用户名 + 密码 */
routes['POST /api/login'] = async (req, res) => {
  let body;
  try { body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}'); }
  catch (e) { return send(res, 400, { error: '数据格式不对' }); }
  const u = String(body.user || '').trim();
  const p = String(body.password || '');
  /* 两个字段都用定时安全比较，避免通过响应时间猜密码 */
  const okU = timingSafeEq(u, ADMIN_USER);
  const okP = timingSafeEq(p, ADMIN_PASS);
  if (!(okU && okP)) return send(res, 401, { error: '用户名或密码不对' });
  send(res, 200, { ok: true, token: newToken(), user: u });
};
function timingSafeEq(a, b){
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/* 后台：统计面板 */
routes['GET /api/stats'] = (req, res) => {
  if (!authed(req)) return send(res, 401, { error: '未登录' });
  const dist = [0, 0, 0, 0, 0];
  for (const r of ratings.list) dist[clampIdx(r.stars)];
  const days = Object.keys(visits.byDay).sort().slice(-14);
  send(res, 200, {
    visits: { total: visits.total, recent: days.map(k => ({ day: k, n: visits.byDay[k] })) },
    ratings: {
      count: ratings.count, avg: ratings.avg,
      good: ratings.good, bad: ratings.bad, neutral: ratings.neutral,
      dist, last: ratings.list.slice(-20).reverse()
    },
    settings,
    musicFiles: listMusic(),
    musicDir: MUSIC_DIR,
    user: ADMIN_USER
  });
};
function clampIdx(stars){
  const s = Math.round(Number(stars) || 1);
  return Math.min(4, Math.max(0, s - 1));
}

/* 后台：改配置 */
routes['POST /api/settings'] = async (req, res) => {
  if (!authed(req)) return send(res, 401, { error: '未登录' });
  let body;
  try { body = JSON.parse((await readBody(req, 1e6)).toString('utf8') || '{}'); }
  catch (e) { return send(res, 400, { error: '数据格式不对' }); }

  const num = (v, lo, hi) => { const n = Number(v); if (!isFinite(n)) return null;
  return Math.max(lo, Math.min(hi, Math.round(n))); };
  const vSpeed = typeof body.speed === 'number' ? num(body.speed, 0, 200) : null;
  const vVol   = typeof body.volume === 'number' ? num(body.volume, 0, 100) : null;
  const vBr    = typeof body.brightness === 'number' ? num(body.brightness, 20, 220) : null;
  if (vSpeed !== null) settings.speed = vSpeed;
  if (vVol   !== null) settings.volume = vVol;
  if (vBr    !== null) settings.brightness = vBr;
  if (typeof body.greet === 'string')      settings.greet      = body.greet.slice(0, 60);
  /* 空字符串不清空已保存曲目：下拉在列表未加载完时会返回 ''，
     早先版本会把当前曲目抹掉，表现为「保存后被重置」 */
  if (typeof body.music === 'string' && safeName(body.music)) settings.music = safeName(body.music);
  if (typeof body.musicOn === 'boolean')   settings.musicOn    = body.musicOn;

  writeJSON('settings', settings);
  send(res, 200, { ok: true, settings });
};

/* 后台：上传音乐（base64，最大 20MB） */
routes['POST /api/music'] = async (req, res) => {
  if (!authed(req)) return send(res, 401, { error: '未登录' });
  let raw;
  try { raw = JSON.parse((await readBody(req, 30e6)).toString('utf8') || '{}'); }
  catch (e) { return send(res, 400, { error: '数据格式不对' }); }

  const name = safeName(raw.name || 'music.mp3');
  if (!/\.(mp3|m4a|aac|ogg|wav)$/i.test(name)) return send(res, 400, { error: '只支持音频文件' });

  let buf;
  try { buf = Buffer.from(String(raw.data || ''), 'base64'); }
  catch (e) { return send(res, 400, { error: '编码解析失败' }); }
  if (!buf.length) return send(res, 400, { error: '空文件' });
  if (buf.length > 20 * 1024 * 1024) return send(res, 400, { error: '超过 20MB' });

  if (!fs.existsSync(MUSIC_DIR)) fs.mkdirSync(MUSIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(MUSIC_DIR, name), buf);

  settings.music = name;
  settings.musicOn = true;
  writeJSON('settings', settings);
  send(res, 200, { ok: true, name, size: buf.length, settings });
};

/* 后台：清空评价 */
routes['POST /api/reset-ratings'] = (req, res) => {
  if (!authed(req)) return send(res, 401, { error: '未登录' });
  ratings = JSON.parse(JSON.stringify(DEFAULTS.ratings));
  writeJSON('ratings', ratings);
  send(res, 200, { ok: true });
};

/* ───────── HTTP 服务 ───────── */
const server = http.createServer(async (req, res) => {
  const url = (req.url || '').split('?')[0];

  if (req.method === 'OPTIONS') return send(res, 204, '');

  /* 后台页面 */
  if (req.method === 'GET' && (url === '/mch' || url === '/mch/' || url === '/api/admin')) {
    try {
      const html = fs.readFileSync(ADMIN_HTML, 'utf8');
      return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8' });
    } catch (e) {
      return send(res, 500, '<p>admin.html 不存在，请放到 ' + ADMIN_HTML + '</p>',
        { 'Content-Type': 'text/html; charset=utf-8' });
    }
  }

  const key = req.method + ' ' + url;
  if (routes[key]) {
    try { return await routes[key](req, res); }
    catch (e) {
      console.error('[mch] ' + key + ' 出错:', e);
      return send(res, 500, { error: e.message });
    }
  }

  send(res, 404, { error: 'not found' });
});

recomputeRatings();
ensureDirs();

server.listen(PORT, '127.0.0.1', () => {
  console.log('[mch] 后台已启动 http://127.0.0.1:' + PORT);
  console.log('[mch] 数据目录 ' + DATA_DIR + '，音乐目录 ' + MUSIC_DIR);
  console.log('[mch] 登录用户名 ' + ADMIN_USER);
});
