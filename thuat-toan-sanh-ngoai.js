'use strict';
/* THUẬT TOÁN RIÊNG CHO CÁC SẢNH GAME NGOÀI (SUNWIN, SUNHOT, TIK88, B52, MAX789, HITCLUB, BETVIP, SICBO)
 * Phiên bản v13.0 — Nâng cấp tổ hợp đa tầng: Cầu băm, Học cầu 2-3 nhịp, Bẻ bệt, Markov-2, EWMA & Z-Score tổng điểm.
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '13.0';
var MIN_HIST = 15;

var GAME_PROFILES = {
  'lc79:md5':       { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'LC79 MD5' },
  'lc79:tx':        { chopThresh: 6, streakBreak: 5, recencyDecay: 0.007, minSigSamples: 12, sigEdge: 0.64, useSumZ: false, tag: 'LC79 HŨ' },
  'sunwin:tx':      { chopThresh: 6, streakBreak: 5, recencyDecay: 0.007, minSigSamples: 12, sigEdge: 0.64, useSumZ: true,  tag: 'SUNWIN' },
  'sunhot:tx':      { chopThresh: 6, streakBreak: 5, recencyDecay: 0.007, minSigSamples: 12, sigEdge: 0.64, useSumZ: true,  tag: 'SUNHOT' },
  'b52:md5':        { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'B52 MD5' },
  'b52:tx':         { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 11, sigEdge: 0.64, useSumZ: true,  tag: 'B52 TX' },
  'tik88:md5':      { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'TIK88 MD5' },
  'tik88:tx':       { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 11, sigEdge: 0.64, useSumZ: true,  tag: 'TIK88 TX' },
  'max789:md5':     { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'MAX789 MD5' },
  'max789:tx':      { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 11, sigEdge: 0.64, useSumZ: true,  tag: 'MAX789 TX' },
  'hitclub:md5':    { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'HITCLUB MD5' },
  'hitclub:tx':     { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 11, sigEdge: 0.64, useSumZ: true,  tag: 'HITCLUB TX' },
  '68gb:tx':        { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: '68GB BÀN XANH' },
  '68gb:md5':       { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: '68GB BÀN ĐỎ' },
  'e368:tx':        { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: 'E368 TX' },
  'e368:md5':       { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'E368 MD5' },
  '789club:tx':     { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: '789CLUB TX' },
  'betvip:md5':     { chopThresh: 6, streakBreak: 4, recencyDecay: 0.010, minSigSamples: 10, sigEdge: 0.63, useSumZ: false, tag: 'BETVIP MD5' },
  'betvip:tx':      { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 11, sigEdge: 0.64, useSumZ: true,  tag: 'BETVIP TX' },
  'sicbo_789club':  { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: 'SICBO 789' },
  'sicbo_hitclub':  { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: 'SICBO HIT' },
  'sicbo_sunwin':   { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: 'SICBO SW' },
  'sicbo_b52':      { chopThresh: 6, streakBreak: 4, recencyDecay: 0.009, minSigSamples: 10, sigEdge: 0.63, useSumZ: true,  tag: 'SICBO B52' }
};
var DEFAULT_GAME_PROFILE = { chopThresh: 6, streakBreak: 4, recencyDecay: 0.008, minSigSamples: 10, sigEdge: 0.64, useSumZ: false, tag: 'AI' };

function getProfile(opts) {
  var g = String((opts && opts.game) || ''), m = String((opts && opts.mode) || '');
  return GAME_PROFILES[g + ':' + m] || GAME_PROFILES[g] || DEFAULT_GAME_PROFILE;
}


function analyzeSunwinFormula(sessions, ctx, opts) {
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var missStreak = Number((opts && opts.missStreak) || 0);
  if (n < 6) return null;

  function xx2At(idx) {
    var row = sessions[idx];
    if (row && Array.isArray(row.dice) && row.dice.length >= 2) return Number(row.dice[1]) || 3;
    if (row && Array.isArray(row.dices) && row.dices.length >= 2) return Number(row.dices[1]) || 3;
    return Math.max(1, Math.min(6, Math.round((sums[idx] || 10) / 3)));
  }
  function isEvenFormula(idx) {
    return ((sums[idx] || 0) + xx2At(idx)) % 2 === 0;
  }
  function thuanPickAt(idx) {
    return isEvenFormula(idx) ? 'T' : 'X';
  }

  var curRes = S[n - 1], oppRes = U.opp(curRes);
  if (bao[n - 1]) return null;

  // CT3: Dấu hiệu Bắt Bệt (4-5 tay bám bệt, >=6 tay bẻ bệt)
  var K = 1;
  for (var ki = n - 2; ki >= 0 && S[ki] === curRes; ki--) K++;
  if (K >= 6) {
    var pctB = U.clamp(68 + (K - 5) * 3, 68, 82);
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: pctB / 100, conf: Math.round((pctB - 50) * 2),
      pct: pctB, level: 'STRONG', skip: false, guard: missStreak >= 3 ? 'WATCH' : 'SAFE',
      need: 50, missStreak: missStreak, cool: 0,
      cau: 'SUNWIN CT3 · BẺ BỆT TAY ' + (K + 1), agree: 78, n: n, why: 'sunwin-ct3-break'
    };
  }
  if (K === 4 || K === 5) {
    var pctF = K === 4 ? 70.5 : 68.0;
    return {
      version: VERSION, pick: curRes, side: curRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: pctF / 100, conf: Math.round((pctF - 50) * 2),
      pct: pctF, level: 'STRONG', skip: false, guard: missStreak >= 3 ? 'WATCH' : 'SAFE',
      need: 50, missStreak: missStreak, cool: 0,
      cau: 'SUNWIN CT3 · BÁM BỆT (' + K + ' TAY)', agree: 74, n: n, why: 'sunwin-ct3-follow'
    };
  }

  // CT1: Tổng điểm + Xúc sắc 2 (kiểm tra 5 ván gần nhất Thuận vs Nghịch)
  var winCheck = Math.min(5, n - 1);
  var thuanHits = 0, nghichHits = 0;
  for (var ci = n - winCheck; ci < n; ci++) {
    var tp = thuanPickAt(ci - 1);
    if (S[ci] === tp) thuanHits++;
    else nghichHits++;
  }
  var curEven = isEvenFormula(n - 1);
  var curFormulaVal = (sums[n - 1] || 0) + xx2At(n - 1);
  if (thuanHits >= 4 || nghichHits >= 4) {
    var isThuan = thuanHits >= 4;
    var ct1Pick = isThuan ? (curEven ? 'T' : 'X') : (curEven ? 'X' : 'T');
    var hits = isThuan ? thuanHits : nghichHits;
    var ct1Pct = U.clamp(64 + hits * 3.0, 66, 81);
    return {
      version: VERSION, pick: ct1Pick, side: ct1Pick === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: ct1Pct / 100, conf: Math.round((ct1Pct - 50) * 2),
      pct: ct1Pct, level: 'STRONG', skip: false, guard: missStreak >= 3 ? 'WATCH' : 'SAFE',
      need: 50, missStreak: missStreak, cool: 0,
      cau: 'SUNWIN CT1 (' + (isThuan ? 'THUẬN' : 'NGHỊCH') + ' ' + hits + '/' + winCheck + ') · Tổng+XX2=' + curFormulaVal + ' (' + (curEven ? 'Chẵn' : 'Lẻ') + ')',
      agree: Math.round((hits / winCheck) * 100), n: n, why: isThuan ? 'sunwin-ct1-thuan' : 'sunwin-ct1-nghich'
    };
  }

  // CT2: Cầu 1-1 (So Le) hoặc vừa gãy 1-1 -> bẻ ngược
  if (n >= 4) {
    if (S[n - 3] !== S[n - 2] && S[n - 2] !== S[n - 1]) {
      var p11 = oppRes;
      return {
        version: VERSION, pick: p11, side: p11 === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.71, conf: 42, pct: 71.0, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'SUNWIN CT2 · CẦU 1-1 SO LE (' + S[n - 3] + '-' + S[n - 2] + '-' + S[n - 1] + ')',
        agree: 75, n: n, why: 'sunwin-ct2-11'
      };
    }
    if (S[n - 4] !== S[n - 3] && S[n - 3] !== S[n - 2] && S[n - 2] === S[n - 1]) {
      return {
        version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.68, conf: 36, pct: 68.0, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'SUNWIN CT2 · GÃY 1-1 BẺ NGƯỢC', agree: 70, n: n, why: 'sunwin-ct2-break'
      };
    }
  }

  // CT4: Cầu Loạn (Dò mã lặp theo tổng điểm ván trước)
  var prevSum = sums[n - 1];
  var matches = [];
  for (var mi = n - 2; mi >= 1 && matches.length < 3; mi--) {
    if (sums[mi] === prevSum) {
      var mThuan = S[mi + 1] === thuanPickAt(mi);
      matches.push(mThuan ? 1 : -1);
    }
  }
  if (matches.length >= 2) {
    var sumM = matches.reduce(function (a, b) { return a + b; }, 0);
    if (sumM !== 0) {
      var repThuan = sumM > 0;
      var ct4Pick = repThuan ? (curEven ? 'T' : 'X') : (curEven ? 'X' : 'T');
      var ct4Pct = matches.length === 3 && Math.abs(sumM) === 3 ? 73.5 : 67.5;
      return {
        version: VERSION, pick: ct4Pick, side: ct4Pick === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: ct4Pct / 100, conf: Math.round((ct4Pct - 50) * 2),
        pct: ct4Pct, level: 'STRONG', skip: false, guard: missStreak >= 3 ? 'WATCH' : 'SAFE',
        need: 50, missStreak: missStreak, cool: 0,
        cau: 'SUNWIN CT4 · DÒ MÃ LẶP TỔNG ' + prevSum + ' (' + (repThuan ? 'THUẬN' : 'NGHỊCH') + ')',
        agree: 72, n: n, why: repThuan ? 'sunwin-ct4-thuan' : 'sunwin-ct4-nghich'
      };
    }
  }

  return null;
}

function analyzeSunwinAdaptive(sessions, ctx, opts, prof) {
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var swNow = analyzeSunwinFormula(sessions, ctx, opts);
  var ensNow = analyzeLobbyCore(sessions, ctx, opts, prof);
  if (n < 28) return swNow || ensNow;

  var evalStart = Math.max(MIN_HIST, n - 200);
  var recStart = Math.max(evalStart, n - 20);
  var swWin = 0, swTot = 0, swRecWin = 0, swRecTot = 0, swMiss = 0;
  var ensWin = 0, ensTot = 0, ensRecWin = 0, ensRecTot = 0, ensMiss = 0;

  for (var i = evalStart; i < n; i++) {
    var sliceFrom = Math.max(0, i - 200);
    var subSessions = sessions.slice(sliceFrom, i);
    var subCtx = {
      S: S.slice(sliceFrom, i),
      sums: sums.slice(sliceFrom, i),
      bao: bao.slice(sliceFrom, i),
      n: i - sliceFrom
    };
    var actual = S[i];
    var pSw = analyzeSunwinFormula(subSessions, subCtx, opts);
    if (pSw && pSw.pick) {
      swTot++;
      var hitSw = pSw.pick === actual;
      if (hitSw) { swWin++; swMiss = 0; } else { swMiss++; }
      if (i >= recStart) { swRecTot++; if (hitSw) swRecWin++; }
    }
    var pEns = analyzeLobbyCore(subSessions, subCtx, opts, prof);
    if (pEns && pEns.pick) {
      ensTot++;
      var hitEns = pEns.pick === actual;
      if (hitEns) { ensWin++; ensMiss = 0; } else { ensMiss++; }
      if (i >= recStart) { ensRecTot++; if (hitEns) ensRecWin++; }
    }
  }

  var swRate = swTot ? Math.round((swWin * 1000) / swTot) / 10 : 50;
  var swRecRate = swRecTot ? Math.round((swRecWin * 1000) / swRecTot) / 10 : swRate;
  var ensRate = ensTot ? Math.round((ensWin * 1000) / ensTot) / 10 : 50;
  var ensRecRate = ensRecTot ? Math.round((ensRecWin * 1000) / ensRecTot) / 10 : ensRate;

  var swHealthy = !!(swNow && swRate >= 51.5 && (swRecTot < 6 || swRecRate >= 45) && swMiss < 3);
  if (swHealthy) return swNow;

  var ensHealthy = !!(ensNow && ensRate >= 51.5 && (ensRecTot < 6 || ensRecRate >= 45) && ensMiss < 3);
  if (ensHealthy || (ensRate >= swRate + 3 && ensMiss < 3 && ensNow)) {
    return Object.assign({}, ensNow, {
      cau: '🔄 CHUYỂN THUẬT TOÁN (SW ' + swRate + '% → ENS ' + ensRate + '%) · ' + ensNow.cau,
      why: 'sunwin-switch-ensemble'
    });
  }

  // Cả 2 đều gãy/sai nhiều trong 200 phiên -> Kết hợp & tự động đảo chiều/chỉnh trọng số
  var wA = (swRate < 48 || swRecRate < 40 || swMiss >= 3)
    ? -U.clamp((52 - Math.min(swRate, swRecRate)) / 10, 0.5, 2.5)
    : U.clamp((swRate - 45) / 10, 0.4, 2.0);
  var wB = (ensRate < 48 || ensRecRate < 40 || ensMiss >= 3)
    ? -U.clamp((52 - Math.min(ensRate, ensRecRate)) / 10, 0.5, 2.5)
    : U.clamp((ensRate - 45) / 10, 0.4, 2.0);

  var vA = swNow ? (swNow.pick === 'T' ? 1 : -1) : 0;
  var vB = ensNow ? (ensNow.pick === 'T' ? 1 : -1) : 0;
  var mw = U.calcMultiWindow(S, sums);
  var vBal = (0.5 - mw.ewmaFast) * 1.2 + ((5 - mw.countTai10) / 5) * 0.6;
  var netVote = wA * vA + wB * vB + vBal;
  var hybPick = netVote >= 0 ? 'T' : 'X';
  var hybPct = U.clamp(62.5 + Math.abs(netVote) * 3.8, 62.5, 79.5);
  var bestRate = Math.max(swRate, ensRate, 50);

  return {
    version: VERSION,
    pick: hybPick,
    side: hybPick === 'T' ? 'TÀI' : 'XỈU',
    inverted: (wA < 0 || wB < 0),
    prob: Math.round(hybPct * 10) / 1000,
    conf: Math.round((hybPct - 50) * 2),
    pct: Math.round(hybPct * 10) / 10,
    level: hybPct >= 66 ? 'STRONG' : 'PLAY',
    skip: false,
    guard: 'WATCH',
    need: 50,
    missStreak: Number((opts && opts.missStreak) || 0),
    cool: 0,
    cau: '🧬 AUTO CHỈNH SỬA HỖN HỢP (SW ' + swRate + '% | ENS ' + ensRate + '% · 200P)',
    agree: Math.round(bestRate),
    n: n,
    why: 'sunwin-hybrid-autotune'
  };
}

function analyzeLobby(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  var prof = getProfile(opts);

  if (n === 0) {
    return {
      version: VERSION, pick: null, side: '—', prob: 0.5, conf: 0,
      level: 'WAIT', n: 0, cau: 'CHỜ DỮ LIỆU', skip: false, pct: 50, agree: 0,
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
      missStreak: missStreak, cool: 0, cau: 'KHỞI ĐỘNG', agree: 60, n: n, why: 'short-hist'
    };
  }

  if (String(opts.game || '') === 'sunwin') {
    return analyzeSunwinAdaptive(sessions, ctx, opts, prof);
  }
  var baseRes = analyzeLobbyCore(sessions, ctx, opts, prof);
  if (baseRes && baseRes.pick && (opts.invert || missStreak >= 3) && baseRes.pct < 67.5) {
    var invPick = U.opp(baseRes.pick);
    return Object.assign({}, baseRes, {
      pick: invPick,
      side: invPick === 'T' ? 'TÀI' : 'XỈU',
      inverted: true,
      guard: 'WATCH',
      cau: '🔄 TỰ CHỈNH ĐẢO NHỊP · ' + baseRes.cau,
      why: (baseRes.why || 'core') + '-autoinv'
    });
  }
  return baseRes;
}

function analyzeLobbyCore(sessions, ctx, opts, prof) {
  var S = ctx.S, sums = ctx.sums, bao = ctx.bao, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  var curRes = S[n - 1], oppRes = U.opp(curRes);
  if (bao[n - 1]) {
    var fallbackMR = 0;
    for (var bi = Math.max(0, n - 10); bi < n; bi++) if (S[bi] === 'T') fallbackMR++;
    var stormPick = fallbackMR >= 5 ? 'X' : 'T';
    return {
      version: VERSION, pick: stormPick, side: stormPick === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: 0.51, conf: 2, pct: 51.2,
      level: 'PLAY', skip: false, guard: 'WATCH', need: 50,
      missStreak: missStreak, cool: 0, cau: 'BÃO ĐỒNG CHẤT (CẨN TRỌNG)', agree: 50, n: n, why: 'triple-storm'
    };
  }

  var mw = U.calcMultiWindow(S, sums);
  var flips10 = mw.flips10, countTai10 = mw.countTai10;

  if (flips10 >= prof.chopThresh) {
    var chopBonus = mw.flips20 >= 11 ? 2.0 : 0;
    var chopPct = U.clamp(64.5 + (flips10 - prof.chopThresh) * 3.4 + chopBonus, 64.5, 80);
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: Math.round(chopPct * 10) / 1000, conf: Math.round((chopPct - 50) * 2),
      pct: Math.round(chopPct * 10) / 10, level: 'STRONG', skip: false,
      guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
      cau: 'CẦU BĂM 1-1 (' + flips10 + '/10) -> ĐẢO', agree: mw.flips20 >= 11 ? 82 : 76, n: n, why: 'chop-11'
    };
  }

  if (n >= 6) {
    var tail4s = S.slice(n - 4).join('');
    if (tail4s === 'TTXX' || tail4s === 'XXTT') {
      var p22s = tail4s === 'TTXX' ? 'T' : 'X';
      return {
        version: VERSION, pick: p22s, side: p22s === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.71, conf: 42, pct: 71.0, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'CẦU 2-2 (' + tail4s + ')', agree: 75, n: n, why: 'pattern-22'
      };
    }
  }
  if (n >= 8) {
    var tail5s = S.slice(n - 5).join('');
    if (tail5s === 'TXTTX' || tail5s === 'XTXXT') {
      var p12s = tail5s === 'TXTTX' ? 'T' : 'X';
      return {
        version: VERSION, pick: p12s, side: p12s === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: 0.695, conf: 39, pct: 69.5, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'CẦU 1-2 (' + tail5s + ')', agree: 72, n: n, why: 'pattern-12'
      };
    }
  }

  var learned = U.learnContinuous(S, prof.recencyDecay);
  var K = learned.K, sigS = learned.sigStats;
  if (n >= 50 && sigS && sigS.count >= prof.minSigSamples) {
    var totW = sigS.tiep + sigS.nguoc;
    var pTiep = (sigS.tiep + 1.2) / (totW + 2.4);
    if (pTiep >= prof.sigEdge) {
      var sigPctT = U.clamp(55 + 26 * pTiep, 62, 83);
      return {
        version: VERSION, pick: curRes, side: curRes === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: Math.round(pTiep * 1000) / 1000, conf: Math.round((sigPctT - 50) * 2),
        pct: Math.round(sigPctT * 10) / 10, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'HỌC CẦU (' + learned.curSig3 + ') -> THEO', agree: Math.round(pTiep * 100), n: n, why: 'learned-follow'
      };
    }
    if (pTiep <= (1 - prof.sigEdge)) {
      var pBe = 1 - pTiep;
      var sigPctB = U.clamp(55 + 26 * pBe, 62, 83);
      return {
        version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: Math.round(pBe * 1000) / 1000, conf: Math.round((sigPctB - 50) * 2),
        pct: Math.round(sigPctB * 10) / 10, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'HỌC CẦU (' + learned.curSig3 + ') -> BẺ', agree: Math.round(pBe * 100), n: n, why: 'learned-break'
      };
    }
  }

  var sig2S = learned.sig2Stats;
  if (n >= 35 && sig2S && sig2S.count >= prof.minSigSamples + 4) {
    var tot2 = sig2S.tiep + sig2S.nguoc;
    var p2 = (sig2S.tiep + 1.5) / (tot2 + 3.0);
    if (p2 >= prof.sigEdge + 0.02 || p2 <= (1 - (prof.sigEdge + 0.02))) {
      var isF2 = p2 >= prof.sigEdge + 0.02;
      var pk2 = isF2 ? curRes : oppRes;
      var pr2 = isF2 ? p2 : (1 - p2);
      var pct2 = U.clamp(54 + 24 * pr2, 61, 79);
      return {
        version: VERSION, pick: pk2, side: pk2 === 'T' ? 'TÀI' : 'XỈU',
        inverted: false, prob: Math.round(pr2 * 1000) / 1000, conf: Math.round((pct2 - 50) * 2),
        pct: Math.round(pct2 * 10) / 10, level: 'STRONG', skip: false,
        guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
        cau: 'HỌC CẦU 2 NHỊP (' + learned.curSig2 + ') -> ' + (isF2 ? 'THEO' : 'BẺ'),
        agree: Math.round(pr2 * 100), n: n, why: isF2 ? 'sig2-follow' : 'sig2-break'
      };
    }
  }

  var stStats = learned.streakStats;
  var pBreakLearned = (stStats && stStats.count >= 10) ? (stStats.brk + 1.2) / (stStats.brk + stStats.cont + 2.4) : 0.58;
  if (K >= prof.streakBreak || (K === Math.max(3, prof.streakBreak - 1) && pBreakLearned >= 0.60)) {
    var brkPct = U.clamp(61.5 + (K - 3) * 2.5 + (pBreakLearned - 0.55) * 18, 61.5, 80);
    return {
      version: VERSION, pick: oppRes, side: oppRes === 'T' ? 'TÀI' : 'XỈU',
      inverted: false, prob: Math.round(brkPct * 10) / 1000, conf: Math.round((brkPct - 50) * 2),
      pct: Math.round(brkPct * 10) / 10, level: brkPct >= 66 ? 'STRONG' : 'PLAY', skip: false,
      guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
      cau: 'BẺ BỆT TAY ' + (K + 1), agree: Math.round(pBreakLearned * 100), n: n, why: 'streak-break'
    };
  }

  // Ensemble scoring (positive = Tài, negative = Xỉu)
  var signals = [];
  var mk = learned.markov2Stats;
  if (mk && mk.count >= 6) {
    var pMkT = (mk.t + 1.2) / (mk.t + mk.x + 2.4);
    signals.push({ name: 'markov', w: 0.30, val: U.clamp((pMkT - 0.5) * 2.8, -1, 1) });
  }

  var ewmaDiff = (0.5 - mw.ewmaFast) * 0.65 + (0.5 - mw.ewmaSlow) * 0.35;
  signals.push({ name: 'ewma', w: 0.32, val: U.clamp(ewmaDiff * 4.2, -1, 1) });

  if (prof.useSumZ && n >= 12) {
    var zMix = 0.6 * mw.z3 + 0.4 * mw.z6;
    signals.push({ name: 'sumz', w: 0.22, val: U.clamp(-Math.tanh(zMix / 1.5), -1, 1) });
  }

  var bal10 = (5 - countTai10) / 5;
  var bal20 = ((mw.c20 / 2) - mw.countTai20) / Math.max(1, mw.c20 / 2);
  signals.push({ name: 'bal', w: 0.16, val: U.clamp(0.7 * bal10 + 0.3 * bal20, -1, 1) });

  var wSum = 0, score = 0;
  for (var si2 = 0; si2 < signals.length; si2++) {
    wSum += signals[si2].w;
    score += signals[si2].w * signals[si2].val;
  }
  score = wSum > 0 ? (score / wSum) : 0;

  var mrPick = score >= 0 ? 'T' : 'X';
  if (Math.abs(score) < 0.02) {
    mrPick = countTai10 > 5 ? 'X' : (countTai10 < 5 ? 'T' : U.opp(curRes));
  }

  var agreeW = 0;
  for (var ai = 0; ai < signals.length; ai++) {
    if ((mrPick === 'T' && signals[ai].val >= 0) || (mrPick === 'X' && signals[ai].val <= 0)) {
      agreeW += signals[ai].w;
    }
  }
  var agreePct = wSum > 0 ? Math.round((agreeW / wSum) * 100) : 60;
  var strength = Math.abs(score);
  var mrPct = U.clamp(60 + strength * 14 + (agreePct - 60) * 0.1, 60, 77.5);

  var cauText = 'TỔ HỢP ĐA TẦNG (' + countTai10 + '/10 TÀI)';
  if (prof.useSumZ && Math.abs(mw.z3) >= 1.25) {
    cauText = 'ÁP LỰC ĐIỂM Z=' + mw.z3.toFixed(2) + ' -> ' + (mrPick === 'T' ? 'TÀI' : 'XỈU');
  } else if (mk && mk.count >= 8 && Math.abs(signals[0].val) >= 0.3) {
    cauText = 'MARKOV (' + learned.markov2Key + ') + HỒI QUY ' + countTai10 + '/10';
  }

  return {
    version: VERSION, pick: mrPick, side: mrPick === 'T' ? 'TÀI' : 'XỈU',
    inverted: false, prob: Math.round(mrPct * 10) / 1000, conf: Math.round((mrPct - 50) * 2),
    pct: Math.round(mrPct * 10) / 10, level: mrPct >= 66 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 3 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
    cau: cauText,
    agree: agreePct, n: n, why: 'ensemble-v13'
  };
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
