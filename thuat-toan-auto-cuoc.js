'use strict';
/* THUẬT TOÁN AUTO CƯỢC LC79 (BÀN MD5 & BÀN HŨ) — GỌN NHẸ, MẠNH MẼ, KHÔNG NGHỈ TAY NÀO, CHỐNG GÃY > 3 TAY */
var U = require('./thuat-toan-tien-ich');
var VERSION = '15.0';


function smartRecoverPick(S, basePick, n) {
  // Đánh giá 8 tay gần nhất xem Follow (S[i-1]), Opp (opp(S[i-1])) hay 2-2 đang ăn nhịp
  var winF = 0, winO = 0, start = Math.max(1, n - 8);
  for (var i = start; i < n; i++) {
    if (S[i] === S[i - 1]) winF++; else winO++;
  }
  if (winF >= winO + 2) return S[n - 1];
  if (winO >= winF + 2) return U.opp(S[n - 1]);
  return U.opp(basePick);
}

function pickCoreAuto(S, sums, n, missStreak) {
  var curRes = S[n - 1], oppRes = U.opp(curRes);
  if (n < 15) {
    var t = 0;
    for (var i = 0; i < n; i++) if (S[i] === 'T') t++;
    var pk = t > n / 2 ? 'X' : (t < n / 2 ? 'T' : oppRes);
    return { pick: pk, pct: 60, cau: 'AUTO KHỞI ĐỘNG', agree: 65, why: 'short' };
  }

  var mw = U.calcMultiWindow(S, sums);
  var learned = U.learnContinuous(S, 0.014);
  var K = learned.K;

  if (mw.flips10 >= 6) {
    return {
      pick: oppRes,
      pct: U.clamp(66 + (mw.flips10 - 6) * 3.2 + (mw.flips20 >= 11 ? 2 : 0), 66, 81),
      cau: 'AUTO CẦU 1-1 (' + mw.flips10 + '/10) -> ĐẢO',
      agree: 80, why: 'chop-11'
    };
  }
  if (n >= 6) {
    var t4 = S.slice(n - 4).join('');
    if (t4 === 'TTXX' || t4 === 'XXTT') {
      return { pick: t4 === 'TTXX' ? 'T' : 'X', pct: 72, cau: 'AUTO CẦU 2-2 (' + t4 + ')', agree: 76, why: 'p22' };
    }
  }
  if (n >= 8) {
    var t5 = S.slice(n - 5).join('');
    if (t5 === 'TXTTX' || t5 === 'XTXXT') {
      return { pick: t5 === 'TXTTX' ? 'T' : 'X', pct: 70.5, cau: 'AUTO CẦU 1-2 (' + t5 + ')', agree: 74, why: 'p12' };
    }
  }

  var sigS = learned.sigStats;
  if (n >= 40 && sigS && sigS.count >= 8) {
    var pT = (sigS.tiep + 1) / (sigS.tiep + sigS.nguoc + 2);
    if (pT >= 0.63 || pT <= 0.37) {
      var f = pT >= 0.63;
      return {
        pick: f ? curRes : oppRes,
        pct: U.clamp(58 + 26 * (f ? pT : 1 - pT), 64, 84),
        cau: 'AUTO HỌC CẦU (' + learned.curSig3 + ')',
        agree: Math.round((f ? pT : 1 - pT) * 100), why: f ? 'sig3-f' : 'sig3-b'
      };
    }
  }

  var stS = learned.streakStats;
  var pBrk = (stS && stS.count >= 8) ? (stS.brk + 1) / (stS.brk + stS.cont + 2) : 0.60;
  if (K >= 4) {
    var followStreak = K <= 5 && pBrk < 0.62;
    return {
      pick: followStreak ? curRes : oppRes,
      pct: U.clamp(65 + (K - 3) * 2.5, 65, 82),
      cau: followStreak ? ('AUTO BÁM BỆT (' + K + ' TAY)') : ('AUTO BẺ BỆT TAY ' + (K + 1)),
      agree: 76, why: followStreak ? 'streak-f' : 'streak-b'
    };
  }

  var mk = learned.markov2Stats;
  var mkScore = (mk && mk.count >= 5) ? (((mk.t + 1) / (mk.t + mk.x + 2)) - 0.5) * 2.8 : 0;
  var ewmaScore = ((0.5 - mw.ewmaFast) * 0.65 + (0.5 - mw.ewmaSlow) * 0.35) * 4.4;
  var zScore = -Math.tanh((0.6 * mw.z3 + 0.4 * mw.z6) / 1.45);
  var balScore = (5 - mw.countTai10) / 5;
  var score = 0.30 * U.clamp(mkScore, -1, 1) + 0.32 * U.clamp(ewmaScore, -1, 1) + 0.22 * U.clamp(zScore, -1, 1) + 0.16 * U.clamp(balScore, -1, 1);

  var pk = score >= 0 ? 'T' : 'X';
  var pct = U.clamp(61 + Math.abs(score) * 16, 61, 78);
  return {
    pick: pk, pct: Math.round(pct * 10) / 10,
    cau: 'AUTO ĐA TẦNG (' + mw.countTai10 + '/10 TÀI)',
    agree: Math.round(U.clamp(64 + Math.abs(score) * 28, 62, 88)), why: 'ensemble'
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

  var res = pickCoreAuto(S, sums, n, missStreak);
  var pick = res.pick;
  var pct = res.pct;
  var cau = res.cau;
  var inverted = false;

  // Bảo vệ gãy chuỗi: >= 2-3 tay tự chọn nhịp ăn 8 tay gần nhất để cắt chuỗi gãy ngay
  if (missStreak >= 3) {
    pick = smartRecoverPick(S, pick, n);
    inverted = true;
    pct = Math.max(66, Math.min(76, pct));
    cau = '🔄 CỨU CẦU CẮT GÃY (' + missStreak + ' TAY) · ' + cau;
  } else if (missStreak === 2 && pct < 69) {
    pick = smartRecoverPick(S, pick, n);
    inverted = true;
    cau = '🛡️ CHỈNH NHỊP TAY 3 · ' + cau;
  }

  return {
    version: VERSION,
    pick: pick,
    side: pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: inverted,
    prob: Math.round(pct * 10) / 1000,
    conf: Math.round((pct - 50) * 2),
    pct: Math.round(pct * 10) / 10,
    level: pct >= 67 ? 'STRONG' : 'PLAY',
    skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE',
    need: 50,
    missStreak: missStreak,
    cool: 0,
    cau: cau,
    agree: res.agree,
    n: n,
    why: res.why + (inverted ? '-inv' : '')
  };
}

module.exports = { VERSION: VERSION, analyzeAutoBet: analyzeAutoBet };
