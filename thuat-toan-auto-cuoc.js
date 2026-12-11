'use strict';
/* THUẬT TOÁN RIÊNG CHO AUTO CƯỢC LC79 (BÀN MD5 & BÀN HŨ)
 * Phiên bản v14.0 — Nâng cấp bộ lọc nhiễu, bảo vệ chuỗi thua (missStreak cooldown) & tổ hợp đa tầng EWMA + Markov-2 + Z-Score.
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '14.0';
var MIN_HIST = 15;

function analyzeAutoBet(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);

  if (n === 0) {
    return {
      version: VERSION, pick: null, side: '—', prob: 0.5, conf: 0,
      level: 'WAIT', n: 0, cau: 'CHỜ DỮ LIỆU', skip: true, pct: 50, agree: 0,
      guard: 'SAFE', need: 50, missStreak: 0, cool: 0, why: 'no-sessions'
    };
  }
  if (n < MIN_HIST) {
    var last = S[n - 1], tSmall = 0;
    for (var si = 0; si < n; si++) if (S[si] === 'T') tSmall++;
    var shortPick = tSmall > n / 2 ? 'X' : (tSmall < n / 2 ? 'T' : U.opp(last));
    return {
      version: VERSION, pick: shortPick, side: shortPick === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: 0.55, conf: 10, pct: 55.0,
      level: 'PLAY', skip: false, guard: 'SAFE', need: 50,
      missStreak: missStreak, cool: 0, cau: 'AUTO KHỞI ĐỘNG', agree: 60, n: n, why: 'autobet-short'
    };
  }

  var curRes = S[n - 1], oppRes = U.opp(curRes);
  if (bao[n - 1]) {
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: 0.51, conf: 2, pct: 51.2,
      level: 'PLAY', skip: true, guard: 'LOCK', need: 50,
      missStreak: missStreak, cool: 1, cau: 'BÃO ĐỒNG CHẤT (NGHỈ 1 TAY)', agree: 50, n: n,
      why: 'autobet-triple-storm'
    };
  }

  // Bảo vệ chuỗi thua liên tiếp: >= 4 tay thua tạm khóa chờ nhịp mới
  if (missStreak >= 4) {
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: 0.52, conf: 4, pct: 52.0,
      level: 'WAIT', skip: true, guard: 'LOCK', need: 50,
      missStreak: missStreak, cool: 2, cau: 'NGHỈ NHỊP AN TOÀN (CHỜ CẦU ỔN ĐỊNH)', agree: 50, n: n,
      why: 'autobet-v14-cooldown'
    };
  }

  var mw = U.calcMultiWindow(S, sums);
  var flips10 = mw.flips10, countTai10 = mw.countTai10;
  var learned = U.learnContinuous(S, 0.014);
  var K = learned.K;

  if (flips10 >= 6) {
    var chopBonus = mw.flips20 >= 11 ? 2.2 : 0;
    var chopPct = U.clamp(65.5 + (flips10 - 6) * 3.6 + chopBonus, 65.5, 82);
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: Math.round(chopPct * 10) / 1000, conf: Math.round((chopPct - 50) * 2),
      pct: Math.round(chopPct * 10) / 10, level: 'STRONG', skip: false,
      guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
      cau: 'AUTO CẦU BĂM 1-1 (' + flips10 + '/10) -> ĐẢO', agree: mw.flips20 >= 11 ? 84 : 78, n: n, why: 'autobet-v14-chop'
    };
  }

  if (n >= 6) {
    var tail4 = S.slice(n - 4).join('');
    if (tail4 === 'TTXX' || tail4 === 'XXTT') {
      var p22 = tail4 === 'TTXX' ? 'T' : 'X';
      return {
        version: VERSION, pick: p22, side: p22 === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.715, conf: 43, pct: 71.5, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'AUTO CẦU 2-2 (' + tail4 + ')', agree: 76, n: n, why: 'autobet-v14-22'
      };
    }
  }
  if (n >= 8) {
    var tail5 = S.slice(n - 5).join('');
    if (tail5 === 'TXTTX' || tail5 === 'XTXXT') {
      var p12 = tail5 === 'TXTTX' ? 'T' : 'X';
      return {
        version: VERSION, pick: p12, side: p12 === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.70, conf: 40, pct: 70.0, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'AUTO CẦU 1-2 (' + tail5 + ')', agree: 74, n: n, why: 'autobet-v14-12'
      };
    }
  }

  var sigS = learned.sigStats;
  if (n >= 45 && sigS && sigS.count >= 8) {
    var totW = sigS.tiep + sigS.nguoc;
    var pTiep = (sigS.tiep + 1.0) / (totW + 2.0);
    if (pTiep >= 0.63 || pTiep <= 0.37) {
      var isFollow = pTiep >= 0.63;
      var sigPick = isFollow ? curRes : oppRes;
      var sigProb = isFollow ? pTiep : (1 - pTiep);
      var sigPct = U.clamp(56 + 28 * sigProb, 63, 85);
      return {
        version: VERSION, pick: sigPick, side: sigPick === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: Math.round(sigProb * 1000) / 1000, conf: Math.round((sigPct - 50) * 2),
        pct: Math.round(sigPct * 10) / 10, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'AUTO HỌC CẦU (' + learned.curSig3 + ') -> ' + (isFollow ? 'THEO' : 'BẺ'),
        agree: Math.round(sigProb * 100), n: n,
        why: isFollow ? 'autobet-v14-learned-follow' : 'autobet-v14-learned-break'
      };
    }
  }

  var sig2S = learned.sig2Stats;
  if (n >= 30 && sig2S && sig2S.count >= 12) {
    var tot2 = sig2S.tiep + sig2S.nguoc;
    var p2 = (sig2S.tiep + 1.2) / (tot2 + 2.4);
    if (p2 >= 0.65 || p2 <= 0.35) {
      var isF2 = p2 >= 0.65;
      var pk2 = isF2 ? curRes : oppRes;
      var pr2 = isF2 ? p2 : (1 - p2);
      var pct2 = U.clamp(55 + 26 * pr2, 62, 81);
      return {
        version: VERSION, pick: pk2, side: pk2 === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: Math.round(pr2 * 1000) / 1000, conf: Math.round((pct2 - 50) * 2),
        pct: Math.round(pct2 * 10) / 10, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'AUTO CẦU 2 NHỊP (' + learned.curSig2 + ') -> ' + (isF2 ? 'THEO' : 'BẺ'),
        agree: Math.round(pr2 * 100), n: n,
        why: isF2 ? 'autobet-v14-sig2-follow' : 'autobet-v14-sig2-break'
      };
    }
  }

  var stStats = learned.streakStats;
  var pBreakLearned = (stStats && stStats.count >= 8) ? (stStats.brk + 1.0) / (stStats.brk + stStats.cont + 2.0) : 0.60;
  if (K >= 4 || (K === 3 && pBreakLearned >= 0.59)) {
    var brkPct = U.clamp(62.5 + (K - 3) * 2.8 + (pBreakLearned - 0.55) * 20, 62.5, 83);
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: Math.round(brkPct * 10) / 1000, conf: Math.round((brkPct - 50) * 2),
      pct: Math.round(brkPct * 10) / 10, level: 'STRONG', skip: false,
      guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
      cau: 'AUTO BẺ BỆT TAY ' + (K + 1), agree: Math.round(pBreakLearned * 100), n: n,
      why: 'autobet-v14-streak-break'
    };
  }

  // Ensemble scoring (positive = Tài, negative = Xỉu)
  var signals = [];
  var mk = learned.markov2Stats;
  if (mk && mk.count >= 6) {
    var pMkT = (mk.t + 1.0) / (mk.t + mk.x + 2.0);
    signals.push({ w: 0.30, val: U.clamp((pMkT - 0.5) * 2.8, -1, 1) });
  }
  var ewmaDiff = (0.5 - mw.ewmaFast) * 0.65 + (0.5 - mw.ewmaSlow) * 0.35;
  signals.push({ w: 0.32, val: U.clamp(ewmaDiff * 4.4, -1, 1) });

  var zMix = 0.6 * mw.z3 + 0.4 * mw.z6;
  signals.push({ w: 0.22, val: U.clamp(-Math.tanh(zMix / 1.45), -1, 1) });

  var bal10 = (5 - countTai10) / 5;
  var bal20 = ((mw.c20 / 2) - mw.countTai20) / Math.max(1, mw.c20 / 2);
  signals.push({ w: 0.16, val: U.clamp(0.7 * bal10 + 0.3 * bal20, -1, 1) });

  var wSum = 0, score = 0;
  for (var si2 = 0; si2 < signals.length; si2++) {
    wSum += signals[si2].w;
    score += signals[si2].w * signals[si2].val;
  }
  score = wSum > 0 ? (score / wSum) : 0;

  var mrPick = score >= 0 ? 'T' : 'X';
  var agreeW = 0;
  for (var ai = 0; ai < signals.length; ai++) {
    if ((mrPick === 'T' && signals[ai].val >= 0) || (mrPick === 'X' && signals[ai].val <= 0)) {
      agreeW += signals[ai].w;
    }
  }
  var agreePct = wSum > 0 ? Math.round((agreeW / wSum) * 100) : 60;
  var strength = Math.abs(score);
  var mrPct = U.clamp(60 + strength * 15 + (agreePct - 60) * 0.12, 59, 79);

  // Lọc nhiễu khi tín hiệu quá yếu hoặc đang chuỗi thua 3 mà độ đồng thuận thấp
  var skipNoise = strength < 0.08 || (missStreak >= 3 && (agreePct < 65 || mrPct < 63.5));
  var inverted = false;
  if (!skipNoise && missStreak >= 3 && mrPct < 64.5) {
    mrPick = U.opp(mrPick);
    inverted = true;
  }

  return {
    version: VERSION, pick: mrPick, side: mrPick === 'T' ? 'TÀI' : 'XỈU',
    inverted: inverted, prob: Math.round(mrPct * 10) / 1000, conf: Math.round((mrPct - 50) * 2),
    pct: Math.round(mrPct * 10) / 10, level: mrPct >= 66 ? 'STRONG' : 'PLAY', skip: skipNoise,
    guard: skipNoise || missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: skipNoise ? 1 : 0,
    cau: skipNoise
      ? 'TÍN HIỆU NHIỄU -> BỎ QUA'
      : (inverted ? 'AUTO ĐẢO PHÒNG THỦ' : 'AUTO TỔ HỢP ĐA TẦNG (' + countTai10 + '/10 TÀI)'),
    agree: agreePct, n: n, why: skipNoise ? 'autobet-v14-noise-skip' : 'autobet-v14-ensemble'
  };
}

module.exports = { VERSION: VERSION, analyzeAutoBet: analyzeAutoBet };
