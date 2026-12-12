'use strict';
/* THUẬT TOÁN SẢNH GAME NGOÀI v21.0 (SUNWIN, LC79, MAX789, BETVIP, HITCLUB)
 * - Độc lập hoàn toàn với Auto Cược.
 * - Tự động xoay vòng & kết hợp 4 bộ tính toán theo hiệu suất 18 phiên gần nhất:
 *   R0: Lõi Bám Bệt + Sunwin Bẻ Tay 4 (150 phiên) + Cầu Khuôn 4-5 (>=80%) + Chop 7/10
 *   R1: Cầu 2-2 / Cặp đôi (K=1 theo, K>=2 đảo)
 *   R2: Cầu Khuôn rộng 3-5 tay (140 phiên, >=70%)
 *   R3: Cầu Đảo 1-1
 * - Mặc định giữ R0 ổn định; tự động chuyển sang R1/R2/R3 khi chiến lược đó đạt >= 65% và vượt R0 tối thiểu +14% trong 18 phiên gần nhất.
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '21.0';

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

function pCont4(S, idx) {
  var start = Math.max(1, idx - 150);
  var c = 0, b = 0, run = 1;
  for (var i = start; i < idx - 1; i++) {
    if (S[i] === S[i - 1]) run++; else run = 1;
    if (run === 4) { if (S[i + 1] === S[i]) c++; else b++; }
  }
  return (c + b) >= 3 ? c / (c + b) : 0.30;
}

function findKhuon(S, idx, minLen, minCnt, minRatio) {
  for (var len = 5; len >= minLen; len--) {
    if (idx < len + minCnt) continue;
    var pat = S.slice(idx - len, idx).join('');
    var wT = 0, wX = 0, cnt = 0;
    var st = Math.max(len, idx - 140);
    for (var j = st; j < idx; j++) {
      if (S.slice(j - len, j).join('') === pat) {
        var wt = 0.6 + 1.4 * ((j - st) / Math.max(1, idx - st));
        if (S[j] === 'T') wT += wt; else wX += wt;
        cnt++;
      }
    }
    var ratio = Math.max(wT, wX) / Math.max(0.01, wT + wX);
    if (cnt >= minCnt && ratio >= minRatio) {
      return { pick: wT > wX ? 'T' : 'X', len: len, cnt: cnt, ratio: ratio };
    }
  }
  return null;
}

function getRegimeSignals(S, idx, game) {
  var cur = S[idx - 1], op = U.opp(cur);
  var k = 1;
  for (var i = idx - 2; i >= 0 && S[i] === cur; i--) k++;
  var p4 = pCont4(S, idx);
  var swBrk = game === 'sunwin' && k >= 4 && p4 < 0.60;

  // R0: Lõi ổn định (Sunwin bẻ 4 + Cầu Khuôn 80% + Chop 7/10 + Bám Bệt)
  var r0 = swBrk ? op : cur;
  var r0Tag = swBrk ? ('SUNWIN BẺ BỆT TAY ' + k + ' (LS ' + Math.round(p4 * 100) + '%)')
    : (game === 'sunwin' && k >= 4 ? ('SUNWIN THEO BỆT TAY ' + k + ' (LS ' + Math.round(p4 * 100) + '%)')
      : (k >= 2 ? 'BÁM CẦU BỆT (' + k + ' TAY)' : 'BÁM NHỊP CẦU'));
  var r0Why = swBrk ? 'sw-brk4' : ('bet-' + k);

  if (!swBrk) {
    var kStrong = findKhuon(S, idx, 4, 4, 0.80);
    if (kStrong) {
      r0 = kStrong.pick;
      r0Tag = 'CẦU KHUÔN ' + kStrong.len + ' TAY (' + kStrong.cnt + 'x)';
      r0Why = 'khuon-' + kStrong.len;
    } else if (k === 1 && idx > 10) {
      var flips = 0;
      for (var fi = idx - 10; fi < idx; fi++) if (S[fi] !== S[fi - 1]) flips++;
      if (flips >= 7) {
        r0 = op;
        r0Tag = 'CẦU ĐẢO 1-1 (' + flips + '/10 NHỊP)';
        r0Why = 'chop-10';
      }
    }
  }

  // R1: Cầu 2-2 (Cặp đôi)
  var r1 = swBrk ? op : (k === 1 ? cur : op);

  // R2: Cầu Khuôn mở rộng (3-5 tay, >=3 lần, >=70%)
  var kWide = findKhuon(S, idx, 3, 3, 0.70);
  var r2 = kWide ? kWide.pick : r0;

  // R3: Cầu Đảo 1-1
  var r3 = op;

  return {
    picks: [r0, r1, r2, r3],
    tags: [r0Tag, 'XOAY CẦU 2-2 (CẶP ĐÔI)', kWide ? ('XOAY CẦU KHUÔN ' + kWide.len + ' TAY') : r0Tag, 'XOAY CẦU ĐẢO 1-1'],
    whys: [r0Why, 'rot-22', 'rot-khuon', 'rot-11']
  };
}

function mkRes(pick, pct, cau, agree, n, why, missStreak) {
  var p = Math.round(pct * 10) / 10;
  return {
    version: VERSION, pick: pick, side: pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: false, prob: Math.round(p * 10) / 1000, conf: Math.round((p - 50) * 2),
    pct: p, level: p >= 67 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak || 0, cool: 0,
    cau: cau, agree: agree, n: n, why: why
  };
}

function analyzeLobby(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  var game = String(opts.game || 'lc79');
  if (n === 0) return mkRes('T', 55, 'KHỞI ĐỘNG', 60, 0, 'empty', 0);

  var now = getRegimeSignals(S, n, game);
  if (n < 12) {
    return mkRes(now.picks[0], 64, now.tags[0], 64, n, now.whys[0], missStreak);
  }

  var evalLen = Math.min(18, n - 4);
  var start = n - evalLen;
  var wins = [0, 0, 0, 0];
  for (var t = start; t < n; t++) {
    var sig = getRegimeSignals(S, t, game);
    for (var e = 0; e < 4; e++) {
      if (sig.picks[e] === S[t]) wins[e]++;
    }
  }

  var r0Rate = wins[0] / evalLen;
  var bestE = 0, bestRate = r0Rate;
  for (var e2 = 1; e2 < 4; e2++) {
    var er = wins[e2] / evalLen;
    if (er >= 0.65 && er >= r0Rate + 0.14 && er > bestRate) {
      bestE = e2;
      bestRate = er;
    }
  }

  var pct = U.clamp(62 + Math.max(0, bestRate - 0.5) * 45, 62, 85);
  return mkRes(now.picks[bestE], pct, now.tags[bestE], Math.round(bestRate * 100), n, now.whys[bestE], missStreak);
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
