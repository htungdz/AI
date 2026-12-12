'use strict';
/* THUẬT TOÁN SẢNH GAME NGOÀI v22.0 (SUNWIN, LC79, MAX789, BETVIP, HITCLUB)
 * - Độc lập hoàn toàn với Auto Cược.
 * - Đọc toàn bộ lịch sử API (tối đa 240 phiên) & đánh giá nhanh theo trọng số suy giảm 0.78^age trên 12 phiên gần nhất:
 *   S0: Lõi Bám Bệt + Chop 8 (>=5/8 đảo) + Sunwin bẻ đúng tay 4 (từ tay 5+ theo bệt, không đấm ngược)
 *   S1: Cầu Đảo 1-1 (có khiên bảo vệ bệt >= 4)
 *   S2: Cầu 2-2 / Cặp đôi (có khiên bảo vệ bệt >= 4)
 *   S3: Học Lịch sử API (Cầu Khuôn 3-5 tay + Run-length & Markov2 từ thuat-toan-tien-ich)
 * - Có phanh chống gãy chuỗi: tự phạt chiến lược vừa gãy 2 tay liên tiếp để xoay sang cầu đang ăn.
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '22.0';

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
  return (c + b) >= 3 ? c / (c + b) : 0.35;
}

function findKhuon(S, idx, minLen, minCnt, minRatio) {
  for (var len = 5; len >= minLen; len--) {
    if (idx < len + minCnt + 1) continue;
    var pat = S.slice(idx - len, idx).join('');
    var wT = 0, wX = 0, cnt = 0;
    var st = Math.max(len, idx - 180);
    for (var j = st; j < idx; j++) {
      if (S.slice(j - len, j).join('') === pat) {
        var wt = 0.5 + 1.5 * ((j - st) / Math.max(1, idx - st));
        if (S[j] === 'T') wT += wt; else wX += wt;
        cnt++;
      }
    }
    var ratio = Math.max(wT, wX) / Math.max(0.01, wT + wX);
    if ((cnt >= minCnt && ratio >= minRatio) || (len >= 3 && cnt >= 2 && ratio >= 0.99)) {
      return { pick: wT > wX ? 'T' : 'X', len: len, cnt: cnt, ratio: ratio };
    }
  }
  return null;
}

function getRegimeSignals(S, idx, game, learnedCache) {
  var cur = S[idx - 1], op = U.opp(cur);
  var k = 1;
  for (var i = idx - 2; i >= 0 && S[i] === cur; i--) k++;
  var p4 = pCont4(S, idx);
  var swBrk4 = (game === 'sunwin' && k === 4 && p4 < 0.55);

  // S0: Lõi ổn định (Bệt >= 5 luôn theo, Sunwin chỉ bẻ tay 4, Chop 8 >= 5/8)
  var flips8 = 0;
  var fStart = Math.max(1, idx - 8);
  for (var fi = fStart; fi < idx; fi++) if (S[fi] !== S[fi - 1]) flips8++;

  var s0 = cur;
  var s0Tag = k >= 2 ? ('BÁM CẦU BỆT (' + k + ' TAY)') : 'BÁM NHỊP CẦU';
  var s0Why = 'bet-' + k;
  if (k >= 5) {
    s0 = cur;
    s0Tag = 'THEO BỆT MẠNH (' + k + ' TAY)';
    s0Why = 'bet-strong-' + k;
  } else if (swBrk4) {
    s0 = op;
    s0Tag = 'SUNWIN BẺ BỆT TAY 4 (LS ' + Math.round(p4 * 100) + '%)';
    s0Why = 'sw-brk4';
  } else if (k === 1 && idx >= 8 && flips8 >= 5) {
    s0 = op;
    s0Tag = 'CẦU ĐẢO NHANH (' + flips8 + '/8 NHỊP)';
    s0Why = 'chop-8';
  }

  // S1: Cầu Đảo 1-1 (có khiên bảo vệ bệt >= 4)
  var s1 = (k >= 4) ? cur : op;
  var s1Tag = (k >= 4) ? ('THEO BỆT (' + k + ' TAY)') : 'XOAY CẦU ĐẢO 1-1';

  // S2: Cầu 2-2 / Cặp đôi (có khiên bảo vệ bệt >= 4)
  var s2 = (k >= 4) ? cur : (k === 1 ? cur : op);
  var s2Tag = (k >= 4) ? ('THEO BỆT (' + k + ' TAY)') : 'XOAY CẦU 2-2 (CẶP ĐÔI)';

  // S3: Học Lịch sử API (Cầu Khuôn 3-5 tay + Run-length + Markov2)
  var s3 = s0, s3Tag = s0Tag, s3Why = s0Why;
  var kPat = findKhuon(S, idx, 3, 3, 0.72);
  if (kPat) {
    s3 = kPat.pick;
    s3Tag = 'CẦU KHUÔN ' + kPat.len + ' TAY (' + kPat.cnt + 'x)';
    s3Why = 'khuon-' + kPat.len;
  } else if (idx >= 24) {
    var learned = learnedCache || U.learnContinuous(S.slice(0, idx), 0.012);
    var scoreT = 0, scoreX = 0;
    if (learned.sigStats && learned.sigStats.count >= 3) {
      var tot = learned.sigStats.tiep + learned.sigStats.nguoc;
      var pTiep = learned.sigStats.tiep / Math.max(0.01, tot);
      if (pTiep >= 0.65) { if (cur === 'T') scoreT += 1.4; else scoreX += 1.4; }
      else if (pTiep <= 0.35) { if (op === 'T') scoreT += 1.4; else scoreX += 1.4; }
    }
    if (learned.streakStats && learned.streakStats.count >= 4) {
      var totS = learned.streakStats.cont + learned.streakStats.brk;
      var pCont = learned.streakStats.cont / Math.max(0.01, totS);
      if (pCont >= 0.62) { if (cur === 'T') scoreT += 1.1; else scoreX += 1.1; }
      else if (pCont <= 0.38) { if (op === 'T') scoreT += 1.1; else scoreX += 1.1; }
    }
    if (learned.markov2Stats && learned.markov2Stats.count >= 5) {
      var totM = learned.markov2Stats.t + learned.markov2Stats.x;
      var pT = learned.markov2Stats.t / Math.max(0.01, totM);
      if (pT >= 0.62) scoreT += 0.9;
      else if (pT <= 0.38) scoreX += 0.9;
    }
    if (scoreT > scoreX + 0.3) {
      s3 = 'T'; s3Tag = 'HỌC LỊCH SỬ API (TÀI)'; s3Why = 'api-learn-t';
    } else if (scoreX > scoreT + 0.3) {
      s3 = 'X'; s3Tag = 'HỌC LỊCH SỬ API (XỈU)'; s3Why = 'api-learn-x';
    }
  }

  return {
    picks: [s0, s1, s2, s3],
    tags: [s0Tag, s1Tag, s2Tag, s3Tag],
    whys: [s0Why, 'rot-11', 'rot-22', s3Why]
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
  if (n < 6) {
    return mkRes(now.picks[0], 62, now.tags[0], 62, n, now.whys[0], missStreak);
  }

  var evalLen = Math.min(12, n - 4);
  var scores = [0, 0, 0, 0];
  var recent2Miss = [0, 0, 0, 0];
  var wSum = 0;

  for (var age = 0; age < evalLen; age++) {
    var t = n - 1 - age;
    var w = Math.pow(0.78, age);
    wSum += w;
    var sig = getRegimeSignals(S, t, game);
    for (var e = 0; e < 4; e++) {
      if (sig.picks[e] === S[t]) scores[e] += w;
      else if (age < 2) recent2Miss[e]++;
    }
  }

  var bestE = 0, bestAdj = -1, bestRate = 0.5;
  for (var e2 = 0; e2 < 4; e2++) {
    var rate = scores[e2] / Math.max(0.01, wSum);
    var adj = rate - (recent2Miss[e2] === 2 ? 0.14 : 0);
    if (adj > bestAdj) {
      bestAdj = adj;
      bestE = e2;
      bestRate = rate;
    }
  }

  var pct = U.clamp(60 + Math.max(0, bestRate - 0.5) * 48, 60, 86);
  return mkRes(now.picks[bestE], pct, now.tags[bestE], Math.round(bestRate * 100), n, now.whys[bestE], missStreak);
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
