/* SPIDERMAN AI — server v18.0 (Node built-in + socket.io-client cho Auto LC79 MD5)
 * - background worker: tự lấy dữ liệu 24/24, chấm điểm + tạo dự đoán mỗi phiên
 * - in-memory store + cache, API nhẹ cho UI (không gửi 200 dòng mỗi 6 giây)
 * - static gzip cache
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const url = require('url');

const ROOT = __dirname;
const PUBLIC = ROOT;
const DATA = process.env.DATA_DIR || ROOT;
const PORT = process.env.PORT || 3000;
const KEY_SECRET = String(process.env.KEY_SECRET || '');
const ADMIN_PASS = String(process.env.ADMIN_PASS || '');
const HOST_FORCE = process.env.HOST_FORCE || '';
const POLL_MS = Math.max(8000, parseInt(process.env.POLL_MS || '12000', 10));
const MIN_FETCH_GAP = Math.max(4000, parseInt(process.env.MIN_FETCH_GAP || '6000', 10));
const ENGINE_VER = '10.0';

// Socket.IO client được dùng riêng cho kết nối LC79 MD5 phía máy chủ.
// Không có thư viện/credential nào được đưa xuống trình duyệt.
let socketIoClient = null;
try { socketIoClient = require('socket.io-client').io; } catch (e) { socketIoClient = null; }

if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });

const Engine = require(path.join(ROOT, 'bo-dieu-phoi-thuat-toan.js'));

/* ---------------- sàn & nguồn dữ liệu ---------------- */
const GAMES = {
  sunwin: {
    name: 'SUNWIN', category: 'taixiu', play: 'https://web.sunwin.moscow/',
    feeds: {
      tx: {
        url: process.env.SUNWIN_HISTORY_URL || 'http://sunwinlichsu.onrender.com/api/history',
        fallbackUrl: process.env.SUNWIN_TX_URL || 'http://sunwinlichsu.onrender.com/api/tx',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      }
    }
  },
  lc79: {
    name: 'LC79', category: 'taixiu', play: 'https://play.lc79.bet/',
    feeds: {
      md5: { url: 'https://wtxmd52.tele68.com/v1/txmd5/sessions', kind: 'lite' },
      tx: { url: 'https://wtx.tele68.com/v1/tx/sessions', kind: 'lite' }
    }
  },
  max789: {
    name: 'MAX789', category: 'taixiu', play: 'https://play.max789h.vin/',
    feeds: {
      md5: { url: 'https://taixiumd5.maksh3979madfw.com/api/md5luckydice/GetSoiCau', kind: 'max', host: 'taixiumd5.maksh3979madfw.com' },
      tx: { url: 'https://taixiu.maksh3979madfw.com/api/luckydice/GetSoiCau', kind: 'max', host: 'taixiu.maksh3979madfw.com' }
    }
  },
  betvip: {
    name: 'BETVIP', category: 'taixiu', play: 'https://play.betvip01.online/',
    feeds: {
      md5: { url: 'https://wtxmd52.macminim6.online/v1/txmd5/sessions', kind: 'lite' },
      tx: { url: 'https://wtx.macminim6.online/v1/tx/sessions', kind: 'lite' }
    }
  },
  b52: {
    name: 'B52', category: 'taixiu', play: 'https://play.b52.bid/',
    feeds: {
      md5: { url: 'https://processed-thompson-webpage-michigan.trycloudflare.com/api/txmd5', kind: 'auto', fetchGap: 3000, timeout: 22000 },
      tx: { url: 'https://b52-qiw2.onrender.com/api/history', kind: 'auto', fetchGap: 3500, timeout: 22000 }
    }
  },
  sunhot: {
    name: 'SUNHOT', category: 'taixiu', play: 'https://web.sunhot1.win/',
    feeds: {
      tx: { url: 'https://drinks-architect-alert-cave.trycloudflare.com/tx', kind: 'auto', fetchGap: 3000, timeout: 22000 }
    }
  },
  hitclub: {
    name: 'HITCLUB', category: 'taixiu', play: 'https://web.hitclub.win/',
    feeds: {
      md5: { url: 'https://hitclub-predict.onrender.com/api/taixiumd5', kind: 'auto', fetchGap: 3000, timeout: 22000 },
      tx: { url: 'https://hitclub-predict.onrender.com/api/taixiu', kind: 'auto', fetchGap: 3000, timeout: 22000 }
    }
  },
  '68gb': {
    name: '68GB', category: 'taixiu', play: 'https://web.68gb.win/',
    feeds: {
      tx: {
        url: 'https://module-thehun-barry-determined.trycloudflare.com/68tx/api/tx/history',
        fallbackUrl: 'https://module-thehun-barry-determined.trycloudflare.com/68tx/api/tx',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      },
      md5: {
        url: 'https://module-thehun-barry-determined.trycloudflare.com/68md5/api/md5/history',
        fallbackUrl: 'https://module-thehun-barry-determined.trycloudflare.com/68md5/api/md5',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      }
    }
  },
  e368: {
    name: 'E368', category: 'taixiu', play: 'https://web.e368.win/',
    feeds: {
      tx: {
        url: 'https://module-thehun-barry-determined.trycloudflare.com/e368/his/tx',
        fallbackUrl: 'https://module-thehun-barry-determined.trycloudflare.com/e368/api/tx',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      },
      md5: {
        url: 'https://module-thehun-barry-determined.trycloudflare.com/e368/his/md5',
        fallbackUrl: 'https://module-thehun-barry-determined.trycloudflare.com/e368/api/md5',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      }
    }
  },
  '789club': {
    name: '789CLUB', category: 'taixiu', play: 'https://web.789club.sx/',
    feeds: {
      tx: {
        url: 'https://module-thehun-barry-determined.trycloudflare.com/789club/api/789/history',
        fallbackUrl: 'https://module-thehun-barry-determined.trycloudflare.com/789club/api/789',
        kind: 'auto', fetchGap: 3000, timeout: 22000
      }
    }
  },
  sicbo_789club: {
    name: 'SICBO 789CLUB', category: 'sicbo', play: 'https://web.789club.sx/',
    feeds: {
      tx: { url: 'https://api.xeuigogo.info/v2/history/getLastResult?gameId=ktrng_3986&size=100&tableId=39861215743193&curPage=1', kind: 'sicbo', fetchGap: 3500, timeout: 6000 }
    }
  },
  sicbo_hitclub: {
    name: 'SICBO HITCLUB', category: 'sicbo', play: 'https://web.hitclub.win/',
    feeds: {
      tx: { url: 'https://api.wsmt8g.cc/v2/history/getLastResult?gameId=ktrng_3932&size=120&tableId=39321215743193&curPage=1', kind: 'sicbo', fetchGap: 3500, timeout: 6000 }
    }
  },
  sicbo_sunwin: {
    name: 'SICBO SUNWIN', category: 'sicbo', play: 'https://web.sunwin.moscow/',
    feeds: {
      tx: { url: 'https://api.wsktnus8.net/v2/history/getLastResult?gameId=ktrng_3979&size=100&tableId=39791215743193&curPage=1', kind: 'sicbo', fetchGap: 3500, timeout: 6000 }
    }
  },
  sicbo_b52: {
    name: 'SICBO B52', category: 'sicbo', play: 'https://play.b52.bid/',
    feeds: {
      tx: { url: 'https://api.wsmt8g.cc/v2/history/getLastResult?gameId=ktrng_3996&size=100&tableId=39961215743193&curPage=1', kind: 'sicbo', fetchGap: 3500, timeout: 6000 }
    }
  },
  baccarat: {
    name: 'BACCARAT LIVE', category: 'khac', play: 'https://bcrsexy.onrender.com/',
    feeds: {}
  },
  xoso: {
    name: 'XỔ SỐ 3 MIỀN', category: 'khac', play: 'https://xosodaiphat.com/',
    feeds: {}
  }
};
const BACCARAT_API_URL = process.env.BACCARAT_API_URL || 'https://matched-jewel-challenge-perfume.trycloudflare.com/api/bcr';
const BACCARAT_FALLBACK_URL = process.env.BACCARAT_FALLBACK_URL || 'https://bcrsexy.onrender.com/api/baccarat';
const XOSO_API_URL = process.env.XOSO_API_URL || 'https://module-thehun-barry-determined.trycloudflare.com/xoso/api/xoso?mien=all';
const XOSO_HISTORY_URL = process.env.XOSO_HISTORY_URL || 'https://module-thehun-barry-determined.trycloudflare.com/xoso/api/xoso/history';

/* ---------------- helpers ---------------- */
function json(res, code, obj, req) {
  const payload = (code >= 400 && obj && typeof obj === 'object' && obj.ok === false && !obj.trace)
    ? Object.assign({}, obj, { trace: crypto.randomBytes(4).toString('hex') })
    : obj;
  let body = Buffer.from(JSON.stringify(payload));
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Vary': 'Accept-Encoding'
  };
  const matchedOrigin = req ? isAllowedCorsOrigin(String(req.headers.origin || '')) : '';
  if (matchedOrigin) {
    headers['Access-Control-Allow-Origin'] = matchedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Vary'] = 'Origin, Accept-Encoding';
  }
  if (req && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 512) {
    body = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(code, headers);
  res.end(body);
}

function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function secretReady() { return KEY_SECRET.length >= 32; }
const EPHEMERAL_SEAL_ROOT = crypto.randomBytes(32);
function getSealKeyForReq(req) {
  const us = getUserSession(req);
  const idPart = us ? ('u:' + us.user.username) : ('k:' + String(req.headers['x-tt-key'] || '').trim().toUpperCase() + ':' + String(req.headers['x-tt-device'] || '').trim().toUpperCase());
  const bucket = Math.floor(Date.now() / (30 * 60 * 1000));
  return crypto.createHmac('sha256', EPHEMERAL_SEAL_ROOT).update(idPart + '|' + bucket).digest();
}
function isHttpsRequest(req) {
  if (!req) return false;
  if (req.socket && req.socket.encrypted) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const cfVis = String(req.headers['cf-visitor'] || '').toLowerCase();
  if (cfVis.includes('"https"')) return true;
  return false;
}
function isSecureSealTransport(req) {
  if (!req) return false;
  const host = String(req.headers.host || '').trim();
  return !!(isHttpsRequest(req) || /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) || process.env.REQUIRE_SEAL === '1');
}
function jsonSealed(res, code, obj, req) {
  if (isSecureSealTransport(req) && (!req || req.headers['x-tm-seal'] !== '1')) {
    return json(res, 403, { ok: false, error: 'seal-required' }, req);
  }
  if (req && req.headers['x-tm-seal'] === '1') {
    const key = getSealKeyForReq(req);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const combined = Buffer.concat([enc, tag]);
    return json(res, code, { sealed: 1, iv: iv.toString('base64'), ct: combined.toString('base64') }, req);
  }
  return json(res, code, obj, req);
}
function signPayload(payload) {
  if (!secretReady()) return '';
  return crypto.createHmac('sha256', KEY_SECRET).update(String(payload)).digest('hex').slice(0, 16).toUpperCase();
}

function parseKey(key) {
  const raw = String(key || '').trim().toUpperCase().replace(/\s+/g, '');
  // New opaque 12-character keys are random, server-recorded and expire by DB metadata.
  if (/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(raw)) {
    const row = readIssuedKeys().find((item) => String(item.key || '').toUpperCase() === raw);
    if (!row || row.blocked) return null;
    const exp = new Date(row.expiresAt || 0);
    const days = Number(row.days || 30);
    const planCode = String(row.planCode || (days >= 365 ? '3' : days >= 90 ? '2' : '1'));
    if (!Number.isFinite(exp.getTime())) return null;
    return { key: raw, planCode, exp: exp.toISOString(), valid: exp.getTime() > Date.now(), opaque: true };
  }
  const m = raw.match(/^TT-([0-9])(\d{6})-([A-Z0-9]{4})-([A-F0-9]{16})$/);
  if (!m || !secretReady()) return null;
  const payload = m[1] + m[2] + m[3];
  if (!crypto.timingSafeEqual(Buffer.from(signPayload(payload)), Buffer.from(m[4]))) return null;
  const y = 2000 + parseInt(m[2].slice(0, 2), 10);
  const mo = parseInt(m[2].slice(2, 4), 10);
  const d = parseInt(m[2].slice(4, 6), 10);
  const exp = new Date(y, mo - 1, d, 23, 59, 59);
  if (exp.getFullYear() !== y || exp.getMonth() !== mo - 1 || exp.getDate() !== d) return null;
  return { key: raw, planCode: m[1], exp: exp.toISOString(), valid: exp.getTime() > Date.now() };
}

function validRequestKey(req) {
  if (!sameOrigin(req)) return false;
  const us = getUserSession(req);
  if (us && !us.user.blocked) {
    const expMs = us.user.expiresAt ? new Date(us.user.expiresAt).getTime() : 0;
    if (Number.isFinite(expMs) && expMs > Date.now()) return true;
  }
  const key = String(req.headers['x-tt-key'] || '').trim().toUpperCase();
  const deviceId = String(req.headers['x-tt-device'] || '').trim().toUpperCase();
  const info = parseKey(key);
  if (!info || !info.valid || !/^[A-Z0-9-]{12,80}$/.test(deviceId)) return false;
  const record = readIssuedKeys().find((row) => String(row.key || '').toUpperCase() === key);
  return !!(record && !record.blocked && record.deviceId && record.deviceId === deviceId);
}

const SALT = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function salt4() { let o = ''; for (let i = 0; i < 4; i++) o += SALT[crypto.randomInt(0, SALT.length)]; return o; }

function makeKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let key = '';
  for (let i = 0; i < 12; i++) key += alphabet[crypto.randomInt(0, alphabet.length)];
  return key;
}


/* ---------------- security: ephemeral rate limits + admin sessions ---------------- */
const adminSessions = new Map();
const rateBuckets = new Map();
const blockedUntil = new Map();
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
function normalizeIp(ip) {
  const s = String(ip || '').trim();
  return s.startsWith('::ffff:') ? s.slice(7) : s;
}
function isTrustedProxyIp(ip) {
  const n = normalizeIp(ip);
  return n === '127.0.0.1' || n === '::1' || n.startsWith('10.') ||
    n.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(n);
}
async function lookupIpGeo(ip) {
  const n = normalizeIp(ip);
  if (!n || n === 'unknown' || isTrustedProxyIp(n)) {
    return { location: 'Mạng nội bộ / Local', isp: 'Local' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1800);
  try {
    const r = await fetch('https://ipwho.is/' + encodeURIComponent(n), { signal: ctrl.signal });
    const j = await r.json();
    if (j && j.success) {
      const parts = [j.city, j.region, j.country].filter(Boolean);
      const isp = (j.connection && (j.connection.isp || j.connection.org)) || '';
      return { location: parts.join(', ') || 'Không xác định', isp };
    }
  } catch (e) {}
  finally { clearTimeout(timer); }
  return { location: 'Không xác định', isp: '' };
}
function clientAddress(req) {
  const remote = normalizeIp((req.socket && req.socket.remoteAddress) || '');
  const trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_CLOUDFLARE === '1' || isTrustedProxyIp(remote);
  if (trustProxy) {
    const cfIp = normalizeIp(req.headers['cf-connecting-ip'] || '');
    if (cfIp) return cfIp;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(normalizeIp).filter(Boolean);
    if (xff.length) return xff[0];
  }
  return remote || 'unknown';
}
function rateAllowed(req, scope, limit, windowMs) {
  const now = Date.now(), key = scope + ':' + clientAddress(req);
  const blocked = blockedUntil.get(key) || 0;
  if (blocked > now) return false;
  let b = rateBuckets.get(key);
  if (!b || now - b.start >= windowMs) b = { start: now, count: 0 };
  b.count++;
  rateBuckets.set(key, b);
  if (b.count > limit) return false;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (now - v.start > 3600000) rateBuckets.delete(k);
  }
  return true;
}
function recordFailedLogin(req) {
  const failKey = 'login-fail:' + clientAddress(req), banKey = 'login:' + clientAddress(req), now = Date.now();
  let b = rateBuckets.get(failKey);
  if (!b || now - b.start > 15 * 60 * 1000) b = { start: now, count: 0 };
  b.count++; rateBuckets.set(failKey, b);
  if (b.count >= 8) { blockedUntil.set(banKey, now + 15 * 60 * 1000); rateBuckets.delete(failKey); }
}
const captchaStore = new Map(); // id -> { code, ip, expires }
const ddosBurst = new Map(); // ip -> { start, count }

function antiDdosAllowed(req) {
  const ip = clientAddress(req);
  const now = Date.now();
  const banKey = 'ddos-ban:' + ip;
  if ((blockedUntil.get(banKey) || 0) > now) return false;
  let b = ddosBurst.get(ip);
  if (!b || now - b.start >= 10000) b = { start: now, count: 0 };
  b.count++;
  ddosBurst.set(ip, b);
  if (b.count > 65) {
    blockedUntil.set(banKey, now + 5 * 60 * 1000);
    ddosBurst.delete(ip);
    return false;
  }
  if (ddosBurst.size > 5000) {
    for (const [k, v] of ddosBurst) if (now - v.start > 30000) ddosBurst.delete(k);
  }
  return true;
}

const PNG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(pngCrc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crc]);
}
const BITMAP_FONT_5X7 = {
  A:['01110','10001','10001','11111','10001','10001','10001'],
  B:['11110','10001','10001','11110','10001','10001','11110'],
  C:['01110','10001','10000','10000','10000','10001','01110'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],
  F:['11111','10000','10000','11110','10000','10000','10000'],
  G:['01110','10001','10000','10111','10001','10001','01110'],
  H:['10001','10001','10001','11111','10001','10001','10001'],
  J:['00111','00010','00010','00010','10010','10010','01100'],
  K:['10001','10010','10100','11000','10100','10010','10001'],
  L:['10000','10000','10000','10000','10000','10000','11111'],
  M:['10001','11011','10101','10101','10001','10001','10001'],
  N:['10001','11001','10101','10011','10001','10001','10001'],
  P:['11110','10001','10001','11110','10000','10000','10000'],
  Q:['01110','10001','10001','10001','10101','10010','01101'],
  R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'],
  T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['10001','10001','10001','10001','10001','10001','01110'],
  V:['10001','10001','10001','10001','10001','01010','00100'],
  W:['10001','10001','10001','10101','10101','11011','10001'],
  X:['10001','10001','01010','00100','01010','10001','10001'],
  Y:['10001','10001','01010','00100','00100','00100','00100'],
  Z:['11111','00001','00010','00100','01000','10000','11111'],
  '2':['01110','10001','00001','00110','01000','10000','11111'],
  '3':['11110','00001','00001','01110','00001','00001','11110'],
  '4':['10010','10010','10010','11111','00010','00010','00010'],
  '5':['11111','10000','11110','00001','00001','10001','01110'],
  '6':['01110','10000','10000','11110','10001','10001','01110'],
  '7':['11111','00001','00010','00100','01000','01000','01000'],
  '8':['01110','10001','10001','01110','10001','10001','01110'],
  '9':['01110','10001','10001','01111','00001','00001','01110']
};
function generateHardCaptcha(ip) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[crypto.randomInt(0, chars.length)];
  const id = crypto.randomBytes(12).toString('hex');
  captchaStore.set(id, { code, ip, expires: Date.now() + 3 * 60 * 1000 });
  if (captchaStore.size > 2000) {
    const now = Date.now();
    for (const [k, v] of captchaStore) if (v.expires < now) captchaStore.delete(k);
  }

  const w = 180, h = 58;
  const stride = 1 + w * 3;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    for (let x = 0; x < w; x++) {
      const p = rowOff + 1 + x * 3;
      raw[p] = 10 + ((x + y) % 14);
      raw[p + 1] = 16 + ((x * 2 + y) % 18);
      raw[p + 2] = 34 + ((x + y * 2) % 24);
    }
  }
  const setPx = (x, y, r, g, b) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || xi >= w || yi < 0 || yi >= h) return;
    const p = yi * stride + 1 + xi * 3;
    raw[p] = r; raw[p + 1] = g; raw[p + 2] = b;
  };
  const palette = [[253,224,71],[56,189,248],[251,113,133],[74,222,128],[192,132,252],[251,146,60]];
  for (let i = 0; i < 12; i++) {
    const col = palette[crypto.randomInt(0, palette.length)];
    const x1 = crypto.randomInt(0, w), y1 = crypto.randomInt(0, h);
    const x2 = crypto.randomInt(0, w), y2 = crypto.randomInt(0, h);
    const curve = crypto.randomInt(-14, 15);
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const bx = x1 + (x2 - x1) * t;
      const by = y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * curve;
      setPx(bx, by, col[0] >> 1, col[1] >> 1, col[2] >> 1);
    }
  }
  for (let i = 0; i < 220; i++) {
    const col = palette[crypto.randomInt(0, palette.length)];
    setPx(crypto.randomInt(0, w), crypto.randomInt(0, h), col[0], col[1], col[2]);
  }
  const wavePhase = crypto.randomInt(0, 628) / 100;
  for (let i = 0; i < code.length; i++) {
    const bmp = BITMAP_FONT_5X7[code[i]];
    if (!bmp) continue;
    const col = palette[crypto.randomInt(0, palette.length)];
    const cx = 24 + i * 31 + crypto.randomInt(-4, 5);
    const cy = 29 + crypto.randomInt(-5, 6);
    const angle = (crypto.randomInt(-26, 27) * Math.PI) / 180;
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    const scale = 4;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (bmp[r][c] !== '1') continue;
        const lx = (c - 2) * scale, ly = (r - 3) * scale;
        const rx = cx + lx * cosA - ly * sinA;
        const ry = cy + lx * sinA + ly * cosA + Math.sin((rx * 0.08) + wavePhase) * 2.5;
        for (let dy = -1; dy <= 2; dy++) {
          for (let dx = -1; dx <= 2; dx++) setPx(rx + dx, ry + dy, col[0], col[1], col[2]);
        }
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  return { id, image: 'data:image/png;base64,' + png.toString('base64') };
}

function readJsonBody(req, maxBytes) {
  const max = maxBytes || 8192;
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > max) { reject(new Error('body-too-large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype') ? undefined : v);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      }
      catch (e) { reject(new Error('invalid-json')); }
    });
    req.on('error', reject);
  });
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function adminAuthFile() { return path.join(DATA, 'admin-auth.json'); }
function readAdminOverride() {
  try { return JSON.parse(fs.readFileSync(adminAuthFile(), 'utf8')); } catch (e) { return null; }
}
function passwordMatches(pass) {
  const override = readAdminOverride();
  if (override && override.salt && override.hash) {
    const calc = crypto.scryptSync(String(pass), Buffer.from(override.salt, 'hex'), 64);
    const expected = Buffer.from(override.hash, 'hex');
    return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
  }
  const envHash = String(process.env.ADMIN_PASSWORD_HASH || '').trim();
  if (envHash.startsWith('scrypt$')) {
    const parts = envHash.split('$');
    if (parts.length === 3) {
      try {
        const salt = Buffer.from(parts[1], 'hex');
        const expected = Buffer.from(parts[2], 'hex');
        const calc = crypto.scryptSync(String(pass), salt, expected.length);
        return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
      } catch (e) { return false; }
    }
  }
  if (!ADMIN_PASS) return false;
  const a = Buffer.from(String(pass)); const b = Buffer.from(ADMIN_PASS);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function base32ToBuf(b32) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, val = 0;
  const out = [];
  const clean = String(b32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  for (let i = 0; i < clean.length; i++) {
    const idx = alpha.indexOf(clean[i]);
    if (idx < 0) continue;
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function verifyTotp(code, secret) {
  const sec = String(secret || '').trim();
  if (!sec) return true;
  const tok = String(code || '').trim();
  if (!/^\d{6}$/.test(tok)) return false;
  const key = base32ToBuf(sec);
  if (!key.length) return false;
  const step = Math.floor(Date.now() / 30000);
  for (let w = -1; w <= 1; w++) {
    const ctr = Buffer.alloc(8);
    ctr.writeUInt32BE(Math.floor((step + w) / 0x100000000), 0);
    ctr.writeUInt32BE((step + w) >>> 0, 4);
    const hmac = crypto.createHmac('sha1', key).update(ctr).digest();
    const off = hmac[hmac.length - 1] & 0x0f;
    const bin = ((hmac[off] & 0x7f) << 24) | ((hmac[off + 1] & 0xff) << 16) | ((hmac[off + 2] & 0xff) << 8) | (hmac[off + 3] & 0xff);
    if (String(bin % 1000000).padStart(6, '0') === tok) return true;
  }
  return false;
}
function adminAuditFile() { return path.join(DATA, 'admin-audit.json'); }
function readAdminAudit() {
  try { const j = JSON.parse(fs.readFileSync(adminAuditFile(), 'utf8')); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
function logAdmin(req, action, detail) {
  try {
    const rows = readAdminAudit();
    rows.push({
      at: Date.now(),
      action: String(action || 'unknown').slice(0, 60),
      ip: req ? clientAddress(req) : '',
      ua: req ? String(req.headers['user-agent'] || '').slice(0, 140) : '',
      detail: detail ? String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : ''
    });
    fs.writeFileSync(adminAuditFile(), JSON.stringify(rows.slice(-500)));
  } catch (e) {}
}
function sessionToken(req) { return cookies(req).tt_admin || ''; }
function getAdminSession(req) {
  const token = sessionToken(req), item = token && adminSessions.get(token);
  if (!item) return null;
  const now = Date.now();
  if (item.expires < now || (now - item.created) > 2 * 60 * 60 * 1000) {
    adminSessions.delete(token);
    return null;
  }
  item.expires = Math.min(item.created + 2 * 60 * 60 * 1000, now + 45 * 60 * 1000);
  return { token, item };
}
function isAllowedCorsOrigin(origin) {
  if (!origin) return '';
  const list = String(process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : '';
}
function sameOrigin(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = req.headers.origin;
  if (origin) {
    if (isAllowedCorsOrigin(origin)) return true;
    try { return new URL(origin).host.toLowerCase() === host; } catch (e) { return false; }
  }
  const referer = req.headers.referer;
  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (isAllowedCorsOrigin(refUrl.origin)) return true;
      return refUrl.host.toLowerCase() === host;
    } catch (e) { return false; }
  }
  const sfs = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'same-site' && sfs !== 'none') return false;
  return true;
}
function setAdminCookie(req, res, token, clear) {
  const secure = isHttpsRequest(req);
  const value = clear ? 'tt_admin=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0' :
    'tt_admin=' + encodeURIComponent(token) + '; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=' + Math.floor(ADMIN_SESSION_MS / 1000) + (secure ? '; Secure' : '');
  res.setHeader('Set-Cookie', value);
}
function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), usb=(), picture-in-picture=(self)');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://img.vietqr.io; media-src 'self' blob:; connect-src 'self'; frame-src https:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
  if (isHttpsRequest(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
function keyDbFile() { return path.join(DATA, 'danh-sach-key.json'); }
function readIssuedKeys() {
  try { const j = JSON.parse(fs.readFileSync(keyDbFile(), 'utf8')); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
function writeIssuedKeys(rows) { fs.writeFileSync(keyDbFile(), JSON.stringify(rows.slice(-3000))); }


/* ---------------- Telegram Bot (Deposit Order Alerts Only) ---------------- */
const TG_BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TG_ADMIN_CHAT_ID = String(process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
function activeTgBot() {
  const sc = readSiteConfig();
  return {
    token: String(sc.tgBotToken || TG_BOT_TOKEN || '').trim(),
    username: String(sc.tgBotUsername || process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, ''),
    adminChatId: String(sc.tgAdminChatId || TG_ADMIN_CHAT_ID || '').trim(),
    webUrl: String(sc.webUrl || '').trim()
  };
}
const tgLastMsgByChat = new Map();
const tgActiveGameWatch = new Map();

function stripBtnStyles(payload) {
  if (!payload || !payload.reply_markup || !Array.isArray(payload.reply_markup.inline_keyboard)) return payload;
  const copy = Object.assign({}, payload, {
    reply_markup: Object.assign({}, payload.reply_markup, {
      inline_keyboard: payload.reply_markup.inline_keyboard.map((row) =>
        row.map((b) => {
          const nb = Object.assign({}, b);
          delete nb.style;
          return nb;
        })
      )
    })
  });
  return copy;
}

async function tgApiRaw(token, method, payload) {
  if (!token) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 28000);
  try {
    const r = await fetch('https://api.telegram.org/bot' + encodeURIComponent(token) + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal
    });
    const txt = await r.text();
    try { return JSON.parse(txt); } catch (e) { return { ok: r.ok, status: r.status }; }
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tgApi(token, method, payload) {
  let res = await tgApiRaw(token, method, payload);
  if (res && res.ok) return res;
  if (payload && payload.reply_markup && Array.isArray(payload.reply_markup.inline_keyboard)) {
    const noStyle = stripBtnStyles(payload);
    res = await tgApiRaw(token, method, noStyle);
    if (res && res.ok) return res;
    if (noStyle.parse_mode) {
      const plain = Object.assign({}, noStyle);
      delete plain.parse_mode;
      res = await tgApiRaw(token, method, plain);
      if (res && res.ok) return res;
    }
  } else if (payload && payload.parse_mode) {
    const plain = Object.assign({}, payload);
    delete plain.parse_mode;
    res = await tgApiRaw(token, method, plain);
    if (res && res.ok) return res;
  }
  return res;
}

async function deleteTgMsgSafe(token, chatId, msgId) {
  if (!token || !chatId || !msgId) return;
  try { await tgApiRaw(token, 'deleteMessage', { chat_id: chatId, message_id: msgId }); } catch (e) {}
}

async function sendFreshTgMessage(cfg, chatId, payload, explicitOldMsgId) {
  const key = String(chatId);
  const isPhoto = !!(payload && payload.photo);
  if (explicitOldMsgId && !isPhoto) {
    const editPayload = Object.assign({}, payload, { chat_id: chatId, message_id: explicitOldMsgId });
    const editRes = await tgApi(cfg.token, 'editMessageText', editPayload);
    if (editRes && (editRes.ok || String(editRes.description || '').toLowerCase().includes('message is not modified'))) {
      tgLastMsgByChat.set(key, explicitOldMsgId);
      return editRes.ok ? editRes : { ok: true, result: { message_id: explicitOldMsgId } };
    }
  }
  const method = isPhoto ? 'sendPhoto' : 'sendMessage';
  const sendPayload = Object.assign({}, payload, { chat_id: chatId });
  delete sendPayload.message_id;
  const res = await tgApi(cfg.token, method, sendPayload);
  if (res && res.ok && res.result && res.result.message_id) {
    tgLastMsgByChat.set(key, res.result.message_id);
  }
  return res;
}
function resolveTgChannelTarget(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^-?\d+$/.test(s)) return s;
  if (s.startsWith('@')) return s;
  const m = s.match(/t\.me\/([A-Za-z0-9_]+)/i);
  if (m && m[1] && !m[1].startsWith('+')) return '@' + m[1];
  return '';
}
async function broadcastDepositSuccess(u, ord, credit, methodLabel, newBalance) {
  const cfg = activeTgBot();
  const sc = readSiteConfig();
  const bank = readBankConfig();
  if (!cfg.token) return false;
  const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const uidDisp = String((u && (u.telegramChatId || u.chatId || u.uid || u.username)) || ord.tgChatId || ord.uid || '');
  const ordShort = String(ord.id || ord.code || '').slice(-6).toUpperCase();
  const balDisp = newBalance != null ? Number(newBalance).toLocaleString('vi-VN') + ' VNĐ' : 'Đã cập nhật';
  const text = [
    '🧾 <b>SPIDERMAN • NẠP TIỀN ĐÃ XÁC NHẬN</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🔖 Mã đơn: <code>#' + escHtmlTg(ordShort) + '</code> (<code>' + escHtmlTg(ord.code || '') + '</code>)',
    '🆔 User ID: <code>' + escHtmlTg(uidDisp) + '</code>',
    '💵 Số tiền nhận: <b>+' + Number(credit || 0).toLocaleString('vi-VN') + ' VNĐ</b>',
    '💰 Số dư mới: <b>' + escHtmlTg(balDisp) + '</b>',
    '🏛️ Ngân hàng: <b>' + escHtmlTg(bank.bankId || 'Bank') + '</b>',
    '⚡ Hình thức: <b>' + escHtmlTg(methodLabel || 'Auto') + '</b>',
    '🕒 Thời gian: <i>' + escHtmlTg(nowStr) + '</i>'
  ].join('\n');

  const keyboard = [];
  if (sc.supportUrl && /^https?:\/\//i.test(sc.supportUrl)) {
    keyboard.push([{ text: '👨‍💻 Admin hỗ trợ', url: sc.supportUrl }]);
  }

  const targets = new Set();
  if (cfg.adminChatId) targets.add(String(cfg.adminChatId).trim());
  const billTarget = resolveTgChannelTarget(sc.billChannelChatId || sc.billChannelUrl);
  if (billTarget) targets.add(billTarget);
  String(sc.notifyChatIds || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).forEach((id) => targets.add(id));

  const jobs = [];
  for (const chatId of targets) {
    const payload = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    };
    if (keyboard.length) payload.reply_markup = { inline_keyboard: keyboard };
    jobs.push(tgApi(cfg.token, 'sendMessage', payload).catch(() => null));
  }
  await Promise.all(jobs);
  return true;
}

async function sendTelegramAdmin(text) {
  const cfg = activeTgBot();
  if (!cfg.token || !cfg.adminChatId) return false;
  const res = await tgApi(cfg.token, 'sendMessage', {
    chat_id: cfg.adminChatId, text: String(text || ''), disable_web_page_preview: true
  });
  return !!(res && res.ok);
}

const tgLinkTokens = new Map(); // token -> { username, expires }
const tgPendingLink = new Map(); // chatId -> { username, token, expires }
const linkOtpStore = new Map(); // username -> { otp, chatId, tgUser, phone, expires }
const tgPendingOtpUsers = new Map(); // chatId -> { username, expires }
const otpStore = new Map();
const otpLinkTokens = new Map(); // username -> { otp, expires }
let tgPollOffset = 0;
const TG_BDSD_CHAT_ID = String(process.env.TG_BDSD_CHAT_ID || '-1003806492891').trim();
const processedBdsdMsgs = new Set();
const bdsdStatus = {
  configured: false,
  connected: false,
  username: '',
  lastPollAt: 0,
  lastMsgAt: 0,
  lastMsgPreview: '',
  lastError: null
};

function parseBdsdMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;
  // Khớp biến động số dư cộng tiền (+15.000 VND, +15,000đ, GD +15.000...) - bỏ qua tiền trừ (-)
  const amtMatch = text.match(/(?:\+|GD\s*\+?\s*|nhận\s*\+?\s*|cộng\s*\+?\s*)([0-9][0-9.,]*)\s*(?:VND|VNĐ|Đ|D)?(?=$|[\s.,;!?])/i);
  if (!amtMatch) return null;
  const amount = Math.round(Number(String(amtMatch[1]).replace(/[.,]/g, '')));
  if (!Number.isFinite(amount) || amount < 1000 || amount > 500000000) return null;
  const ndMatch = text.match(/(?:ND|Nội dung|Noi dung)\s*:\s*([\s\S]+)/i);
  const ndText = ndMatch ? ndMatch[1].trim() : text;
  return { amount, ndText, ndUpper: ndText.toUpperCase(), fullUpper: text.toUpperCase() };
}

const ORDER_TTL_MS = 5 * 60 * 1000;
function expirePendingOrders(orders) {
  const now = Date.now();
  let changed = false;
  for (const o of orders) {
    if (!o || o.status !== 'pending') continue;
    const exp = Number(o.expiresAt || (Number(o.createdAt || 0) + ORDER_TTL_MS));
    if (Number.isFinite(exp) && now > exp) {
      o.status = 'expired';
      o.expiredAt = now;
      changed = true;
    }
  }
  return changed;
}

async function processBdsdText(rawText, meta) {
  const m = meta || {};
  const msgKey = m.messageId ? (String(m.chatId || '') + ':' + String(m.messageId)) : '';
  if (msgKey && processedBdsdMsgs.has(msgKey)) return { ok: true, skipped: 'duplicate' };
  const parsed = parseBdsdMessage(rawText);
  if (!parsed) return { ok: true, skipped: 'no-amount' };

  const orders = readOrders();
  const expiredChanged = expirePendingOrders(orders);
  const nowMs = Date.now();
  const ord = parsed.amount >= 9999 ? orders.find((o) => {
    if (!o || o.status !== 'pending' || !o.code) return false;
    if (o.expiresAt && Number(o.expiresAt) <= nowMs) return false;
    const code = String(o.code).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) return false;
    const re = new RegExp('(?:^|[^A-Z0-9])' + code + '(?:$|[^A-Z0-9])');
    return re.test(parsed.ndUpper) || re.test(parsed.fullUpper);
  }) : null;
  if (!ord) {
    if (expiredChanged) writeOrders(orders);
    return { ok: true, skipped: 'no-matching-order', amount: parsed.amount };
  }

  const users = readUsers();
  const u = users.find((x) => x.username === ord.username);
  if (!u && !ord.tgChatId) return { ok: false, error: 'user-not-found' };

  if (msgKey) {
    processedBdsdMsgs.add(msgKey);
    if (processedBdsdMsgs.size > 2000) {
      const first = processedBdsdMsgs.values().next().value;
      processedBdsdMsgs.delete(first);
    }
  }

  const credit = parsed.amount;
  if (u) {
    u.walletBalance = Math.round(Number(u.walletBalance || 0)) + credit;
    u.totalDeposited = Math.round(Number(u.totalDeposited || 0)) + credit;
    writeUsers(users);
  }

  ord.expectedAmount = ord.amount;
  ord.amount = credit;
  ord.paidAmount = credit;
  ord.status = 'approved';
  ord.autoApproved = true;
  ord.approvedAt = Date.now();
  ord.bdsdRaw = String(rawText || '').slice(0, 300);
  writeOrders(orders);

  if (ord.tgChatId) {
    const bUsers = readTgBotUsers();
    let bu = bUsers.find((x) => String(x.chatId) === String(ord.tgChatId));
    if (!bu) bu = touchTgBotUser(ord.tgChatId, null);
    bu.walletBalance = Math.round(Number(bu.walletBalance || 0)) + credit;
    bu.totalDeposited = Math.round(Number(bu.totalDeposited || 0)) + credit;
    writeTgBotUsers(bUsers);
    const cfg = activeTgBot();
    if (cfg.token) {
      tgApi(cfg.token, 'sendMessage', {
        chat_id: bu.chatId, parse_mode: 'HTML',
        text: '✅ <b>NẠP TIỀN TỰ ĐỘNG THÀNH CÔNG!</b>\n• Cộng: <b>+' + credit.toLocaleString('vi-VN') + 'đ</b>\n• Số dư mới: <b>' + bu.walletBalance.toLocaleString('vi-VN') + 'đ</b>'
      }).catch(() => {});
    }
  }

  const _newBal = u ? u.walletBalance : (ord.tgChatId ? (readTgBotUsers().find((x) => String(x.chatId) === String(ord.tgChatId)) || {}).walletBalance : null);
  broadcastDepositSuccess(u || { username: ord.username, telegramChatId: ord.tgChatId }, ord, credit, 'Auto Đối Soát', _newBal).catch(() => {});
  return { ok: true, credited: true, username: (u ? u.username : ord.username), code: ord.code, amount: credit };
}

function normalizeToGramJsSession(raw) {
  const s = String(raw || '').trim();
  if (!s || s[0] !== '1') return s;
  try {
    const b64 = s.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const buf = Buffer.from(b64 + pad, 'base64');
    // Telethon IPv4 StringSession: 1B dcId + 4B ip + 2B port + 256B authKey = 263 bytes
    if (buf.length === 263) {
      const dcId = buf[0];
      const ipStr = buf[1] + '.' + buf[2] + '.' + buf[3] + '.' + buf[4];
      const ipBuf = Buffer.from(ipStr, 'utf8');
      const lenBuf = Buffer.alloc(2);
      lenBuf.writeUInt16BE(ipBuf.length, 0);
      const portBuf = buf.subarray(5, 7);
      const keyBuf = buf.subarray(7, 263);
      return '1' + Buffer.concat([Buffer.from([dcId]), lenBuf, ipBuf, portBuf, keyBuf]).toString('base64');
    }
  } catch (e) {}
  return s;
}

async function startBdsdUserbot() {
  const apiId = Number(String(process.env.TG_API_ID || '').trim());
  const apiHash = String(process.env.TG_API_HASH || '').trim();
  const rawSession = String(process.env.TG_USER_SESSION || '').trim();
  if (!Number.isFinite(apiId) || apiId <= 0 || !apiHash || !rawSession) {
    bdsdStatus.configured = false;
    bdsdStatus.connected = false;
    return;
  }
  bdsdStatus.configured = true;
  const sessionStr = normalizeToGramJsSession(rawSession);

  let TelegramClient, StringSession, NewMessage;
  try {
    ({ TelegramClient } = require('telegram'));
    ({ StringSession } = require('telegram/sessions'));
    ({ NewMessage } = require('telegram/events'));
  } catch (e) {
    bdsdStatus.lastError = 'missing-telegram-pkg: ' + (e && e.message ? e.message : String(e));
    return;
  }

  try {
    const client = new TelegramClient(new StringSession(sessionStr), apiId, apiHash, { connectionRetries: 5 });
    try { if (typeof client.setLogLevel === 'function') client.setLogLevel('none'); } catch (e) {}
    await client.connect();
    const okAuth = await client.checkAuthorization();
    if (!okAuth) {
      bdsdStatus.connected = false;
      bdsdStatus.lastError = 'TG_USER_SESSION không hợp lệ hoặc đã hết hạn';
      try { await client.disconnect(); } catch (e) {}
      return;
    }

    const me = await client.getMe().catch(() => null);
    bdsdStatus.connected = true;
    bdsdStatus.username = (me && me.username) ? String(me.username) : String((me && me.id) || 'userbot');
    bdsdStatus.lastError = null;

    await client.getDialogs({ limit: 50 }).catch(() => {});
    const targetClean = TG_BDSD_CHAT_ID.replace(/^-100/, '').replace(/^-/, '');

    const handleMsgObj = async (msg, rawChatHint) => {
      if (!msg) return;
      const text = String(msg.message || msg.text || '').trim();
      if (!text) return;
      bdsdStatus.lastMsgAt = Date.now();
      bdsdStatus.lastMsgPreview = text.slice(0, 80);
      await processBdsdText(text, {
        chatId: TG_BDSD_CHAT_ID || rawChatHint,
        messageId: String(msg.id || '')
      });
    };

    client.addEventHandler(async (event) => {
      try {
        const msg = event && event.message;
        if (!msg) return;
        const peer = msg.peerId || {};
        const rawChat = (event.chatId != null ? String(event.chatId) : '')
          || (peer.channelId != null ? String(peer.channelId) : '')
          || (peer.chatId != null ? String(peer.chatId) : '')
          || (peer.userId != null ? String(peer.userId) : '');
        const cleanChat = rawChat.replace(/^-100/, '').replace(/^-/, '');
        if (targetClean && cleanChat && cleanChat !== targetClean) return;
        await handleMsgObj(msg, rawChat);
      } catch (e) {
        bdsdStatus.lastError = e && e.message ? e.message : String(e);
      }
    }, new NewMessage({}));

    // Fallback poll mỗi 12s phòng trường hợp missed update từ bot bank trong nhóm
    setInterval(async () => {
      try {
        bdsdStatus.lastPollAt = Date.now();
        const targetId = Number(TG_BDSD_CHAT_ID);
        if (!Number.isFinite(targetId)) return;
        const msgs = await client.getMessages(targetId, { limit: 8 });
        if (Array.isArray(msgs)) {
          for (const m of msgs) await handleMsgObj(m, TG_BDSD_CHAT_ID);
        }
      } catch (e) {
        bdsdStatus.lastError = e && e.message ? e.message : String(e);
      }
    }, 12000).unref();
  } catch (e) {
    bdsdStatus.connected = false;
    bdsdStatus.lastError = e && e.message ? e.message : String(e);
  }
}

const tgInputState = new Map();
const tgPendingFeedbacks = new Map();
function tgBotUsersFile() { return path.join(DATA, 'tg-bot-users.json'); }
function readTgBotUsers() {
  try {
    const j = JSON.parse(fs.readFileSync(tgBotUsersFile(), 'utf8'));
    if (Array.isArray(j)) return j;
  } catch (e) {}
  return [];
}
function writeTgBotUsers(rows) { fs.writeFileSync(tgBotUsersFile(), JSON.stringify(rows.slice(-5000), null, 2)); }
function touchTgBotUser(chatId, from) {
  const list = readTgBotUsers();
  let rec = list.find((x) => String(x.chatId) === String(chatId));
  const uname = from && from.username ? String(from.username) : '';
  const fname = from ? [from.first_name, from.last_name].filter(Boolean).join(' ') : '';
  if (!rec) {
    rec = {
      chatId: String(chatId), tgUsername: uname, tgName: fname,
      walletBalance: 0, totalDeposited: 0, totalSpent: 0,
      planCode: '', planName: '', allowAutoBet: false, expiresAt: null,
      createdAt: Date.now(), lastSeen: Date.now()
    };
    list.push(rec);
  } else {
    if (uname) rec.tgUsername = uname;
    if (fname) rec.tgName = fname;
    rec.lastSeen = Date.now();
  }
  writeTgBotUsers(list);
  return rec;
}
function isTgAdmin(chatId, cfg) {
  return !!(cfg && cfg.adminChatId && String(chatId) === String(cfg.adminChatId));
}
function getTgVipInfo(chatId) {
  const botU = readTgBotUsers().find((x) => String(x.chatId) === String(chatId));
  if (botU && botU.expiresAt) {
    const expMs = new Date(botU.expiresAt).getTime();
    if (Number.isFinite(expMs) && expMs > Date.now()) {
      return {
        ok: true, botU, expMs,
        planName: botU.planName || (botU.planCode === '3' ? 'VĨNH VIỄN' : botU.planCode === '2' ? 'PRO MAX' : botU.planCode === '1' ? 'PRO' : 'VIP'),
        allowAutoBet: botU.allowAutoBet !== false
      };
    }
  }
  return { ok: false, botU: botU || null, planName: 'Chưa kích hoạt', allowAutoBet: false };
}
function buildTgMenuMarkup() {
  return { remove_keyboard: true };
}
function extractHexHash(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return '';
  const m = txt.match(/\b([a-fA-F0-9]{128}|[a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/);
  return m ? m[1].toLowerCase() : '';
}
function analyzeHexHash(rawHash) {
  const h = extractHexHash(rawHash);
  if (!h) return null;
  const len = h.length;
  const hashType = len === 32 ? 'MD5 (128-bit)'
    : len === 40 ? 'SHA-1 (160-bit)'
    : len === 64 ? 'SHA-256 (256-bit)'
    : 'SHA-512 (512-bit)';
  const bytes = [];
  for (let i = 0; i < len; i += 2) bytes.push(parseInt(h.slice(i, i + 2), 16));
  const sum = bytes.reduce((a, b) => a + b, 0);
  let ones = 0, xorAll = 0;
  for (const b of bytes) {
    xorAll ^= b;
    let x = b;
    while (x) { ones += x & 1; x >>= 1; }
  }
  const totalBits = bytes.length * 8;
  const freq = {};
  for (const ch of h) freq[ch] = (freq[ch] || 0) + 1;
  let entropy = 0;
  for (const k of Object.keys(freq)) {
    const p = freq[k] / len;
    entropy -= p * Math.log2(p);
  }
  let fnv = 2166136261;
  let fold = 0;
  for (let i = 0; i < bytes.length; i++) {
    fnv ^= bytes[i];
    fnv = Math.imul(fnv, 16777619) >>> 0;
    fold = (fold * 33 + bytes[i] + (bytes[bytes.length - 1 - i] << (i % 6))) >>> 0;
  }
  const d1 = ((fnv ^ bytes[0]) + bytes[Math.floor(bytes.length / 3)]) % 6 + 1;
  const d2 = (((fnv >> 8) ^ bytes[1]) + bytes[Math.floor((bytes.length * 2) / 3)] + (fold & 0xff)) % 6 + 1;
  const d3 = (((fnv >> 16) ^ xorAll) + sum + ((fold >> 8) & 0xff)) % 6 + 1;
  const diceSum = d1 + d2 + d3;

  const bitRatio = Math.round((ones / totalBits) * 1000) / 10;
  const highHex = h.split('').filter((c) => '89abcdef'.includes(c)).length;
  const lowHex = len - highHex;
  const nibbleScore = (highHex - lowHex) / len;

  const qSize = Math.max(1, Math.floor(bytes.length / 4));
  const qHead = bytes.slice(0, qSize * 2).reduce((a, b) => a + b, 0);
  const qTail = bytes.slice(qSize * 2).reduce((a, b) => a + b, 0);
  const qDelta = qTail - qHead;

  const v1 = diceSum >= 11 ? 1 : -1;
  const v2 = bitRatio >= 50 ? 1 : -1;
  const v3 = nibbleScore >= 0 ? 1 : -1;
  const v4 = qDelta >= 0 ? 1 : -1;
  const netScore = v1 * 1.6 + v2 * 1.1 + v3 * 1.0 + v4 * 0.9;
  const isTai = netScore >= 0;
  const agree = [v1, v2, v3, v4].filter((v) => (isTai ? v > 0 : v < 0)).length;
  const isChan = (diceSum + (xorAll & 1)) % 2 === 0;
  const conf = Math.min(94, Math.max(60, Math.round(58 + agree * 6.5 + Math.abs(diceSum - 10.5) * 1.8 + Math.abs(bitRatio - 50) * 0.35)));
  return {
    type: hashType,
    hash: h,
    dices: [d1, d2, d3],
    diceSum,
    side: isTai ? 'TÀI' : 'XỈU',
    parity: isChan ? 'CHẴN' : 'LẺ',
    conf,
    agree,
    entropy: entropy.toFixed(2),
    bitRatio,
    highHex,
    lowHex,
    byteSum: sum
  };
}
function formatHashAnalysisTg(a) {
  const sideBadge = a.side === 'TÀI' ? '🔴 <b>TÀI</b>' : '🔵 <b>XỈU</b>';
  const shortH = a.hash.length > 36 ? (a.hash.slice(0, 16) + '…' + a.hash.slice(-16)) : a.hash;
  return [
    '🔬 <b>PHÂN TÍCH MÃ HASH · SPIDERMAN AI</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🏷️ Nhận diện mã: <b>' + escHtmlTg(a.type) + '</b>',
    '🔑 Chuỗi Hash: <code>' + escHtmlTg(shortH) + '</code>',
    '🎲 Dự đoán: ' + sideBadge + ' · <b>' + a.parity + '</b>',
    '🎯 Xúc xắc: <code>' + a.dices.join('•') + '</code> (Tổng <b>' + a.diceSum + ' điểm</b>)',
    '📊 Tỉ lệ tin cậy: <b>' + a.conf + '%</b> (<code>' + buildTgConfBar(a.conf) + '</code>)',
    '<blockquote>🧠 <b>Phân tích 4 tầng:</b>\n• Đồng thuận: <b>' + a.agree + '/4 tầng</b> · Entropy: <code>' + a.entropy + '</code>\n• Bit 1: <code>' + a.bitRatio + '%</code> · Hex cao/thấp: <code>' + a.highHex + '/' + a.lowHex + '</code>\n💡 <i>Gửi tiếp mã Hash mới để phân tích liên tục, hoặc bấm <b>⬅️ Quay lại</b> để thoát.</i></blockquote>'
  ].join('\n');
}
function tgBtn(text, cb, style) {
  const b = { text, callback_data: cb };
  if (style) b.style = style;
  return b;
}
function tgUrlBtn(text, url, style) {
  const b = { text, url };
  if (style) b.style = style;
  return b;
}
let cachedTgBotMe = null;
async function getTgBotMe(token) {
  if (cachedTgBotMe && cachedTgBotMe.id) return cachedTgBotMe;
  const r = await tgApiRaw(token, 'getMe', {});
  if (r && r.ok && r.result) { cachedTgBotMe = r.result; return cachedTgBotMe; }
  return null;
}
async function verifyBotInRequiredGroup(cfg, reqChat) {
  const target = String(reqChat || '').trim();
  if (!target) return { ok: false, reason: 'Chưa cấu hình ID / Username kênh nhóm.' };
  const me = await getTgBotMe(cfg.token);
  const chatRes = await tgApiRaw(cfg.token, 'getChat', { chat_id: target });
  if (!chatRes || !chatRes.ok || !chatRes.result) {
    return {
      ok: false,
      reason: 'Bot chưa tham gia hoặc không tìm thấy kênh/nhóm (' + (chatRes && chatRes.description ? chatRes.description : 'Chat not found') + ').'
    };
  }
  const chatInfo = chatRes.result;
  let botStatus = 'unknown';
  if (me && me.id) {
    const mRes = await tgApiRaw(cfg.token, 'getChatMember', { chat_id: target, user_id: me.id });
    if (mRes && mRes.ok && mRes.result) botStatus = String(mRes.result.status || 'unknown');
    else botStatus = 'not_member';
  }
  const isAdmin = ['creator', 'administrator'].includes(botStatus);
  const isInChat = isAdmin || botStatus === 'member';
  return {
    ok: isInChat && (chatInfo.type !== 'channel' || isAdmin),
    isInChat,
    isAdmin,
    botStatus,
    botUsername: me && me.username ? '@' + me.username : 'Bot',
    chatTitle: chatInfo.title || '',
    chatUsername: chatInfo.username ? '@' + chatInfo.username : '',
    chatId: String(chatInfo.id || target),
    chatType: chatInfo.type || ''
  };
}
async function checkTgGroupMember(cfg, chatId) {
  const sc = readSiteConfig();
  const reqChat = String(sc.requiredGroupChatId || '').trim();
  if (!reqChat || isTgAdmin(chatId, cfg)) return { ok: true, required: false };
  const res = await tgApiRaw(cfg.token, 'getChatMember', { chat_id: reqChat, user_id: Number(chatId) || chatId });
  const status = res && res.ok && res.result ? String(res.result.status || '') : '';
  const isMember = ['creator', 'administrator', 'member'].includes(status) ||
    (status === 'restricted' && res.result.is_member !== false);
  const groupUsername = String(sc.requiredGroupUsername || (reqChat.startsWith('@') ? reqChat : '')).trim();
  let inviteUrl = String(sc.requiredGroupInviteUrl || '').trim();
  if (!inviteUrl && groupUsername.startsWith('@')) inviteUrl = 'https://t.me/' + groupUsername.slice(1);
  if (!inviteUrl && reqChat.startsWith('@')) inviteUrl = 'https://t.me/' + reqChat.slice(1);
  return {
    ok: isMember,
    required: true,
    reqChat,
    groupUsername,
    inviteUrl,
    apiError: res && !res.ok ? String(res.description || '') : ''
  };
}

function grantJoinBonusIfEligible(chatId) {
  const botUsers = readTgBotUsers();
  let bu = botUsers.find((x) => String(x.chatId) === String(chatId));
  if (!bu) bu = touchTgBotUser(chatId, null);
  if (bu.joinBonusClaimed) return { granted: false, bu };
  const nowMs = Date.now();
  const curExp = bu.expiresAt ? new Date(bu.expiresAt).getTime() : 0;
  const baseMs = curExp > nowMs ? curExp : nowMs;
  bu.expiresAt = new Date(baseMs + 30 * 60 * 1000).toISOString();
  if (!bu.planName) bu.planName = 'VIP Tân Thủ (+30p)';
  bu.allowAutoBet = true;
  bu.joinBonusClaimed = true;
  writeTgBotUsers(botUsers);
  return { granted: true, bu };
}

async function sendTgForceJoinPrompt(cfg, chatId, checkInfo, editMsgId) {
  const kb = [];
  if (checkInfo.inviteUrl) kb.push([tgUrlBtn('👉 Tham gia Kênh / Nhóm ngay', checkInfo.inviteUrl, 'primary')]);
  kb.push([tgBtn('✅ Tôi đã tham gia · Kiểm tra ngay', 'tg:verify_join', 'success')]);
  const dispName = checkInfo.groupUsername || checkInfo.reqChat || '';
  const text = [
    '🔒 <b>YÊU CẦU THAM GIA KÊNH / NHÓM SPIDERMAN AI</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '📢 Kênh / Nhóm: <b>' + escHtmlTg(dispName) + '</b>',
    '🆔 ID: <code>' + escHtmlTg(checkInfo.reqChat || '') + '</code>',
    (checkInfo.inviteUrl ? ('🔗 Link: ' + escHtmlTg(checkInfo.inviteUrl)) : ''),
    '<blockquote>🎁 <b>Ưu đãi thành viên mới:</b> Tham gia kênh/nhóm &amp; bấm xác minh bên dưới để mở khóa <b>Bot Spiderman</b> và nhận ngay <b>+30 phút sử dụng Tool VIP miễn phí!</b>\n💬 Hỗ trợ: @saiginh200</blockquote>'
  ].filter(Boolean).join('\n');
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}

async function sendTgMainCard(cfg, chatId, editMsgId) {
  const bu = touchTgBotUser(chatId, null);
  const vip = getTgVipInfo(chatId);
  const sc = readSiteConfig();
  const bal = Number(bu.walletBalance || 0).toLocaleString('vi-VN');
  const vipTxt = vip.ok
    ? ('🟢 <b>' + escHtmlTg(vip.planName) + '</b> (⏳ ' + new Date(vip.expMs).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ')')
    : '🔴 <b>Chưa kích hoạt</b>';
  const chNotif = sc.notifyChannelUrl || process.env.TG_NOTIFY_CHANNEL || '@THONGBAOSPIDERMAN';
  const chChat = sc.chatGroupUrl || process.env.TG_CHAT_GROUP || '@NHOMCHATSPIDERMAN';
  const chBill = sc.billChannelUrl || process.env.TG_BILL_CHANNEL || '@CHECKBILLSPIDERMAN';
  const text = [
    '🌟 <b>SPIDERMAN AI</b>',
    '⚡ <i>UY TÍN · TỐC ĐỘ · PHÂN TÍCH ĐA TẦNG</i>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '👋 Xin chào, <b>' + escHtmlTg(bu.tgName || ('User ' + chatId)) + '</b>!',
    '🆔 ID · <code>' + escHtmlTg(chatId) + '</code>',
    '🔐 Nick · ' + (bu.tgUsername ? '@' + escHtmlTg(bu.tgUsername) : '<i>Chưa có username</i>'),
    '💰 Số dư ví · <b>' + bal + 'đ</b>',
    '👑 Gói VIP · ' + vipTxt,
    '<blockquote>📢 Kênh thông báo: ' + escHtmlTg(chNotif) + '\n💬 Nhóm giao lưu: ' + escHtmlTg(chChat) + '\n🧾 Kênh check bill: ' + escHtmlTg(chBill) + '\n💡 Gửi trực tiếp mã MD5 (32 ký tự) hoặc SHA-256 (64 ký tự) vào chat để phân tích ngay!</blockquote>'
  ].join('\n');
  const kb = [
    [tgBtn('🎮 SẢNH GAME AI', 'tg:cats', 'success')],
    [tgBtn('👤 Hồ sơ', 'tg:profile', 'primary'), tgBtn('💎 Mua VIP', 'tg:shop', 'success')],
    [tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'primary'), tgBtn('🏦 Nạp ví QR', 'tg:deposit', 'success')],
    [tgBtn('🔬 Phân tích Hash', 'tg:ask:hash', 'primary'), tgBtn('📝 Feedback', 'tg:feedback', 'primary')],
    [tgBtn('❓ Hỗ trợ', 'tg:support', 'primary'), tgBtn('🔥 AUTO CƯỢC LC79', 'tg:autobet', 'success')]
  ];
  if (isTgAdmin(chatId, cfg)) kb.push([tgBtn('🛠 ADMIN PANEL', 'tg:adm:menu', 'danger')]);
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgNoVip(cfg, chatId, editMsgId) {
  const kb = [
    [tgBtn('💎 Mua Gói VIP Ngay', 'tg:shop', 'success'), tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'primary')],
    [tgBtn('🏦 Nạp Ví QR', 'tg:deposit', 'success'), tgBtn('🏠 Menu chính', 'tg:home', 'primary')]
  ];
  await sendFreshTgMessage(cfg, chatId, {
    parse_mode: 'HTML',
    text: '🔒 <b>TÀI KHOẢN CHƯA CÓ GÓI VIP</b>\n\n<blockquote>💡 Vui lòng <b>Mua Gói VIP</b> bằng số dư ví hoặc nhập <b>Giftcode</b> để mở khóa toàn bộ sảnh dự đoán AI, Baccarat Live, Xổ Số 3 Miền &amp; Auto Cược!</blockquote>',
    reply_markup: { inline_keyboard: kb }
  }, editMsgId);
}
function formatPkgShortLabel(pk) {
  if (pk.lifetime) return '♾️ Trọn đời';
  if (pk.days === 7) return '🌟 1 tuần';
  if (pk.days === 30) return '👑 1 tháng';
  if (pk.days === 90) return '💎 3 tháng';
  if (pk.days >= 3) return '🔥 ' + pk.days + ' ngày';
  return '⚡ ' + pk.days + ' ngày';
}
async function sendTgShopMenu(cfg, chatId, editMsgId) {
  const bu = touchTgBotUser(chatId, null);
  const pkgs = getPackages();
  const bal = Number(bu.walletBalance || 0).toLocaleString('vi-VN');
  const lines = [
    '💎 <b>MUA GÓI VIP · SPIDERMAN AI</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '💰 Số dư ví hiện tại: <b>' + bal + ' VNĐ</b>',
    '✨ <i>Chọn gói VIP phù hợp bên dưới (Full AI + Auto Cược):</i>'
  ];
  const kb = [];
  for (let i = 0; i < pkgs.length; i += 2) {
    const row = [];
    for (const pk of pkgs.slice(i, i + 2)) {
      row.push(tgBtn(formatPkgShortLabel(pk) + ' · ' + Number(pk.price).toLocaleString('vi-VN') + 'đ', 'tg:buy:' + pk.id, 'primary'));
    }
    kb.push(row);
  }
  kb.push([tgBtn('📜 LỊCH SỬ MUA GÓI', 'tg:pkg_history', 'primary')]);
  kb.push([tgBtn('🏦 Nạp Ví QR', 'tg:deposit', 'success'), tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'success')]);
  kb.push([tgBtn('🏠 QUAY LẠI MENU CHÍNH', 'tg:home', 'danger')]);
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: lines.join('\n'), reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgPackageHistory(cfg, chatId, editMsgId) {
  const rows = readOrders()
    .filter((x) => String(x.uid) === String(chatId) && x.status === 'purchased')
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 15);
  const lines = [
    '📜 <b>LỊCH SỬ MUA GÓI VIP</b>',
    '━━━━━━━━━━━━━━━━━━━━━━'
  ];
  if (!rows.length) {
    lines.push('<blockquote>📭 Bạn chưa có lịch sử mua gói nào.</blockquote>');
  } else {
    rows.forEach((o, i) => {
      const dt = new Date(o.createdAt || Date.now()).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      lines.push((i + 1) + '. <b>' + escHtmlTg(o.key || o.code) + '</b> · <b>' + Number(o.amount || 0).toLocaleString('vi-VN') + 'đ</b>\n   🕒 ' + escHtmlTg(dt) + ' · <code>' + escHtmlTg(o.code || '') + '</code>');
    });
  }
  const kb = [
    [tgBtn('💎 Mua Gói VIP', 'tg:shop', 'success'), tgBtn('🏠 Menu chính', 'tg:home', 'primary')]
  ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: lines.join('\n'), reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function buyTgPackage(cfg, chatId, pkgId) {
  const pkgs = getPackages();
  const pk = pkgs.find((x) => x.id === pkgId);
  if (!pk) return { ok: false, msg: '❌ Gói không tồn tại.' };
  const botUsers = readTgBotUsers();
  let bu = botUsers.find((x) => String(x.chatId) === String(chatId));
  if (!bu) bu = touchTgBotUser(chatId, null);
  const bal = Math.round(Number(bu.walletBalance || 0));
  if (bal < pk.price) {
    const missing = Math.max(0, pk.price - bal);
    const qrAmt = Math.max(10000, missing);
    return {
      ok: false, needTopup: true, pkg: pk, bal, missing, qrAmt,
      msg: [
        '⚠️ <b>SỐ DƯ KHÔNG ĐỦ ĐỂ MUA GÓI!</b>',
        '━━━━━━━━━━━━━━━━━━━━━━',
        '📦 Gói chọn: <b>' + escHtmlTg(pk.name) + '</b>',
        '💵 Giá gói: <b>' + Number(pk.price).toLocaleString('vi-VN') + 'đ</b>',
        '💰 Số dư hiện tại: <b>' + bal.toLocaleString('vi-VN') + 'đ</b>',
        '❗ Còn thiếu: <b>' + missing.toLocaleString('vi-VN') + 'đ</b>',
        '',
        '<blockquote>💡 Chọn <b>Nạp thêm tiền</b> vào ví hoặc bấm <b>Tạo QR thanh toán (' + qrAmt.toLocaleString('vi-VN') + 'đ)</b> ngay bên dưới!</blockquote>'
      ].join('\n')
    };
  }
  const nowMs = Date.now();
  bu.walletBalance = bal - pk.price;
  bu.totalSpent = Math.round(Number(bu.totalSpent || 0)) + pk.price;
  const curExp = bu.expiresAt ? new Date(bu.expiresAt).getTime() : 0;
  const base = new Date(curExp > nowMs ? curExp : nowMs);
  base.setDate(base.getDate() + pk.days);
  base.setHours(23, 59, 59, 999);
  bu.expiresAt = base.toISOString();
  bu.planCode = pk.planCode;
  bu.planName = pk.name;
  bu.allowAutoBet = !!pk.allowAutoBet;
  writeTgBotUsers(botUsers);

  const orders = readOrders();
  orders.push({
    id: 'pkg_' + crypto.randomBytes(6).toString('hex'),
    code: 'BUY-' + pk.id.toUpperCase(),
    username: 'tg_' + chatId, uid: String(chatId), amount: pk.price,
    status: 'purchased', key: pk.name,
    createdAt: nowMs, approvedAt: nowMs
  });
  writeOrders(orders);
  return {
    ok: true,
    msg: '🎉 <b>MUA GÓI THÀNH CÔNG!</b>\n• Gói: <b>' + escHtmlTg(pk.name) + '</b>\n• Hạn dùng: <b>' + base.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '</b>\n• Số dư còn lại: <b>' + bu.walletBalance.toLocaleString('vi-VN') + 'đ</b>'
  };
}
function buildEmvVietQr(bankId, accountNo, amount, addInfo) {
  const BINS = {
    MB: '970422', MBBANK: '970422', VCB: '970436', VIETCOMBANK: '970436',
    TCB: '970407', TECHCOMBANK: '970407', ACB: '970416', BIDV: '970418',
    VPB: '970432', VPBANK: '970432', TPB: '970423', TPBANK: '970423',
    VIB: '970441', STB: '970403', SACOMBANK: '970403', CTG: '970415', VIETINBANK: '970415'
  };
  const key = String(bankId || 'MB').trim().toUpperCase();
  const bin = BINS[key] || (/^\d{6}$/.test(key) ? key : '970422');
  const tlv = (tag, val) => tag + String(val.length).padStart(2, '0') + val;
  const bankInfo = tlv('00', bin) + tlv('01', String(accountNo || '').trim());
  const merchant = tlv('00', 'A000000727') + tlv('01', bankInfo) + tlv('02', 'QRIBFTTA');
  const payload =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', merchant) +
    tlv('53', '704') +
    tlv('54', String(Math.round(amount))) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', String(addInfo || ''))) +
    '6304';
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, '0');
}
function buildBankQrUrls(bank, amt, code) {
  const sepay = 'https://qr.sepay.vn/img?acc=' + encodeURIComponent(bank.accountNo) +
    '&bank=' + encodeURIComponent(bank.bankId) + '&amount=' + amt + '&des=' + encodeURIComponent(code);
  const emv = buildEmvVietQr(bank.bankId, bank.accountNo, amt, code);
  const qrServer = 'https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data=' + encodeURIComponent(emv);
  const vietqr = 'https://img.vietqr.io/image/' + encodeURIComponent(bank.bankId) + '-' + encodeURIComponent(bank.accountNo) +
    '-compact2.png?amount=' + amt + '&addInfo=' + encodeURIComponent(code) + '&accountName=' + encodeURIComponent(bank.accountName || '');
  const pref = String(process.env.QR_PROVIDER || 'sepay').toLowerCase();
  if (pref === 'emv') return [qrServer, sepay, vietqr];
  if (pref === 'vietqr') return [vietqr, sepay, qrServer];
  return [sepay, qrServer, vietqr];
}
async function sendTgDepositMenu(cfg, chatId, editMsgId) {
  const bank = readBankConfig();
  tgInputState.set(chatId, { mode: 'dep_amount', expires: Date.now() + 5 * 60 * 1000 });
  const text = [
    '🏦 <b>NẠP TIỀN VÀO TÀI KHOẢN VÍ</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🏛️ Ngân hàng: <b>' + escHtmlTg(bank.bankId) + '</b> · <code>' + escHtmlTg(bank.accountNo) + '</code>',
    '👤 Chủ TK: <b>' + escHtmlTg(bank.accountName) + '</b>',
    '',
    '<blockquote>💡 Nhập trực tiếp số tiền muốn nạp (tối thiểu <b>10.000đ</b>, VD: <code>10000</code>) hoặc chọn nhanh mệnh giá bên dưới!</blockquote>'
  ].join('\n');
  const kb = [
    [tgBtn('💵 10.000đ', 'tg:qr:10000', 'success'), tgBtn('💵 20.000đ', 'tg:qr:20000', 'success'), tgBtn('💵 50.000đ', 'tg:qr:50000', 'success')],
    [tgBtn('💎 100.000đ', 'tg:qr:100000', 'success'), tgBtn('💎 200.000đ', 'tg:qr:200000', 'success'), tgBtn('👑 500.000đ', 'tg:qr:500000', 'success')],
    [tgBtn('🏠 Quay lại', 'tg:home', 'danger')]
  ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function createTgDepositOrder(cfg, chatId, amount) {
  const amt = Math.round(Number(amount || 0));
  if (!Number.isFinite(amt) || amt < 10000) {
    tgInputState.set(chatId, { mode: 'dep_amount', expires: Date.now() + 5 * 60 * 1000 });
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '⚠️ Số tiền nạp tối thiểu là <b>10.000đ</b>. Vui lòng nhập lại (VD: <code>10000</code>):' });
    return;
  }
  const bank = readBankConfig();
  const code = 'TM' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const nowMs = Date.now();
  const orders = readOrders();
  const ord = {
    id: 'ord_' + crypto.randomBytes(6).toString('hex'),
    code, username: 'tg_' + chatId, tgChatId: String(chatId), uid: String(chatId),
    amount: amt, status: 'pending', createdAt: nowMs, expiresAt: nowMs + 15 * 60 * 1000
  };
  orders.push(ord);
  writeOrders(orders);

  const expStr = new Date(ord.expiresAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const caption = [
    '🧾 <b>THÔNG TIN CHUYỂN KHOẢN QR</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '👤 Chủ tài khoản: <b>' + escHtmlTg(bank.accountName) + '</b>',
    '🏛️ STK ' + escHtmlTg(bank.bankId) + ': <code>' + escHtmlTg(bank.accountNo) + '</code>',
    '💵 Số tiền: <b>' + amt.toLocaleString('vi-VN') + ' VNĐ</b>',
    '📝 Nội dung: <code>' + escHtmlTg(code) + '</code>',
    '🔖 Mã đơn: <code>#' + escHtmlTg(ord.id.slice(-6).toUpperCase()) + '</code>',
    '<blockquote>⏰ Hết hạn lúc <b>' + escHtmlTg(expStr) + '</b> (GMT+7).\n✅ Bot tự động đối soát và cộng tiền ngay khi khớp số tiền &amp; nội dung!</blockquote>'
  ].join('\n');
  const qrUrls = buildBankQrUrls(bank, amt, code);
  const replyMarkup = {
    inline_keyboard: [
      [tgBtn('🔄 Kiểm tra trạng thái', 'tg:chkord:' + ord.id, 'success')],
      [tgBtn('🏠 Về Menu', 'tg:home', 'primary')]
    ]
  };
  let sent = false;
  for (const qUrl of qrUrls) {
    const res = await sendFreshTgMessage(cfg, chatId, {
      photo: qUrl, caption, parse_mode: 'HTML', reply_markup: replyMarkup
    }, null).catch(() => null);
    if (res && res.ok) { sent = true; break; }
  }
  if (!sent) {
    await sendFreshTgMessage(cfg, chatId, { text: caption, parse_mode: 'HTML', reply_markup: replyMarkup }, null);
  }
  if (cfg.adminChatId) {
    await tgApi(cfg.token, 'sendMessage', {
      chat_id: cfg.adminChatId, parse_mode: 'HTML',
      text: '💳 <b>ĐƠN NẠP MỚI QUA BOT</b>\n• ID: <code>' + escHtmlTg(chatId) + '</code>\n• Mã: <code>' + escHtmlTg(code) + '</code>\n• Số tiền: <b>' + amt.toLocaleString('vi-VN') + 'đ</b>',
      reply_markup: { inline_keyboard: [[
        tgBtn('✅ DUYỆT +' + amt.toLocaleString('vi-VN') + 'đ', 'tg:adm:approve:' + ord.id, 'success'),
        tgBtn('❌ TỪ CHỐI', 'tg:adm:reject:' + ord.id, 'danger')
      ]] }
    }).catch(() => {});
  }
}
async function redeemTgGiftcode(chatId, rawInput) {
  const rawCode = String(rawInput || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(rawCode)) return { ok: false, msg: '❌ Mã Giftcode không đúng định dạng.' };
  const codes = readGiftcodes();
  const gc = codes.find((x) => String(x.code || '').toUpperCase() === rawCode);
  if (!gc) return { ok: false, msg: '❌ Mã Giftcode không tồn tại.' };
  if (gc.active === false) return { ok: false, msg: '🔒 Mã Giftcode này đang tạm khóa.' };
  const nowMs = Date.now();
  if (gc.startsAt && Number(gc.startsAt) > nowMs) return { ok: false, msg: '⏳ Mã Giftcode chưa đến giờ mở.' };
  if (gc.expiresAt && Number(gc.expiresAt) < nowMs) return { ok: false, msg: '⌛ Mã Giftcode đã hết hạn.' };
  const usedBy = Array.isArray(gc.usedBy) ? gc.usedBy : [];
  const actorId = 'tg_' + String(chatId);
  if (usedBy.includes(actorId)) return { ok: false, msg: '⚠️ Bạn đã sử dụng mã Giftcode này rồi.' };
  if (usedBy.length >= Math.max(1, Number(gc.maxUses || 1))) return { ok: false, msg: '⚠️ Mã Giftcode đã hết lượt sử dụng.' };

  const rewardMoney = Math.max(0, Math.round(Number(gc.rewardMoney || 0)));
  const rewardHours = Math.max(0, Number(gc.rewardHours || 0));
  const botUsers = readTgBotUsers();
  let bu = botUsers.find((x) => String(x.chatId) === String(chatId));
  if (!bu) bu = touchTgBotUser(chatId, null);
  if (rewardMoney > 0) bu.walletBalance = Math.round(Number(bu.walletBalance || 0)) + rewardMoney;
  if (rewardHours > 0) {
    const curExp = bu.expiresAt ? new Date(bu.expiresAt).getTime() : 0;
    bu.expiresAt = new Date((curExp > nowMs ? curExp : nowMs) + Math.round(rewardHours * 3600 * 1000)).toISOString();
    if (!bu.planName) bu.planName = 'VIP Giftcode';
    bu.allowAutoBet = true;
  }
  writeTgBotUsers(botUsers);

  usedBy.push(actorId);
  gc.usedBy = usedBy;
  if (!Array.isArray(gc.usedHistory)) gc.usedHistory = [];
  gc.usedHistory.push({ username: actorId, at: nowMs, via: 'telegram' });
  writeGiftcodes(codes);

  const rwParts = [];
  if (rewardMoney > 0) rwParts.push('+' + rewardMoney.toLocaleString('vi-VN') + 'đ vào Ví');
  if (rewardHours > 0) rwParts.push('+' + rewardHours + ' giờ VIP');
  return {
    ok: true,
    msg: '🎉 <b>ĐỔI GIFTCODE THÀNH CÔNG!</b>\n• Mã: <code>' + escHtmlTg(rawCode) + '</code>\n• Phần thưởng: <b>' + escHtmlTg(rwParts.join(' & ')) + '</b>\n• Số dư hiện tại: <b>' + Number(bu.walletBalance || 0).toLocaleString('vi-VN') + 'đ</b>'
  };
}
async function sendTgCategoryMenu(cfg, chatId, editMsgId) {
  const vip = getTgVipInfo(chatId);
  if (!vip.ok) { await sendTgNoVip(cfg, chatId, editMsgId); return; }
  const txCount = Object.keys(GAMES).filter((id) => (GAMES[id].category || 'taixiu') === 'taixiu').length;
  const sbCount = Object.keys(GAMES).filter((id) => GAMES[id].category === 'sicbo').length;
  const text = [
    '🎮 <b>SPIDERMAN AI — CHỌN DÒNG GAME</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '<blockquote>💡 Chọn sảnh trò chơi bên dưới để xem tín hiệu phân tích cầu AI trực tiếp theo thời gian thực!</blockquote>'
  ].join('\n');
  const kb = [
    [tgBtn('🎲 Tài Xỉu & MD5 (' + txCount + ' Sảnh)', 'tg:cat:taixiu', 'success')],
    [tgBtn('🏺 Sicbo (' + sbCount + ' Sảnh)', 'tg:cat:sicbo', 'primary')],
    [tgBtn('🃏 Baccarat Live', 'tg:game:baccarat', 'primary'), tgBtn('🎟️ Xổ Số 3 Miền', 'tg:game:xoso', 'primary')],
    [tgBtn('🔬 Phân tích Hash', 'tg:ask:hash', 'primary')],
    [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
  ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgGameList(cfg, chatId, cat, editMsgId) {
  const ov = readGameOverrides();
  const list = Object.keys(GAMES).filter((id) => {
    const g = GAMES[id];
    const o = ov[id] || {};
    return !o.hidden && (g.category || 'taixiu') === cat;
  });
  const kb = [];
  for (let i = 0; i < list.length; i += 2) {
    const row = [];
    for (const id of list.slice(i, i + 2)) {
      const icon = cat === 'sicbo' ? '🏺 ' : '🎲 ';
      row.push(tgBtn(icon + GAMES[id].name, 'tg:game:' + id, id === 'lc79' ? 'success' : 'primary'));
    }
    kb.push(row);
  }
  kb.push([tgBtn('⬅️ Chọn dòng game', 'tg:cats', 'primary'), tgBtn('🏠 Menu chính', 'tg:home', 'danger')]);
  const title = cat === 'sicbo'
    ? '🏺 <b>CHỌN SẢNH SICBO</b>\n<blockquote>💡 Bấm vào sảnh bất kỳ để mở Card Dự Đoán AI &amp; theo dõi cầu 8 phiên gần nhất.</blockquote>'
    : '🎲 <b>CHỌN SẢNH TÀI XỈU / MD5</b>\n<blockquote>💡 Bấm vào sảnh bất kỳ để mở Card Dự Đoán AI &amp; hiệu suất thuật toán 50 phiên.</blockquote>';
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: title, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
function buildTgConfBar(pct) {
  const n = Math.max(0, Math.min(10, Math.round(Number(pct || 50) / 10)));
  return '▓'.repeat(n) + '░'.repeat(10 - n);
}
async function sendTgPrediction(cfg, chatId, gameId, editMsgId, isDemo, selectedTable) {
  if (!isDemo) {
    const vip = getTgVipInfo(chatId);
    if (!vip.ok) { await sendTgNoVip(cfg, chatId); return; }
  }
  let out = '';
  if (gameId === 'baccarat') {
    await refreshBaccarat(false);
    const allTables = (baccaratCache && baccaratCache.tables) || [];
    const activeTables = allTables.filter(isActiveBaccaratTable);
    const ranked = activeTables.slice().sort((a, b) => Number(b.beautyScore || b.pct || 0) - Number(a.beautyScore || a.pct || 0));
    const goodTables = ranked.filter((t) => t.isGoodTable || Number(t.pct || 0) >= 66);
    const showList = (goodTables.length >= 2 ? goodTables : ranked).slice(0, 8);

    if (!selectedTable) {
      tgActiveGameWatch.delete(String(chatId));
      const lines = [
        '🃏 <b>BACCARAT LIVE · CHỌN BÀN ĐẸP</b>',
        '🌟 Bàn cầu đẹp: <b>' + goodTables.length + '</b> · Đang mở: <b>' + activeTables.length + '/' + allTables.length + ' bàn</b>',
        '━━━━━━━━━━━━━━━━━━━━━━'
      ];
      const kbBcr = [];
      if (!showList.length) {
        lines.push('<blockquote>⏳ Hiện chưa có bàn Baccarat nào mở cược hoặc đang bảo trì. Bấm <b>Quét lại</b> sau vài giây!</blockquote>');
      } else {
        lines.push('<blockquote>💡 Chọn một bàn bên dưới để AI chốt cửa &amp; theo dõi trực tiếp. Dữ liệu chạy ngầm 24/7!</blockquote>');
        showList.forEach((t) => {
          const tName = String(t.table || 'Bàn Live');
          const pctVal = Number(t.pct || 62);
          const beads = String(t.recent || '').slice(-6).split('').map((c) => c === 'B' ? '🔴' : (c === 'P' ? '🔵' : '🟢')).join('');
          lines.push('🟢 <b>' + escHtmlTg(tName) + '</b> · <b>' + pctVal + '%</b> · <i>' + escHtmlTg(t.cau || 'Đẹp') + '</i>' + (beads ? (' ' + beads) : ''));
          kbBcr.push([tgBtn('🃏 ' + tName + ' (' + pctVal + '%)', 'tg:bcr:table:' + tName.slice(0, 44), pctVal >= 70 ? 'success' : 'primary')]);
        });
      }
      kbBcr.push([tgBtn('🔄 Quét lại bàn đẹp', 'tg:game:baccarat', 'success'), tgBtn('⬅️ Quay lại', 'tg:cats', 'danger')]);
      kbBcr.push([tgBtn('🏠 Menu chính', 'tg:home', 'primary')]);
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: lines.join('\n'), reply_markup: { inline_keyboard: kbBcr } }, editMsgId);
      return;
    }

    const chosen = activeTables.find((t) => String(t.table || '') === String(selectedTable)) || ranked[0];
    if (!chosen) {
      await sendTgPrediction(cfg, chatId, 'baccarat', editMsgId, isDemo, null);
      return;
    }
    const chosenName = String(chosen.table || 'Bàn Live');
    if (!isDemo) tgActiveGameWatch.set(String(chatId), { gameId: 'baccarat', table: chosenName, msgId: editMsgId || null, at: Date.now() });
    const beads = String(chosen.recent || '').slice(-12).split('').map((c) => c === 'B' ? '🔴' : (c === 'P' ? '🔵' : '🟢')).join('');
    const badge = chosen.pick === 'B' ? '🔴 BANKER (CÁI)' : '🔵 PLAYER (CON)';
    const pctVal = Number(chosen.pct || 64);
    const lines = [
      '🃏 <b>CARD DỰ ĐOÁN · BACCARAT LIVE</b>',
      '🟢 Bàn đang chọn: <b>' + escHtmlTg(chosenName) + '</b> (<code>' + chosen.total + ' ván</code>)',
      '━━━━━━━━━━━━━━━━━━━━━━',
      (beads ? ('📜 12 ván gần: ' + beads) : ''),
      '<blockquote>' + [
        '🎯 Chốt cửa: <b>' + badge + '</b>',
        '📊 Tin cậy: <code>' + buildTgConfBar(pctVal) + '</code> <b>' + pctVal + '%</b>',
        '🧠 Nhịp cầu: <i>' + escHtmlTg(chosen.cau || 'ĐANG PHÂN TÍCH') + '</i>',
        (chosen.predStats && chosen.predStats.total >= 3) ? ('📈 Chuẩn bàn: <b>' + chosen.predStats.rate + '%</b> (<code>' + chosen.predStats.win + '/' + chosen.predStats.total + '</code>)') : ''
      ].filter(Boolean).join('\n') + '</blockquote>',
      '<blockquote>💡 <b>Ghi chú:</b> Khi bàn ra ván mới, Bot tự động cập nhật trực tiếp tại card này. Dữ liệu chạy ngầm 24/7!</blockquote>',
      '🕒 Cập nhật: <code>' + new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '</code> (GMT+7)'
    ].filter(Boolean);
    const kbBcrCard = [
      [tgBtn('🔄 Làm mới', 'tg:bcr:table:' + chosenName.slice(0, 44), 'success'), tgBtn('📋 Chọn bàn khác', 'tg:game:baccarat', 'primary')],
      [tgBtn('⬅️ Quay lại', 'tg:cats', 'danger'), tgBtn('🏠 Menu chính', 'tg:home', 'primary')]
    ];
    const sentBcr = await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: lines.join('\n'), reply_markup: { inline_keyboard: kbBcrCard } }, editMsgId);
    if (!isDemo && sentBcr && sentBcr.result && sentBcr.result.message_id) {
      tgActiveGameWatch.set(String(chatId), { gameId: 'baccarat', table: chosenName, msgId: sentBcr.result.message_id, at: Date.now() });
    }
    return;
  } else if (gameId === 'xoso') {
    await refreshXoSo(false);
    const xs = (xosoCache && xosoCache.data) || {};
    const regions = xs.regions || {};
    const lines = [
      '🎟️ <b>CARD DỰ ĐOÁN · XỔ SỐ 3 MIỀN</b>',
      xs.ngay ? ('📅 Kỳ quay: <code>' + escHtmlTg(xs.ngay) + '</code>') : '📅 Đang đồng bộ kỳ quay…',
      '━━━━━━━━━━━━━━━━━━━━━━'
    ];
    ['mb', 'mn', 'mt'].forEach((k) => {
      const reg = regions[k];
      if (!reg || !reg.prediction) return;
      const p = reg.prediction;
      const lbl = k === 'mb' ? '🏙️ MIỀN BẮC' : (k === 'mn' ? '🌴 MIỀN NAM' : '🌊 MIỀN TRUNG');
      const stTxt = reg.dang_cho_ket_qua_hom_nay ? '⏳ Chờ KQ' : '✅ Đã có KQ';
      const x2Txt = (p.xien2 || []).slice(0, 2).map((x) => Array.isArray(x) ? x.join('-') : x).join(' | ');
      const pctVal = Number(p.pct || 70);
      const bq = [
        '🎯 Bạch thủ Đề: <code>' + escHtmlTg(p.bachThuDe || '—') + '</code> · Lô: <code>' + escHtmlTg(p.bachThuLo || '—') + '</code>',
        '🔥 Song thủ Lô: <code>' + escHtmlTg((p.songThu || []).join(' - ') || '—') + '</code>',
        '🔗 Xiên 2: <code>' + escHtmlTg(x2Txt || '—') + '</code>',
        '🧲 Chạm Đề: <code>' + escHtmlTg((p.chamDe || []).join(', ') || '—') + '</code> · 3 Càng: <code>' + escHtmlTg(p.baCang || '—') + '</code>',
        '📊 Tin cậy: <code>' + buildTgConfBar(pctVal) + '</code> <b>' + pctVal + '%</b>',
        '🧠 Cầu: <i>' + escHtmlTg(p.bacNhoNote || p.cau || '') + '</i>'
      ].join('\n');
      lines.push('<b>' + lbl + '</b> · ' + stTxt);
      lines.push('<blockquote>' + bq + '</blockquote>');
    });
    if (lines.length <= 3) lines.push('<blockquote>⏳ Đang đồng bộ dữ liệu xổ số 3 miền…</blockquote>');
    lines.push('<blockquote>💡 <b>Ghi chú:</b> Số liệu tổng hợp từ KQ trực tiếp &amp; chu kỳ bạc nhớ 7 ngày. Chỉ mang tính tham khảo xác suất!</blockquote>');
    lines.push('🕒 Cập nhật: <code>' + new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '</code> (GMT+7)');
    out = lines.join('\n');
  } else {
    const g = GAMES[gameId];
    if (!g) { await sendTgCategoryMenu(cfg, chatId, editMsgId); return; }
    const isSicbo = (g.category || '') === 'sicbo';
    const catBadge = isSicbo ? '🏺 SICBO' : '🎲 TÀI XỈU';
    const allModes = Object.keys(g.feeds || {});
    const modeLabelOf = (m) => {
      if (gameId === '68gb') return m === 'md5' ? '🔴 BÀN ĐỎ (MD5)' : '🟢 BÀN XANH (TX)';
      if (gameId === 'lc79') return m === 'md5' ? '🔐 BÀN MD5' : '🎰 BÀN HŨ (TX)';
      return m === 'md5' ? '🔐 BÀN MD5' : '🎰 BÀN THƯỜNG (TX)';
    };

    if (allModes.length > 1 && !selectedTable && !isDemo) {
      tgActiveGameWatch.delete(String(chatId));
      const modeLines = [
        '🤖 <b>SPIDERMAN AI · ' + catBadge + ' ' + escHtmlTg(g.name) + '</b>',
        '━━━━━━━━━━━━━━━━━━━━━━',
        '<blockquote>💡 Chọn bàn <b>MD5</b> hoặc <b>Tài Xỉu (TX)</b> bên dưới để xem Card Dự Đoán riêng cho từng bàn!</blockquote>'
      ];
      const kbModes = allModes.map((m) => [tgBtn(modeLabelOf(m), 'tg:gm:' + gameId + ':' + m, m === 'md5' ? 'primary' : 'success')]);
      kbModes.push([tgBtn('⬅️ Chọn sảnh khác', 'tg:cat:' + (g.category || 'taixiu'), 'danger'), tgBtn('🏠 Menu chính', 'tg:home', 'primary')]);
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: modeLines.join('\n'), reply_markup: { inline_keyboard: kbModes } }, editMsgId);
      return;
    }

    const chosenMode = (selectedTable && g.feeds && g.feeds[selectedTable]) ? selectedTable : allModes[0];
    const modes = chosenMode ? [chosenMode] : [];
    if (!isDemo) tgActiveGameWatch.set(String(chatId), { gameId, mode: chosenMode, msgId: editMsgId || null, at: Date.now() });
    const lines = [
      (isDemo ? '🔔 <b>DEMO · SPIDERMAN AI · ' : '🤖 <b>SPIDERMAN AI · ') + catBadge + ' ' + escHtmlTg(g.name) + '</b>',
      '━━━━━━━━━━━━━━━━━━━━━━'
    ];
    for (const m of modes) {
      await refreshFeed(gameId, m, false).catch(() => {});
      const st = loadStore(gameId, m);
      const latest = st.sessions.length ? st.sessions[st.sessions.length - 1] : null;
      const latestSid = latest ? Number(latest.sid) : 0;
      const stored = st.preds[st.preds.length - 1];
      const np = stored && Number(stored.sid) > latestSid ? stored : null;
      const prevPred = latest ? st.preds.find((p) => Number(p.sid) === latestSid) : null;
      const mLabel = modeLabelOf(m);
      const sum50 = summarise(st, 50);

      lines.push('💠 <b>' + mLabel + '</b>');
      if (np) {
        const isTai = np.side === 'Tài' || np.pick === 'T';
        const sideBadge = isTai ? '🔴 TÀI' : '🔵 XỈU';
        const pctVal = Number(np.confidence || np.pct || 60);
        lines.push('🎯 Phiên: <code>#' + np.sid + '</code>');
        lines.push('🎲 Dự đoán: <b>' + sideBadge + '</b>');
        lines.push('📊 Tỉ lệ: <b>' + pctVal.toFixed(1) + '%</b> (<code>' + buildTgConfBar(pctVal) + '</code>)');
        if (np.cau || np.reason) lines.push('🧠 Cầu: <i>' + escHtmlTg(np.cau || np.reason) + '</i>');
      } else if (latest) {
        lines.push('🎯 Phiên: <code>#' + (latestSid + 1) + '</code>');
        lines.push('⏳ Dự đoán: <i>Đang phân tích…</i>');
      } else {
        lines.push('⏳ Đang đồng bộ dữ liệu sảnh…');
      }

      lines.push('');

      if (latest) {
        const lastIsTai = (latest.side === 'T') || (latest.res === 'Tài') || (Number(latest.sum) >= 11);
        const lastSide = lastIsTai ? '🔴 TÀI' : '🔵 XỈU';
        const diceBullets = Array.isArray(latest.dice) && latest.dice.length ? ('<code>' + latest.dice.join('•') + '</code>') : '<code>—</code>';
        const sumTxt = latest.sum != null ? (' (' + latest.sum + 'đ)') : '';
        const evalTxt = prevPred && prevPred.hit === true
          ? '<b>✅ ĐÚNG</b>'
          : (prevPred && prevPred.hit === false ? '<b>❌ SAI</b>' : '<i>⏳ Đợi đối chiếu</i>');
        lines.push('📍 Phiên trước: <code>#' + latest.sid + '</code>');
        lines.push('🎲 KQ: <b>' + lastSide + '</b> · ' + diceBullets + sumTxt);
        lines.push('📌 Trạng thái: ' + evalTxt);
      }

      if (sum50.graded >= 5) {
        lines.push('📈 Chuẩn 50 phiên: <b>' + sum50.rate + '%</b> (<code>' + sum50.correct + '/' + sum50.graded + '</code>)');
      }
      lines.push('');
    }
    lines.push('<blockquote>💡 <b>Ghi chú:</b> Khi ra phiên mới, hệ thống tự cập nhật trực tiếp tại card này. Auto chạy ngầm 24/7!</blockquote>');
    lines.push('🕒 Cập nhật: <code>' + new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '</code> (GMT+7)');
    out = lines.join('\n');
  }
  const gObj = GAMES[gameId];
  const gModes = gObj ? Object.keys(gObj.feeds || {}) : [];
  const activeMode = (selectedTable && gObj && gObj.feeds && gObj.feeds[selectedTable]) ? selectedTable : gModes[0];
  const backCat = (gameId === 'baccarat' || gameId === 'xoso') ? 'tg:cats' : ('tg:cat:' + ((gObj && gObj.category) || 'taixiu'));
  const refreshCb = (gModes.length > 1 && activeMode) ? ('tg:gm:' + gameId + ':' + activeMode) : ('tg:game:' + gameId);
  const backTarget = (gModes.length > 1) ? ('tg:game:' + gameId) : backCat;
  const kb = isDemo
    ? [[tgBtn('💎 Mua Gói VIP', 'tg:shop', 'success'), tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'primary')], [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]]
    : [
        [tgBtn('🔄 Làm mới', refreshCb, 'success'), tgBtn(gModes.length > 1 ? '🔀 Đổi bàn (MD5/TX)' : '⬅️ Quay lại', backTarget, 'danger')],
        ...(gModes.length > 1 ? [[tgBtn('⬅️ Chọn sảnh khác', backCat, 'primary'), tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] : [[tgBtn('🏠 Menu chính', 'tg:home', 'primary')]])
      ];
  const sentRes = await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: out, reply_markup: { inline_keyboard: kb } }, editMsgId);
  if (!isDemo && sentRes && sentRes.result && sentRes.result.message_id) {
    const prevW = tgActiveGameWatch.get(String(chatId)) || { gameId };
    prevW.msgId = sentRes.result.message_id;
    tgActiveGameWatch.set(String(chatId), prevW);
  }
}
function formatTableModeLabel(tm) {
  if (tm === 'both') return '⚡ Cả 2 bàn (MD5 + Hũ)';
  if (tm === 'tx') return '🎰 Chỉ bàn Hũ (TX)';
  return '🔐 Chỉ bàn MD5';
}
async function sendTgAutoBetMenu(cfg, chatId, editMsgId) {
  const s = getAutoBetSession('tg_' + String(chatId), true);
  if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
  const isRunning = !!(s.autoEnabled || s.running);
  const tm = s.settings.tableMode || 'md5';
  const stakeAmt = Number(s.settings.stake || s.baseAmount || 10000);
  const strat = s.settings.strategy || 'flat';
  const turbo = !!s.settings.turboMode;
  const stratLbl = strat === 'martingale_2' ? 'Thua X2 đến khi thắng'
    : (strat === 'auto_pro' ? '🧠 Mode AI (Khuyên dùng)' : '⚖️ Cược đều cố định');
  const profTarget = Number(s.settings.takeProfit || s.profitTarget || 0);
  const statusTxt = s.loggedIn
    ? ('🟢 Đã kết nối: <b>' + escHtmlTg(s.nickname || s.username || 'LC79') + '</b> · Số dư: <b>' + Number(s.balance || 0).toLocaleString('vi-VN') + ' Win</b>')
    : '🔴 Chưa đăng nhập LC79.';
  const stopHiTxt = s.stopHighBalance > 0 ? (Number(s.stopHighBalance).toLocaleString('vi-VN') + ' Win') : 'Chưa đặt';
  const stopLoTxt = s.stopLowBalance > 0 ? (Number(s.stopLowBalance).toLocaleString('vi-VN') + ' Win') : 'Chưa đặt';
  const profNet = Number(s.profit || 0);
  const profStr = (profNet >= 0 ? '+' : '') + profNet.toLocaleString('vi-VN') + ' Win';
  const text = [
    '🤖 <b>AUTO CƯỢC LC79</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    statusTxt,
    '🎯 Bàn cược: <b>' + formatTableModeLabel(tm) + '</b>',
    '💸 Cược đều / gốc: <b>' + stakeAmt.toLocaleString('vi-VN') + ' Win</b>',
    '📈 Kiểu đi vốn: <b>' + stratLbl + '</b>',
    '⚡ Chế độ Turbo: <b>' + (turbo ? '🟢 BẬT (Nhanh &amp; Lãi hơn)' : '🔴 TẮT') + '</b>',
    '🛑 Dừng khi lãi: <b>' + (profTarget > 0 ? profTarget.toLocaleString('vi-VN') + ' Win' : 'Chưa đặt') + '</b>',
    '📈 Dừng khi số dư lên tới: <b>' + stopHiTxt + '</b> · Còn: <b>' + stopLoTxt + '</b>',
    '💰 Lãi/Lỗ phiên: <b>' + profStr + '</b> (Thắng <b>' + (s.winBets || 0) + '</b> / Thua <b>' + (s.loseBets || 0) + '</b>)',
    '⚡ Trạng thái Auto: <b>' + (isRunning ? '🟢 ĐANG CHẠY' : '🔴 ĐANG TẮT') + '</b>',
    '<blockquote>💡 <b>Ghi chú:</b> Hệ thống <b>Auto chạy ngầm 24/7</b> trên máy chủ (tắt Telegram hay trình duyệt vẫn tự đánh liên tục). Khuyên dùng <b>🧠 Mode AI</b> để tự điều chỉnh vốn tối ưu!</blockquote>'
  ].join('\n');
  const kb = s.loggedIn
    ? [
        [tgBtn(isRunning ? '⏹ Tắt Auto' : '▶️ Bật Auto', 'tg:ab:toggle', isRunning ? 'danger' : 'success')],
        [tgBtn('🎯 Bàn: ' + (tm === 'both' ? 'Cả 2 bàn' : (tm === 'tx' ? 'Bàn Hũ' : 'Bàn MD5')), 'tg:ab:table', 'primary'), tgBtn(turbo ? '⚡ Turbo: BẬT' : '⚡ Turbo: TẮT', 'tg:ab:turbo', turbo ? 'success' : 'primary')],
        [tgBtn('💸 Tiền cược đều', 'tg:ab:bet', 'primary'), tgBtn('📈 Kiểu đi vốn', 'tg:ab:strat', 'primary')],
        [tgBtn('🛑 Lãi để ngừng', 'tg:ab:profit', 'primary'), tgBtn('🚫 Dừng theo số dư', 'tg:ab:balstop', 'primary')],
        [tgBtn('📊 Thống kê lãi lỗ', 'tg:ab:stats', 'primary'), tgBtn('🌐 Lịch sử phiên', 'tg:ab:history', 'primary')],
        [tgBtn('🔌 Ngắt kết nối', 'tg:ab:logout', 'danger'), tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
      ]
    : [
        [tgBtn('🔥 Đăng nhập LC79', 'tg:ab:login', 'success')],
        [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
      ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgSupportMenu(cfg, chatId, editMsgId) {
  const sc = readSiteConfig();
  const supUser = String(sc.support || '@saiginh200').replace(/^@/, '');
  const kb = [
    [tgUrlBtn('✈️ Nhắn Admin (@' + supUser + ')', 'https://t.me/' + supUser, 'success')],
    [tgBtn('💎 Mua Gói VIP', 'tg:shop', 'success'), tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'primary')],
    [tgBtn('📝 Gửi Feedback / Báo Lỗi', 'tg:feedback', 'primary'), tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
  ];
  await sendFreshTgMessage(cfg, chatId, {
    parse_mode: 'HTML',
    text: '💬 <b>TRUNG TÂM HỖ TRỢ 24/7</b>\n━━━━━━━━━━━━━━━━━━━━━━\n👨‍💻 Admin hỗ trợ: <b>@' + escHtmlTg(supUser) + '</b>\n\n<blockquote>💡 <b>Mẹo nhanh:</b>\n• Dùng <code>/giftcode MÃ</code> để nhận quà\n• Gửi trực tiếp chuỗi MD5 (32 ký tự) hoặc SHA-256 (64 ký tự) vào chat để phân tích ngay!</blockquote>',
    reply_markup: { inline_keyboard: kb }
  }, null);
}
async function sendTgAdminMenu(cfg, chatId, editMsgId) {
  if (!isTgAdmin(chatId, cfg)) return;
  const sc = readSiteConfig();
  const bank = readBankConfig();
  const pendingCount = readOrders().filter((x) => x.status === 'pending').length;
  const reqGrp = sc.requiredGroupChatId ? ('<code>' + escHtmlTg(sc.requiredGroupChatId) + '</code>') : '<i>Chưa bật</i>';
  const text = [
    '🛠 <b>ADMIN PANEL — TÙY CHỈNH HỆ THỐNG</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🏦 Bank QR: <b>' + escHtmlTg(bank.bankId) + '</b> · <code>' + escHtmlTg(bank.accountNo) + '</code> (' + escHtmlTg(bank.accountName) + ')',
    '📢 Nhóm bắt buộc: ' + reqGrp,
    '💬 Hỗ trợ: <b>' + escHtmlTg(sc.support || '@saiginh200') + '</b> · Đơn chờ: <b>' + pendingCount + '</b>',
    '<blockquote>📌 Lệnh nhanh Admin:\n• <code>/setbank [BANK] [STK] [CHỦ_TK]</code>\n• <code>/suagoi [id] [giá] [ngày]</code>\n• <code>/setnhom [id] [link] [@user]</code> (hoặc <code>off</code>)\n• <code>/cong [chatId] [tiền] [ngày]</code> · <code>/tru [chatId] [tiền]</code>\n• <code>/huyvip [chatId]</code> · <code>/thongbao [nội_dung]</code></blockquote>'
  ].join('\n');
  const kb = [
    [tgBtn('💎 Quản lý Gói VIP', 'tg:adm:pkgs', 'success'), tgBtn('🏦 Ngân hàng QR', 'tg:adm:bank', 'success')],
    [tgBtn('💳 Đơn nạp chờ (' + pendingCount + ')', 'tg:adm:orders', pendingCount > 0 ? 'danger' : 'primary'), tgBtn('👤 Quản lý User', 'tg:adm:users', 'primary')],
    [tgBtn('📢 Nhóm Bắt Buộc', 'tg:adm:setgroup', 'primary'), tgBtn('🔗 Kênh & Hỗ Trợ', 'tg:adm:channels', 'primary')],
    [tgBtn('🎁 Tạo Giftcode (+50k & +2h)', 'tg:adm:gengift', 'success'), tgBtn('📋 DS Giftcode', 'tg:adm:gifts', 'primary')],
    [tgBtn('📢 Thông báo tất cả', 'tg:adm:broadcast', 'primary'), tgBtn('📊 Thống kê', 'tg:adm:stats', 'primary')],
    [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
  ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgAdminPackages(cfg, chatId, editMsgId) {
  if (!isTgAdmin(chatId, cfg)) return;
  const pkgs = getPackages(true);
  const lines = [
    '💎 <b>QUẢN LÝ GÓI VIP (ADMIN)</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    ...pkgs.map((p) => (p.hidden ? '🙈 ' : '✅ ') + '<b>' + escHtmlTg(p.name) + '</b> (<code>' + p.id + '</code>): <b>' + Number(p.price).toLocaleString('vi-VN') + 'đ</b> · ' + (p.lifetime ? 'Vĩnh viễn' : p.days + ' ngày') + ' · ' + (p.allowAutoBet ? '🔥Auto' : '📊AI')),
    '<blockquote>💡 Bấm vào từng gói bên dưới để sửa giá, sửa ngày, bật/tắt Auto Cược hoặc ẩn/hiện gói.</blockquote>'
  ];
  const kb = [];
  for (let i = 0; i < pkgs.length; i += 2) {
    kb.push(pkgs.slice(i, i + 2).map((p) => tgBtn((p.hidden ? '🙈 ' : '✏️ ') + p.id.toUpperCase() + ' · ' + Math.round(p.price / 1000) + 'k', 'tg:adm:pkg:' + p.id, p.hidden ? 'danger' : 'primary')));
  }
  kb.push([tgBtn('⬅️ Về Admin Panel', 'tg:adm:menu', 'danger')]);
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: lines.join('\n'), reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function sendTgAdminPackageDetail(cfg, chatId, pkgId, editMsgId) {
  if (!isTgAdmin(chatId, cfg)) return;
  const p = getPackages(true).find((x) => x.id === pkgId);
  if (!p) { await sendTgAdminPackages(cfg, chatId, editMsgId); return; }
  const text = [
    '✏️ <b>TÙY CHỈNH GÓI: ' + escHtmlTg(p.name) + '</b> (<code>' + p.id + '</code>)',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '💰 Giá bán: <b>' + Number(p.price).toLocaleString('vi-VN') + 'đ</b>',
    '📅 Thời hạn: <b>' + (p.lifetime ? 'Vĩnh viễn (36500 ngày)' : (p.days + ' ngày')) + '</b>',
    '🤖 Quyền Auto Cược LC79: <b>' + (p.allowAutoBet ? '🟢 ĐƯỢC PHÉP' : '🔴 KHÔNG') + '</b>',
    '👁 Hiển thị trên Shop: <b>' + (p.hidden ? '🙈 ĐANG ẨN' : '🟢 ĐANG HIỆN') + '</b>'
  ].join('\n');
  const kb = [
    [tgBtn('💰 Sửa giá', 'tg:adm:pkgedit:price:' + p.id, 'success'), tgBtn('📅 Sửa số ngày', 'tg:adm:pkgedit:days:' + p.id, 'primary')],
    [tgBtn(p.allowAutoBet ? '🔴 Tắt Auto Cược' : '🟢 Bật Auto Cược', 'tg:adm:pkgtoggle:ab:' + p.id, 'primary'), tgBtn(p.hidden ? '👁 Hiện gói' : '🙈 Ẩn gói', 'tg:adm:pkgtoggle:hide:' + p.id, p.hidden ? 'success' : 'danger')],
    [tgBtn('⬅️ Danh sách gói', 'tg:adm:pkgs', 'danger')]
  ];
  await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }, editMsgId);
}
async function broadcastAllTgUsers(cfg, title, message) {
  const targets = new Set();
  readTgBotUsers().forEach((u) => { if (u.chatId) targets.add(String(u.chatId)); });
  let sent = 0;
  for (const cid of targets) {
    const r = await tgApi(cfg.token, 'sendMessage', {
      chat_id: cid,
      parse_mode: 'HTML',
      text: '📢 <b>' + escHtmlTg(title) + '</b>\n\n' + escHtmlTg(message)
    }).catch(() => null);
    if (r && r.ok) sent++;
  }
  return { total: targets.size, sent };
}

function makeTgLinkToken(username) {
  const tok = 'LINK_' + crypto.randomBytes(6).toString('hex').toUpperCase();
  tgLinkTokens.set(tok, { username, expires: Date.now() + 10 * 60 * 1000 });
  return tok;
}

async function handleTgUpdate(upd, cfg) {
  if (upd && upd.callback_query) {
    const cq = upd.callback_query;
    const data = String(cq.data || '');
    const chatId = cq.message && cq.message.chat ? String(cq.message.chat.id) : '';
    const msgId = cq.message ? cq.message.message_id : null;
    await tgApi(cfg.token, 'answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
    if (!chatId) return;
    touchTgBotUser(chatId, cq.from);

    if (data === 'tg:noop') return;
    if (data === 'tg:verify_join') {
      const chk = await checkTgGroupMember(cfg, chatId);
      if (!chk.ok) {
        await sendTgForceJoinPrompt(cfg, chatId, chk, msgId);
        return;
      }
      const bonus = grantJoinBonusIfEligible(chatId);
      if (bonus.granted) {
        await tgApi(cfg.token, 'sendMessage', {
          chat_id: chatId, parse_mode: 'HTML',
          text: '🎉 <b>XÁC MINH THÀNH CÔNG!</b>\n<blockquote>🎁 Bạn đã được cộng <b>+30 phút sử dụng Tool VIP miễn phí!</b></blockquote>'
        });
      }
      await sendTgMainCard(cfg, chatId, msgId);
      return;
    }
    const joinChk = await checkTgGroupMember(cfg, chatId);
    if (!joinChk.ok) {
      await sendTgForceJoinPrompt(cfg, chatId, joinChk, msgId);
      return;
    }
    if (data === 'tg:home') { tgInputState.delete(chatId); tgActiveGameWatch.delete(chatId); await sendTgMainCard(cfg, chatId, msgId); return; }
    if (data === 'tg:profile') { await sendTgMainCard(cfg, chatId, msgId); return; }
    if (data === 'tg:cats') { tgActiveGameWatch.delete(chatId); await sendTgCategoryMenu(cfg, chatId, msgId); return; }

    if (data.startsWith('tg:cat:')) { const vip = getTgVipInfo(chatId); if (!vip.ok) { await sendTgNoVip(cfg, chatId, msgId); return; } tgActiveGameWatch.delete(chatId); await sendTgGameList(cfg, chatId, data.slice(7), msgId); return; }
    if (data.startsWith('tg:game:')) { await sendTgPrediction(cfg, chatId, data.slice(8), msgId, false, null); return; }
    if (data.startsWith('tg:bcr:table:')) { await sendTgPrediction(cfg, chatId, 'baccarat', msgId, false, data.slice(13)); return; }
    if (data.startsWith('tg:gm:')) { const rest = data.slice(6); const idx = rest.lastIndexOf(':'); if (idx > 0) await sendTgPrediction(cfg, chatId, rest.slice(0, idx), msgId, false, rest.slice(idx + 1)); return; }
    if (data === 'tg:shop') { tgActiveGameWatch.delete(chatId); await sendTgShopMenu(cfg, chatId, msgId); return; }
    if (data === 'tg:pkg_history') { tgActiveGameWatch.delete(chatId); await sendTgPackageHistory(cfg, chatId, msgId); return; }
    if (data.startsWith('tg:buy:')) {
      const r = await buyTgPackage(cfg, chatId, data.slice(7));
      const kb = r.needTopup
        ? [
            [tgBtn('🧾 Tạo QR thanh toán (' + Number(r.qrAmt).toLocaleString('vi-VN') + 'đ)', 'tg:qr:' + r.qrAmt, 'success')],
            [tgBtn('🏦 Nạp thêm tiền', 'tg:deposit', 'primary'), tgBtn('💎 Chọn gói khác', 'tg:shop', 'primary')],
            [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
          ]
        : [
            [tgBtn('🎮 SẢNH GAME AI', 'tg:cats', 'success'), tgBtn('📜 Lịch sử mua gói', 'tg:pkg_history', 'primary')],
            [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]
          ];
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: r.msg, reply_markup: { inline_keyboard: kb } }, msgId);
      return;
    }
    if (data === 'tg:deposit') { tgActiveGameWatch.delete(chatId); await sendTgDepositMenu(cfg, chatId, msgId); return; }
    if (data.startsWith('tg:qr:')) { tgInputState.delete(chatId); await createTgDepositOrder(cfg, chatId, data.slice(6)); return; }
    if (data.startsWith('tg:chkord:')) {
      const oid = data.slice(10);
      const ord = readOrders().find((x) => x.id === oid);
      if (!ord) {
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '❌ Không tìm thấy thông tin đơn nạp.' });
        return;
      }
      const stTxt = ord.status === 'approved'
        ? '✅ ĐÃ DUYỆT & CỘNG TIỀN (+' + Number(ord.amount).toLocaleString('vi-VN') + 'đ)'
        : (ord.status === 'rejected' ? '❌ ĐÃ TỪ CHỐI' : (ord.expiresAt < Date.now() ? '⌛ ĐÃ HẾT HẠN' : '⏳ ĐANG CHỜ THANH TOÁN'));
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '🧾 <b>TRẠNG THÁI ĐƠN #' + escHtmlTg(ord.id.slice(-6).toUpperCase()) + '</b>\n• Nội dung: <code>' + escHtmlTg(ord.code) + '</code>\n• Số tiền: <b>' + Number(ord.amount).toLocaleString('vi-VN') + 'đ</b>\n• Trạng thái: <b>' + stTxt + '</b>'
      });
      return;
    }
    if (data === 'tg:support') { tgActiveGameWatch.delete(String(chatId)); await sendTgSupportMenu(cfg, chatId, msgId); return; }
    if (data === 'tg:ask:gift') {
      tgInputState.set(chatId, { mode: 'gift', expires: Date.now() + 5 * 60 * 1000 });
      await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '🎁 Hãy gửi mã Giftcode của bạn vào đây (VD: TMGIFT-XXXXXX):' });
      return;
    }
    if (data === 'tg:hash:back') {
      tgInputState.delete(chatId);
      await sendTgMainCard(cfg, chatId, msgId);
      return;
    }
    if (data === 'tg:ask:hash') {
      const vip = getTgVipInfo(chatId);
      if (!vip.ok) { await sendTgNoVip(cfg, chatId, msgId); return; }
      tgInputState.set(chatId, { mode: 'hash', expires: Date.now() + 30 * 60 * 1000 });
      await sendFreshTgMessage(cfg, chatId, {
        parse_mode: 'HTML',
        text: '🔬 <b>CHẾ ĐỘ PHÂN TÍCH MÃ HASH TỰ ĐỘNG</b>\n━━━━━━━━━━━━━━━━━━━━━━\n<blockquote>💡 Gửi trực tiếp mã <b>MD5 (32)</b>, <b>SHA-1 (40)</b>, <b>SHA-256 (64)</b> hoặc <b>SHA-512 (128)</b> vào khung chat.\nBot tự nhận diện loại mã và trả dự đoán liên tục. Bấm <b>⬅️ Quay lại</b> khi muốn thoát!</blockquote>',
        reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
      }, msgId);
      return;
    }
    if (data === 'tg:feedback') {
      tgInputState.set(chatId, { mode: 'feedback', expires: Date.now() + 10 * 60 * 1000 });
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '📝 <b>FEEDBACK · SPIDERMAN AI</b>\nHãy gửi góp ý hoặc ảnh lỗi cho Admin. Gửi <code>/cancel</code> để hủy.',
        reply_markup: { inline_keyboard: [[tgBtn('🏠 Quay lại', 'tg:home', 'danger')]] }
      });
      return;
    }
    if (data === 'tg:autobet' || data.startsWith('tg:ab:')) {
      const vip = getTgVipInfo(chatId);
      if (!vip.ok || !vip.allowAutoBet) {
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '🔒 Tính năng <b>Auto Cược LC79</b> yêu cầu gói <b>VIP</b>.\n<blockquote>💡 Vui lòng mua gói hoặc nhập Giftcode để mở khóa!</blockquote>',
          reply_markup: { inline_keyboard: [[tgBtn('💎 Mua Gói VIP', 'tg:shop', 'success'), tgBtn('🎁 Nhập Giftcode', 'tg:ask:gift', 'primary')], [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
        }, msgId);
        return;
      }
      const s = getAutoBetSession('tg_' + chatId, true);
      if (data === 'tg:autobet') {
        tgActiveGameWatch.delete(chatId);
        if (!s || !s.loggedIn) {
          tgInputState.set(chatId, { mode: 'ab_login', expires: Date.now() + 5 * 60 * 1000 });
          await sendFreshTgMessage(cfg, chatId, {
            parse_mode: 'HTML',
            text: '🔐 <b>ĐĂNG NHẬP LC79 ĐỂ TIẾP TỤC</b>\nVui lòng gửi tài khoản &amp; mật khẩu LC79 theo cú pháp:\n<code>taikhoan matkhau</code>\n\n<i>(Ví dụ: nguyenvana 123456 · Gửi /cancel để hủy)</i>',
            reply_markup: { inline_keyboard: [[tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
          }, msgId);
          return;
        }
        await sendTgAutoBetMenu(cfg, chatId, msgId);
        return;
      }
      if (data === 'tg:ab:login') {
        tgInputState.set(chatId, { mode: 'ab_login', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', {
          chat_id: chatId, parse_mode: 'HTML',
          text: '🔥 Nhập tài khoản &amp; mật khẩu LC79 theo cú pháp:\n<code>taikhoan matkhau</code>\n(Gửi <code>/cancel</code> để hủy)',
          reply_markup: { inline_keyboard: [[tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
        });
        return;
      }
      if (data === 'tg:ab:bet') {
        tgInputState.set(chatId, { mode: 'ab_bet', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '💸 Nhập số tiền cược tối thiểu (VD: 2000):' });
        return;
      }
      if (data === 'tg:ab:table') {
        if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
        const cur = s.settings.tableMode || 'md5';
        s.settings.tableMode = cur === 'md5' ? 'tx' : (cur === 'tx' ? 'both' : 'md5');
        persistAutoSession(s);
        await sendTgAutoBetMenu(cfg, chatId, msgId);
        return;
      }
      if (data === 'tg:ab:strat') {
        if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
        const cur = s.settings.strategy || 'flat';
        s.settings.strategy = cur === 'flat' ? 'auto_pro' : (cur === 'auto_pro' ? 'martingale_2' : 'flat');
        persistAutoSession(s);
        await sendTgAutoBetMenu(cfg, chatId, msgId);
        return;
      }
      if (data === 'tg:ab:turbo') {
        if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
        s.settings.turboMode = !s.settings.turboMode;
        persistAutoSession(s);
        await sendTgAutoBetMenu(cfg, chatId, msgId);
        return;
      }

      if (data === 'tg:ab:toggle') {
        if (!s.loggedIn) {
          await sendFreshTgMessage(cfg, chatId, { text: '⚠️ Vui lòng Đăng nhập LC79 trước khi bật Auto.' }, null);
          return;
        }
        const currentlyRunning = !!(s.autoEnabled || s.running);
        if (currentlyRunning) {
          s.autoEnabled = false;
          s.running = false;
          s.status = 'connected';
          await sendTgAutoBetMenu(cfg, chatId, msgId);
          return;
        }
        const loadRes = await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '⏳ <b>ĐANG NẠP PHIÊN TỪ MÁY CHỦ LC79…</b>\n<code>▓▓▓░░░░░░░</code> 30% · Đang đồng bộ dữ liệu cầu (2s)',
          reply_markup: { inline_keyboard: [[tgBtn('⏳ Đang nạp phiên (2s)…', 'tg:noop', 'primary')]] }
        }, msgId);
        const loadMsgId = loadRes && loadRes.result ? loadRes.result.message_id : null;
        const isTurbo = !!(s.settings && s.settings.turboMode);
        await new Promise((r) => setTimeout(r, isTurbo ? 250 : 1000));
        if (loadMsgId && !isTurbo) {
          await tgApi(cfg.token, 'editMessageText', {
            chat_id: chatId, message_id: loadMsgId, parse_mode: 'HTML',
            text: '⏳ <b>ĐANG KHỞI CHẠY BỘ DỰ ĐOÁN AI…</b>\n<code>▓▓▓▓▓▓▓░░░</code> 75% · Chuẩn bị vào lệnh…'
          }).catch(() => {});
          await new Promise((r) => setTimeout(r, 1000));
        }
        s.autoEnabled = true;
        s.running = true;
        s.status = 'running';
        s.tgNotify = { enabled: true, token: cfg.token, chatId: String(chatId) };
        await sendTgAutoBetMenu(cfg, chatId, loadMsgId);
        return;
      }
      if (data === 'tg:ab:logout') {
        s.running = false; s.loggedIn = false; s.accessToken = ''; s.connected = false;
        tgInputState.delete(chatId);
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '🔌 <b>ĐÃ NGẮT KẾT NỐI TÀI KHOẢN LC79</b>\n<blockquote>ℹ️ Phiên Auto Cược đã dừng an toàn. Bấm nút bên dưới nếu muốn đăng nhập lại.</blockquote>',
          reply_markup: { inline_keyboard: [[tgBtn('🔥 Đăng nhập LC79', 'tg:ab:login', 'success')], [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:ab:profit') {
        tgInputState.set(chatId, { mode: 'ab_profit', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '🛑 Nhập số tiền lãi mục tiêu để tự ngừng Auto (VD: 50000, nhập 0 để tắt):' });
        return;
      }
      if (data === 'tg:ab:balstop') {
        tgInputState.set(chatId, { mode: 'ab_balstop', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '🚫 Nhập ngưỡng dừng theo số dư dạng: <code>len_toi con_lai</code>\nVí dụ: <code>500000 50000</code> (dừng khi lên 500k hoặc còn 50k; nhập <code>0 0</code> để tắt):' });
        return;
      }
      if (data === 'tg:ab:history') {
        const sh = (s.sessionHistory || []).slice(-15).reverse();
        const linesH = ['🌐 <b>LỊCH SỬ AUTO CƯỢC (15 PHIÊN GẦN NHẤT)</b>', '━━━━━━━━━━━━━━━━━━━━━━'];
        if (sh.length) {
          sh.forEach((h) => {
            const ic = h.delta >= 0 ? '✅' : '❌';
            const dStr = (h.delta >= 0 ? '+' : '') + Number(h.delta).toLocaleString('vi-VN') + 'đ';
            linesH.push(ic + ' <code>#' + escHtmlTg(h.sid) + '</code> [' + h.mode + '] · <b>' + h.side + '</b> (' + Number(h.amount).toLocaleString('vi-VN') + 'đ) → <b>' + dStr + '</b>');
          });
        } else {
          const logs = (s.log || []).slice(0, 10);
          if (logs.length) logs.forEach((l) => linesH.push('• ' + escHtmlTg(l.message || l.msg || '')));
          else linesH.push('<blockquote>⏳ Chưa có lệnh cược nào được quyết toán trong phiên này.</blockquote>');
        }
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML', text: linesH.join('\n'),
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại Auto Cược', 'tg:autobet', 'primary')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:ab:stats') {
        const sh = (s.sessionHistory || []).slice(-8).reverse();
        const wb = Number(s.winBets || 0), lb = Number(s.loseBets || 0), tot = wb + lb;
        const rate = tot ? Math.round((wb * 1000) / tot) / 10 : 0;
        const prof = Number(s.profit || 0);
        const profStr = (prof >= 0 ? '+' : '') + prof.toLocaleString('vi-VN') + 'đ';
        const linesS = [
          '📊 <b>THỐNG KÊ LÃI LỖ TỪNG PHIÊN</b>',
          '━━━━━━━━━━━━━━━━━━━━━━',
          '💰 Số dư hiện tại: <b>' + Number(s.balance || 0).toLocaleString('vi-VN') + ' Win</b>',
          '📈 Tổng Lãi/Lỗ: <b>' + profStr + '</b>',
          '🎯 Thành tích: <b>' + wb + ' Thắng</b> · <b>' + lb + ' Thua</b> (<b>' + rate + '%</b>)'
        ];
        if (sh.length) {
          linesS.push('', '<b>Chi tiết 8 phiên gần nhất:</b>');
          sh.forEach((h) => {
            const ic = h.delta >= 0 ? '🟢' : '🔴';
            const dStr = (h.delta >= 0 ? '+' : '') + Number(h.delta).toLocaleString('vi-VN') + 'đ';
            linesS.push(ic + ' Phiên <code>#' + escHtmlTg(h.sid) + '</code> [' + h.mode + ']: <b>' + dStr + '</b> (Còn: ' + Number(h.balanceAfter).toLocaleString('vi-VN') + ')');
          });
        } else {
          linesS.push('<blockquote>ℹ️ Chưa có phiên cược nào hoàn tất.</blockquote>');
        }
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML', text: linesS.join('\n'),
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại Auto Cược', 'tg:autobet', 'primary')]] }
        }, msgId);
        return;
      }
    }
    if (data.startsWith('tg:adm:') && isTgAdmin(chatId, cfg)) {
      if (data === 'tg:adm:menu') { tgActiveGameWatch.delete(chatId); await sendTgAdminMenu(cfg, chatId, msgId); return; }
      if (data === 'tg:adm:setgroup' || data === 'tg:adm:checkgroup' || data === 'tg:adm:offgroup') {
        const sc = readSiteConfig();
        if (data === 'tg:adm:offgroup') {
          sc.requiredGroupChatId = '';
          sc.requiredGroupInviteUrl = '';
          sc.requiredGroupUsername = '';
          writeSiteConfig(sc);
        }
        tgInputState.set(chatId, { mode: 'adm_setgroup', expires: Date.now() + 5 * 60 * 1000 });
        const curId = String(sc.requiredGroupChatId || '').trim();
        const curLink = String(sc.requiredGroupInviteUrl || '').trim();
        const curUser = String(sc.requiredGroupUsername || '').trim();
        let botCheckLine = '⚪ Chưa bật kiểm tra kênh/nhóm.';
        if (curId) {
          const chkB = await verifyBotInRequiredGroup(cfg, curId);
          botCheckLine = chkB.ok
            ? ('🟢 Bot <b>' + escHtmlTg(chkB.botUsername) + '</b> đã tham gia &amp; có quyền kiểm tra (<b>' + escHtmlTg(chkB.botStatus) + '</b>)')
            : ('🔴 <b>CẢNH BÁO:</b> ' + escHtmlTg(chkB.reason || ('Bot status: ' + chkB.botStatus + ' — Hãy thêm Bot vào kênh/nhóm với quyền Admin!')));
        }
        const txtGrp = [
          '📢 <b>CÀI ĐẶT KÊNH / NHÓM BẮT BUỘC THAM GIA</b>',
          '━━━━━━━━━━━━━━━━━━━━━━',
          '🆔 ID kênh/nhóm: <code>' + escHtmlTg(curId || 'Chưa cài') + '</code>',
          '🔗 Link kênh/nhóm: ' + escHtmlTg(curLink || 'Chưa cài'),
          '👤 Username kênh: <b>' + escHtmlTg(curUser || 'Chưa cài') + '</b>',
          '🤖 Trạng thái Bot: ' + botCheckLine,
          '',
          '<blockquote>⚠️ <b>Lưu ý quan trọng:</b> Bot phải được <b>thêm vào Kênh/Nhóm (cấp quyền Admin nếu là Kênh)</b> thì mới kiểm tra được thành viên!\n\n💡 Gửi 3 thông tin cách nhau bởi dấu cách (hoặc dấu <code>|</code>):\n<code>ID_KENH LINK_KENH @USERNAME_KENH</code>\nVí dụ:\n<code>-1001234567890 https://t.me/SpidermanVIP @SpidermanVIP</code>\nHoặc gửi <code>off</code> để tắt.</blockquote>'
        ].join('\n');
        const kbGrp = [
          [tgBtn('🧪 Kiểm tra Bot trong kênh', 'tg:adm:checkgroup', 'success')],
          [tgBtn('🔴 Tắt bắt buộc tham gia', 'tg:adm:offgroup', 'danger'), tgBtn('⬅️ Về Admin Panel', 'tg:adm:menu', 'primary')]
        ];
        await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: txtGrp, reply_markup: { inline_keyboard: kbGrp } }, msgId);
        return;
      }
      if (data === 'tg:adm:gengift') {
        const code = genGiftcode();
        const gc = {
          id: 'gc_' + crypto.randomBytes(5).toString('hex'),
          code, rewardMoney: 50000, rewardHours: 2, maxUses: 20,
          usedBy: [], usedHistory: [], startsAt: null, expiresAt: null,
          note: 'Quà Bot Telegram', active: true, createdAt: Date.now()
        };
        const codes = readGiftcodes(); codes.push(gc); writeGiftcodes(codes);
        await tgApi(cfg.token, 'sendMessage', {
          chat_id: chatId, parse_mode: 'HTML',
          text: '🎁 <b>ĐÃ TẠO GIFTCODE MỚI:</b>\n• Mã: <code>' + escHtmlTg(code) + '</code>\n• Quà: +50.000đ &amp; +2h VIP (20 lượt)\n\nDùng <code>/thongbao Tặng Giftcode ' + escHtmlTg(code) + '</code> để phát cho toàn bộ người dùng!'
        });
        return;
      }
      if (data === 'tg:adm:broadcast') {
        tgInputState.set(chatId, { mode: 'adm_broadcast', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '📢 Nhập nội dung thông báo muốn gửi tới tất cả người dùng Bot:' });
        return;
      }
      if (data === 'tg:adm:stats') {
        const bList = readTgBotUsers();
        const vipCount = bList.filter((u) => u.expiresAt && new Date(u.expiresAt).getTime() > Date.now()).length;
        const gCount = readGiftcodes().filter((x) => x.active !== false).length;
        const pOrders = readOrders().filter((x) => x.status === 'pending').length;
        await tgApi(cfg.token, 'sendMessage', {
          chat_id: chatId, parse_mode: 'HTML',
          text: '📊 <b>THỐNG KÊ BOT TELEGRAM</b>\n• Tổng User Bot: <b>' + bList.length + '</b>\n• Đang có Gói VIP: <b>' + vipCount + '</b>\n• Giftcode đang mở: <b>' + gCount + '</b>\n• Đơn nạp chờ duyệt: <b>' + pOrders + '</b>'
        });
        return;
      }
      if (data === 'tg:adm:pkgs') { await sendTgAdminPackages(cfg, chatId, msgId); return; }
      if (data.startsWith('tg:adm:pkg:')) { await sendTgAdminPackageDetail(cfg, chatId, data.slice(11), msgId); return; }
      if (data.startsWith('tg:adm:pkgtoggle:')) {
        const parts = data.split(':'); // tg:adm:pkgtoggle:<field>:<id>
        const fld = parts[3], pid = parts[4];
        const sc = readSiteConfig();
        if (!sc.pkgCustom) sc.pkgCustom = {};
        const cur = getPackages(true).find((x) => x.id === pid);
        if (cur) {
          const obj = Object.assign({}, sc.pkgCustom[pid] || {});
          if (fld === 'ab') obj.allowAutoBet = !cur.allowAutoBet;
          if (fld === 'hide') obj.hidden = !cur.hidden;
          sc.pkgCustom[pid] = obj;
          writeSiteConfig(sc);
        }
        await sendTgAdminPackageDetail(cfg, chatId, pid, msgId);
        return;
      }
      if (data.startsWith('tg:adm:pkgedit:')) {
        const parts = data.split(':'); // tg:adm:pkgedit:<field>:<id>
        const fld = parts[3], pid = parts[4];
        tgInputState.set(chatId, { mode: 'adm_pkgedit_' + fld, pkgId: pid, expires: Date.now() + 5 * 60 * 1000 });
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: fld === 'price'
            ? ('💰 Nhập <b>giá mới (VNĐ)</b> cho gói <code>' + pid + '</code> (VD: <code>25000</code>):')
            : ('📅 Nhập <b>số ngày mới</b> cho gói <code>' + pid + '</code> (VD: <code>7</code>):'),
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Hủy', 'tg:adm:pkg:' + pid, 'danger')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:adm:bank') {
        const bank = readBankConfig();
        tgInputState.set(chatId, { mode: 'adm_setbank', expires: Date.now() + 5 * 60 * 1000 });
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '🏦 <b>CẤU HÌNH NGÂN HÀNG NHẬN QR</b>\n━━━━━━━━━━━━━━━━━━━━━━\n🏛️ Ngân hàng: <b>' + escHtmlTg(bank.bankId) + '</b>\n💳 Số tài khoản: <code>' + escHtmlTg(bank.accountNo) + '</code>\n👤 Chủ tài khoản: <b>' + escHtmlTg(bank.accountName) + '</b>\n\n<blockquote>💡 Nhập trực tiếp thông tin mới theo cú pháp:\n<code>MA_NGAN_HANG SO_TAI_KHOAN TEN_CHU_TK</code>\nVí dụ: <code>MB 0974207209 PHAM NGOC CHI</code></blockquote>',
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Về Admin Panel', 'tg:adm:menu', 'danger')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:adm:orders') {
        const pend = readOrders().filter((x) => x.status === 'pending').slice(-8).reverse();
        const linesO = ['💳 <b>ĐƠN NẠP ĐANG CHỜ DUYỆT (' + pend.length + ')</b>', '━━━━━━━━━━━━━━━━━━━━━━'];
        const kbO = [];
        if (!pend.length) linesO.push('<blockquote>✅ Không có đơn nạp nào đang chờ duyệt.</blockquote>');
        pend.forEach((o) => {
          linesO.push('• <code>' + escHtmlTg(o.code) + '</code> · ID: <code>' + escHtmlTg(o.tgChatId || o.uid) + '</code> · <b>' + Number(o.amount).toLocaleString('vi-VN') + 'đ</b>');
          kbO.push([
            tgBtn('✅ Duyệt ' + o.code + ' (+' + Math.round(o.amount / 1000) + 'k)', 'tg:adm:approve:' + o.id, 'success'),
            tgBtn('❌ Từ chối', 'tg:adm:reject:' + o.id, 'danger')
          ]);
        });
        kbO.push([tgBtn('🔄 Tải lại', 'tg:adm:orders', 'primary'), tgBtn('⬅️ Admin Panel', 'tg:adm:menu', 'danger')]);
        await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: linesO.join('\n'), reply_markup: { inline_keyboard: kbO } }, msgId);
        return;
      }
      if (data === 'tg:adm:users') {
        const bList = readTgBotUsers().slice(-10).reverse();
        const linesU = ['👤 <b>10 USER BOT GẦN NHẤT</b>', '━━━━━━━━━━━━━━━━━━━━━━'];
        bList.forEach((u) => {
          const isV = u.expiresAt && new Date(u.expiresAt).getTime() > Date.now();
          linesU.push((isV ? '👑' : '⚪') + ' <code>' + escHtmlTg(u.chatId) + '</code> · ' + escHtmlTg(u.tgName || 'User') + ' · Ví: <b>' + Number(u.walletBalance || 0).toLocaleString('vi-VN') + 'đ</b>');
        });
        linesU.push('<blockquote>💡 Lệnh nhanh Admin:\n• <code>/cong [chatId] [tiền] [ngày]</code>\n• <code>/tru [chatId] [tiền]</code>\n• <code>/huyvip [chatId]</code></blockquote>');
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML', text: linesU.join('\n'),
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Về Admin Panel', 'tg:adm:menu', 'danger')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:adm:channels') {
        const sc = readSiteConfig();
        tgInputState.set(chatId, { mode: 'adm_setlinks', expires: Date.now() + 5 * 60 * 1000 });
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '🔗 <b>CÀI ĐẶT KÊNH &amp; HỖ TRỢ</b>\n━━━━━━━━━━━━━━━━━━━━━━\n👨‍💻 Hỗ trợ: <b>' + escHtmlTg(sc.support || '@saiginh200') + '</b>\n📢 Kênh TB: <b>' + escHtmlTg(sc.notifyChannelUrl || '@THONGBAOSPIDERMAN') + '</b>\n💬 Nhóm Chat: <b>' + escHtmlTg(sc.chatGroupUrl || '@NHOMCHATSPIDERMAN') + '</b>\n🧾 Check Bill (Auto nạp): <b>' + escHtmlTg(sc.billChannelUrl || '@CHECKBILLSPIDERMAN') + '</b>\n🔥 Kênh Feedback: <b>' + escHtmlTg(sc.feedbackChannelUrl || sc.notifyChannelUrl || '@THONGBAOSPIDERMAN') + '</b>\n\n<blockquote>⚠️ Bot phải là <b>Admin</b> trong Kênh Check Bill &amp; Kênh Feedback để tự động đăng bài.\n💡 Gửi 5 mục cách nhau bởi dấu cách (hoặc |) để cập nhật:\n<code>@admin @kenh_tb @nhom_chat @check_bill @kenh_feedback</code></blockquote>',
          reply_markup: { inline_keyboard: [[tgBtn('⬅️ Về Admin Panel', 'tg:adm:menu', 'danger')]] }
        }, msgId);
        return;
      }
      if (data === 'tg:adm:gifts') {
        const gcs = readGiftcodes().slice(-10).reverse();
        const linesG = ['🎁 <b>DANH SÁCH GIFTCODE (10 MÃ MỚI NHẤT)</b>', '━━━━━━━━━━━━━━━━━━━━━━'];
        if (!gcs.length) linesG.push('<blockquote>Chưa có Giftcode nào.</blockquote>');
        gcs.forEach((g) => {
          linesG.push('• <code>' + escHtmlTg(g.code) + '</code> (+' + Number(g.rewardMoney || 0).toLocaleString('vi-VN') + 'đ / +' + (g.rewardHours || 0) + 'h) · ' + (g.usedBy || []).length + '/' + g.maxUses);
        });
        linesG.push('<blockquote>💡 Dùng <code>/taogift [tiền] [giờ] [lượt] [ghi_chú]</code> hoặc <code>/xoagift [mã]</code></blockquote>');
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML', text: linesG.join('\n'),
          reply_markup: { inline_keyboard: [[tgBtn('🎁 Tạo nhanh (+50k & +2h)', 'tg:adm:gengift', 'success')], [tgBtn('⬅️ Admin Panel', 'tg:adm:menu', 'danger')]] }
        }, msgId);
        return;
      }
      if (data.startsWith('tg:adm:fb_ok:') || data.startsWith('tg:adm:fb_no:')) {
        const isOk = data.startsWith('tg:adm:fb_ok:');
        const fbId = data.split(':')[3];
        const fb = tgPendingFeedbacks.get(fbId);
        if (!fb) {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '⚠️ Feedback này đã được xử lý hoặc hết hạn.' });
          return;
        }
        tgPendingFeedbacks.delete(fbId);
        if (!isOk) {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '❌ Đã từ chối Feedback từ ' + fb.fromUser });
          return;
        }
        const sc = readSiteConfig();
        const fbTarget = resolveTgChannelTarget(sc.feedbackChannelChatId || sc.feedbackChannelUrl || sc.notifyChannelUrl);
        if (!fbTarget) {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '⚠️ Chưa cài đặt <b>Kênh Feedback</b>! Vào <b>Admin Panel -> 🔗 Kênh &amp; Hỗ Trợ</b> để cài kênh.' });
          return;
        }
        const me = await getTgBotMe(cfg.token);
        const botAt = me && me.username ? '@' + me.username : '@SpidermanBot';
        const cap = [
          '🔥 <b>FEEDBACK · SPIDERMAN AI</b>',
          '━━━━━━━━━━━━━━━━━━━━━━',
          (fb.text ? ('<blockquote>' + escHtmlTg(fb.text) + '</blockquote>') : ''),
          '🤖 <b>BOT:</b> ' + escHtmlTg(botAt),
          '👨‍💻 <b>ADMIN:</b> ' + escHtmlTg(sc.support || '@saiginh200'),
          '🧾 <b>CHECK BILL:</b> ' + escHtmlTg(sc.billChannelUrl || '@CHECKBILLSPIDERMAN'),
          '📢 <b>FEEDBACK:</b> ' + escHtmlTg(sc.feedbackChannelUrl || sc.notifyChannelUrl || '@THONGBAOSPIDERMAN')
        ].filter(Boolean).join('\n');
        const sendRes = fb.photoFileId
          ? await tgApiRaw(cfg.token, 'sendPhoto', { chat_id: fbTarget, photo: fb.photoFileId, caption: cap, parse_mode: 'HTML' })
          : await tgApiRaw(cfg.token, 'sendMessage', { chat_id: fbTarget, text: cap, parse_mode: 'HTML' });
        if (sendRes && sendRes.ok) {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '✅ Đã duyệt &amp; đăng Feedback lên kênh <b>' + escHtmlTg(fbTarget) + '</b>!' });
        } else {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '❌ Không đăng được lên <b>' + escHtmlTg(fbTarget) + '</b>: ' + escHtmlTg((sendRes && sendRes.description) || 'Hãy thêm Bot làm Admin kênh!') });
        }
        return;
      }
      if (data.startsWith('tg:adm:approve:') || data.startsWith('tg:adm:reject:')) {
        const isApp = data.startsWith('tg:adm:approve:');
        const oid = data.split(':')[3];
        const orders = readOrders();
        const ord = orders.find((x) => x.id === oid);
        if (!ord || ord.status !== 'pending') {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '⚠️ Đơn này đã được xử lý trước đó.' });
          return;
        }
        if (isApp) {
          ord.status = 'approved'; ord.approvedAt = Date.now();
          const botUsers = readTgBotUsers();
          let bu = botUsers.find((x) => String(x.chatId) === String(ord.tgChatId || ord.uid));
          if (!bu) bu = touchTgBotUser(ord.tgChatId || ord.uid, null);
          bu.walletBalance = Math.round(Number(bu.walletBalance || 0)) + Math.round(Number(ord.amount || 0));
          bu.totalDeposited = Math.round(Number(bu.totalDeposited || 0)) + Math.round(Number(ord.amount || 0));
          writeTgBotUsers(botUsers);
          writeOrders(orders);
          await tgApi(cfg.token, 'sendMessage', { chat_id: bu.chatId, parse_mode: 'HTML', text: '✅ <b>NẠP TIỀN THÀNH CÔNG!</b>\n• Cộng: <b>+' + Number(ord.amount).toLocaleString('vi-VN') + 'đ</b>\n• Số dư mới: <b>' + bu.walletBalance.toLocaleString('vi-VN') + 'đ</b>' }).catch(() => {});
          broadcastDepositSuccess({ username: ord.username, telegramChatId: bu.chatId }, ord, ord.amount, 'Admin Duyệt Tay', bu.walletBalance).catch(() => {});
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '✅ Đã duyệt đơn ' + ord.code + ' (+' + Number(ord.amount).toLocaleString('vi-VN') + 'đ) & đã gửi Check Bill.' });
        } else {
          ord.status = 'rejected'; ord.rejectedAt = Date.now();
          writeOrders(orders);
          await tgApi(cfg.token, 'sendMessage', { chat_id: String(ord.tgChatId || ord.uid), text: '❌ Đơn nạp ' + ord.code + ' đã bị từ chối.' }).catch(() => {});
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '❌ Đã từ chối đơn ' + ord.code });
        }
        return;
      }
    }
    return;
  }

  const msg = upd && (upd.message || upd.channel_post);
  if (!msg || !msg.chat || !msg.chat.id) return;
  const chatId = String(msg.chat.id);
  const text = String(msg.text || msg.caption || '').trim();
  if (msg.from && !msg.from.is_bot) touchTgBotUser(chatId, msg.from);

  if (TG_BDSD_CHAT_ID && chatId === TG_BDSD_CHAT_ID) {
    const res = await processBdsdText(text, { chatId, messageId: msg.message_id });
    if (res && res.credited) {
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: '✅ Đã tự động cộng +' + Number(res.amount).toLocaleString('vi-VN') + 'đ cho ' + res.username + ' (Mã: ' + res.code + ')'
      });
    }
    return;
  }

  if (!(isTgAdmin(chatId, cfg) && text.startsWith('/setnhom'))) {
    const joinChkMsg = await checkTgGroupMember(cfg, chatId);
    if (!joinChkMsg.ok) {
      await sendTgForceJoinPrompt(cfg, chatId, joinChkMsg, null);
      return;
    }
  }

  if (text.startsWith('/start') || /^(👤 Hồ Sơ|\/menu)$/i.test(text)) {
    tgInputState.delete(chatId);
    tgActiveGameWatch.delete(chatId);
    const bonus = grantJoinBonusIfEligible(chatId);
    await tgApi(cfg.token, 'sendMessage', {
      chat_id: chatId,
      text: bonus.granted
        ? '🤖 Chào mừng đến với <b>SPIDERMAN AI</b>!\n🎁 <b>Bạn được tặng +30 phút dùng Tool VIP tân thủ!</b>'
        : '🤖 Chào mừng đến với <b>SPIDERMAN AI</b>!',
      parse_mode: 'HTML',
      reply_markup: buildTgMenuMarkup(chatId, cfg)
    });
    await sendTgMainCard(cfg, chatId, null);
    return;
  }
  if (/^\/cancel$/i.test(text)) {
    tgInputState.delete(chatId);
    await sendTgMainCard(cfg, chatId, null);
    return;
  }

  // Reply keyboard shortcuts
  if (/^(🤖 Sảnh Game AI|\/(dudoan|games))$/i.test(text)) { tgInputState.delete(chatId); await sendTgCategoryMenu(cfg, chatId, null); return; }
  if (/^(💎 Mua Gói VIP|\/(vip|muagoi))$/i.test(text)) { tgInputState.delete(chatId); await sendTgShopMenu(cfg, chatId, null); return; }
  if (/^(🏦 Nạp Ví QR|\/nap)$/i.test(text)) { tgInputState.delete(chatId); await sendTgDepositMenu(cfg, chatId, null); return; }
  if (/^(🎁 Nhập Giftcode)$/i.test(text)) {
    tgInputState.set(chatId, { mode: 'gift', expires: Date.now() + 5 * 60 * 1000 });
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '🎁 Gửi mã Giftcode của bạn vào đây (VD: TMGIFT-XXXXXX):' });
    return;
  }
  if (/^(🔍 Phân Tích Hash|\/hash)$/i.test(text)) {
    const vipH = getTgVipInfo(chatId);
    if (!vipH.ok) { await sendTgNoVip(cfg, chatId, null); return; }
    tgInputState.set(chatId, { mode: 'hash', expires: Date.now() + 30 * 60 * 1000 });
    await sendFreshTgMessage(cfg, chatId, {
      parse_mode: 'HTML',
      text: '🔬 <b>CHẾ ĐỘ PHÂN TÍCH MÃ HASH TỰ ĐỘNG</b>\n━━━━━━━━━━━━━━━━━━━━━━\n<blockquote>💡 Gửi trực tiếp mã <b>MD5 (32)</b>, <b>SHA-1 (40)</b>, <b>SHA-256 (64)</b> hoặc <b>SHA-512 (128)</b> vào khung chat.\nBot tự nhận diện loại mã và trả dự đoán liên tục. Bấm <b>⬅️ Quay lại</b> khi muốn thoát!</blockquote>',
      reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
    }, null);
    return;
  }
  if (/^(🔥 Auto Cược LC79|\/autobet)$/i.test(text)) {
    const vip = getTgVipInfo(chatId);
    if (!vip.ok || !vip.allowAutoBet) { await sendTgNoVip(cfg, chatId); return; }
    const s = getAutoBetSession('tg_' + chatId, true);
    if (!s.loggedIn) {
      tgInputState.set(chatId, { mode: 'ab_login', expires: Date.now() + 5 * 60 * 1000 });
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '🔐 <b>ĐĂNG NHẬP LC79 ĐỂ TIẾP TỤC</b>\nVui lòng gửi tài khoản &amp; mật khẩu LC79 theo cú pháp:\n<code>taikhoan matkhau</code>\n\n<i>(Ví dụ: nguyenvana 123456 · Gửi /cancel để hủy)</i>',
        reply_markup: { inline_keyboard: [[tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
      });
      return;
    }
    await sendTgAutoBetMenu(cfg, chatId, null);
    return;
  }
  if (/^(💬 Hỗ Trợ|\/(hotro|support|help))$/i.test(text)) { tgInputState.delete(chatId); await sendTgSupportMenu(cfg, chatId); return; }
  if (/^(🛠 Admin Panel|\/admin)$/i.test(text) && isTgAdmin(chatId, cfg)) { tgInputState.delete(chatId); await sendTgAdminMenu(cfg, chatId, null); return; }

  // Direct slash commands
  if (text.startsWith('/giftcode ')) {
    tgInputState.delete(chatId);
    const out = await redeemTgGiftcode(chatId, text.slice(10));
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: out.msg });
    return;
  }
  if (text.startsWith('/md5 ') || text.startsWith('/sha256 ')) {
    const rawH = text.split(/\s+/).slice(1).join('');
    const a = analyzeHexHash(rawH);
    if (!a) {
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '❌ <b>Mã Hash không hợp lệ!</b> Cần đúng chuỗi hex 32 (MD5), 40 (SHA-1), 64 (SHA-256) hoặc 128 ký tự (SHA-512).',
        reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
      });
      return;
    }
    tgInputState.set(chatId, { mode: 'hash', expires: Date.now() + 30 * 60 * 1000 });
    await tgApi(cfg.token, 'sendMessage', {
      chat_id: chatId, parse_mode: 'HTML', text: formatHashAnalysisTg(a),
      reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
    });
    return;
  }

  // Auto-detect MD5 / SHA-1 / SHA-256 / SHA-512 pasted directly & stay in continuous hash mode until user clicks Back
  const autoHash = analyzeHexHash(text);
  if (autoHash) {
    tgInputState.set(chatId, { mode: 'hash', expires: Date.now() + 30 * 60 * 1000 });
    await tgApi(cfg.token, 'sendMessage', {
      chat_id: chatId, parse_mode: 'HTML', text: formatHashAnalysisTg(autoHash),
      reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
    });
    return;
  }

  // Admin slash commands
  if (isTgAdmin(chatId, cfg) && text.startsWith('/setbank ')) {
    const args = text.split(/\s+/).slice(1);
    if (args.length < 3) {
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '❌ Cú pháp: <code>/setbank MB 0974207209 PHAM NGOC CHI</code>' }, null);
      return;
    }
    const bank = { bankId: String(args[0]).toUpperCase(), accountNo: String(args[1]).trim(), accountName: args.slice(2).join(' ').toUpperCase() };
    writeBankConfig(bank);
    await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '✅ Đã cập nhật Bank QR: <b>' + escHtmlTg(bank.bankId) + '</b> · <code>' + escHtmlTg(bank.accountNo) + '</code> · <b>' + escHtmlTg(bank.accountName) + '</b>' }, null);
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/suagoi ')) {
    const args = text.split(/\s+/).slice(1);
    const pid = String(args[0] || '').trim().toLowerCase();
    const price = Math.round(Number(args[1] || 0));
    const days = Math.round(Number(args[2] || 0));
    const cur = getPackages(true).find((x) => x.id === pid);
    if (!cur || price < 1000) {
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '❌ Cú pháp: <code>/suagoi [1d|3d|7d|30d|90d|lifetime] [giá>=1000] [số_ngày]</code>' }, null);
      return;
    }
    const sc = readSiteConfig();
    if (!sc.pkgCustom) sc.pkgCustom = {};
    sc.pkgCustom[pid] = Object.assign({}, sc.pkgCustom[pid] || {}, { price, days: days >= 1 ? days : cur.days });
    writeSiteConfig(sc);
    await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '✅ Đã cập nhật gói <code>' + pid + '</code>: <b>' + price.toLocaleString('vi-VN') + 'đ</b> · ' + (days >= 1 ? days : cur.days) + ' ngày.' }, null);
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/tru ')) {
    const args = text.split(/\s+/).slice(1);
    const targetId = String(args[0] || '').trim();
    const subMoney = Math.max(0, Math.round(Number(args[1] || 0)));
    if (!targetId || subMoney <= 0) return;
    const botUsers = readTgBotUsers();
    const bu = botUsers.find((x) => String(x.chatId) === targetId);
    if (!bu) { await sendFreshTgMessage(cfg, chatId, { text: '❌ Không tìm thấy user ' + targetId }, null); return; }
    bu.walletBalance = Math.max(0, Math.round(Number(bu.walletBalance || 0)) - subMoney);
    writeTgBotUsers(botUsers);
    await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '✅ Đã trừ <b>-' + subMoney.toLocaleString('vi-VN') + 'đ</b> của ID <code>' + targetId + '</code>. Còn: <b>' + bu.walletBalance.toLocaleString('vi-VN') + 'đ</b>' }, null);
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/huyvip ')) {
    const targetId = text.slice(8).trim();
    const botUsers = readTgBotUsers();
    const bu = botUsers.find((x) => String(x.chatId) === targetId);
    if (!bu) { await sendFreshTgMessage(cfg, chatId, { text: '❌ Không tìm thấy user ' + targetId }, null); return; }
    bu.expiresAt = null; bu.planName = ''; bu.allowAutoBet = false;
    writeTgBotUsers(botUsers);
    await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '✅ Đã thu hồi VIP của ID <code>' + targetId + '</code>.' }, null);
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/setnhom')) {
    const raw = text.slice(8).trim();
    const args = raw.includes('|') ? raw.split('|').map((s) => s.trim()).filter(Boolean) : raw.split(/\s+/).filter(Boolean);
    const target = String(args[0] || '').trim();
    const sc = readSiteConfig();
    if (!target || /^(off|tat|xoa|none)$/i.test(target)) {
      sc.requiredGroupChatId = '';
      sc.requiredGroupInviteUrl = '';
      sc.requiredGroupUsername = '';
      writeSiteConfig(sc);
      await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '✅ Đã <b>TẮT</b> yêu cầu tham gia kênh/nhóm bắt buộc.' }, null);
      return;
    }
    sc.requiredGroupChatId = target;
    sc.requiredGroupInviteUrl = String(args[1] || (target.startsWith('@') ? ('https://t.me/' + target.slice(1)) : '')).trim();
    sc.requiredGroupUsername = String(args[2] || (target.startsWith('@') ? target : '')).trim();
    writeSiteConfig(sc);
    const chkB = await verifyBotInRequiredGroup(cfg, sc.requiredGroupChatId);
    const stB = chkB.ok
      ? ('🟢 Bot <b>' + escHtmlTg(chkB.botUsername) + '</b> đã vào kênh &amp; sẵn sàng kiểm tra!')
      : ('🔴 <b>CẢNH BÁO:</b> ' + escHtmlTg(chkB.reason || 'Hãy thêm Bot vào kênh/nhóm và cấp quyền Admin!'));
    await sendFreshTgMessage(cfg, chatId, {
      parse_mode: 'HTML',
      text: '✅ <b>ĐÃ LƯU KÊNH/NHÓM BẮT BUỘC</b>\n🆔 ID: <code>' + escHtmlTg(sc.requiredGroupChatId) + '</code>\n🔗 Link: ' + escHtmlTg(sc.requiredGroupInviteUrl || 'Chưa có') + '\n👤 Username: <b>' + escHtmlTg(sc.requiredGroupUsername || 'Chưa có') + '</b>\n🤖 Trạng thái Bot: ' + stB
    }, null);
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/taogift')) {
    const args = text.split(/\s+/).slice(1);
    const rewardMoney = Math.max(0, Math.round(Number(args[0] || 50000)));
    const rewardHours = Math.max(0, Number(args[1] || 2));
    const maxUses = Math.max(1, parseInt(args[2] || '20', 10) || 20);
    const note = args.slice(3).join(' ') || 'Quà từ Admin';
    const code = genGiftcode();
    const gc = {
      id: 'gc_' + crypto.randomBytes(5).toString('hex'),
      code, rewardMoney, rewardHours, maxUses, usedBy: [], usedHistory: [],
      startsAt: null, expiresAt: null, note, active: true, createdAt: Date.now()
    };
    const codes = readGiftcodes(); codes.push(gc); writeGiftcodes(codes);
    await tgApi(cfg.token, 'sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: '🎁 <b>ĐÃ TẠO GIFTCODE:</b> <code>' + escHtmlTg(code) + '</code>\n• Tiền: +' + rewardMoney.toLocaleString('vi-VN') + 'đ · VIP: +' + rewardHours + 'h · Lượt: ' + maxUses
    });
    return;
  }
  if (isTgAdmin(chatId, cfg) && /^\/dsgift$/i.test(text)) {
    const gcs = readGiftcodes().slice(-15).reverse();
    const msgOut = gcs.length
      ? '🎁 <b>DANH SÁCH GIFTCODE:</b>\n' + gcs.map((g) => '• <code>' + escHtmlTg(g.code) + '</code> (+' + Number(g.rewardMoney || 0).toLocaleString('vi-VN') + 'đ / +' + (g.rewardHours || 0) + 'h) · ' + (g.usedBy || []).length + '/' + g.maxUses + (g.active === false ? ' 🔒' : ' 🟢')).join('\n')
      : '🎁 Chưa có Giftcode nào.';
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: msgOut });
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/xoagift ')) {
    const code = text.slice(9).trim().toUpperCase();
    const gcs = readGiftcodes();
    const next = gcs.filter((x) => String(x.code || '').toUpperCase() !== code);
    writeGiftcodes(next);
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: next.length < gcs.length ? ('🗑 Đã xóa Giftcode ' + code) : ('❌ Không tìm thấy Giftcode ' + code) });
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/cong ')) {
    const args = text.split(/\s+/).slice(1);
    const targetId = String(args[0] || '').trim();
    const addMoney = Math.max(0, Math.round(Number(args[1] || 0)));
    const addDays = Math.max(0, Number(args[2] || 0));
    if (!targetId) return;
    const botUsers = readTgBotUsers();
    let bu = botUsers.find((x) => String(x.chatId) === targetId);
    if (!bu) bu = touchTgBotUser(targetId, null);
    if (addMoney > 0) bu.walletBalance = Math.round(Number(bu.walletBalance || 0)) + addMoney;
    if (addDays > 0) {
      const curExp = bu.expiresAt ? new Date(bu.expiresAt).getTime() : 0;
      const base = new Date(curExp > Date.now() ? curExp : Date.now());
      base.setDate(base.getDate() + addDays);
      bu.expiresAt = base.toISOString();
      bu.planName = 'Gói Admin Cấp';
      bu.allowAutoBet = true;
    }
    writeTgBotUsers(botUsers);
    await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '✅ Đã cộng +' + addMoney.toLocaleString('vi-VN') + 'đ & +' + addDays + ' ngày cho ID ' + targetId });
    await tgApi(cfg.token, 'sendMessage', { chat_id: targetId, text: '🎉 Admin vừa cộng +' + addMoney.toLocaleString('vi-VN') + 'đ & +' + addDays + ' ngày VIP vào tài khoản của bạn!' }).catch(() => {});
    return;
  }
  if (isTgAdmin(chatId, cfg) && text.startsWith('/thongbao ')) {
    const msgTxt = text.slice(10).trim();
    if (msgTxt) {
      const st = await broadcastAllTgUsers(cfg, 'THÔNG BÁO TỪ HỆ THỐNG VIP', msgTxt);
      await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '✅ Đã gửi thông báo tới ' + st.sent + '/' + st.total + ' người dùng Bot.' });
    }
    return;
  }

  // Pending input states
  const pendInput = tgInputState.get(chatId);
  if (pendInput && pendInput.expires >= Date.now()) {
    tgInputState.delete(chatId);
    if (pendInput.mode === 'dep_amount') {
      const amt = Math.round(Number(text.replace(/[^0-9]/g, '') || 0));
      await createTgDepositOrder(cfg, chatId, amt);
      return;
    }
    if (pendInput.mode === 'gift') {
      const out = await redeemTgGiftcode(chatId, text);
      await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: out.msg });
      return;
    }
    if (pendInput.mode === 'hash') {
      const vipH2 = getTgVipInfo(chatId);
      if (!vipH2.ok) { tgInputState.delete(chatId); await sendTgNoVip(cfg, chatId, null); return; }
      tgInputState.set(chatId, { mode: 'hash', expires: Date.now() + 30 * 60 * 1000 });
      await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '❌ <b>Không nhận diện được mã Hash hợp lệ!</b>\n<blockquote>💡 Gửi chuỗi hex 32 (MD5), 40 (SHA-1), 64 (SHA-256) hoặc 128 ký tự (SHA-512), hoặc bấm <b>⬅️ Quay lại</b> để thoát.</blockquote>',
        reply_markup: { inline_keyboard: [[tgBtn('⬅️ Quay lại', 'tg:hash:back', 'danger')]] }
      });
      return;
    }
    if (pendInput.mode === 'feedback') {
      const fbId = 'fb_' + crypto.randomBytes(4).toString('hex');
      const photoArr = Array.isArray(msg.photo) && msg.photo.length ? msg.photo : null;
      const photoFileId = photoArr ? photoArr[photoArr.length - 1].file_id : '';
      const fbText = String(msg.caption || msg.text || '').trim();
      const fromUser = msg.from && msg.from.username ? '@' + msg.from.username : ('ID ' + chatId);
      tgPendingFeedbacks.set(fbId, { id: fbId, fromChatId: chatId, fromUser, text: fbText, photoFileId, createdAt: Date.now() });
      if (tgPendingFeedbacks.size > 200) {
        const firstK = tgPendingFeedbacks.keys().next().value;
        tgPendingFeedbacks.delete(firstK);
      }
      if (cfg.adminChatId) {
        const admCap = '📝 <b>FEEDBACK MỚI CHỜ DUYỆT</b>\n• Từ: <b>' + escHtmlTg(fromUser) + '</b> (<code>' + escHtmlTg(chatId) + '</code>)\n' + (fbText ? ('• Nội dung: <i>' + escHtmlTg(fbText) + '</i>') : '');
        const admKb = { inline_keyboard: [[
          tgBtn('✅ Duyệt & Đăng Feedback', 'tg:adm:fb_ok:' + fbId, 'success'),
          tgBtn('❌ Từ chối', 'tg:adm:fb_no:' + fbId, 'danger')
        ]] };
        if (photoFileId) {
          await tgApi(cfg.token, 'sendPhoto', { chat_id: cfg.adminChatId, photo: photoFileId, caption: admCap, parse_mode: 'HTML', reply_markup: admKb }).catch(() => {});
        } else {
          await tgApi(cfg.token, 'sendMessage', { chat_id: cfg.adminChatId, text: admCap, parse_mode: 'HTML', reply_markup: admKb }).catch(() => {});
        }
      }
      await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '✅ Cảm ơn bạn! Feedback đã được gửi tới Admin để duyệt đăng lên kênh.' });
      return;
    }
    if (pendInput.mode === 'ab_bet') {
      const amt = Math.max(1000, Math.round(Number(text.replace(/[^0-9]/g, '') || 1000)));
      const s = getAutoBetSession('tg_' + chatId, true);
      s.baseAmount = amt;
      if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
      s.settings.stake = amt;
      await sendTgAutoBetMenu(cfg, chatId, null);
      return;
    }
    if (pendInput.mode === 'ab_profit') {
      const amt = Math.max(0, Math.round(Number(text.replace(/[^0-9]/g, '') || 0)));
      const s = getAutoBetSession('tg_' + chatId, true);
      s.profitTarget = amt;
      if (!s.settings) s.settings = Object.assign({}, AUTO_BET_DEFAULTS);
      s.settings.takeProfit = amt;
      await sendTgAutoBetMenu(cfg, chatId, null);
      return;
    }
    if (pendInput.mode === 'ab_balstop') {
      const parts = text.trim().split(/\s+/);
      const s = getAutoBetSession('tg_' + chatId, true);
      s.stopHighBalance = Math.max(0, Math.round(Number(String(parts[0] || '0').replace(/[^0-9]/g, '') || 0)));
      s.stopLowBalance = Math.max(0, Math.round(Number(String(parts[1] || '0').replace(/[^0-9]/g, '') || 0)));
      await sendTgAutoBetMenu(cfg, chatId, null);
      return;
    }
    if (pendInput.mode === 'ab_login') {
      const parts = text.split(/\s+/);
      if (parts.length < 2) {
        tgInputState.set(chatId, { mode: 'ab_login', expires: Date.now() + 5 * 60 * 1000 });
        await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '❌ Sai cú pháp. Vui lòng nhập lại: taikhoan matkhau' });
        return;
      }
      const s = getAutoBetSession('tg_' + chatId, true);
      const waitMsg = await tgApi(cfg.token, 'sendMessage', {
        chat_id: chatId, parse_mode: 'HTML',
        text: '⏳ <b>ĐANG KẾT NỐI MÁY CHỦ LC79…</b>\n▓▓░░░░░░░░ 20% · Vui lòng chờ 3s',
        reply_markup: { inline_keyboard: [[{ text: '⏳ Đang đăng nhập…', callback_data: 'tg:noop' }]] }
      }).catch(() => null);
      const waitId = waitMsg && waitMsg.result ? waitMsg.result.message_id : null;
      const loginTask = loginAutoBet(s, parts[0], parts.slice(1).join(' '), true);
      if (waitId) {
        setTimeout(() => {
          tgApi(cfg.token, 'editMessageText', {
            chat_id: chatId, message_id: waitId, parse_mode: 'HTML',
            text: '⏳ <b>ĐANG XÁC THỰC TÀI KHOẢN LC79…</b>\n▓▓▓▓▓▓░░░░ 60% · Vui lòng chờ 2s',
            reply_markup: { inline_keyboard: [[{ text: '⏳ Đang xác thực…', callback_data: 'tg:noop' }]] }
          }).catch(() => {});
        }, 700);
      }
      try {
        await loginTask;
        if (waitId) {
          await tgApi(cfg.token, 'editMessageText', {
            chat_id: chatId, message_id: waitId, parse_mode: 'HTML',
            text: '✅ <b>ĐĂNG NHẬP LC79 THÀNH CÔNG!</b>\n▓▓▓▓▓▓▓▓▓▓ 100% · Đang mở bảng điều khiển…'
          }).catch(() => {});
        }
        await sendTgAutoBetMenu(cfg, chatId, null);
      } catch (e) {
        const errTxt = '❌ Đăng nhập LC79 thất bại: ' + String(e && e.message || e);
        if (waitId) {
          await tgApi(cfg.token, 'editMessageText', {
            chat_id: chatId, message_id: waitId,
            text: errTxt,
            reply_markup: { inline_keyboard: [[{ text: '🔄 Thử đăng nhập lại', callback_data: 'tg:ab:login' }], [tgBtn('🏠 Menu chính', 'tg:home', 'danger')]] }
          }).catch(() => {});
        } else {
          await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: errTxt });
        }
      }
      return;
    }
    if ((pendInput.mode === 'adm_pkgedit_price' || pendInput.mode === 'adm_pkgedit_days') && isTgAdmin(chatId, cfg)) {
      const val = Math.round(Number(text.replace(/[^0-9]/g, '') || 0));
      const pid = pendInput.pkgId;
      const sc = readSiteConfig();
      if (!sc.pkgCustom) sc.pkgCustom = {};
      const obj = Object.assign({}, sc.pkgCustom[pid] || {});
      if (pendInput.mode === 'adm_pkgedit_price' && val >= 1000) obj.price = val;
      if (pendInput.mode === 'adm_pkgedit_days' && val >= 1) obj.days = val;
      sc.pkgCustom[pid] = obj;
      writeSiteConfig(sc);
      await sendTgAdminPackageDetail(cfg, chatId, pid, null);
      return;
    }
    if (pendInput.mode === 'adm_setbank' && isTgAdmin(chatId, cfg)) {
      const parts = text.trim().split(/\s+/);
      if (parts.length < 3) {
        await sendFreshTgMessage(cfg, chatId, { parse_mode: 'HTML', text: '❌ Sai cú pháp. VD: <code>MB 0974207209 PHAM NGOC CHI</code>' }, null);
        return;
      }
      const bank = { bankId: String(parts[0]).toUpperCase(), accountNo: String(parts[1]).trim(), accountName: parts.slice(2).join(' ').toUpperCase() };
      writeBankConfig(bank);
      await sendFreshTgMessage(cfg, chatId, {
        parse_mode: 'HTML',
        text: '✅ Đã lưu Bank QR mới: <b>' + escHtmlTg(bank.bankId) + '</b> · <code>' + escHtmlTg(bank.accountNo) + '</code> · <b>' + escHtmlTg(bank.accountName) + '</b>',
        reply_markup: { inline_keyboard: [[tgBtn('🛠 Về Admin Panel', 'tg:adm:menu', 'primary')]] }
      }, null);
      return;
    }
    if (pendInput.mode === 'adm_setlinks' && isTgAdmin(chatId, cfg)) {
      const rawL = text.trim();
      const parts = rawL.includes('|') ? rawL.split('|').map((s) => s.trim()).filter(Boolean) : rawL.split(/\s+/).filter(Boolean);
      const sc = readSiteConfig();
      if (parts[0]) { sc.support = parts[0]; sc.supportUrl = 'https://t.me/' + parts[0].replace(/^@/, ''); }
      if (parts[1]) sc.notifyChannelUrl = parts[1];
      if (parts[2]) sc.chatGroupUrl = parts[2];
      if (parts[3]) sc.billChannelUrl = parts[3];
      if (parts[4]) sc.feedbackChannelUrl = parts[4];
      writeSiteConfig(sc);
      await sendFreshTgMessage(cfg, chatId, {
        parse_mode: 'HTML',
        text: '✅ Đã cập nhật thông tin kênh &amp; hỗ trợ!',
        reply_markup: { inline_keyboard: [[tgBtn('🛠 Về Admin Panel', 'tg:adm:menu', 'primary')]] }
      }, null);
      return;
    }
    if (pendInput.mode === 'adm_setgroup' && isTgAdmin(chatId, cfg)) {
      const raw = text.trim();
      const parts = raw.includes('|') ? raw.split('|').map((s) => s.trim()).filter(Boolean) : raw.split(/\s+/).filter(Boolean);
      const target = String(parts[0] || '').trim();
      const sc = readSiteConfig();
      if (!target || /^(off|tat|xoa|none)$/i.test(target)) {
        sc.requiredGroupChatId = '';
        sc.requiredGroupInviteUrl = '';
        sc.requiredGroupUsername = '';
        writeSiteConfig(sc);
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '✅ Đã <b>TẮT</b> yêu cầu tham gia kênh/nhóm bắt buộc.',
          reply_markup: { inline_keyboard: [[tgBtn('🛠 Về Admin Panel', 'tg:adm:menu', 'primary')]] }
        }, null);
      } else {
        sc.requiredGroupChatId = target;
        sc.requiredGroupInviteUrl = String(parts[1] || (target.startsWith('@') ? ('https://t.me/' + target.slice(1)) : '')).trim();
        sc.requiredGroupUsername = String(parts[2] || (target.startsWith('@') ? target : '')).trim();
        writeSiteConfig(sc);
        const chkB = await verifyBotInRequiredGroup(cfg, sc.requiredGroupChatId);
        const stB = chkB.ok
          ? ('🟢 Bot <b>' + escHtmlTg(chkB.botUsername) + '</b> đã vào kênh &amp; sẵn sàng kiểm tra!')
          : ('🔴 <b>CẢNH BÁO:</b> ' + escHtmlTg(chkB.reason || 'Hãy thêm Bot vào kênh/nhóm và cấp quyền Admin!'));
        await sendFreshTgMessage(cfg, chatId, {
          parse_mode: 'HTML',
          text: '✅ <b>ĐÃ LƯU KÊNH/NHÓM BẮT BUỘC</b>\n🆔 ID: <code>' + escHtmlTg(sc.requiredGroupChatId) + '</code>\n🔗 Link: ' + escHtmlTg(sc.requiredGroupInviteUrl || 'Chưa có') + '\n👤 Username: <b>' + escHtmlTg(sc.requiredGroupUsername || 'Chưa có') + '</b>\n🤖 Trạng thái Bot: ' + stB,
          reply_markup: { inline_keyboard: [[tgBtn('🧪 Kiểm tra lại Bot', 'tg:adm:checkgroup', 'success')], [tgBtn('🛠 Về Admin Panel', 'tg:adm:menu', 'primary')]] }
        }, null);
      }
      return;
    }
    if (pendInput.mode === 'adm_broadcast' && isTgAdmin(chatId, cfg)) {
      const st = await broadcastAllTgUsers(cfg, 'THÔNG BÁO TỪ HỆ THỐNG VIP', text);
      await tgApi(cfg.token, 'sendMessage', { chat_id: chatId, text: '✅ Đã gửi thông báo tới ' + st.sent + '/' + st.total + ' người dùng Bot.' });
      return;
    }
  }
}

function startTelegramBotWorker() {
  async function loop() {
    const cfg = activeTgBot();
    if (cfg.token) {
      const res = await tgApi(cfg.token, 'getUpdates', { offset: tgPollOffset, timeout: 20, allowed_updates: ['message', 'callback_query', 'channel_post'] });
      if (res && res.ok && Array.isArray(res.result)) {
        for (const upd of res.result) {
          tgPollOffset = Math.max(tgPollOffset, Number(upd.update_id || 0) + 1);
          try { await handleTgUpdate(upd, cfg); } catch (e) {}
        }
      }
    }
    setTimeout(loop, cfg.token ? 1200 : 12000);
  }
  setTimeout(loop, 2500);
}


/* ---------------- user accounts (scrypt + HttpOnly cookie) & notifications ---------------- */
const userSessions = new Map();
const USER_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
function deviceRegistryFile() { return path.join(DATA, 'device-registry.json'); }
function readDeviceRegistry() {
  try {
    const j = JSON.parse(fs.readFileSync(deviceRegistryFile(), 'utf8'));
    return {
      devices: (j && j.devices && typeof j.devices === 'object') ? j.devices : {},
      ips: (j && j.ips && typeof j.ips === 'object') ? j.ips : {},
      tgIds: (j && j.tgIds && typeof j.tgIds === 'object') ? j.tgIds : {}
    };
  } catch (e) { return { devices: {}, ips: {}, tgIds: {} }; }
}
function writeDeviceRegistry(reg) {
  try { fs.writeFileSync(deviceRegistryFile(), JSON.stringify(reg)); } catch (e) {}
}
function usersDbFile() { return path.join(DATA, 'users.json'); }
function readUsers() {
  try { const j = JSON.parse(fs.readFileSync(usersDbFile(), 'utf8')); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
function writeUsers(rows) { fs.writeFileSync(usersDbFile(), JSON.stringify(rows.slice(-5000))); }
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(pw, user) {
  if (!user || !user.salt || !user.hash) return false;
  try {
    const calc = crypto.scryptSync(String(pw), Buffer.from(user.salt, 'hex'), 64);
    const exp = Buffer.from(user.hash, 'hex');
    return calc.length === exp.length && crypto.timingSafeEqual(calc, exp);
  } catch (e) { return false; }
}
function deviceCookieSecret() {
  return String(process.env.DEVICE_SECRET || KEY_SECRET || 'tm_dev_fallback_secret');
}
function signDeviceCookie(id) {
  const mac = crypto.createHmac('sha256', deviceCookieSecret()).update(id).digest('base64url');
  return id + '.' + mac;
}
function verifyDeviceCookie(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const idx = raw.lastIndexOf('.');
  if (idx < 1) return null;
  const id = raw.slice(0, idx), mac = raw.slice(idx + 1);
  const want = crypto.createHmac('sha256', deviceCookieSecret()).update(id).digest('base64url');
  try {
    if (mac.length === want.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return id;
  } catch (e) {}
  return null;
}
function getSignedDeviceId(req, res) {
  const existing = verifyDeviceCookie(cookies(req).tm_dev || '');
  if (existing) return existing;
  const id = 'SD' + crypto.randomBytes(12).toString('hex').toUpperCase();
  if (res && !res.headersSent) {
    const secure = isHttpsRequest(req);
    const prev = res.getHeader('Set-Cookie');
    const cval = 'tm_dev=' + encodeURIComponent(signDeviceCookie(id)) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (365 * 86400) + (secure ? '; Secure' : '');
    if (prev) res.setHeader('Set-Cookie', Array.isArray(prev) ? prev.concat(cval) : [prev, cval]);
    else res.setHeader('Set-Cookie', cval);
  }
  return id;
}
function setUserCookie(req, res, token, clear) {
  const secure = isHttpsRequest(req);
  const value = clear ? 'tm_user=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' :
    'tm_user=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + Math.floor(USER_SESSION_MS / 1000) + (secure ? '; Secure' : '');
  const prev = res.getHeader('Set-Cookie');
  if (prev) res.setHeader('Set-Cookie', Array.isArray(prev) ? prev.concat(value) : [prev, value]);
  else res.setHeader('Set-Cookie', value);
}
function uaFingerprint(req) {
  return crypto.createHash('sha256').update(String((req && req.headers && req.headers['user-agent']) || '')).digest('hex').slice(0, 16);
}
function issueUserSession(req, res, username) {
  if (process.env.ALLOW_MULTI_SESSION !== '1') {
    for (const [tok, rec] of userSessions) {
      if (rec && rec.username === username) userSessions.delete(tok);
    }
  }
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('hex');
  userSessions.set(token, { username, createdAt: now, lastSeen: now, expires: now + USER_SESSION_MS, ua: uaFingerprint(req) });
  setUserCookie(req, res, token, false);
  return token;
}
function getUserSession(req) {
  const token = cookies(req).tm_user || '';
  const item = token && userSessions.get(token);
  if (!item) return null;
  const now = Date.now();
  if (item.expires < now || (item.createdAt && (now - item.createdAt) > 30 * 86400 * 1000) || (item.lastSeen && (now - item.lastSeen) > 7 * 86400 * 1000)) {
    userSessions.delete(token);
    return null;
  }
  if (item.ua && req && item.ua !== uaFingerprint(req)) return null;
  item.lastSeen = now;
  const user = readUsers().find((u) => u.username === item.username);
  if (!user || user.blocked) return null;
  return { token, user };
}
function parseDeviceLabel(ua) {
  const s = String(ua || '');
  let os = 'Desktop';
  if (/iPhone/i.test(s)) os = 'iPhone';
  else if (/iPad/i.test(s)) os = 'iPad';
  else if (/Android/i.test(s)) os = 'Android Phone';
  else if (/Windows/i.test(s)) os = 'Windows PC';
  else if (/Mac OS/i.test(s)) os = 'Mac';
  let br = 'Browser';
  if (/CriOS|Chrome/i.test(s) && !/Edg/i.test(s)) br = 'Chrome';
  else if (/Safari/i.test(s) && !/Chrome/i.test(s)) br = 'Safari';
  else if (/Firefox/i.test(s)) br = 'Firefox';
  else if (/Edg/i.test(s)) br = 'Edge';
  return os + ' — ' + br;
}
function recordLoginEvent(user, req) {
  const ip = clientAddress(req);
  const device = parseDeviceLabel(req.headers['user-agent']);
  const list = Array.isArray(user.loginHistory) ? user.loginHistory.slice(0, 9) : [];
  list.unshift({ device, ip, at: Date.now() });
  user.loginHistory = list.slice(0, 8);
  user.lastIp = ip;
  user.lastLoginAt = Date.now();
}
function maskIp(ip) {
  const s = String(ip || '').trim();
  if (!s || s === '—') return '—';
  if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length === 4) return parts[0] + '.' + parts[1] + '.*.*';
  }
  if (s.includes(':')) {
    const parts = s.split(':').filter(Boolean);
    return parts.slice(0, 2).join(':') + ':*';
  }
  return '***';
}
function safeUserView(u, req) {
  const plans = { '0': ['BASIC', '#38bdf8'], '1': ['PRO', '#22c55e'], '2': ['PRO MAX', '#a855f7'], '3': ['VĨNH VIỄN', '#f6c453'], '9': ['NỘI BỘ', '#ff5f7e'] };
  const expMs = u.expiresAt ? new Date(u.expiresAt).getTime() : 0;
  const active = !u.blocked && Number.isFinite(expMs) && expMs > Date.now();
  const plan = plans[String(u.planCode || '1')] || plans['1'];
  const uidHash = sha256('tm_uid:' + u.username);
  const uid = uidHash.slice(0, 16).toUpperCase();
  const uid6 = String(parseInt(uidHash.slice(0, 8), 16) % 1000000).padStart(6, '0');
  const bal = Math.max(0, Math.round(Number(u.walletBalance || 0)));
  const integrityMd5 = md5Hex(uid + ':' + bal + ':' + (u.expiresAt || 'none'));
  const integritySig = hmacSha256(uid + ':' + bal + ':' + (u.expiresAt || 'none') + ':' + (u.planCode || '1')).slice(0, 24).toUpperCase();
  return {
    uid,
    uid6,
    username: u.username,
    displayName: u.username,
    avatar: 'anh-dai-dien-mac-dinh.webp',
    hasKey: active,
    allowAutoBet: !!active,
    isLifetime: !!(active && String(u.planCode || '') === '3' && expMs - Date.now() > 3650 * 86400000),
    planCode: String(u.planCode || '1'),
    plan: active ? plan[0] : 'NONE',
    color: active ? plan[1] : '#8b93a7',
    exp: u.expiresAt || null,
    daysLeft: active ? Math.max(0, Math.ceil((expMs - Date.now()) / 86400000)) : 0,
    createdAt: u.createdAt || Date.now(),
    lastLoginAt: u.lastLoginAt || Date.now(),
    currentIp: maskIp(req ? clientAddress(req) : (u.lastIp || '—')),
    loginHistory: Array.isArray(u.loginHistory) ? u.loginHistory.slice(0, 5).map((h) => ({ device: h.device, ip: maskIp(h.ip), at: h.at })) : [],
    telegramLinked: !!u.telegramChatId,
    telegramUsername: String(u.telegramUsername || ''),
    blocked: !!u.blocked,
    walletBalance: bal,
    totalDeposited: Math.round(Number(u.totalDeposited || 0)),
    totalSpent: Math.round(Number(u.totalSpent || 0)),
    integrityMd5,
    integritySig
  };
}

function md5Hex(s) { return crypto.createHash('md5').update(String(s)).digest('hex'); }
function hmacSha256(s) {
  const key = KEY_SECRET || 'tung-metsi-default-hmac-key-32bytes';
  return crypto.createHmac('sha256', key).update(String(s)).digest('hex');
}

const DEFAULT_PACKAGES = [
  { id: '1d',       name: 'Gói 1 Ngày (Full)',      days: 1,     price: 15000,  planCode: '1', badge: '1 NGÀY',    allowAutoBet: true,  desc: 'Full chức năng AI + Hash + Auto Cược LC79' },
  { id: '3d',       name: 'Gói Pro (3 Ngày)',       days: 3,     price: 35000,  planCode: '1', badge: 'PRO',       allowAutoBet: true,  desc: 'Full sảnh AI + Auto Cược LC79' },
  { id: '7d',       name: 'Gói Tuần (7 Ngày)',      days: 7,     price: 65000,  planCode: '1', badge: 'TUẦN',      allowAutoBet: true,  desc: 'Full sảnh AI + Auto Cược LC79' },
  { id: '30d',      name: 'Gói Pro Max (1 Tháng)',  days: 30,    price: 150000, planCode: '2', badge: 'PRO MAX',   allowAutoBet: true,  desc: 'Full sảnh AI + Auto Cược LC79' },
  { id: '90d',      name: 'Gói Quý (3 Tháng)',      days: 90,    price: 320000, planCode: '2', badge: 'VIP 3T',    allowAutoBet: true,  desc: 'Full sảnh AI + Auto Cược · Tiết kiệm' },
  { id: 'lifetime', name: 'Gói Vĩnh Viễn',          days: 36500, price: 499000, planCode: '3', badge: 'VĨNH VIỄN', allowAutoBet: true,  lifetime: true, desc: 'Không giới hạn · Hỗ trợ VIP 24/7' }
];
function siteConfigFile() { return path.join(DATA, 'site-cau-hinh.json'); }
function readSiteConfig() {
  const def = {
    support: '@saiginh200',
    supportUrl: 'https://t.me/saiginh200',
    tickerText: 'Chào mừng bạn đến với SPIDERMAN · Hỗ trợ @saiginh200',
    contactEmail: 'tungmetsi@gmail.com',
    contactAddress: 'Số 18 Ngõ 105 Láng Hạ, Đống Đa, Hà Nội',
    tgBotToken: TG_BOT_TOKEN,
    tgBotUsername: String(process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, ''),
    tgAdminChatId: TG_ADMIN_CHAT_ID,
    notifyOnVisit: false,
    notifyOnRegister: true,
    webUrl: String(process.env.WEB_URL || '').trim(),
    notifyChatIds: String(process.env.TG_NOTIFY_CHATS || '').trim(),
    notifyChannelUrl: String(process.env.TG_NOTIFY_CHANNEL_URL || '').trim(),
    pkgPrices: {}
  };
  try {
    const j = JSON.parse(fs.readFileSync(siteConfigFile(), 'utf8'));
    return Object.assign(def, j && typeof j === 'object' ? j : {});
  } catch (e) { return def; }
}
function writeSiteConfig(cfg) { fs.writeFileSync(siteConfigFile(), JSON.stringify(cfg, null, 2)); }
function getPackages(includeHidden) {
  const sc = readSiteConfig();
  const ovPrices = sc.pkgPrices || {};
  const ovCustom = sc.pkgCustom || {};
  const list = DEFAULT_PACKAGES.map((p) => {
    const c = ovCustom[p.id] && typeof ovCustom[p.id] === 'object' ? ovCustom[p.id] : {};
    const customPrice = Number(c.price != null ? c.price : ovPrices[p.id]);
    const customDays = Number(c.days);
    return Object.assign({}, p, {
      name: c.name ? String(c.name) : p.name,
      price: Number.isFinite(customPrice) && customPrice >= 1000 ? Math.round(customPrice) : p.price,
      days: Number.isFinite(customDays) && customDays >= 1 ? Math.round(customDays) : p.days,
      allowAutoBet: c.allowAutoBet !== undefined ? !!c.allowAutoBet : p.allowAutoBet,
      hidden: !!c.hidden
    });
  });
  return includeHidden ? list : list.filter((x) => !x.hidden);
}
function bankFile() { return path.join(DATA, 'bank-cau-hinh.json'); }
function readBankConfig() {
  try {
    const j = JSON.parse(fs.readFileSync(bankFile(), 'utf8'));
    if (j && j.bankId && j.accountNo) return j;
  } catch (e) {}
  return { bankId: 'MB', accountNo: '0987654321', accountName: 'SPIDERMAN' };
}
function writeBankConfig(cfg) { fs.writeFileSync(bankFile(), JSON.stringify(cfg)); }

function ordersFile() { return path.join(DATA, 'orders.json'); }
function readOrders() {
  try { const j = JSON.parse(fs.readFileSync(ordersFile(), 'utf8')); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
function writeOrders(rows) { fs.writeFileSync(ordersFile(), JSON.stringify(rows.slice(-2000))); }

function notifDbFile() { return path.join(DATA, 'notifications.json'); }
function readNotifs() {
  try {
    const j = JSON.parse(fs.readFileSync(notifDbFile(), 'utf8'));
    if (Array.isArray(j) && j.length) return j;
  } catch (e) {}
  return [
    { id: 'welcome-v11', title: 'Chào mừng đến với SPIDERMAN AI', message: 'Hệ thống hỗ trợ đăng ký tài khoản bảo mật, 22 bộ dò tín hiệu và thông báo realtime.', level: 'success', createdAt: Date.now() }
  ];
}
function writeNotifs(rows) { fs.writeFileSync(notifDbFile(), JSON.stringify(rows.slice(-50))); }

function giftcodesFile() { return path.join(DATA, 'giftcodes.json'); }
function readGiftcodes() {
  try {
    const j = JSON.parse(fs.readFileSync(giftcodesFile(), 'utf8'));
    if (Array.isArray(j)) return j;
  } catch (e) {}
  return [];
}
function writeGiftcodes(rows) { fs.writeFileSync(giftcodesFile(), JSON.stringify(rows.slice(-200), null, 2)); }
function genGiftcode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'TMGIFT-';
  for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(0, chars.length)];
  return out;
}


/* ---------------- store (memory + disk) ---------------- */
const stores = new Map();
const feedMeta = new Map();

function keyOf(game, mode) { return game + '|' + mode; }
function storePath(game, mode) { return path.join(DATA, `h-${game}-${mode}.json`); }

function emptyStore() { return { v: ENGINE_VER, sessions: [], preds: [], savedAt: 0 }; }

function loadStore(game, mode) {
  const k = keyOf(game, mode);
  if (stores.has(k)) return stores.get(k);
  let st = emptyStore();
  try {
    const j = JSON.parse(fs.readFileSync(storePath(game, mode), 'utf8'));
    st = {
      v: j.v || '7',
      sessions: Array.isArray(j.sessions) ? j.sessions : [],
      preds: Array.isArray(j.preds) ? j.preds : []
    };
    if (j.v !== ENGINE_VER) { st.v = ENGINE_VER; st.preds = []; }  // reset điểm cũ khi đổi engine
  } catch (e) { /* first run */ }
  stores.set(k, st);
  return st;
}

function saveStore(game, mode, st) {
  try {
    st.sessions = st.sessions.slice(-400);
    st.preds = st.preds.slice(-260);
    st.v = ENGINE_VER;
    fs.writeFileSync(storePath(game, mode), JSON.stringify(st));
    st.savedAt = Date.now();
  } catch (e) {}
}

/* ---------------- upstream ---------------- */
async function fetchUpstream(u, hostHeader, ms) {
  const target = new URL(u);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms || 9000);
  try {
    const headers = {
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
      'Referer': target.origin + '/'
    };
    // Native fetch follows HTTP redirects and decompresses gzip/br responses.
    // A custom Host header is only used when explicitly configured by operator.
    if (hostHeader && process.env.HOST_FORCE) headers.Host = hostHeader;
    const response = await fetch(target.toString(), {
      method: 'GET', headers, signal: controller.signal, redirect: 'follow',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('upstream ' + response.status);
    const body = await response.text();
    if (body.length > 6e6) throw new Error('upstream-too-large');
    try { return JSON.parse(body); }
    catch (e) { throw new Error('bad-json'); }
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function normalise(kind, data) {
  // API vendors may wrap a feed in several layers; handle JSON strings,
  // nested arrays, alternate casing and numeric values encoded as strings.
  const ARRAY_KEYS = [
    'list', 'data', 'items', 'sessions', 'records', 'rows', 'history',
    'result', 'payload', 'response', 'results', 'datalist', 'listdata',
    'resultlist', 'historylist', 'sessionlist', 'gamedata', 'periods', 'rounds'
  ];
  function normKey(s) {
    return String(s).toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
  }
  function unwrapRows(value, depth) {
    if (typeof value === 'string') {
      const raw = value.trim();
      if ((raw.startsWith('{') || raw.startsWith('[')) && depth < 6) {
        try { return unwrapRows(JSON.parse(raw), depth + 1); } catch (e) { return []; }
      }
      return [];
    }
    if (Array.isArray(value)) return value.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    if (!value || typeof value !== 'object' || depth > 6) return [];
    const entries = Object.entries(value);
    const normalizedKeys = entries.map(([k]) => normKey(k));
    const hasSession = ['sessionid', 'session', 'phien', 'maphien', 'roundid', 'period', 'issue', 'id'].some((k) => normalizedKeys.includes(k));
    const hasOutcome = ['dicesum', 'sum', 'point', 'total', 'tong', 'dice', 'dices', 'firstdice', 'xucxac1', 'result', 'ketqua', 'side', 'outcome', 'prediction'].some((k) => normalizedKeys.includes(k));
    if (hasSession && hasOutcome) return [value];
    if (value.current && typeof value.current === 'object' && Array.isArray(value.history)) {
      return [value.current].concat(value.history.filter((x) => x && typeof x === 'object'));
    }
    for (const wanted of ARRAY_KEYS) {
      const pair = entries.find(([k]) => normKey(k) === wanted);
      if (!pair) continue;
      const child = pair[1];
      if (Array.isArray(child)) {
        const rows = child.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
        if (rows.length) return rows;
      }
      if (child && typeof child === 'object' || typeof child === 'string') {
        const rows = unwrapRows(child, depth + 1);
        if (rows.length) return rows;
      }
    }
    // Some feeds use { data: { 0: {...}, 1: {...} } } or unnamed wrappers.
    for (const [, child] of entries) {
      if (!child || typeof child !== 'object') continue;
      const rows = unwrapRows(child, depth + 1);
      if (rows.length) return rows;
    }
    return [];
  }
  function field(obj, names, depth) {
    depth = depth || 0;
    if (!obj || typeof obj !== 'object' || depth > 2) return null;
    const wanted = new Set(names.map(normKey));
    for (const k of Object.keys(obj)) {
      const value = obj[k];
      if (wanted.has(normKey(k)) && value !== '' && value != null) {
        if (typeof value !== 'object' || Array.isArray(value)) return value;
        // `session` and `result` are sometimes nested objects, not scalar IDs/results.
      }
    }
    // Some providers place dice/result fields one or two levels below the session.
    for (const k of Object.keys(obj)) {
      const child = obj[k];
      if (child && typeof child === 'object' && !Array.isArray(child)) {
        const nested = field(child, names, depth + 1);
        if (nested != null) return nested;
      }
    }
    return null;
  }
  function num(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') {
      const cleaned = v.trim().replace(/^#/, '').replace(/,(?=\d{3}(?:\D|$))/g, '');
      if (/^[-+]?\d+(?:\.\d+)?$/.test(cleaned)) return Number(cleaned);
    }
    return null;
  }
  function sideOf(v) {
    if (v == null) return null;
    const x = String(v).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D').trim();
    if (x === 'T' || /TAI|OVER|BIG|HIGH/.test(x)) return 'T';
    if (x === 'X' || /XIU|UNDER|SMALL|LOW/.test(x)) return 'X';
    return null;
  }
  function diceFrom(x) {
    const raw = field(x, ['dice', 'dices', 'facesList', 'faceslist', 'diceValues', 'diceResult', 'xuc_xac', 'xucxac', 'xucxacValues']);
    let dice = [];
    if (Array.isArray(raw)) dice = raw.map((v) => typeof v === 'object' && v ? num(field(v, ['value', 'dice', 'point'])) : num(v));
    else if (typeof raw === 'string') dice = raw.match(/\d+/g)?.map(Number) || [];
    if (dice.length !== 3 || dice.some((n) => n == null || n < 1 || n > 6 || !Number.isInteger(n))) {
      const aliases = [
        ['FirstDice', 'Dice1', 'dice_1', 'xuc_xac_1', 'xucxac1', 'x1', 'd1'],
        ['SecondDice', 'Dice2', 'dice_2', 'xuc_xac_2', 'xucxac2', 'x2', 'd2'],
        ['ThirdDice', 'Dice3', 'dice_3', 'xuc_xac_3', 'xucxac3', 'x3', 'd3']
      ];
      const parts = aliases.map((a) => num(field(x, a)));
      dice = parts.every((n) => n != null && n >= 1 && n <= 6 && Number.isInteger(n)) ? parts : [];
    }
    return dice;
  }

  const list = unwrapRows(data, 0);
  const unique = new Map();
  for (const x of list) {
    const sidRaw = field(x, [
      'SessionId', 'sessionId', 'session', 'session_id', 'phien', 'maPhien', 'gameNum', 'gamenum',
      'roundId', 'round', 'period', 'issue', 'issueId', 'issueNo', 'gameId', 'gameSessionId', 'sessionNo', 'phienNo', 'id', '_id'
    ]);
    const sid = num(sidRaw);
    if (sid == null || !Number.isSafeInteger(sid) || sid <= 0) continue;

    const dice = diceFrom(x);
    const declared = num(field(x, [
      'DiceSum', 'sum', 'point', 'total', 'tong', 'tongDiem', 'totalPoint',
      'score', 'totalScore', 'resultNumber'
    ]));
    // Three dice are the source of truth. This also handles triples as normal
    // T/X results by the same 3..10 / 11..18 threshold used by this tool.
    const sum = dice.length === 3 ? dice[0] + dice[1] + dice[2] : declared;
    let side = sum != null && Number.isInteger(sum) && sum >= 3 && sum <= 18
      ? (sum >= 11 ? 'T' : 'X') : sideOf(field(x, ['prediction', 'result', 'ket_qua', 'ketqua', 'side', 'outcome', 'winLose']));
    if (!side) {
      const rt = num(field(x, ['resultType']));
      if (rt === 3) side = 'T';
      else if (rt === 4) side = 'X';
    }
    if (!side) continue;
    if (sum != null && (!Number.isInteger(sum) || sum < 3 || sum > 18)) continue;
    const tsRaw = field(x, ['timeMilli', 'Thoi_gian', 'thoi_gian', 'createdAt', 'time']);
    const ts = typeof tsRaw === 'number' ? tsRaw : (tsRaw ? Date.parse(String(tsRaw).replace(' ', 'T')) || 0 : 0);
    const upPick = sideOf(field(x, ['du_doan', 'dudoan', 'nextPick']));
    unique.set(sid, { sid, dice, sum: sum == null ? null : sum, side, ts, upPick: upPick || null });
  }
  return Array.from(unique.values()).sort((a, b) => (a.ts && b.ts && a.ts !== b.ts) ? (a.ts - b.ts) : (a.sid - b.sid));
}

function mergeSessions(old, rows) {
  const map = {};
  old.forEach((r) => { if (r && r.sid != null) map[r.sid] = r; });
  rows.forEach((r) => { if (r && r.sid != null) map[r.sid] = r; });
  return Object.keys(map).map((k) => map[k]).sort((a, b) => a.sid - b.sid).slice(-400);
}

/* ---------------- streak helpers ---------------- */
function streakInfo(st) {
  // Ignore the trailing, not-yet-resolved prediction. This is important because
  // the worker polls the same session several times before a new result arrives.
  let cursor = st.preds.length - 1;
  while (cursor >= 0 && st.preds[cursor].hit !== true && st.preds[cursor].hit !== false) cursor--;
  let ms = 0;
  for (let i = cursor; i >= 0; i--) {
    const p = st.preds[i];
    if (p.skip) break;
    if (p.hit === true) break;
    if (p.hit === false) { ms++; continue; }
    break;
  }
  const recent = st.preds.filter((p) => !p.skip && (p.hit === true || p.hit === false)).slice(-12);
  const recentMiss = recent.filter((p) => p.hit === false).length;
  const lastResolved = cursor >= 0 ? st.preds[cursor] : null;
  const lastPick = lastResolved ? lastResolved.pick : null;
  return { ms, recentMiss, lastPick, recent };
}

/* ---------------- advance one feed ---------------- */
function notifyTgGameWatchers(game) {
  const cfg = activeTgBot();
  if (!cfg.token || !tgActiveGameWatch.size) return;
  const now = Date.now();
  for (const [cId, w] of tgActiveGameWatch.entries()) {
    if (!w || w.gameId !== game) continue;
    if (now - w.at > 2 * 60 * 60 * 1000) { tgActiveGameWatch.delete(cId); continue; }
    sendTgPrediction(cfg, cId, game, w.msgId || null, false, w.mode || w.table || null).catch(() => {});
  }
}

function advance(game, mode, rows) {
  const st = loadStore(game, mode);
  const prevLastSid = st.sessions.length ? Number(st.sessions[st.sessions.length - 1].sid || 0) : 0;
  st.sessions = mergeSessions(st.sessions, rows);

  const byId = {};
  st.sessions.forEach((s) => { byId[s.sid] = s; });
  st.preds.forEach((p) => {
    if (p.hit === true || p.hit === false) return;
    const s = byId[p.sid];
    if (!s) return;
    p.actual = s.side;
    p.sum = s.sum;
    p.hit = (s.side === p.pick);
    p.gradedAt = Date.now();
  });

  const lastSid = st.sessions.length ? st.sessions[st.sessions.length - 1].sid : 0;
  const nextSid = lastSid + 1;
  const info = streakInfo(st);
  let pred = null;

  if (st.sessions.length >= 1) {
    let a = null;
    if (st.sessions.length >= 20) {
      const ctxRows = st.sessions.slice(-240);
      a = Engine.analyze(ctxRows, {
        game, mode, missStreak: info.ms, recentMiss: info.recentMiss,
        lastPick: info.lastPick, windowSize: 12, pctFloor: pctFloor(st), invert: invertFlag(st)
      });
    } else {
      const lastRow = st.sessions[st.sessions.length - 1];
      const rec = st.sessions.slice(-6);
      const tCount = rec.filter((r) => r.side === 'T').length;
      const pick = (lastRow && lastRow.upPick) || (tCount > rec.length / 2 ? 'T' : 'X');
      a = {
        pick, conf: 0.64, pct: 64.0, level: 'KHỞI TẠO', cau: 'THEO NHỊP PHIÊN',
        skip: false, guard: 'READY', need: 1, agree: 1, why: 'Khởi tạo dữ liệu trực tiếp'
      };
    }
    if (a && (a.pick === 'T' || a.pick === 'X')) {
      const payload = {
        pick: a.pick, conf: a.conf, pct: a.pct, level: a.level, cau: a.cau,
        skip: !!a.skip, guard: a.guard, need: a.need, agree: a.agree,
        missStreak: info.ms, recentMiss: info.recentMiss, why: a.why,
        engine: ENGINE_VER, updatedAt: Date.now()
      };
      const exists = st.preds.find((p) => p.sid === nextSid);
      if (exists) Object.assign(exists, payload);
      else st.preds.push(Object.assign({ sid: nextSid, hit: null, actual: null, sum: null, at: Date.now() }, payload));
      pred = exists || st.preds[st.preds.length - 1];
    }
  }

  // dọn pred quá cũ (giữ 260)
  st.preds = st.preds.slice(-260);
  saveStore(game, mode, st);
  if (lastSid > prevLastSid && prevLastSid > 0) {
    setImmediate(() => notifyTgGameWatchers(game));
  }
  return { st, pred };
}

/* backfill lịch sử dự đoán (chạy 1 lần khi store mới / đổi engine) */
function backfill(game, mode) {
  const st = loadStore(game, mode);
  const ss = st.sessions;
  if (ss.length < 45) {
    // Existing cached history can still seed an upcoming forecast while the API is offline.
    if (ss.length >= 20) advance(game, mode, ss);
    return;
  }
  const graded = st.preds.filter((p) => p.hit === true || p.hit === false).length;
  if (graded >= 40) {
    if (ss.length >= 20) advance(game, mode, ss);
    return;
  }

  const have = new Set(st.preds.map((p) => p.sid));
  const start = Math.max(20, ss.length - 200);
  const added = [];
  let ms = 0, lastPick = null, recent = [];
  const historyPreds = st.preds.slice();

  function shouldInvert() {
    const last30 = historyPreds.filter((p) => !p.skip && (p.hit === true || p.hit === false)).slice(-30);
    if (last30.length < 20) return false;
    return last30.filter((p) => p.hit === true).length / last30.length <= 0.40;
  }

  for (let i = start; i < ss.length; i++) {
    const recentMiss = recent.slice(-12).filter((x) => x === false).length;
    const a = Engine.analyze(ss.slice(Math.max(0, i - 240), i), {
      game, mode, missStreak: ms, recentMiss, lastPick,
      pctFloor: pctFloorFrom(historyPreds), invert: shouldInvert()
    });
    if (a.pick !== 'T' && a.pick !== 'X') continue;
    const actual = ss[i].side;
    const ok = a.pick === actual;
    const decision = {
      sid: ss[i].sid, pick: a.pick, conf: a.conf, pct: a.pct, level: a.level, cau: a.cau,
      skip: !!a.skip, guard: a.guard, actual, sum: ss[i].sum,
      hit: ok, at: 0, updatedAt: 0, backfilled: true, engine: ENGINE_VER
    };
    if (!have.has(ss[i].sid)) added.push(decision);
    historyPreds.push(decision);
    lastPick = a.pick;
    if (a.skip) ms = 0;
    else { recent.push(ok); if (ok) ms = 0; else ms++; }
  }
  if (added.length) {
    st.preds = st.preds.concat(added).sort((x, y) => x.sid - y.sid);
    saveStore(game, mode, st);
  }
  // Create the next-session prediction from the latest cached result even if the upstream
  // API cannot be reached during startup. The feed status remains explicitly offline/stale.
  if (st.sessions.length >= 20) advance(game, mode, st.sessions);
}

function invertFlag(st) {
  const rec = st.preds.filter((p) => !p.skip && (p.hit === true || p.hit === false)).slice(-30);
  if (rec.length < 20) return false;
  return (rec.filter((p) => p.hit === true).length / rec.length) <= 0.40;
}

function pctFloorFrom(preds) {
  const arr = (preds || []).filter((p) => typeof p.pct === 'number' && p.pct > 0).slice(-60)
    .map((p) => p.pct).sort((a, b) => a - b);
  if (arr.length < 15) return 57;
  return Math.max(52, Math.min(62, arr[Math.floor(arr.length * 0.4)]));
}
function pctFloor(st) { return pctFloorFrom(st.preds); }

function summarise(st, limit) {
  const graded = st.preds.filter((p) => (p.hit === true || p.hit === false) && !p.skip).slice(-(limit || 200));
  const wins = graded.filter((p) => p.hit === true).length;
  let streak = 0, worst = 0;
  const info = streakInfo(st);
  st.preds.forEach((p) => {
    if (p.hit !== true && p.hit !== false) return;
    if (p.skip) { streak = 0; return; }
    if (p.hit === false) { streak++; worst = Math.max(worst, streak); }
    else streak = 0;
  });
  return {
    graded: graded.length, correct: wins, wrong: graded.length - wins,
    rate: graded.length ? Math.round(wins * 1000 / graded.length) / 10 : 0,
    streak: info.ms, worst, skipCount: st.preds.filter((p) => p.skip).length
  };
}

/* ---------------- feed refresh ---------------- */
async function refreshFeed(game, mode, force) {
  const g = GAMES[game], f = g && g.feeds && g.feeds[mode];
  if (!f) return null;
  const k = keyOf(game, mode), meta = feedMeta.get(k) || {};
  if (meta.inflight) return meta.inflight;
  const gap = Math.max(2500, Number(f.fetchGap || MIN_FETCH_GAP));
  if (!force && meta.lastTry && Date.now() - meta.lastTry < gap) return meta;
  meta.lastTry = Date.now(); feedMeta.set(k, meta);
  meta.inflight = (async () => {
    const t0 = Date.now();
    try {
      let raw;
      try {
        raw = await fetchUpstream(f.url, f.host || HOST_FORCE, Number(f.timeout || 5500));
      } catch (primaryErr) {
        if (f.fallbackUrl) raw = await fetchUpstream(f.fallbackUrl, f.host || HOST_FORCE, Number(f.timeout || 5500));
        else throw primaryErr;
      }
      const rows = normalise(f.kind, raw);
      if (!rows.length) throw new Error('empty');
      const out = advance(game, mode, rows);
      meta.latencyMs = Math.max(1, Date.now() - t0);
      meta.lastOk = Date.now(); meta.error = null; meta.rows = rows.length;
      meta.lastSid = out.st.sessions.length ? out.st.sessions[out.st.sessions.length - 1].sid : null;
      meta.sessions = out.st.sessions.length;
    } catch (e) {
      meta.latencyMs = Math.max(1, Date.now() - t0);
      meta.error = String(e && e.message || e);
      meta.fail = (meta.fail || 0) + 1;
    } finally {
      meta.inflight = null;
      feedMeta.set(k, meta);
    }
    return meta;
  })();
  return meta.inflight;
}


/* ---------------- Baccarat live analyzer ---------------- */
const baccaratCache = { tables: [], lastOk: 0, latencyMs: null, error: null, inflight: null };
const bcrPredStore = new Map(); // table -> { lastLen, pendingPick, history: [{ round, pick, actual, hit, at }] }
function isActiveBaccaratTable(t) {
  if (!t) return false;
  if (t.active === false || t.is_active === false || t.online === false || t.open === false || t.isOpen === false) return false;
  const st = String(t.status || t.state || '').trim().toLowerCase();
  if (st && ['offline', 'closed', 'close', 'stop', 'stopped', 'maintenance', 'inactive', 'paused', '0', 'off'].includes(st)) return false;
  return Number(t.total || 0) > 0 && String(t.seq || '').length > 0;
}
function analyzeBaccaratTable(row) {
  const res = Engine.analyzeBaccarat(row);
  const { table, seq, pick } = res;
  let st = bcrPredStore.get(table);
  if (!st) {
    st = { lastLen: seq.length, pendingPick: pick, history: [] };
    bcrPredStore.set(table, st);
  } else if (seq.length > st.lastLen) {
    const newOutcomes = seq.slice(st.lastLen);
    if (newOutcomes.length === 1 && st.pendingPick) {
      const actual = newOutcomes[0];
      const hit = actual === 'T' ? null : (st.pendingPick === actual);
      st.history.push({ round: seq.length, pick: st.pendingPick, actual, hit, at: Date.now() });
      if (st.history.length > 40) st.history = st.history.slice(-40);
    }
    st.lastLen = seq.length;
    st.pendingPick = pick;
  } else if (seq.length < st.lastLen) {
    // New shoe started
    st.lastLen = seq.length;
    st.pendingPick = pick;
    st.history = [];
  }
  const graded = st.history.filter((h) => h.hit === true || h.hit === false);
  const bcrWins = graded.filter((h) => h.hit === true).length;
  return Object.assign({}, res, {
    predHistory: st.history.slice(-16),
    predStats: { win: bcrWins, total: graded.length, rate: graded.length ? Math.round(bcrWins * 1000 / graded.length) / 10 : 0 }
  });
}
async function refreshBaccarat(force) {
  if (baccaratCache.inflight) return baccaratCache.inflight;
  if (!force && baccaratCache.lastOk && Date.now() - baccaratCache.lastOk < 1000) return baccaratCache;
  baccaratCache.inflight = (async () => {
    const t0 = Date.now();
    try {
      const parseBcrRows = (raw) => {
        const arr = Array.isArray(raw && raw.data) ? raw.data : (Array.isArray(raw) ? raw : []);
        return arr.map((r) => {
          if (!r || typeof r !== 'object') return null;
          const banRaw = r.ban != null ? String(r.ban).trim() : '';
          const table = String(r.table || (banRaw ? (/^\d+$/.test(banRaw) ? 'Bàn ' + banRaw : banRaw) : '')).trim();
          const result = String(r.result != null ? r.result : (r.results != null ? r.results : '')).trim();
          if (!table) return null;
          return Object.assign({}, r, { table, result });
        }).filter(Boolean);
      };
      let list = [];
      try {
        const raw = await fetchUpstream(BACCARAT_API_URL, '', 10000);
        list = parseBcrRows(raw);
      } catch (e) {}
      if (!list.length && BACCARAT_FALLBACK_URL) {
        const rawFb = await fetchUpstream(BACCARAT_FALLBACK_URL, '', 22000);
        list = parseBcrRows(rawFb);
      }
      if (!list.length) throw new Error('empty-baccarat');
      baccaratCache.tables = list.map(analyzeBaccaratTable);
      baccaratCache.latencyMs = Math.max(1, Date.now() - t0);
      baccaratCache.lastOk = Date.now();
      baccaratCache.error = null;
    } catch (e) {
      baccaratCache.latencyMs = Math.max(1, Date.now() - t0);
      baccaratCache.error = String(e && e.message || e);
    } finally {
      baccaratCache.inflight = null;
    }
    return baccaratCache;
  })();
  return baccaratCache.inflight;
}

/* ---------------- Xổ Số 3 Miền analyzer ---------------- */
const xosoCache = { data: null, lastOk: 0, latencyMs: null, error: null, inflight: null };
async function refreshXoSo(force) {
  if (xosoCache.inflight) return xosoCache.inflight;
  if (!force && xosoCache.lastOk && Date.now() - xosoCache.lastOk < 25000) return xosoCache;
  xosoCache.inflight = (async () => {
    const t0 = Date.now();
    try {
      const [liveData, histMb, histMn, histMt] = await Promise.all([
        fetchUpstream(XOSO_API_URL, '', 18000),
        fetchUpstream(XOSO_HISTORY_URL + '?mien=mb&days=7', '', 15000).catch(() => null),
        fetchUpstream(XOSO_HISTORY_URL + '?mien=mn&days=7', '', 15000).catch(() => null),
        fetchUpstream(XOSO_HISTORY_URL + '?mien=mt&days=7', '', 15000).catch(() => null)
      ]);
      xosoCache.data = Engine.analyzeXoSo(liveData, { mb: histMb, mn: histMn, mt: histMt });
      xosoCache.latencyMs = Math.max(1, Date.now() - t0);
      xosoCache.lastOk = Date.now();
      xosoCache.error = null;
    } catch (e) {
      xosoCache.latencyMs = Math.max(1, Date.now() - t0);
      xosoCache.error = String(e && e.message || e);
    } finally {
      xosoCache.inflight = null;
    }
    return xosoCache;
  })();
  return xosoCache.inflight;
}

/* ---------------- prediction payload for UI ---------------- */
function computeTop3Sums(sessions, pick) {
  const isTai = pick === 'T';
  const candidates = isTai ? [11, 12, 13, 14, 15, 16, 17] : [4, 5, 6, 7, 8, 9, 10];
  // Base 3-dice combinatorial probabilities (out of 216)
  const ways = { 3:1, 4:3, 5:6, 6:10, 7:15, 8:21, 9:25, 10:27, 11:27, 12:25, 13:21, 14:15, 15:10, 16:6, 17:3, 18:1 };
  const freq = Object.create(null);
  const rec = (sessions || []).slice(-40);
  rec.forEach((s, idx) => {
    const sum = Number(s && s.sum);
    if (sum >= 4 && sum <= 17) freq[sum] = (freq[sum] || 0) + (0.6 + idx / Math.max(1, rec.length));
  });
  return candidates
    .map((n) => ({ n, score: (ways[n] || 1) * 1.2 + (freq[n] || 0) * 6.5 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.n);
}

function statePayload(game, mode) {
  const st = loadStore(game, mode);
  const storedLast = st.preds.length ? st.preds[st.preds.length - 1] : null;
  const latestSid = st.sessions.length ? st.sessions[st.sessions.length - 1].sid : 0;
  const last = storedLast && Number(storedLast.sid) > Number(latestSid) ? storedLast : null;
  const meta = feedMeta.get(keyOf(game, mode)) || {};
  // Only return sessions that were actually predicted live (never backfilled raw history)
  const livePreds = st.preds.filter((p) => p && !p.backfilled && (p.pick === 'T' || p.pick === 'X')).slice(-12);
  const recentPredicted = livePreds.map((p) => ({
    session: p.sid,
    pick: p.pick,
    side: p.pick,
    actual: p.actual || null,
    hit: p.hit === true ? true : (p.hit === false ? false : null),
    pct: p.pct || null
  }));
  const stats = summarise(st, 200);
  return {
    ok: true, engine: ENGINE_VER, game, mode, serverTime: Date.now(),
    stats,
    recentPredicted,
    recentSessions: recentPredicted.map((row) => ({
      session: row.session, side: row.pick, result: row.pick === 'T' ? 'TAI' : 'XIU',
      judge: row.hit === true ? 'DUNG' : (row.hit === false ? 'SAI' : 'CHUA_CO_KQ')
    })),
    recent: recentPredicted.map((row) => ({
      sid: row.session, side: row.pick, hit: row.hit
    })),
    pred: last ? {
      session: last.sid, pick: last.pick, result: last.pick === 'T' ? 'TAI' : 'XIU',
      pct: last.pct, conf: last.conf, skip: false, guard: last.guard,
      cau: last.cau, level: last.level, agree: last.agree, need: last.need,
      topSums: game.startsWith('sicbo_') ? computeTop3Sums(st.sessions, last.pick) : [],
      updatedAt: last.updatedAt || 0
    } : null,
    feed: {
      lastOk: meta.lastOk || 0,
      age: meta.lastOk ? Math.round((Date.now() - meta.lastOk) / 1000) : -1,
      latencyMs: meta.latencyMs || null,
      error: meta.error || null,
      sessionsReady: st.sessions.length >= 1,
      sourceStatus: meta.lastOk ? (Date.now() - meta.lastOk <= Math.max(POLL_MS * 4, 90000) ? 'live' : 'stale') : 'offline'
    }
  };
}

function historyPayload(game, mode, size) {
  const st = loadStore(game, mode);
  const sessions = new Map(st.sessions.map((row) => [String(row.sid), row]));
  // Admin history is the ledger of forecasts actually issued, not every raw result.
  return st.preds.filter((p) => p && p.pick === 'T' || p && p.pick === 'X')
    .slice(-size).map((p) => {
      const row = sessions.get(String(p.sid));
      const actual = row ? (row.side === 'T' ? 'TAI' : 'XIU') : null;
      const hit = p.hit === true ? 'DUNG' : p.hit === false ? 'SAI' : (p.skip ? 'NGHI' : 'CHUA_CO_KQ');
      return {
        session: p.sid, dice: row ? (row.dice || []) : [], sum: row ? row.sum : null,
        result: actual, predicted: p.pick === 'T' ? 'TAI' : 'XIU',
        confidence: p.pct == null ? null : p.pct, skip: !!p.skip,
        judge: hit, issuedAt: p.at || p.updatedAt || 0
      };
    });
}

/* ---------------- static (memory + gzip) ---------------- */
/* ---------------- game link overrides ---------------- */
function gamesFile() { return path.join(DATA, 'games.json'); }
function readGameOverrides() {
  try { return JSON.parse(fs.readFileSync(gamesFile(), 'utf8')) || {}; } catch (e) { return {}; }
}
function writeGameOverrides(o) {
  try { fs.writeFileSync(gamesFile(), JSON.stringify(o)); return true; } catch (e) { return false; }
}
function publicGames(includeHidden) {
  const ov = readGameOverrides();
  return Object.keys(GAMES)
    .filter((id) => includeHidden || !(ov[id] && ov[id].hidden))
    .map((id) => {
      const g = GAMES[id];
      const o = ov[id] || {};
      return {
        id, name: g.name, category: g.category || 'taixiu',
        play: o.play !== undefined ? o.play : (g.play || ''),
        badge: ['hot', 'new'].includes(o.badge) ? o.badge : '',
        maintenance: !!o.maintenance,
        hidden: !!o.hidden,
        hasFeed: !!Object.keys(g.feeds || {}).length,
        modes: Object.keys(g.feeds || {})
      };
    });
}

/* ---------------- background worker ---------------- */
function tick() {
  Object.keys(GAMES).forEach((g) => {
    Object.keys(GAMES[g].feeds || {}).forEach((m) => {
      refreshFeed(g, m, false).catch(() => null);
    });
  });
}


/* ---------------- LC79 auto-bet bridge (server-side only) ----------------
 * Port có chọn lọc từ htung_autocuoc_lc79_v18_selective_algorithm.py:
 * login -> Socket.IO /txmd5 -> warm-up 5 phiên -> confidence/consensus gates
 * -> one request per session -> wait for bet-result -> settle only real P/L.
 * Token chỉ giữ trong RAM, không ghi password/token vào disk hoặc log.
 */
const autoBetSessions = new Map();
const AUTO_BET_DEFAULTS = Object.freeze({ stake: 10000, takeProfit: 100000, stopLoss: 100000, maxStake: 5000000, minConfidence: 55, minAgreement: 50, strategy: 'flat', betDirection: 'ai', maxLossStreak: 0, warmupRequired: 0, tableMode: 'md5', turboMode: false });
function autoBetId(req) {
  if (typeof req === 'string') return sha256('id:' + req).slice(0, 48);
  const us = getUserSession(req);
  if (us) return sha256('user:' + us.user.username).slice(0, 48);
  const hdrs = (req && req.headers) || {};
  const key = String(hdrs['x-tt-key'] || '').trim().toUpperCase();
  const device = String(hdrs['x-tt-device'] || '').trim().toUpperCase();
  return sha256(key + ':' + device).slice(0, 48);
}

// AES-256-GCM persistence: only the short-lived access token is encrypted; passwords are never stored.
const AUTO_STORE_SECRET = String(process.env.AUTO_BET_STORE_SECRET || KEY_SECRET || '');
const AUTO_STORE_DIR = path.join(DATA, 'autobet');
function autoStoreKey() { return crypto.createHash('sha256').update(AUTO_STORE_SECRET).digest(); }
function autoStorePath(id) { return path.join(AUTO_STORE_DIR, id + '.json'); }
function encryptAutoToken(token) {
  if (AUTO_STORE_SECRET.length < 32) return null;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', autoStoreKey(), iv);
  const data = Buffer.concat([c.update(String(token), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decryptAutoToken(box) {
  if (AUTO_STORE_SECRET.length < 32 || !box) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', autoStoreKey(), Buffer.from(box.iv, 'base64'));
    d.setAuthTag(Buffer.from(box.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8');
  } catch (_) { return null; }
}
function persistAutoSession(s, token) {
  if (!s || AUTO_STORE_SECRET.length < 32) return false;
  try {
    fs.mkdirSync(AUTO_STORE_DIR, { recursive: true });
    let old = {};
    try { old = JSON.parse(fs.readFileSync(autoStorePath(s.id), 'utf8')); } catch (_) {}
    const doc = { token: token ? encryptAutoToken(token) : old.token, nickname: s.nickname,
      settings: s.settings, profit: s.profit, balance: s.balance, log: (s.log || []).slice(0, 24), savedAt: Date.now() };
    const tmp = autoStorePath(s.id) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc), { mode: 0o600 }); fs.renameSync(tmp, autoStorePath(s.id));
    return true;
  } catch (_) { return false; }
}
function restoreAutoSession(s) {
  if (!s || s.restoreTried) return;
  s.restoreTried = true;
  if (AUTO_STORE_SECRET.length < 32) { autoLog(s, 'Muốn giữ đăng nhập qua lần khởi động Render: đặt AUTO_BET_STORE_SECRET (32+ ký tự) và dùng Persistent Disk.', 'warn'); return; }
  try {
    const file = autoStorePath(s.id); if (!fs.existsSync(file)) return;
    const doc = JSON.parse(fs.readFileSync(file, 'utf8')), token = decryptAutoToken(doc.token);
    if (!token) { autoLog(s, 'Phiên đăng nhập đã lưu hết hạn hoặc không giải mã được; cần đăng nhập lại.', 'warn'); return; }
    s.nickname = String(doc.nickname || ''); s.settings = validAutoSettings(doc.settings) || Object.assign({}, AUTO_BET_DEFAULTS);
    s.profit = Number(doc.profit || 0); s.balance = Number(doc.balance || 0);
    s.log = Array.isArray(doc.log) ? doc.log.slice(0, 24) : [];
    s.loggedIn = true; s.autoEnabled = false; s.status = 'restoring';
    connectAutoBetSocket(s, token);
    autoLog(s, 'Đã khôi phục phiên LC79 đã mã hóa. Auto cược vẫn TẮT an toàn sau restart.', 'success');
  } catch (_) { autoLog(s, 'Không thể khôi phục phiên LC79 đã lưu.', 'error'); }
}
function deleteAutoSessionStore(s) { try { if (s) fs.rmSync(autoStorePath(s.id), { force: true }); } catch (_) {} }
function getAutoBetSession(req, create) {
  const id = autoBetId(req);
  let s = autoBetSessions.get(id);
  if (!s && create) {
    s = {
      id, socket: null, nickname: '', balance: 0, loggedIn: false, connected: false,
      autoEnabled: false, warmupCount: 0, warmupSessions: new Set(), expectedSession: null,
      settings: Object.assign({}, AUTO_BET_DEFAULTS), profit: 0, lastRoundProfit: null, lossStreak: 0, totalBets: 0, winBets: 0, loseBets: 0,
      pendingBet: null, lastConfirmedBet: null, sentSessions: new Set(), processingSessions: new Set(), settledSessions: new Set(),
      tgNotify: { enabled: false, token: '', chatId: '' },
      log: [], createdAt: Date.now(), touchedAt: Date.now(), status: 'disconnected'
    };
    autoBetSessions.set(id, s);
    restoreAutoSession(s);
  }
  if (s) s.touchedAt = Date.now();
  return s;
}
function escHtmlTg(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
async function sendAutoBetRoundCard(s, mode, text, editExisting) {
  if (!s || !s.tgNotify || !s.tgNotify.enabled || !s.tgNotify.token || !s.tgNotify.chatId) return;
  if (!s.lastBetMsgId) s.lastBetMsgId = {};
  const token = s.tgNotify.token;
  const chatId = s.tgNotify.chatId;
  const existingId = editExisting ? s.lastBetMsgId[mode] : null;
  if (existingId) {
    const ed = await tgApi(token, 'editMessageText', {
      chat_id: chatId, message_id: existingId, text, parse_mode: 'HTML', disable_web_page_preview: true
    }).catch(() => null);
    s.lastBetMsgId[mode] = null;
    if (ed && ed.ok) return;
  }
  const sent = await tgApi(token, 'sendMessage', {
    chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true
  }).catch(() => null);
  if (!editExisting && sent && sent.ok && sent.result && sent.result.message_id) {
    s.lastBetMsgId[mode] = sent.result.message_id;
  } else if (editExisting) {
    s.lastBetMsgId[mode] = null;
  }
}

function autoLog(s, message, level, silentTg) {
  const msg = String(message || '').slice(0, 220);
  const lvl = level || 'info';
  s.log.unshift({ at: Date.now(), message: msg, level: lvl });
  s.log = s.log.slice(0, 40);
  if (!silentTg && s.tgNotify && s.tgNotify.enabled && s.tgNotify.token && s.tgNotify.chatId) {
    const isWin = /THẮNG/i.test(msg);
    const isLose = /THUA/i.test(msg);
    const isRetry = /Thử gửi lại/i.test(msg);
    const isBet = /GỬI LỆNH|XÁC NHẬN CƯỢC/i.test(msg);
    const header = isWin ? '🏆 <b>SPIDERMAN • THẮNG CƯỢC</b>'
      : isLose ? '🔻 <b>SPIDERMAN • THUA CƯỢC</b>'
      : isRetry ? '🔄 <b>SPIDERMAN • THỬ LẠI LỆNH</b>'
      : isBet ? '🎯 <b>SPIDERMAN • VÀO LỆNH</b>'
      : '⚡ <b>SPIDERMAN • AUTO LC79</b>';
    const ic = isWin ? '🟢' : isLose ? '🔴' : isRetry ? '🔄' : isBet ? '🎯' : (lvl === 'success' ? '✅' : lvl === 'warn' ? '⚠️' : lvl === 'error' ? '❌' : '⚡');
    const bal = Number(s.balance || 0).toLocaleString('vi-VN');
    const profNum = Number(s.profit || 0);
    const prof = (profNum >= 0 ? '+' : '') + profNum.toLocaleString('vi-VN');
    const wb = Number(s.winBets || 0), lb = Number(s.loseBets || 0), tot = wb + lb;
    const rate = tot ? Math.round(wb * 100 / tot) : 0;
    const tm = (s.settings && s.settings.tableMode) || 'md5';
    const tmLabel = msg.includes('[BÀN HŨ]') ? 'BÀN HŨ' : (msg.includes('[BÀN MD5]') ? 'BÀN MD5' : (tm === 'both' ? 'MD5 + BÀN HŨ' : (tm === 'tx' ? 'BÀN HŨ' : 'BÀN MD5')));
    const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const txt = [
      header + ' <code>[' + escHtmlTg(tmLabel) + ']</code>',
      '──────────────────────',
      ic + ' ' + escHtmlTg(msg),
      '💰 <b>Số dư:</b> <code>' + bal + 'đ</code>',
      '📈 <b>Lãi/Lỗ:</b> <b>' + prof + 'đ</b>',
      '🎯 <b>Thành tích:</b> <b>' + wb + ' thắng / ' + lb + ' thua</b> (' + rate + '%)',
      '🕒 <i>' + escHtmlTg(nowStr) + '</i>'
    ].join('\n');
    tgApi(s.tgNotify.token, 'sendMessage', {
      chat_id: s.tgNotify.chatId, text: txt, parse_mode: 'HTML', disable_web_page_preview: true
    }).catch(() => {});
  }
}
function autoPublicState(s) {
  if (!s) return { ok: true, configured: false, loggedIn: false, connected: false, autoEnabled: false, settings: Object.assign({}, AUTO_BET_DEFAULTS), log: [] };
  return {
    ok: true, configured: true, loggedIn: !!s.loggedIn, connected: !!(s.connected || (s.tables && (s.tables.md5.connected || s.tables.tx.connected))),
    tablesStatus: { md5: !!(s.tables && s.tables.md5 && s.tables.md5.connected), tx: !!(s.tables && s.tables.tx && s.tables.tx.connected) },
    autoEnabled: !!s.autoEnabled, status: s.status, nickname: s.nickname || '', balance: Number(s.balance || 0),
    profit: Number(s.profit || 0), lastRoundProfit: s.lastRoundProfit,
    warmupCount: Math.min(0, Number(s.warmupCount || 0)), warmupRequired: 0,
    lossStreak: Number(s.lossStreak || 0), winStreak: Number(s.winStreak || 0), nextStake: computeAutoStake(s).amount, totalBets: Number(s.totalBets || 0), winBets: Number(s.winBets || 0), loseBets: Number(s.loseBets || 0),
    pending: !!s.pendingBet, pendingSession: s.pendingBet && s.pendingBet.session || null,
    settings: Object.assign({}, s.settings), log: (s.log || []).slice(0, 24),
    tgNotify: {
      enabled: !!(s.tgNotify && s.tgNotify.enabled),
      chatId: (s.tgNotify && s.tgNotify.chatId) || '',
      hasToken: !!(s.tgNotify && s.tgNotify.token)
    },
    lastEventAt: s.lastEventAt || 0
  };
}
function autoSid(data) {
  if (!data || typeof data !== 'object') return null;
  for (const k of ['id', 'sessionId', 'session_id', 'sid', 'phien', 'phiên']) {
    if (data[k] !== undefined && data[k] !== null && String(data[k]).trim() !== '') return String(data[k]);
  }
  return null;
}
function sameSid(a, b) { return a !== null && b !== null && String(a) === String(b); }
function autoEventBalance(data) {
  if (!data || typeof data !== 'object') return null;
  for (const k of ['postBalance', 'balance', 'money', 'currentBalance', 'wallet']) {
    if (data[k] === undefined || data[k] === null) continue;
    const n = Number(data[k]);
    if (Number.isFinite(n) && n >= 0) return Math.round(n);
  }
  return null;
}
function autoBetSucceeded(data) {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.success === 'boolean') return data.success;
  const status = String(data.status || '').toLowerCase();
  if (['success', 'ok', 'accepted', 'placed'].includes(status)) return true;
  if (['error', 'failed', 'rejected', 'fail'].includes(status)) return false;
  if ([0, 200, '0', '200'].includes(data.code)) return true;
  if (data.postBalance !== undefined) return true;
  return null;
}
function autoSettle(s, sessId, actual, data) {
  const bet = s.lastConfirmedBet;
  if (!bet || !sameSid(bet.session, sessId) || s.settledSessions.has(String(sessId))) return null;
  const d = data && typeof data === 'object' ? data : {};
  const before = Number(bet.balanceBefore || 0), amount = Number(bet.amount || 0);
  let delta = null;
  for (const k of ['profit', 'netProfit', 'winLoss', 'win_loss', 'netWin']) {
    if (d[k] !== undefined && Number.isFinite(Number(d[k]))) { delta = Math.round(Number(d[k])); break; }
  }
  const after = autoEventBalance(d);
  if (delta === null && after !== null && before > 0) delta = after - before;
  if (delta === null) {
    for (const k of ['payout', 'returnAmount', 'return_amount', 'paid', 'winAmount']) {
      if (d[k] !== undefined && Number.isFinite(Number(d[k]))) { delta = Math.round(Number(d[k]) - amount); break; }
    }
  }
  if (delta === null && (actual === 'TAI' || actual === 'XIU')) {
    const payout198 = actual === bet.prediction ? Math.round(amount * 1.98) : 0;
    delta = actual === bet.prediction ? (payout198 - amount) : -amount;
  }
  if (after !== null) s.balance = after;
  else if (delta !== null && before > 0) s.balance = Math.max(0, before + delta);
  if (delta === null) {
    s.lastConfirmedBet = null;
    return null;
  }
  s.profit = Math.round(Number(s.profit || 0) + delta);
  s.totalBets = Number(s.totalBets || 0) + 1;
  if (delta > 0) { s.winBets = Number(s.winBets || 0) + 1; s.lossStreak = 0; s.winStreak = Number(s.winStreak || 0) + 1; }
  else if (delta < 0) { s.loseBets = Number(s.loseBets || 0) + 1; s.lossStreak = Number(s.lossStreak || 0) + 1; s.winStreak = 0; }
  s.lastRoundProfit = delta;
  if (after === null && before > 0) s.balance = Math.max(0, before + delta);
  s.settledSessions.add(String(sessId));
  persistAutoSession(s);
  autoLog(s, 'Phiên #' + sessId + ': ' + (delta >= 0 ? 'lãi +' : 'lỗ ') + Math.abs(delta).toLocaleString('vi-VN') + 'đ · số liệu settlement.', delta >= 0 ? 'success' : 'warn');
  s.lastConfirmedBet = null;
  if ((s.settings.maxLossStreak > 0 && s.lossStreak >= s.settings.maxLossStreak) || (s.settings.takeProfit > 0 && s.profit >= s.settings.takeProfit) || (s.settings.stopLoss > 0 && s.profit <= -s.settings.stopLoss)) {
    s.autoEnabled = false;
    s.status = 'limit-reached';
    autoLog(s, s.profit >= s.settings.takeProfit ? 'Đã chạm mức chốt lãi. Auto tự dừng.' : 'Đã chạm mức dừng lỗ. Auto tự dừng.', 'warn');
  }
  return delta;
}
async function lc79Login(username, password) {
  const md5Password = crypto.createHash('md5').update(String(password)).digest('hex');
  const loginUrl = new URL('https://apifo88daigia.tele68.com/api');
  loginUrl.search = new URLSearchParams({ c: '3', un: String(username), pw: md5Password, cp: 'R', cl: 'R', pf: 'web', at: '' }).toString();
  const headers = { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://lc79b.bet' };
  const r1 = await fetch(loginUrl, { headers, signal: AbortSignal.timeout(12000) });
  if (!r1.ok) throw new Error('login-upstream-' + r1.status);
  const a = await r1.json();
  if (!a || !a.success || !a.sessionKey || !a.accessToken) throw new Error('account-rejected');
  const padded = String(a.sessionKey) + '='.repeat((4 - String(a.sessionKey).length % 4) % 4);
  let nickname = '';
  try { nickname = String(JSON.parse(Buffer.from(padded, 'base64').toString('utf8')).nickname || ''); } catch (e) {}
  if (!nickname) throw new Error('account-session-invalid');
  const r2 = await fetch('https://wlb.tele68.com/v1/lobby/auth/login?cp=R&cl=R&pf=web&at=', {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
    body: JSON.stringify({ nickName: nickname, accessToken: a.accessToken }), signal: AbortSignal.timeout(12000)
  });
  if (!r2.ok) throw new Error('lobby-login-' + r2.status);
  const b = await r2.json();
  if (!b || !b.token) throw new Error('lobby-session-invalid');
  return { token: String(b.token), nickname, accessToken: String(a.accessToken), balance: Number(b.remoteLoginResp && b.remoteLoginResp.money || 0) };
}
async function refreshAutoBetBalance(s, reason) {
  if (!s || !s.loggedIn) return null;
  if (s._balRefreshing) return null;
  s._balRefreshing = true;
  try {
    let liveBal = null;
    if (s.lc79Jwt && s.lc79AccessToken) {
      try {
        const accUrl = 'https://athirdparty.tele68.com/v1/via/account?cp=R&cl=R&pf=web&at=' + encodeURIComponent(s.lc79AccessToken);
        const rAcc = await fetch(accUrl, {
          headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Authorization': 'Bearer ' + s.lc79Jwt },
          signal: AbortSignal.timeout(5500)
        });
        if (rAcc.ok) {
          const aj = await rAcc.json();
          if (aj && aj.balance !== undefined && Number.isFinite(Number(aj.balance))) {
            liveBal = Math.round(Number(aj.balance));
          }
        }
      } catch (e) {}
    }
    if (liveBal === null && s.lc79AccessToken && s.nickname) {
      const headers = { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Origin': 'https://lc79b.bet' };
      const r = await fetch('https://wlb.tele68.com/v1/lobby/auth/login?cp=R&cl=R&pf=web&at=', {
        method: 'POST', headers,
        body: JSON.stringify({ nickName: s.nickname, accessToken: s.lc79AccessToken }),
        signal: AbortSignal.timeout(7000)
      });
      if (r.ok) {
        const b = await r.json();
        if (b && b.token) s.lc79Jwt = String(b.token);
        const money = b && b.remoteLoginResp && b.remoteLoginResp.money;
        if (money !== undefined && money !== null && Number.isFinite(Number(money))) {
          liveBal = Math.round(Number(money));
        }
      }
    }
    if (liveBal !== null) {
      s.balance = liveBal;
      s.lastBalanceSyncAt = Date.now();
      persistAutoSession(s);
      if (reason === 'bet') {
        autoLog(s, 'Reload số dư sau khi đặt cược: ' + liveBal.toLocaleString('vi-VN') + 'đ', 'info');
      } else if (reason === 'session') {
        autoLog(s, 'Reload số dư sau khi kết thúc phiên: ' + liveBal.toLocaleString('vi-VN') + 'đ', 'info');
      }
      return liveBal;
    }
  } catch (e) {}
  finally { s._balRefreshing = false; }
  return null;
}

function ensureAutoTables(s) {
  if (!s.tables) {
    s.tables = {
      md5: { socket: null, connected: false, expectedSession: null, pendingBet: null, lastConfirmedBet: null, sentSessions: new Set(), processingSessions: new Set(), settledSessions: new Set() },
      tx: { socket: null, connected: false, expectedSession: null, pendingBet: null, lastConfirmedBet: null, sentSessions: new Set(), processingSessions: new Set(), settledSessions: new Set() }
    };
  }
  return s.tables;
}

function autoSettleTable(s, t, mode, sid, actual, eventData) {
  const bet = t.lastConfirmedBet;
  if (!bet) return null;
  const sessId = sid || bet.session;
  if (!sameSid(sessId, bet.session)) return null;
  if (t.settledSessions.has(String(sessId))) return null;
  const tag = mode === 'tx' ? '[BÀN HŨ]' : '[BÀN MD5]';
  const amount = Number(bet.amount || 0);
  const before = Number(bet.balanceBefore || 0);
  const after = autoEventBalance(eventData);
  let delta = null;
  if (after !== null && before > 0) delta = after - before;
  else if (eventData && typeof eventData === 'object') {
    for (const k of ['payout', 'returnAmount', 'return_amount', 'paid', 'winAmount']) {
      if (eventData[k] !== undefined && Number.isFinite(Number(eventData[k]))) { delta = Math.round(Number(eventData[k]) - amount); break; }
    }
  }
  if (delta === null && (actual === 'TAI' || actual === 'XIU')) {
    delta = actual === bet.prediction ? Math.round(amount * 0.98) : -amount;
  }
  if (after !== null) s.balance = after;
  else if (delta !== null && before > 0) s.balance = Math.max(0, before + delta);
  if (delta === null) { t.lastConfirmedBet = null; return null; }
  s.profit = Math.round(Number(s.profit || 0) + delta);
  s.totalBets = Number(s.totalBets || 0) + 1;
  if (delta > 0) { s.winBets = Number(s.winBets || 0) + 1; s.lossStreak = 0; }
  else if (delta < 0) { s.loseBets = Number(s.loseBets || 0) + 1; s.lossStreak = Number(s.lossStreak || 0) + 1; }
  s.lastRoundProfit = delta;
  t.settledSessions.add(String(sessId));
  if (!Array.isArray(s.sessionHistory)) s.sessionHistory = [];
  s.sessionHistory.push({
    sid: String(sessId),
    mode: mode === 'tx' ? 'HŨ' : 'MD5',
    side: bet.prediction === 'TAI' ? 'TÀI' : 'XỈU',
    amount,
    delta,
    balanceAfter: Number(s.balance || 0),
    at: Date.now()
  });
  if (s.sessionHistory.length > 100) s.sessionHistory = s.sessionHistory.slice(-100);
  persistAutoSession(s);
  const isWin = delta >= 0;
  const tmLbl = mode === 'tx' ? 'BÀN HŨ' : 'BÀN MD5';
  const betSideBadge = bet.prediction === 'TAI' ? '🔴 <b>TÀI</b>' : '🔵 <b>XỈU</b>';
  const actualBadge = actual === 'TAI' ? '🔴 <b>TÀI</b>' : '🔵 <b>XỈU</b>';
  const deltaStr = (isWin ? '+' : '-') + Math.abs(delta).toLocaleString('vi-VN') + 'đ';
  const nowStr = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const settleCard = [
    (isWin ? '✅ <b>ĐÚNG · THẮNG CƯỢC</b>' : '❌ <b>SAI · THUA CƯỢC</b>') + ' <code>[' + tmLbl + ']</code>',
    '──────────────────────',
    '📌 Phiên: <code>#' + escHtmlTg(sessId) + '</code> · KQ: ' + actualBadge,
    '🎲 Cửa đặt: ' + betSideBadge + ' · <b>' + amount.toLocaleString('vi-VN') + 'đ</b>',
    '📈 Đánh giá: <b>' + (isWin ? '✅ ĐÚNG' : '❌ SAI') + ' (' + deltaStr + ')</b>',
    '💰 Số dư mới: <code>' + Number(s.balance || 0).toLocaleString('vi-VN') + 'đ</code>',
    '🕒 <i>' + escHtmlTg(nowStr) + ' (GMT+7)</i>'
  ].join('\n');
  sendAutoBetRoundCard(s, mode, settleCard, true).catch(() => {});
  autoLog(s, tag + ' Phiên #' + sessId + ' · ' + (isWin ? ('ĐÚNG +' + delta.toLocaleString('vi-VN') + 'đ') : ('SAI -' + Math.abs(delta).toLocaleString('vi-VN') + 'đ')) + ' · Số dư: ' + Number(s.balance || 0).toLocaleString('vi-VN') + 'đ.', isWin ? 'success' : 'warn', true);
  t.lastConfirmedBet = null;
  if ((s.settings.maxLossStreak > 0 && s.lossStreak >= s.settings.maxLossStreak) || (s.settings.takeProfit > 0 && s.profit >= s.settings.takeProfit) || (s.settings.stopLoss > 0 && s.profit <= -s.settings.stopLoss)) {
    s.autoEnabled = false;
    s.status = 'limit-reached';
    autoLog(s, s.profit >= s.settings.takeProfit ? 'Đã chạm mức chốt lãi. Auto tự dừng.' : 'Đã chạm mức dừng lỗ. Auto tự dừng.', 'warn');
  }
  return delta;
}

function computeAutoStake(s, pred) {
  const st = (s && s.settings) || AUTO_BET_DEFAULTS;
  const base = Math.max(1000, Math.round(Number(st.stake || 10000) / 1000) * 1000);
  const bal = Math.max(0, Number((s && s.balance) || 0));
  const maxSt = Math.max(base * 6, Number(st.maxStake || 5000000), bal);
  const strat = st.strategy || 'flat';
  const turbo = !!st.turboMode;
  const pct = Number((pred && (pred.pct || pred.confidence)) || 60);
  const ls = Number((s && s.lossStreak) || 0);
  const ws = Number((s && s.winStreak) || 0);

  let mult = 1;
  let note = '';

  if (strat === 'auto_pro') {
    const cap60 = bal > 0 ? Math.max(1000, Math.floor((bal * 0.60) / 1000) * 1000) : maxSt;
    // Vốn nhỏ dưới 5.000 Win -> tự điều chỉnh theo min 1.000 và đánh to <= 60% khi gặp cầu đẹp
    if (bal > 0 && bal < 5000) {
      if (pct >= 72) {
        const microBig = Math.min(cap60, bal >= 3500 ? 2000 : 1000);
        return {
          amount: Math.max(1000, microBig),
          mult: Math.round((Math.max(1000, microBig) / 1000) * 10) / 10,
          note: '🔥 Vốn nhỏ AI tay to (' + pct.toFixed(0) + '% · ≤60%)'
        };
      }
      return { amount: 1000, mult: 1, note: '🛡️ Vốn nhỏ AI xoay vòng (1.000)' };
    }

    // Cầu siêu đẹp (>= 76%) hoặc cầu đẹp (>= 72%) khi không bị chuỗi thua -> tự đánh tay siêu to (<= 60% vốn)
    if (pct >= 76) {
      const ratio = turbo ? 0.58 : 0.50;
      const byBal = bal > 0 ? Math.floor((bal * ratio) / 1000) * 1000 : base * 5;
      const superAmt = Math.max(1000, Math.min(cap60, Math.max(base * 4, byBal)));
      return {
        amount: Math.min(superAmt, maxSt),
        mult: Math.round((superAmt / base) * 10) / 10,
        note: '🚀 AI Cầu siêu đẹp (' + pct.toFixed(0) + '% · ' + (bal > 0 ? Math.round((superAmt / bal) * 100) + '% vốn' : 'x4+') + ')'
      };
    }
    if (pct >= 72) {
      const ratio = turbo ? 0.42 : 0.32;
      const byBal = bal > 0 ? Math.floor((bal * ratio) / 1000) * 1000 : base * 3;
      const bigAmt = Math.max(1000, Math.min(cap60, Math.max(base * 2.5, byBal)));
      return {
        amount: Math.min(bigAmt, maxSt),
        mult: Math.round((bigAmt / base) * 10) / 10,
        note: '🔥 AI Cầu đẹp (' + pct.toFixed(0) + '% · ' + (bal > 0 ? Math.round((bigAmt / bal) * 100) + '% vốn' : 'x3') + ')'
      };
    }

    if (ws >= 1) {
      mult = turbo ? (ws === 1 ? 2.5 : (ws === 2 ? 3.5 : 4.5)) : (ws === 1 ? 2.0 : (ws === 2 ? 3.0 : 4.0));
      note = (turbo ? '⚡ Turbo AI x' : '🧠 Vốn AI x') + mult + ' (Thắng ' + ws + ' tay)';
    } else if (ls >= 1) {
      mult = ls === 1 ? 0.70 : (ls === 2 ? 0.45 : 0.30);
      note = '🛡️ Vốn AI x' + mult + ' (Thủ thua ' + ls + ' tay)';
    } else {
      // Tự điều chỉnh tay mở theo vốn (nếu vốn vừa/nhỏ thì không vượt 15% vốn)
      note = '🧠 Vốn AI x1.0';
    }
    let raw = Math.max(1000, Math.round((base * mult) / 1000) * 1000);
    if (bal > 0) {
      if (ls === 0 && ws === 0 && raw > bal * 0.25) {
        raw = Math.max(1000, Math.floor((bal * 0.20) / 1000) * 1000);
      }
      raw = Math.min(raw, cap60);
    }
    return { amount: Math.min(raw, maxSt), mult: Math.round((raw / base) * 10) / 10, note };
  }

  if (strat === 'flat') {
    if (turbo && (ws >= 1 || pct >= 72)) {
      mult = ws >= 2 ? 2.0 : 1.5;
      note = '⚡ Turbo x' + mult;
    } else {
      note = '⚖️ Cược đều';
    }
    const rawF = Math.max(1000, Math.round((base * mult) / 1000) * 1000);
    return { amount: Math.min(rawF, maxSt), mult, note };
  }

  if (ls > 0) {
    if (strat === 'martingale_1_5') mult = Math.pow(1.5, ls);
    else if (strat === 'martingale_2') mult = Math.pow(2, ls);
    else if (strat === 'fibonacci') {
      let a = 1, b = 1;
      for (let fi = 1; fi < ls; fi++) { const c = a + b; a = b; b = c; }
      mult = b;
    }
  }
  const rawStake = Math.max(1000, Math.round((base * mult) / 1000) * 1000);
  return { amount: Math.min(rawStake, maxSt), mult, note: 'x' + mult };
}

async function attemptAutoBetForTable(s, mode, eventData) {
  const tables = ensureAutoTables(s);
  const t = tables[mode];
  const tm = (s.settings && s.settings.tableMode) || 'md5';
  if (tm !== 'both' && tm !== mode) return;
  if (!s || !s.autoEnabled || !t || !t.socket || !t.socket.connected) return;
  const sid = autoSid(eventData) || t.expectedSession;
  if (sid === null) return;
  const sidKey = String(sid);
  if (t.pendingBet && Date.now() - Number(t.pendingBet.sentAt || 0) > 45000) {
    t.pendingBet = null;
  }
  if (t.sentSessions.has(sidKey) || t.pendingBet || t.processingSessions.has(sidKey)) return;

  t.processingSessions.add(sidKey);
  const tag = mode === 'tx' ? '[BÀN HŨ]' : '[BÀN MD5]';
  try {
    if (!s.autoEnabled || !t.socket || !t.socket.connected || t.pendingBet || t.sentSessions.has(sidKey)) return;
    if ((s.settings.maxLossStreak > 0 && s.lossStreak >= s.settings.maxLossStreak) || (s.settings.takeProfit > 0 && s.profit >= s.settings.takeProfit) || (s.settings.stopLoss > 0 && s.profit <= -s.settings.stopLoss)) {
      s.autoEnabled = false; s.status = 'limit-reached'; autoLog(s, 'Đạt giới hạn lãi/lỗ. Auto đã dừng.', 'warn'); return;
    }

    try { await refreshFeed('lc79', mode, true); } catch (e) {}
    const st = loadStore('lc79', mode);
    const pred = Engine.analyzeAutoBet(st.sessions || [], { game: 'lc79', mode, missStreak: s.lossStreak || 0 });
    if (!pred || !pred.pick) return;
    if (pred.skip && !(s.settings && s.settings.turboMode && (s.lossStreak || 0) < 4)) {
      t.sentSessions.add(sidKey);
      autoLog(s, tag + ' Phiên #' + sid + ': tín hiệu nhiễu -> tạm nghỉ 1 phiên an toàn.', 'warn');
      return;
    }

    await refreshAutoBetBalance(s, null);
    const stakeInfo = computeAutoStake(s, pred);
    const amount = stakeInfo.amount;
    const capNote = stakeInfo.note ? (' · ' + stakeInfo.note) : '';
    if (amount < 1000 || Number(s.balance || 0) < amount) {
      t.sentSessions.add(sidKey);
      autoLog(s, tag + ' Phiên #' + sid + ': không đủ số dư cho mức cược đã cài.', 'warn');
      return;
    }
    let prediction = pred.pick === 'T' ? 'TAI' : 'XIU';
    if (s.settings.betDirection === 'invert') prediction = prediction === 'TAI' ? 'XIU' : 'TAI';
    else if (s.settings.betDirection === 'tai_only') prediction = 'TAI';
    else if (s.settings.betDirection === 'xiu_only') prediction = 'XIU';

    t.sentSessions.add(sidKey);
    t.pendingBet = { session: sidKey, prediction, amount, balanceBefore: Number(s.balance || 0), sentAt: Date.now(), attempt: 1, maxAttempts: 3 };
    const dispatchBetAttempt = (attemptNo) => {
      if (!s.autoEnabled || !t.socket || !t.socket.connected) return;
      if (!t.pendingBet || !sameSid(t.pendingBet.session, sidKey)) return;
      t.pendingBet.attempt = attemptNo;
      if (t.retryTimer) { clearTimeout(t.retryTimer); t.retryTimer = null; }
      try {
        t.socket.emit('bet', { type: prediction, amount });
        s.status = 'awaiting-confirmation';
        if (attemptNo === 1) {
          autoLog(s, tag + ' Phiên #' + sid + ' · GỬI LỆNH ' + prediction + ' · ' + amount.toLocaleString('vi-VN') + 'đ (' + (pred.cau || 'AI') + capNote + ').', 'info', true);
        } else {
          autoLog(s, tag + ' Thử gửi lại lệnh lần ' + attemptNo + '/3 (' + prediction + ' · #' + sid + ').', 'warn');
        }
      } catch (e) {
        autoLog(s, tag + ' Lỗi gửi lệnh lần ' + attemptNo + '/3 phiên #' + sid + '.', 'error');
      }
      if (attemptNo < 3) {
        t.retryTimer = setTimeout(() => {
          if (t.pendingBet && sameSid(t.pendingBet.session, sidKey) && s.autoEnabled) {
            dispatchBetAttempt(attemptNo + 1);
          }
        }, 2200);
      } else {
        t.retryTimer = setTimeout(() => {
          if (t.pendingBet && sameSid(t.pendingBet.session, sidKey)) {
            t.pendingBet = null;
            s.status = s.autoEnabled ? 'running' : 'connected';
            autoLog(s, tag + ' Đã thử đủ 3 lần nhưng chưa nhận được xác nhận phiên #' + sid + '.', 'error');
          }
        }, 2600);
      }
    };
    dispatchBetAttempt(1);
  } finally {
    t.processingSessions.delete(sidKey);
  }
}

function connectSingleTableSocket(s, mode, token) {
  const tables = ensureAutoTables(s);
  const t = tables[mode];
  if (t.socket) { try { t.socket.removeAllListeners(); t.socket.disconnect(); } catch (e) {} }
  t.connected = false;
  const endpoint = mode === 'tx' ? 'https://wtx.tele68.com/tx' : 'https://wtxmd52.tele68.com/txmd5';
  const sockPath = mode === 'tx' ? '/tx/' : '/txmd5/';
  const origin = mode === 'tx' ? 'https://lc79c.vin' : 'https://lc79b.bet';
  const tag = mode === 'tx' ? '[BÀN HŨ]' : '[BÀN MD5]';

  const socket = socketIoClient(endpoint, {
    path: sockPath, transports: ['websocket'], auth: { token },
    reconnection: true, reconnectionAttempts: 99999, reconnectionDelay: 3000, timeout: 12000,
    extraHeaders: { 'User-Agent': 'Mozilla/5.0', 'Origin': origin }
  });
  t.socket = socket;
  socket.on('connect', () => {
    t.connected = true;
    s.connected = !!(tables.md5.connected || tables.tx.connected);
    s.status = s.autoEnabled ? 'running' : 'connected';
    s.lastEventAt = Date.now();
    autoLog(s, tag + ' Đã kết nối máy chủ LC79.', 'success');
  });
  socket.on('disconnect', () => {
    t.connected = false;
    s.connected = !!(tables.md5.connected || tables.tx.connected);
    if (!s.connected) s.status = 'disconnected';
    autoLog(s, tag + ' Đã ngắt kết nối.', 'warn');
  });
  socket.on('connect_error', () => {
    t.connected = false;
    s.connected = !!(tables.md5.connected || tables.tx.connected);
    autoLog(s, tag + ' Lỗi kết nối, đang thử lại…', 'error');
  });
  socket.on('new-session', async (d) => {
    s.lastEventAt = Date.now();
    const sid = autoSid(d);
    if (sid !== null) t.expectedSession = sid;
    if (s.autoEnabled) {
      try { await refreshFeed('lc79', mode, true); } catch (e) {}
    }
  });
  socket.on('tick-update', (d) => {
    s.lastEventAt = Date.now();
    if (d && String(d.state || '').toUpperCase() === 'BETTING') attemptAutoBetForTable(s, mode, d).catch(() => {});
  });
  socket.on('bet-result', async (d) => {
    s.lastEventAt = Date.now();
    const pending = t.pendingBet;
    if (!pending) return;
    const eventSid = autoSid(d);
    if (eventSid !== null && !sameSid(eventSid, pending.session)) return;
    const success = autoBetSucceeded(d || {});
    const bal = autoEventBalance(d);
    if (bal !== null) s.balance = bal;
    if (success === true) {
      if (bal === null) s.balance = Math.max(0, Number(pending.balanceBefore || s.balance || 0) - Number(pending.amount || 0));
      if (t.retryTimer) { clearTimeout(t.retryTimer); t.retryTimer = null; }
      t.lastConfirmedBet = pending;
      t.pendingBet = null; s.status = 'bet-confirmed';
      await refreshAutoBetBalance(s, null).catch(() => {});
      const tmLbl = mode === 'tx' ? 'BÀN HŨ' : 'BÀN MD5';
      const sideBadge = pending.prediction === 'TAI' ? '🔴 <b>TÀI</b>' : '🔵 <b>XỈU</b>';
      const betCard = [
        '🎯 <b>SPIDERMAN • ĐÃ VÀO LỆNH</b> <code>[' + tmLbl + ']</code>',
        '──────────────────────',
        '📌 Phiên: <code>#' + escHtmlTg(pending.session) + '</code>',
        '🎲 Cửa đặt: ' + sideBadge + ' · <b>' + Number(pending.amount || 0).toLocaleString('vi-VN') + 'đ</b>',
        '💰 Số dư hiện tại: <code>' + Number(s.balance || 0).toLocaleString('vi-VN') + 'đ</code>',
        '⏳ <i>Đang chờ kết quả phiên…</i>'
      ].join('\n');
      await sendAutoBetRoundCard(s, mode, betCard, false);
      autoLog(s, tag + ' Phiên #' + pending.session + ' · XÁC NHẬN CƯỢC ' + pending.prediction + ' · ' + pending.amount.toLocaleString('vi-VN') + 'đ · Số dư: ' + Number(s.balance || 0).toLocaleString('vi-VN') + 'đ.', 'success', true);
    } else if (success === false) {
      const errMsg = String(d && (d.message || d.msg || d.error) || 'lệnh bị từ chối').slice(0, 100);
      const curAttempt = Number(pending.attempt || 1);
      if (curAttempt < 3 && s.autoEnabled && t.socket && t.socket.connected && !/không đủ|insufficient|balance/i.test(errMsg)) {
        if (t.retryTimer) { clearTimeout(t.retryTimer); t.retryTimer = null; }
        autoLog(s, tag + ' Lần ' + curAttempt + '/3 chưa được nhận (' + errMsg + ') -> gửi lại...', 'warn');
        t.retryTimer = setTimeout(() => {
          if (t.pendingBet && sameSid(t.pendingBet.session, pending.session) && s.autoEnabled && t.socket && t.socket.connected) {
            t.pendingBet.attempt = curAttempt + 1;
            try {
              t.socket.emit('bet', { type: pending.prediction, amount: pending.amount });
              autoLog(s, tag + ' Thử gửi lại lệnh lần ' + (curAttempt + 1) + '/3 (' + pending.prediction + ' · #' + pending.session + ').', 'warn');
            } catch (e) {}
          }
        }, 650);
      } else {
        if (t.retryTimer) { clearTimeout(t.retryTimer); t.retryTimer = null; }
        t.pendingBet = null; s.status = s.autoEnabled ? 'running' : 'connected';
        autoLog(s, tag + ' Từ chối cược #' + pending.session + ': ' + errMsg, 'error');
      }
    }
  });
  socket.on('session-result', async (d) => {
    s.lastEventAt = Date.now();
    const sid = autoSid(d) || t.expectedSession;
    const actual = String(d && d.resultTruyenThong || '').toUpperCase();
    const bal = autoEventBalance(d);
    if (bal !== null) s.balance = bal;
    await new Promise((r) => setTimeout(r, 900));
    await refreshAutoBetBalance(s, null).catch(() => {});
    if (actual === 'TAI' || actual === 'XIU') autoSettleTable(s, t, mode, sid, actual, d);
  });
  return socket;
}

function connectAutoBetSocket(s, token) {
  if (!socketIoClient) throw new Error('socket-client-missing');
  s.lc79Jwt = token;
  s.connected = false;
  s.status = 'connecting';
  connectSingleTableSocket(s, 'md5', token);
  connectSingleTableSocket(s, 'tx', token);
  s.socket = s.tables.md5.socket;
  return s.socket;
}
function validAutoSettings(input) {
  const x = input && typeof input === 'object' ? input : {};
  const strategies = new Set(['auto_pro', 'flat', 'martingale_1_5', 'martingale_2', 'fibonacci']);
  const dirs = new Set(['ai', 'invert', 'tai_only', 'xiu_only']);
  const out = {
    stake: Math.round(Number(x.stake)),
    takeProfit: Math.round(Number(x.takeProfit)),
    stopLoss: Math.round(Number(x.stopLoss)),
    maxStake: Math.round(Number(x.maxStake)),
    minConfidence: Math.max(50, Math.min(90, Math.round(Number(x.minConfidence || 55)))),
    minAgreement: 50,
    strategy: strategies.has(x.strategy) ? x.strategy : 'flat',
    betDirection: dirs.has(x.betDirection) ? x.betDirection : 'ai',
    maxLossStreak: Math.max(0, Math.min(10, Math.round(Number(x.maxLossStreak || 0)))),
    warmupRequired: 0,
    tableMode: ['md5', 'tx', 'both'].includes(x.tableMode) ? x.tableMode : 'md5',
    turboMode: !!x.turboMode
  };
  if (!Number.isFinite(out.stake) || out.stake < 1000 || out.stake > 1000000000 ||
      !Number.isFinite(out.maxStake) || out.maxStake < out.stake || out.maxStake > 1000000000 ||
      !Number.isFinite(out.takeProfit) || out.takeProfit < 0 || out.takeProfit > 10000000000 ||
      !Number.isFinite(out.stopLoss) || out.stopLoss < 0 || out.stopLoss > 10000000000) return null;
  return out;
}
function closeAutoBetSession(s) {
  if (!s) return;
  s.autoEnabled = false;
  if (s.tables) {
    ['md5', 'tx'].forEach((m) => {
      const t = s.tables[m];
      if (!t) return;
      if (t.socket) { try { t.socket.removeAllListeners(); t.socket.disconnect(); } catch (e) {} }
      t.socket = null; t.connected = false; t.pendingBet = null; t.lastConfirmedBet = null; t.expectedSession = null;
      if (t.processingSessions) t.processingSessions.clear();
      if (t.sentSessions) t.sentSessions.clear();
      if (t.settledSessions) t.settledSessions.clear();
    });
  }
  s.socket = null; s.connected = false; s.loggedIn = false; s.status = 'disconnected';
  s.pendingBet = null; s.lastConfirmedBet = null; s.expectedSession = null;
}


/* ---------------- router ---------------- */
const server = http.createServer((req, res) => {
  const rawUrl = String(req.url || '/');
  const qIdx = rawUrl.indexOf('?');
  const p = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const qs = new URLSearchParams(qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '');

  if (p === '/health' || p === '/api/health') {
    const body = JSON.stringify({ ok: true, mode: 'telegram-bot', status: 'online', time: Date.now() });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(body);
  }

  if (p === '/' || p === '/lich-su' || p === '/history' || p === '/lich-su.html') {
    try {
      const html = fs.readFileSync(path.join(PUBLIC, 'lich-su.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Missing lich-su.html');
    }
  }

  if (p === '/api/games') {
    const feeds = [];
    Object.keys(GAMES).forEach((g) => {
      Object.keys(GAMES[g].feeds || {}).forEach((m) => {
        const mLbl = m === 'md5' ? 'MD5' : 'TX';
        feeds.push({ game: g, mode: m, label: GAMES[g].name + ' ' + mLbl });
      });
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, feeds }));
  }

  if (p === '/api/history') {
    const g = String(qs.get('game') || 'sunwin');
    const gObj = GAMES[g] || GAMES.sunwin;
    const availModes = Object.keys((gObj && gObj.feeds) || {});
    const mReq = String(qs.get('mode') || '');
    const m = availModes.includes(mReq) ? mReq : (availModes[0] || 'tx');
    const limit = Math.max(1, Math.min(200, parseInt(qs.get('limit') || '200', 10) || 200));
    const st = loadStore(gObj ? g : 'sunwin', m);
    const rows = (st.preds || []).slice(-limit).reverse().map((pr) => ({
      sid: pr.sid,
      pick: pr.pick,
      actual: pr.actual || null,
      hit: pr.hit === true ? true : (pr.hit === false ? false : null),
      pct: pr.pct || pr.confidence || null,
      at: pr.at || pr.updatedAt || null,
      gradedAt: pr.gradedAt || null
    }));
    const stats = summarise(st, limit);
    const mLbl = m === 'md5' ? 'MD5' : 'TX';
    const label = (gObj ? gObj.name : g.toUpperCase()) + ' ' + mLbl;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, game: g, mode: m, label, stats, rows }));
  }

  if (p === '/api/bdsd/webhook' && req.method === 'POST') {
    let rawBody = '';
    req.on('data', (c) => { if (rawBody.length < 65536) rawBody += c; });
    req.on('end', async () => {
      try {
        const sec = String(process.env.BDSD_WEBHOOK_SECRET || '').trim();
        const hdr = String(req.headers['x-bdsd-secret'] || '').trim();
        if (sec && hdr !== sec) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end('{"ok":false,"error":"forbidden"}');
        }
        const j = JSON.parse(rawBody || '{}');
        const out = await processBdsdText(j.text || '', { chatId: j.chatId, messageId: j.messageId });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(out || { ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end('{"ok":false,"error":"bad-request"}');
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end('{"ok":false,"error":"not-found"}');
});

startTelegramBotWorker();
startBdsdUserbot();
server.listen(PORT, () => {
  // No request, key, password, or user activity logs are emitted.

  const warm = async () => {
    const jobs = [];
    // Hydrate and backfill each isolated game/mode before waiting on slow external hosts.
    for (const g of Object.keys(GAMES)) {
      for (const m of Object.keys(GAMES[g].feeds || {})) {
        try { backfill(g, m); } catch (e) { /* keep startup quiet; admin status shows source health */ }
        jobs.push(refreshFeed(g, m, true).catch(() => null));
      }
    }
    await Promise.all(jobs);
  };
  setTimeout(warm, 800);
  setInterval(tick, Math.min(POLL_MS, 5000)).unref();
  let lastBcrSig = '';
  setInterval(async () => {
    const cfg = activeTgBot();
    if (!cfg.token || !tgActiveGameWatch.size) return;
    const now = Date.now();
    const watchers = [];
    for (const [cId, w] of tgActiveGameWatch.entries()) {
      if (w && w.gameId === 'baccarat' && w.table && now - w.at <= 30 * 60 * 1000) watchers.push({ cId, w });
    }
    if (!watchers.length) return;
    await refreshBaccarat(false).catch(() => null);
    const active = ((baccaratCache && baccaratCache.tables) || []).filter(isActiveBaccaratTable);
    const sig = active.map((t) => t.table + ':' + t.total).join('|');
    if (sig && lastBcrSig && sig !== lastBcrSig) {
      for (const item of watchers) sendTgPrediction(cfg, item.cId, 'baccarat', item.w.msgId || null, false, item.w.table).catch(() => {});
    }
    if (sig) lastBcrSig = sig;
  }, 1000).unref();
});
