'use strict';
/* THUẬT TOÁN RIÊNG CHO BACCARAT LIVE
 * Muốn thay thuật toán Baccarat, chỉ cần thay đổi file thuat-toan-baccarat.js này.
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
  var last = bpOnly ? bpOnly[bpOnly.length - 1] : 'B';
  var streak = 0;
  for (var i = bpOnly.length - 1; i >= 0 && bpOnly[i] === last; i--) streak++;
  var alt = 0;
  for (var j = bpOnly.length - 1; j > 0 && bpOnly[j] !== bpOnly[j - 1]; j--) alt++;

  var pick = 'B', pct = 64, cau = 'NHỊP CẦU ĐẸP';
  if (streak >= 4) {
    pick = last;
    pct = Math.min(86, 68 + streak * 3);
    cau = 'CẦU BỆT ' + (last === 'B' ? 'BANKER' : 'PLAYER') + ' (' + streak + ')';
  } else if (alt >= 4) {
    pick = last === 'B' ? 'P' : 'B';
    pct = Math.min(84, 66 + alt * 2);
    cau = 'CẦU 1-1 ĐẢO';
  } else if (bpOnly.length >= 6 && bpOnly.slice(-4) === 'BBPP') {
    pick = 'B'; pct = 72; cau = 'CẦU 2-2';
  } else if (bpOnly.length >= 6 && bpOnly.slice(-4) === 'PPBB') {
    pick = 'P'; pct = 72; cau = 'CẦU 2-2';
  } else {
    var rec = bpOnly.slice(-12);
    var bRec = (rec.match(/B/g) || []).length;
    var pRec = rec.length - bRec;
    if (bRec >= pRec + 2) { pick = 'B'; pct = 66 + Math.min(12, (bRec - pRec) * 2); cau = 'NGHIÊNG BANKER'; }
    else if (pRec >= bRec + 2) { pick = 'P'; pct = 66 + Math.min(12, (pRec - bRec) * 2); cau = 'NGHIÊNG PLAYER'; }
    else { pick = last === 'B' ? 'P' : 'B'; pct = 61; cau = 'ĐẢO NHỊP CÂN BẰNG'; }
  }

  return {
    table: table, seq: seq, recent: seq.slice(-24), total: seq.length,
    counts: counts, last: seq ? seq[seq.length - 1] : '-', streak: streak,
    pick: pick, pickLabel: pick === 'B' ? 'BANKER (CÁI)' : 'PLAYER (CON)',
    pct: pct, cau: cau
  };
}

module.exports = { analyzeBaccarat: analyzeBaccarat };
