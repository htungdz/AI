'use strict';
/* THUẬT TOÁN SẢNH GAME NGOÀI v17.0 (SUNWIN, LC79, MAX789, BETVIP, HITCLUB)
 * - LC79 / MAX789 / BETVIP / HITCLUB: 5 chuyên gia Meta-Learner (Bám bệt · Cầu 1-1 · Cầu Khuôn 140 phiên · Markov · Dice Sum)
 * - SUNWIN: Khó bệt (bệt căng ~4 tay là bẻ theo lịch sử), đọc lịch sử 150-200 phiên để tự sửa đổi giữa Công thức Sunwin & Meta-Learner.
 */
var U = require('./thuat-toan-tien-ich');
var AutoAlg = require('./thuat-toan-auto-cuoc');
var VERSION = '17.0';
var MIN_HIST = 15;

var GAME_PROFILES = {
  'lc79:md5':    { tag: 'LC79 MD5' },
  'lc79:tx':     { tag: 'LC79 HŨ' },
  'sunwin:tx':   { tag: 'SUNWIN' },
  'max789:md5':  { tag: 'MAX789 MD5' },
  'max789:tx':   { tag: 'MAX789 TX' },
  'hitclub:md5': { tag: 'HITCLUB MD5' },
  'hitclub:tx':  { tag: 'HITCLUB TX' },
  'betvip:md5':  { tag: 'BETVIP MD5' },
  'betvip:tx':   { tag: 'BETVIP TX' }
};

function mkRes(pick, pct, cau, agree, n, why, missStreak, inverted) {
  var p = Math.round(pct * 10) / 10;
  return {
    version: VERSION, pick: pick, side: pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: !!inverted, prob: Math.round(p * 10) / 1000, conf: Math.round((p - 50) * 2),
    pct: p, level: p >= 67 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak || 0, cool: 0,
    cau: cau, agree: agree, n: n, why: why
  };
}

function analyzeSunwinFormula(sessions, ctx, opts) {
  var S = ctx.S, sums = ctx.sums, n = ctx.n;
  var missStreak = Number((opts && opts.missStreak) || 0);
  if (n < 6) return null;
  function xx2At(idx) {
    var row = sessions[idx];
    if (row && Array.isArray(row.dice) && row.dice.length >= 2) return Number(row.dice[1]) || 3;
    if (row && Array.isArray(row.dices) && row.dices.length >= 2) return Number(row.dices[1]) || 3;
    return Math.max(1, Math.min(6, Math.round((sums[idx] || 10) / 3)));
  }
  function thuanPickAt(idx) { return ((sums[idx] || 0) + xx2At(idx)) % 2 === 0 ? 'T' : 'X'; }

  // Đọc lịch sử 150 phiên xem bệt 4 ở Sunwin hay bẻ hay đi tiếp (mặc định Sunwin khó bệt, căng là 4)
  var curRes = S[n - 1], oppRes = U.opp(curRes), K = 1;
  for (var ki = n - 2; ki >= 0 && S[ki] === curRes; ki--) K++;
  if (K >= 4) {
    var brk4 = 0, flw4 = 0, run = 1, hStart = Math.max(1, n - 150);
    for (var hi = hStart; hi < n - 1; hi++) {
      if (S[hi] === S[hi - 1]) run++; else run = 1;
      if (run === 4) { if (S[hi + 1] !== S[hi]) brk4++; else flw4++; }
    }
    var pFollow4 = (brk4 + flw4) >= 3 ? (flw4 / (brk4 + flw4)) : 0.35;
    if (K === 4 && pFollow4 >= 0.60) {
      return mkRes(curRes, 69, 'SUNWIN BỆT 4 THEO LỊCH SỬ', 74, n, 'sw-flw4', missStreak);
    }
    return mkRes(oppRes, U.clamp(68 + (K - 4) * 3, 68, 82), 'SUNWIN BẺ BỆT CĂNG ' + K + ' TAY', 78, n, 'sw-brk4', missStreak);
  }

  var winC = Math.min(5, n - 1), thuanH = 0, nghichH = 0;
  for (var ci = n - winC; ci < n; ci++) { if (S[ci] === thuanPickAt(ci - 1)) thuanH++; else nghichH++; }
  var curTp = thuanPickAt(n - 1);
  if (thuanH >= 4 || nghichH >= 4) {
    var isTh = thuanH >= 4;
    return mkRes(isTh ? curTp : U.opp(curTp), 64 + Math.max(thuanH, nghichH) * 3, 'SUNWIN CT1 (' + (isTh ? 'THUẬN' : 'NGHỊCH') + ')', 76, n, 'sw-ct1', missStreak);
  }
  if (S[n - 3] !== S[n - 2] && S[n - 2] !== S[n - 1]) return mkRes(oppRes, 71, 'SUNWIN CẦU 1-1', 75, n, 'sw-11', missStreak);
  if (S[n - 4] !== S[n - 3] && S[n - 3] !== S[n - 2] && S[n - 2] === S[n - 1]) return mkRes(oppRes, 68, 'SUNWIN GÃY 1-1 BẺ NGƯỢC', 70, n, 'sw-11b', missStreak);
  return null;
}

function analyzeLobby(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, sums = ctx.sums, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  if (n === 0) return mkRes('T', 55, 'KHỞI ĐỘNG', 60, 0, 'empty', 0);

  var meta = AutoAlg.metaSelect(S, sums, n, missStreak);
  var metaRes = mkRes(meta.pick, meta.pct, meta.cau, meta.agree, n, meta.why, missStreak, false);

  if (String(opts.game || '') === 'sunwin' && n >= MIN_HIST) {
    var swNow = analyzeSunwinFormula(sessions, ctx, opts);
    if (n < 28) return swNow || metaRes;
    var evalStart = Math.max(MIN_HIST, n - 180);
    var swW = 0, swT = 0, swM = 0, mW = 0, mT = 0, mM = 0;
    for (var i = evalStart; i < n; i++) {
      var sf = Math.max(0, i - 180);
      var subS = sessions.slice(sf, i), subC = { S: S.slice(sf, i), sums: sums.slice(sf, i), n: i - sf };
      var pSw = analyzeSunwinFormula(subS, subC, opts);
      if (pSw && pSw.pick) { swT++; if (pSw.pick === S[i]) { swW++; swM = 0; } else swM++; }
      var pMeta = AutoAlg.metaSelect(subC.S, subC.sums, subC.n, mM);
      if (pMeta && pMeta.pick) { mT++; if (pMeta.pick === S[i]) { mW++; mM = 0; } else mM++; }
    }
    var swR = swT ? Math.round((swW * 1000) / swT) / 10 : 50;
    var mR = mT ? Math.round((mW * 1000) / mT) / 10 : 50;
    if (swNow && swR >= mR && swR >= 52 && swM < 3) return swNow;
    return Object.assign({}, metaRes, { cau: '🔄 SUNWIN LỊCH SỬ (' + mR + '% vs SW ' + swR + '%) · ' + metaRes.cau, why: 'sw-meta' });
  }

  return metaRes;
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
