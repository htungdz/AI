'use strict';

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function sideOfSum(sum) { return sum >= 11 ? 'T' : 'X'; }
function opp(s) { return s === 'T' ? 'X' : 'T'; }
function isBao(d) { return !!d && d.length === 3 && d[0] === d[1] && d[1] === d[2]; }

function buildContext(sessions) {
  var S = [], sums = [], bao = [];
  var plain = sessions && sessions.length && typeof sessions[0] === 'string';
  for (var i = 0; i < (sessions ? sessions.length : 0); i++) {
    var s = sessions[i];
    if (plain) {
      S.push(s === 'T' ? 'T' : 'X');
      sums.push(s === 'T' ? 12 : 9);
      bao.push(false);
      continue;
    }
    var dice = Array.isArray(s.dice) ? s.dice.map(Number) : (Array.isArray(s.dices) ? s.dices.map(Number) : []);
    var sum = typeof s.sum === 'number' ? s.sum : (typeof s.point === 'number' ? s.point : dice.reduce(function (a, b) { return a + (Number(b) || 0); }, 0));
    var side = s.side === 'T' || s.side === 'X' ? s.side
      : (s.resultTruyenThong === 'TAI' ? 'T' : (s.resultTruyenThong === 'XIU' ? 'X' : sideOfSum(sum)));
    S.push(side);
    sums.push(sum);
    bao.push(isBao(dice));
  }
  return { S: S, sums: sums, bao: bao, n: S.length };
}

function learnContinuous(S, decay) {
  var dRate = Number(decay || 0.008);
  var n = S.length;
  var sigMap = {};
  var sig2Map = {};
  var streakMap = {};
  var markov2Map = {};
  if (n === 0) {
    return {
      K: 0, curSig3: '', sigStats: null, curSig2: '', sig2Stats: null,
      streakStats: null, markov2Key: '', markov2Stats: null
    };
  }

  var curSide = S[0], curLen = 1;
  var lenAt = new Array(n);
  lenAt[0] = 1;
  for (var i = 1; i < n; i++) {
    if (S[i] === curSide) curLen++;
    else { curSide = S[i]; curLen = 1; }
    lenAt[i] = curLen;
  }

  var rHist = [1];
  var cSide = S[0], cLen = 1;
  for (var idx = 1; idx < n; idx++) {
    var age = n - idx;
    var w = Math.exp(-dRate * age);

    if (idx >= 2) {
      var mKey = S[idx - 2] + S[idx - 1];
      if (!markov2Map[mKey]) markov2Map[mKey] = { t: 0, x: 0, count: 0 };
      if (S[idx] === 'T') markov2Map[mKey].t += w;
      else markov2Map[mKey].x += w;
      markov2Map[mKey].count++;
    }

    if (idx >= 20 && rHist.length >= 2) {
      var sig2 = rHist[rHist.length - 2] + ',' + rHist[rHist.length - 1];
      if (!sig2Map[sig2]) sig2Map[sig2] = { tiep: 0, nguoc: 0, count: 0 };
      if (S[idx] === S[idx - 1]) sig2Map[sig2].tiep += w;
      else sig2Map[sig2].nguoc += w;
      sig2Map[sig2].count++;
    }

    if (idx >= 25 && rHist.length >= 3) {
      var sig3 = rHist[rHist.length - 3] + ',' + rHist[rHist.length - 2] + ',' + rHist[rHist.length - 1];
      if (!sigMap[sig3]) sigMap[sig3] = { tiep: 0, nguoc: 0, count: 0 };
      if (S[idx] === S[idx - 1]) sigMap[sig3].tiep += w;
      else sigMap[sig3].nguoc += w;
      sigMap[sig3].count++;

      var kPrev = Math.min(6, lenAt[idx - 1]);
      if (!streakMap[kPrev]) streakMap[kPrev] = { brk: 0, cont: 0, count: 0 };
      if (S[idx] !== S[idx - 1]) streakMap[kPrev].brk += w;
      else streakMap[kPrev].cont += w;
      streakMap[kPrev].count++;
    }

    if (S[idx] === cSide) {
      cLen++;
      rHist[rHist.length - 1] = cLen;
    } else {
      cSide = S[idx];
      cLen = 1;
      rHist.push(1);
    }
  }

  var curSig3 = rHist.length >= 3 ? (rHist[rHist.length - 3] + ',' + rHist[rHist.length - 2] + ',' + rHist[rHist.length - 1]) : '';
  var curSig2 = rHist.length >= 2 ? (rHist[rHist.length - 2] + ',' + rHist[rHist.length - 1]) : '';
  var markov2Key = n >= 2 ? (S[n - 2] + S[n - 1]) : '';
  return {
    K: curLen,
    curSig3: curSig3,
    sigStats: curSig3 ? (sigMap[curSig3] || null) : null,
    curSig2: curSig2,
    sig2Stats: curSig2 ? (sig2Map[curSig2] || null) : null,
    streakStats: streakMap[Math.min(6, curLen)] || null,
    markov2Key: markov2Key,
    markov2Stats: markov2Key ? (markov2Map[markov2Key] || null) : null
  };
}

function calcMultiWindow(S, sums) {
  var n = S.length;
  if (!n) {
    return {
      flips10: 0, flips20: 0, countTai10: 0, countTai20: 0,
      ewmaFast: 0.5, ewmaSlow: 0.5, z3: 0, z6: 0, entropy10: 1
    };
  }
  var start10 = Math.max(0, n - 10), flips10 = 0, countTai10 = 0;
  for (var i10 = start10; i10 < n; i10++) {
    if (S[i10] === 'T') countTai10++;
    if (i10 > start10 && S[i10] !== S[i10 - 1]) flips10++;
  }
  var start20 = Math.max(0, n - 20), flips20 = 0, countTai20 = 0;
  for (var i20 = start20; i20 < n; i20++) {
    if (S[i20] === 'T') countTai20++;
    if (i20 > start20 && S[i20] !== S[i20 - 1]) flips20++;
  }

  var ewmaFast = 0.5, ewmaSlow = 0.5;
  var startE = Math.max(0, n - 60);
  for (var ie = startE; ie < n; ie++) {
    var v = S[ie] === 'T' ? 1 : 0;
    ewmaFast = 0.28 * v + 0.72 * ewmaFast;
    ewmaSlow = 0.10 * v + 0.90 * ewmaSlow;
  }

  var c3 = Math.min(3, n), s3 = 0;
  for (var i3 = n - c3; i3 < n; i3++) s3 += (sums[i3] || 10.5);
  var z3 = ((s3 / c3) - 10.5) / 1.71;

  var c6 = Math.min(6, n), s6 = 0;
  for (var i6 = n - c6; i6 < n; i6++) s6 += (sums[i6] || 10.5);
  var z6 = ((s6 / c6) - 10.5) / 1.21;

  var c10 = n - start10;
  var p10 = countTai10 / Math.max(1, c10);
  var entropy10 = (p10 <= 0 || p10 >= 1) ? 0 : (-(p10 * Math.log2(p10) + (1 - p10) * Math.log2(1 - p10)));

  return {
    flips10: flips10,
    flips20: flips20,
    countTai10: countTai10,
    countTai20: countTai20,
    c10: c10,
    c20: n - start20,
    ewmaFast: ewmaFast,
    ewmaSlow: ewmaSlow,
    z3: z3,
    z6: z6,
    entropy10: entropy10
  };
}

module.exports = {
  clamp: clamp,
  sideOfSum: sideOfSum,
  opp: opp,
  isBao: isBao,
  buildContext: buildContext,
  learnContinuous: learnContinuous,
  calcMultiWindow: calcMultiWindow
};
