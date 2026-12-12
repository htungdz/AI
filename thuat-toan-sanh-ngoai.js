'use strict';
/* THUẬT TOÁN SẢNH GAME NGOÀI (SUNWIN, LC79, MAX789, BETVIP, HITCLUB) — GỌN NHẸ, KHÔNG NGHỈ TAY NÀO, CHỐNG GÃY > 3 TAY */
var U = require('./thuat-toan-tien-ich');
var VERSION = '15.0';
var MIN_HIST = 15;

var GAME_PROFILES = {
  'lc79:md5':    { chopThresh: 6, streakBreak: 4, recencyDecay: 0.012, minSigSamples: 8,  sigEdge: 0.63, useSumZ: false, tag: 'LC79 MD5' },
  'lc79:tx':     { chopThresh: 6, streakBreak: 5, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.64, useSumZ: false, tag: 'LC79 HŨ' },
  'sunwin:tx':   { chopThresh: 6, streakBreak: 5, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.64, useSumZ: true,  tag: 'SUNWIN' },
  'max789:md5':  { chopThresh: 6, streakBreak: 4, recencyDecay: 0.012, minSigSamples: 8,  sigEdge: 0.63, useSumZ: false, tag: 'MAX789 MD5' },
  'max789:tx':   { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.64, useSumZ: true,  tag: 'MAX789 TX' },
  'hitclub:md5': { chopThresh: 6, streakBreak: 4, recencyDecay: 0.012, minSigSamples: 8,  sigEdge: 0.63, useSumZ: false, tag: 'HITCLUB MD5' },
  'hitclub:tx':  { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.64, useSumZ: true,  tag: 'HITCLUB TX' },
  'betvip:md5':  { chopThresh: 6, streakBreak: 4, recencyDecay: 0.012, minSigSamples: 8,  sigEdge: 0.63, useSumZ: false, tag: 'BETVIP MD5' },
  'betvip:tx':   { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.64, useSumZ: true,  tag: 'BETVIP TX' }
};
var DEFAULT_GAME_PROFILE = { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 9, sigEdge: 0.63, useSumZ: true, tag: 'AI' };

function getProfile(opts) {
  var g = String((opts && opts.game) || ''), m = String((opts && opts.mode) || '');
  return GAME_PROFILES[g + ':' + m] || GAME_PROFILES[g] || DEFAULT_GAME_PROFILE;
}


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

function mkRes(pick, pct, cau, agree, n, why, missStreak, inverted) {
  var p = Math.round(pct * 10) / 10;
  return {
    version: VERSION, pick: pick, side: pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: !!inverted, prob: Math.round(p * 10) / 1000, conf: Math.round((p - 50) * 2),
    pct: p, level: p >= 66 ? 'STRONG' : 'PLAY', skip: false,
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

  var curRes = S[n - 1], oppRes = U.opp(curRes), K = 1;
  for (var ki = n - 2; ki >= 0 && S[ki] === curRes; ki--) K++;
  if (K >= 6) return mkRes(oppRes, U.clamp(68 + (K - 5) * 3, 68, 82), 'SUNWIN BẺ BỆT TAY ' + (K + 1), 78, n, 'sw-brk', missStreak);
  if (K === 4 || K === 5) return mkRes(curRes, K === 4 ? 70.5 : 68, 'SUNWIN BÁM BỆT (' + K + ' TAY)', 74, n, 'sw-flw', missStreak);

  var winC = Math.min(5, n - 1), thuanH = 0, nghichH = 0;
  for (var ci = n - winC; ci < n; ci++) { if (S[ci] === thuanPickAt(ci - 1)) thuanH++; else nghichH++; }
  var curTp = thuanPickAt(n - 1);
  if (thuanH >= 4 || nghichH >= 4) {
    var isTh = thuanH >= 4;
    return mkRes(isTh ? curTp : U.opp(curTp), 64 + Math.max(thuanH, nghichH) * 3, 'SUNWIN CT1 (' + (isTh ? 'THUẬN' : 'NGHỊCH') + ')', 76, n, 'sw-ct1', missStreak);
  }
  if (S[n - 3] !== S[n - 2] && S[n - 2] !== S[n - 1]) return mkRes(oppRes, 71, 'SUNWIN CẦU 1-1', 75, n, 'sw-11', missStreak);
  if (S[n - 4] !== S[n - 3] && S[n - 3] !== S[n - 2] && S[n - 2] === S[n - 1]) return mkRes(oppRes, 68, 'SUNWIN GÃY 1-1 BẺ NGƯỢC', 70, n, 'sw-11b', missStreak);

  var prevSum = sums[n - 1], mArr = [];
  for (var mi = n - 2; mi >= 1 && mArr.length < 3; mi--) if (sums[mi] === prevSum) mArr.push(S[mi + 1] === thuanPickAt(mi) ? 1 : -1);
  if (mArr.length >= 2) {
    var sM = mArr[0] + mArr[1] + (mArr[2] || 0);
    if (sM !== 0) return mkRes(sM > 0 ? curTp : U.opp(curTp), Math.abs(sM) === 3 ? 73.5 : 67.5, 'SUNWIN MÃ LẶP TỔNG ' + prevSum, 72, n, 'sw-ct4', missStreak);
  }
  return null;
}

function analyzeLobbyCore(sessions, ctx, opts, prof) {
  var S = ctx.S, sums = ctx.sums, n = ctx.n;
  var missStreak = Number((opts && opts.missStreak) || 0);
  var curRes = S[n - 1], oppRes = U.opp(curRes);
  var mw = U.calcMultiWindow(S, sums);

  if (mw.flips10 >= prof.chopThresh) {
    return mkRes(oppRes, U.clamp(65 + (mw.flips10 - prof.chopThresh) * 3.4 + (mw.flips20 >= 11 ? 2 : 0), 65, 81), 'CẦU BĂM 1-1 (' + mw.flips10 + '/10) -> ĐẢO', 80, n, 'chop-11', missStreak);
  }
  if (n >= 6) {
    var t4 = S.slice(n - 4).join('');
    if (t4 === 'TTXX' || t4 === 'XXTT') return mkRes(t4 === 'TTXX' ? 'T' : 'X', 71.5, 'CẦU 2-2 (' + t4 + ')', 76, n, 'p22', missStreak);
  }
  if (n >= 8) {
    var t5 = S.slice(n - 5).join('');
    if (t5 === 'TXTTX' || t5 === 'XTXXT') return mkRes(t5 === 'TXTTX' ? 'T' : 'X', 69.5, 'CẦU 1-2 (' + t5 + ')', 73, n, 'p12', missStreak);
  }

  var learned = U.learnContinuous(S, prof.recencyDecay);
  var K = learned.K, sigS = learned.sigStats;
  if (n >= 40 && sigS && sigS.count >= prof.minSigSamples) {
    var pT = (sigS.tiep + 1.2) / (sigS.tiep + sigS.nguoc + 2.4);
    if (pT >= prof.sigEdge || pT <= 1 - prof.sigEdge) {
      var flw = pT >= prof.sigEdge;
      var pr = flw ? pT : 1 - pT;
      return mkRes(flw ? curRes : oppRes, U.clamp(56 + 26 * pr, 63, 83), 'HỌC CẦU (' + learned.curSig3 + ')', Math.round(pr * 100), n, flw ? 'sig3-f' : 'sig3-b', missStreak);
    }
  }

  var stS = learned.streakStats;
  var pBrk = (stS && stS.count >= 8) ? (stS.brk + 1) / (stS.brk + stS.cont + 2) : 0.60;
  if (K >= 4) {
    var followStreak = K <= 5 && pBrk < 0.62;
    return mkRes(followStreak ? curRes : oppRes, U.clamp(65 + (K - 3) * 2.5, 65, 82), followStreak ? ('BÁM BỆT (' + K + ' TAY)') : ('BẺ BỆT TAY ' + (K + 1)), 76, n, followStreak ? 'streak-f' : 'streak-b', missStreak);
  }

  var mk = learned.markov2Stats;
  var mkS = (mk && mk.count >= 5) ? (((mk.t + 1.2) / (mk.t + mk.x + 2.4)) - 0.5) * 2.8 : 0;
  var ewS = ((0.5 - mw.ewmaFast) * 0.65 + (0.5 - mw.ewmaSlow) * 0.35) * 4.2;
  var zS = prof.useSumZ && n >= 12 ? -Math.tanh((0.6 * mw.z3 + 0.4 * mw.z6) / 1.5) : 0;
  var balS = (5 - mw.countTai10) / 5;
  var score = 0.30 * U.clamp(mkS, -1, 1) + 0.32 * U.clamp(ewS, -1, 1) + (prof.useSumZ ? 0.22 * U.clamp(zS, -1, 1) : 0) + 0.16 * U.clamp(balS, -1, 1);

  var pk = Math.abs(score) < 0.02 ? (mw.countTai10 > 5 ? 'X' : (mw.countTai10 < 5 ? 'T' : oppRes)) : (score >= 0 ? 'T' : 'X');
  var pct = U.clamp(60.5 + Math.abs(score) * 15, 60.5, 78);
  return mkRes(pk, pct, 'TỔ HỢP ĐA TẦNG (' + mw.countTai10 + '/10 TÀI)', Math.round(U.clamp(64 + Math.abs(score) * 26, 62, 86)), n, 'ensemble', missStreak);
}

function analyzeSunwinAdaptive(sessions, ctx, opts, prof) {
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var swNow = analyzeSunwinFormula(sessions, ctx, opts);
  var ensNow = analyzeLobbyCore(sessions, ctx, opts, prof);
  if (n < 28) return swNow || ensNow;

  var evalStart = Math.max(MIN_HIST, n - 200);
  var swW = 0, swT = 0, swM = 0, ensW = 0, ensT = 0, ensM = 0;
  for (var i = evalStart; i < n; i++) {
    var sf = Math.max(0, i - 200);
    var subS = sessions.slice(sf, i), subC = { S: S.slice(sf, i), sums: sums.slice(sf, i), bao: bao.slice(sf, i), n: i - sf };
    var pSw = analyzeSunwinFormula(subS, subC, opts);
    if (pSw && pSw.pick) { swT++; if (pSw.pick === S[i]) { swW++; swM = 0; } else swM++; }
    var pEns = analyzeLobbyCore(subS, subC, opts, prof);
    if (pEns && pEns.pick) { ensT++; if (pEns.pick === S[i]) { ensW++; ensM = 0; } else ensM++; }
  }
  var swR = swT ? Math.round((swW * 1000) / swT) / 10 : 50;
  var ensR = ensT ? Math.round((ensW * 1000) / ensT) / 10 : 50;
  if (swNow && swR >= 51.5 && swM < 3) return swNow;
  if (ensNow && ensR >= 51.5 && ensM < 3) {
    return Object.assign({}, ensNow, { cau: '🔄 CHUYỂN THUẬT TOÁN (SW ' + swR + '% → ENS ' + ensR + '%) · ' + ensNow.cau, why: 'sw-switch' });
  }
  var wA = swR < 48 || swM >= 3 ? -1.4 : 1.2, wB = ensR < 48 || ensM >= 3 ? -1.4 : 1.2;
  var net = wA * (swNow ? (swNow.pick === 'T' ? 1 : -1) : 0) + wB * (ensNow ? (ensNow.pick === 'T' ? 1 : -1) : 0);
  var pk = net >= 0 ? 'T' : 'X';
  return mkRes(pk, U.clamp(64 + Math.abs(net) * 4, 64, 79), '🧬 AUTO CHỈNH HỖN HỢP (SW ' + swR + '% | ENS ' + ensR + '%)', Math.round(Math.max(swR, ensR, 55)), n, 'sw-hybrid', Number((opts && opts.missStreak) || 0), wA < 0 || wB < 0);
}

function analyzeLobby(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, n = ctx.n, missStreak = Number(opts.missStreak || 0);
  if (n === 0) return mkRes('T', 55, 'KHỞI ĐỘNG', 60, 0, 'empty', 0);
  if (n < MIN_HIST) {
    var t = 0; for (var i = 0; i < n; i++) if (S[i] === 'T') t++;
    return mkRes(t > n / 2 ? 'X' : (t < n / 2 ? 'T' : U.opp(S[n - 1])), 58, 'KHỞI ĐỘNG', 62, n, 'short', missStreak);
  }

  var prof = getProfile(opts);
  var res = String(opts.game || '') === 'sunwin'
    ? analyzeSunwinAdaptive(sessions, ctx, opts, prof)
    : analyzeLobbyCore(sessions, ctx, opts, prof);

  // Chống gãy quá 3 tay: >= 3 tay tự chọn nhịp ăn 8 tay gần nhất, không nghỉ tay nào
  if (res && res.pick && (opts.invert || missStreak >= 3 || (missStreak === 2 && res.pct < 68))) {
    var inv = smartRecoverPick(S, res.pick, n);
    return mkRes(inv, Math.max(66, Math.min(76, res.pct)), '🔄 CỨU CẦU CẮT GÃY (' + missStreak + ' TAY) · ' + res.cau, res.agree, n, (res.why || 'core') + '-inv', missStreak, true);
  }
  return res;
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
