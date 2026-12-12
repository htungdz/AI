'use strict';
/* THUẬT TOÁN AUTO CƯỢC LC79 (MD5 & HŨ) v17.0 — 5 CHUYÊN GIA + ĐỌC LỊCH SỬ CẦU KHUÔN & BỆT
 * 1. Bám bệt / Trend (mạnh trên chuỗi bệt LC79)
 * 2. Cầu Đảo 1-1 / Hồi quy
 * 3. Cầu Khuôn lịch sử 120 phiên (dò mẫu 4-5 tay & chuỗi nhịp lặp trong lịch sử)
 * 4. Markov-2 chuyển tiếp
 * 5. Áp lực tổng điểm xúc xắc
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '17.0';

function findTemplatePick(S, idx) {
  // Đọc lịch sử tối đa 140 phiên trước idx để tìm khuôn lặp 5 tay hoặc 4 tay hoặc 3 tay
  var start = Math.max(0, idx - 140);
  for (var len = 5; len >= 3; len--) {
    if (idx < len + 2) continue;
    var pat = S.slice(idx - len, idx).join('');
    var wT = 0, wX = 0, cnt = 0;
    for (var i = start + len; i < idx; i++) {
      if (S.slice(i - len, i).join('') === pat) {
        var wt = 0.6 + 1.4 * ((i - start) / Math.max(1, idx - start));
        if (S[i] === 'T') wT += wt; else wX += wt;
        cnt++;
      }
    }
    if (cnt >= 2 && Math.abs(wT - wX) >= 0.6) {
      return wT > wX ? 'T' : 'X';
    }
  }
  return null;
}

function expertPredictions(S, sums, idx) {
  var cur = S[idx - 1], opp = U.opp(cur);

  // 1. TREND / BỆT (rất hợp cầu bệt LC79)
  var k = 1;
  for (var i = idx - 2; i >= 0 && S[i] === cur; i--) k++;
  var tCnt = 0, wStart = Math.max(0, idx - 8);
  for (var j = wStart; j < idx; j++) if (S[j] === 'T') tCnt++;
  var pTrend = k >= 2 ? cur : (tCnt > (idx - wStart) / 2 ? 'T' : (tCnt < (idx - wStart) / 2 ? 'X' : cur));

  // 2. CHOP 1-1
  var pChop = opp;

  // 3. CẦU KHUÔN LỊCH SỬ (2-2, 1-2, hoặc khuôn lặp từ 140 phiên trước)
  var pKhuon = findTemplatePick(S, idx);
  if (!pKhuon && idx >= 4) {
    var t4 = S.slice(idx - 4, idx).join('');
    if (t4 === 'TTXX') pKhuon = 'T';
    else if (t4 === 'XXTT') pKhuon = 'X';
  }
  if (!pKhuon) pKhuon = cur;

  // 4. MARKOV-2 (đọc 80 phiên trước)
  var pMk = opp;
  if (idx >= 4) {
    var mKey = S[idx - 2] + S[idx - 1], mT = 0, mX = 0;
    for (var mi = Math.max(2, idx - 80); mi < idx; mi++) {
      if (S[mi - 2] + S[mi - 1] === mKey) { if (S[mi] === 'T') mT++; else mX++; }
    }
    pMk = mT > mX ? 'T' : (mX > mT ? 'X' : cur);
  }

  // 5. DICE SUM Z-SCORE
  var sLast = sums[idx - 1] || 10.5, s3 = 0, c3 = Math.min(3, idx);
  for (var d = idx - c3; d < idx; d++) s3 += (sums[d] || 10.5);
  var avg3 = s3 / c3;
  var pDice = (sLast >= 15 || avg3 >= 12.2) ? 'X' : ((sLast <= 6 || avg3 <= 8.8) ? 'T' : (avg3 >= 10.5 ? 'T' : 'X'));

  return [pTrend, pChop, pKhuon, pMk, pDice];
}

var EXP_NAMES = ['BÁM CẦU BỆT', 'CẦU ĐẢO 1-1', 'CẦU KHUÔN LỊCH SỬ', 'MARKOV LỊCH SỬ', 'ĐIỂM XÚC XẮC'];

function metaSelect(S, sums, n, missStreak) {
  if (n < 6) {
    return { pick: S[n - 1], pct: 58, cau: 'KHỞI ĐỘNG NHANH', agree: 60, why: 'short' };
  }

  var evalLen = Math.min(22, n - 4);
  var start = n - evalLen;
  var scores = [0, 0, 0, 0, 0];
  var recMiss = [0, 0, 0, 0, 0];

  for (var i = start; i < n; i++) {
    var preds = expertPredictions(S, sums, i);
    var w = 0.6 + 1.5 * ((i - start + 1) / evalLen);
    for (var e = 0; e < 5; e++) {
      if (preds[e] === S[i]) { scores[e] += w; recMiss[e] = 0; }
      else { scores[e] -= w * 0.65; recMiss[e]++; }
    }
  }

  var nowPreds = expertPredictions(S, sums, n);
  var ranked = [0, 1, 2, 3, 4].map(function (e) {
    var adj = scores[e] - (recMiss[e] >= 2 ? 1.8 * recMiss[e] : 0);
    return { e: e, adj: adj, raw: scores[e], miss: recMiss[e], pick: nowPreds[e] };
  }).sort(function (a, b) { return b.adj - a.adj; });

  var best = ranked[0];
  if (missStreak >= 2 && best.miss >= 1 && ranked[1].adj > ranked[0].adj - 2.6) {
    best = ranked[1];
  }

  var voteT = 0, voteX = 0;
  for (var k = 0; k < 5; k++) {
    var wt = Math.max(0.2, ranked[k].adj + 4);
    if (ranked[k].pick === 'T') voteT += wt; else voteX += wt;
  }
  var agreeRatio = Math.max(voteT, voteX) / Math.max(0.1, voteT + voteX);
  var pct = U.clamp(62 + Math.max(0, best.raw) * 1.2 + (agreeRatio - 0.5) * 20, 61, 84);

  return {
    pick: best.pick,
    pct: Math.round(pct * 10) / 10,
    cau: EXP_NAMES[best.e] + (missStreak >= 2 ? ' (ĐỔI NHỊP)' : ''),
    agree: Math.round(agreeRatio * 100),
    why: 'meta-e' + best.e
  };
}

function analyzeAutoBet(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, sums = ctx.sums, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  if (n === 0) {
    return {
      version: VERSION, pick: 'T', side: 'TÀI', prob: 0.55, conf: 10,
      level: 'PLAY', n: 0, cau: 'AUTO KHỞI ĐỘNG', skip: false, pct: 55, agree: 60,
      guard: 'SAFE', need: 50, missStreak: 0, cool: 0, why: 'empty'
    };
  }
  var res = metaSelect(S, sums, n, missStreak);
  return {
    version: VERSION, pick: res.pick, side: res.pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: false, prob: Math.round(res.pct * 10) / 1000, conf: Math.round((res.pct - 50) * 2),
    pct: res.pct, level: res.pct >= 67 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
    cau: res.cau, agree: res.agree, n: n, why: res.why
  };
}

module.exports = { VERSION: VERSION, analyzeAutoBet: analyzeAutoBet, metaSelect: metaSelect };
