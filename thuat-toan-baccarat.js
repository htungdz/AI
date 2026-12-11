'use strict';
/* THUẬT TOÁN RIÊNG CHO BACCARAT LIVE
 * Nâng cấp: Cầu Bệt (bám/bẻ thông minh), Cầu 1-1, Cầu 2-2, Cầu 1-2/2-1, Markov-2 + EWMA & chấm điểm Bàn Đẹp.
 */
function analyzeBaccarat(row) {
  var table = String((row && row.table) || '').trim();
  var seq = String((row && row.result) || '').toUpperCase().replace(/[^BPT]/g, '');
  var bpOnly = seq.replace(/T/g, '');
  var counts = {
    B: (seq.match(/B/g) || []).length,
    P: (seq.match(/P/g) || []).length,
    T: (seq.match(/T/g) || []).length
  };
  var n = bpOnly.length;
  var last = n ? bpOnly[n - 1] : 'B';
  var oppLast = last === 'B' ? 'P' : 'B';

  var streak = 0;
  for (var i = n - 1; i >= 0 && bpOnly[i] === last; i--) streak++;

  var alt = 1;
  for (var j = n - 1; j > 0 && bpOnly[j] !== bpOnly[j - 1]; j--) alt++;
  if (n < 2) alt = 0;

  // Đếm độ đảo (flips) trong 10 tay gần nhất
  var start10 = Math.max(0, n - 10);
  var flips10 = 0;
  for (var f = start10 + 1; f < n; f++) {
    if (bpOnly[f] !== bpOnly[f - 1]) flips10++;
  }

  var pick = 'B', pct = 62, cau = 'PHÂN TÍCH NHỊP CẦU', isGoodTable = false;
  if (streak >= 8) {
    // Bệt quá dài >= 8 tay: ưu tiên bẻ nhẹ hoặc cảnh báo
    pick = oppLast;
    pct = Math.min(82, 68 + (streak - 7) * 2.5);
    cau = 'BẺ BỆT DÀI ' + (last === 'B' ? 'BANKER' : 'PLAYER') + ' (' + streak + ' TAY)';
    isGoodTable = true;
  } else if (streak >= 4) {
    pick = last;
    pct = Math.min(86, 69 + streak * 3);
    cau = 'CẦU BỆT ' + (last === 'B' ? 'BANKER' : 'PLAYER') + ' (' + streak + ' TAY)';
    isGoodTable = true;
  } else if (alt >= 4 || (n >= 10 && flips10 >= 7)) {
    pick = oppLast;
    pct = Math.min(85, 68 + Math.max(alt, flips10 - 2) * 2.5);
    cau = 'CẦU 1-1 ĐẢO NHỊP (' + Math.max(alt, flips10) + ')';
    isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-4) === 'BBPP') {
    pick = 'B'; pct = 74; cau = 'CẦU 2-2 (BBPP -> B)'; isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-4) === 'PPBB') {
    pick = 'P'; pct = 74; cau = 'CẦU 2-2 (PPBB -> P)'; isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-5) === 'BPBBP') {
    pick = 'B'; pct = 72; cau = 'CẦU 1-2 (BPBBP -> B)'; isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-5) === 'PBPPB') {
    pick = 'P'; pct = 72; cau = 'CẦU 1-2 (PBPPB -> P)'; isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-5) === 'BBPBB') {
    pick = 'P'; pct = 71; cau = 'CẦU 2-1 (BBPBB -> P)'; isGoodTable = true;
  } else if (n >= 6 && bpOnly.slice(-5) === 'PPBPP') {
    pick = 'B'; pct = 71; cau = 'CẦU 2-1 (PPBPP -> B)'; isGoodTable = true;
  } else {
    // Markov-2 + EWMA hồi quy
    var ewmaB = 0.5;
    for (var ei = Math.max(0, n - 30); ei < n; ei++) {
      ewmaB = 0.25 * (bpOnly[ei] === 'B' ? 1 : 0) + 0.75 * ewmaB;
    }
    var mKey = n >= 2 ? bpOnly.slice(-2) : '';
    var mB = 0, mP = 0;
    for (var mi = 2; mi < n; mi++) {
      if (bpOnly[mi - 2] + bpOnly[mi - 1] === mKey) {
        if (bpOnly[mi] === 'B') mB++; else mP++;
      }
    }
    var pMkB = (mB + mP) >= 3 ? (mB + 0.5) / (mB + mP + 1.0) : 0.5;
    var scoreB = (pMkB - 0.5) * 1.4 + (0.5 - ewmaB) * 1.1;
    var rec = bpOnly.slice(-12);
    var bRec = (rec.match(/B/g) || []).length;
    var pRec = rec.length - bRec;
    if (Math.abs(scoreB) >= 0.14) {
      pick = scoreB >= 0 ? 'B' : 'P';
      pct = Math.min(73, Math.round(63 + Math.abs(scoreB) * 28));
      cau = 'MARKOV + HỒI QUY (' + bRec + 'B/' + pRec + 'P)';
      isGoodTable = pct >= 68;
    } else if (bRec >= pRec + 3) {
      pick = 'B'; pct = 66 + Math.min(10, (bRec - pRec) * 2); cau = 'NGHIÊNG BANKER (' + bRec + '/' + rec.length + ')';
      isGoodTable = pct >= 68;
    } else if (pRec >= bRec + 3) {
      pick = 'P'; pct = 66 + Math.min(10, (pRec - bRec) * 2); cau = 'NGHIÊNG PLAYER (' + pRec + '/' + rec.length + ')';
      isGoodTable = pct >= 68;
    } else {
      pick = oppLast; pct = 60; cau = 'NHỊP CÂN BẰNG (CHỜ CẦU ĐẸP)';
      isGoodTable = false;
    }
  }

  var beautyScore = Math.round(pct * 10 + (isGoodTable ? 150 : 0) + Math.min(30, n));
  return {
    table: table, seq: seq, recent: seq.slice(-24), total: seq.length,
    counts: counts, last: seq ? seq[seq.length - 1] : '-', streak: streak,
    pick: pick, pickLabel: pick === 'B' ? 'BANKER (CÁI)' : 'PLAYER (CON)',
    pct: Math.round(pct * 10) / 10, cau: cau,
    isGoodTable: isGoodTable, beautyScore: beautyScore
  };
}

module.exports = { analyzeBaccarat: analyzeBaccarat };
