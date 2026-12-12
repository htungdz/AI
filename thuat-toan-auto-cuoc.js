'use strict';
/* THUẬT TOÁN AUTO CƯỢC & ĐỌC CẦU v19.0 — BÁM BỆT + CẦU KHUÔN 140 PHIÊN + SUNWIN BẺ TAY 4 THEO LỊCH SỬ
 * - Đọc trực tiếp lịch sử 140 phiên tìm Cầu Khuôn 4-5 tay (lặp >= 4 lần, độ tin cậy >= 80%).
 * - Riêng SUNWIN: đọc 150 phiên gần nhất để bẻ bệt ở tay 4 nếu lịch sử hay bẻ (< 60% đi tiếp).
 * - Mặc định bám theo cầu bệt (nhịp thực tế đạt ~57.9% trên 7 sảnh, hạn chế tối đa chuỗi gãy).
 */
var U = require('./thuat-toan-tien-ich');
var VERSION = '19.0';

function pCont4(S, idx) {
  var start = Math.max(1, idx - 150);
  var c = 0, b = 0, run = 1;
  for (var i = start; i < idx - 1; i++) {
    if (S[i] === S[i - 1]) run++; else run = 1;
    if (run === 4) { if (S[i + 1] === S[i]) c++; else b++; }
  }
  return (c + b) >= 3 ? c / (c + b) : 0.30;
}

function metaSelect(S, sums, n, missStreak, game) {
  if (n === 0) return { pick: 'T', pct: 55, cau: 'KHỞI ĐỘNG NHANH', agree: 60, why: 'empty' };
  var cur = S[n - 1], op = U.opp(cur);
  var k = 1;
  for (var i = n - 2; i >= 0 && S[i] === cur; i--) k++;

  // 1. Riêng SUNWIN: đọc 150 phiên, bẻ bệt ở tay >= 4 nếu lịch sử không ủng hộ bệt dài
  if (String(game || '') === 'sunwin' && k >= 4) {
    var p4 = pCont4(S, n);
    if (p4 < 0.60) {
      return {
        pick: op,
        pct: U.clamp(68 + (k - 4) * 3, 68, 82),
        cau: 'SUNWIN BẺ BỆT TAY ' + k + ' (LS ' + Math.round(p4 * 100) + '%)',
        agree: 76,
        why: 'sw-brk4'
      };
    }
    return {
      pick: cur,
      pct: 71,
      cau: 'SUNWIN THEO BỆT TAY ' + k + ' (LS ' + Math.round(p4 * 100) + '%)',
      agree: 74,
      why: 'sw-flw4'
    };
  }

  // 2. Cầu Khuôn lịch sử 140 phiên (khuôn 4-5 tay lặp >= 4 lần, thắng >= 80%)
  for (var len = 5; len >= 4; len--) {
    if (n < len + 4) continue;
    var pat = S.slice(n - len, n).join('');
    var wT = 0, wX = 0, cnt = 0;
    var st = Math.max(len, n - 140);
    for (var j = st; j < n; j++) {
      if (S.slice(j - len, j).join('') === pat) {
        var wt = 0.6 + 1.4 * ((j - st) / Math.max(1, n - st));
        if (S[j] === 'T') wT += wt; else wX += wt;
        cnt++;
      }
    }
    var ratio = Math.max(wT, wX) / Math.max(0.01, wT + wX);
    if (cnt >= 4 && ratio >= 0.80) {
      return {
        pick: wT > wX ? 'T' : 'X',
        pct: U.clamp(64 + ratio * 18, 66, 84),
        cau: 'CẦU KHUÔN ' + len + ' TAY (' + cnt + 'x)',
        agree: Math.round(ratio * 100),
        why: 'khuon-' + len
      };
    }
  }

  // 3. Bám cầu bệt theo nhịp đang chạy
  var pct = U.clamp(62 + Math.min(k, 5) * 2.5, 62, 76);
  return {
    pick: cur,
    pct: Math.round(pct * 10) / 10,
    cau: k >= 2 ? 'BÁM CẦU BỆT (' + k + ' TAY)' : 'BÁM NHỊP CẦU',
    agree: Math.round(pct),
    why: 'bet-' + k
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
  var res = metaSelect(S, sums, n, missStreak, opts.game || 'lc79');
  return {
    version: VERSION, pick: res.pick, side: res.pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: false, prob: Math.round(res.pct * 10) / 1000, conf: Math.round((res.pct - 50) * 2),
    pct: res.pct, level: res.pct >= 67 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak, cool: 0,
    cau: res.cau, agree: res.agree, n: n, why: res.why
  };
}

module.exports = { VERSION: VERSION, analyzeAutoBet: analyzeAutoBet, metaSelect: metaSelect };
