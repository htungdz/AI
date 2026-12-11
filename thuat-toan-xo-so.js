'use strict';
/* THUẬT TOÁN RIÊNG CHO XỔ SỐ 3 MIỀN (MB / MN / MT) — BẢN NÂNG CẤP THỊ TRƯỜNG
 * Phân tích tổng hợp từ dữ liệu trực tiếp + lịch sử 7 ngày gần nhất:
 *  - Bạch Thủ Đề & Bạch Thủ Lô (tách riêng trọng số Đề vs Lô)
 *  - Song Thủ Lô & Song Thủ Đề (cặp số lộn AB - BA)
 *  - Lô Xiên 2, Xiên 3, Xiên 4 (tổ hợp tần suất + cầu rơi)
 *  - Lô Kép (kép bằng / kép lệch), Lô Rơi (lô về hôm qua & rơi từ ĐB)
 *  - Lô Khung 2 Ngày, Chạm Đề, Tổng Đề, 3 Càng Đề, Dàn Đề 10 số, Bạc Nhớ & Lô Gan
 *
 * Muốn thay thuật toán soi cầu Xổ Số, chỉ cần thay đổi tệp thuat-toan-xo-so.js này.
 */

function pad2(n) {
  var s = String(n);
  return s.length < 2 ? '0' + s : s;
}

function extractEndingsFromGiai(giai) {
  var out = [];
  if (!giai || typeof giai !== 'object') return out;
  Object.keys(giai).forEach(function (k) {
    var arr = Array.isArray(giai[k]) ? giai[k] : [];
    arr.forEach(function (numStr) {
      var s = String(numStr || '').replace(/\D/g, '');
      if (s.length >= 2) out.push(s.slice(-2));
    });
  });
  return out;
}

function extractSpecialEnding(giai) {
  if (!giai || !Array.isArray(giai.giai_dac_biet) || !giai.giai_dac_biet.length) return '';
  var s = String(giai.giai_dac_biet[0] || '').replace(/\D/g, '');
  return s.length >= 2 ? s.slice(-2) : '';
}

function extractSpecial3(giai) {
  if (!giai || !Array.isArray(giai.giai_dac_biet) || !giai.giai_dac_biet.length) return '';
  var s = String(giai.giai_dac_biet[0] || '').replace(/\D/g, '');
  return s.length >= 3 ? s.slice(-3) : s;
}

function extractG1Ending(giai) {
  if (!giai || !Array.isArray(giai.giai_1) || !giai.giai_1.length) return '';
  var s = String(giai.giai_1[0] || '').replace(/\D/g, '');
  return s.length >= 2 ? s.slice(-2) : '';
}

function normalizeHistoryDays(rawHist, mien) {
  if (!rawHist) return [];
  var arr = [];
  if (Array.isArray(rawHist)) arr = rawHist;
  else if (Array.isArray(rawHist.history)) arr = rawHist.history;
  else if (Array.isArray(rawHist.ket_qua)) arr = rawHist.ket_qua;
  else if (Array.isArray(rawHist.data)) arr = rawHist.data;
  else if (rawHist.ket_qua && typeof rawHist.ket_qua === 'object') arr = [rawHist.ket_qua];
  return arr.filter(function (d) {
    return d && (Array.isArray(d.dai) || d.giai || d.mien === mien || !d.mien);
  });
}

function analyzeStationList(daysList) {
  var loFreq = Object.create(null);
  var deFreq = Object.create(null);
  var digitFreq = Object.create(null);
  var sumFreq = Object.create(null);
  var lastSeenDay = Object.create(null);
  var totalDraws = 0;

  var latestDb2 = '';
  var latestDb3 = '';
  var latestG1 = '';
  var latestEnds = [];
  var prevDayEnds = [];
  var bacNhoMap = Object.create(null);

  for (var i = 0; i < 100; i++) {
    var k = pad2(i);
    loFreq[k] = 0;
    deFreq[k] = 0;
    lastSeenDay[k] = -1;
  }
  for (var d = 0; d < 10; d++) {
    digitFreq[String(d)] = 0;
    sumFreq[String(d)] = 0;
  }

  // Duyệt từ ngày mới nhất (0) về cũ hơn
  daysList.forEach(function (dayObj, dayIdx) {
    var w = Math.max(0.45, 2.0 - dayIdx * 0.2);
    var stations = Array.isArray(dayObj.dai) ? dayObj.dai : (dayObj.giai ? [dayObj] : []);
    stations.forEach(function (st) {
      if (!st || !st.giai) return;
      totalDraws++;
      var ends = extractEndingsFromGiai(st.giai);
      if (dayIdx === 0) latestEnds = latestEnds.concat(ends);
      if (dayIdx === 1) prevDayEnds = prevDayEnds.concat(ends);

      var seenInDay = Object.create(null);
      ends.forEach(function (num2) {
        loFreq[num2] = (loFreq[num2] || 0) + w;
        if (!seenInDay[num2]) {
          seenInDay[num2] = true;
          if (lastSeenDay[num2] === -1) lastSeenDay[num2] = dayIdx;
        }
      });

      var db2 = extractSpecialEnding(st.giai);
      if (db2) {
        if (!latestDb2 && dayIdx === 0) latestDb2 = db2;
        deFreq[db2] = (deFreq[db2] || 0) + w * 2.1;
        // Cộng điểm cho số đảo & tổng đề
        var revDb = db2[1] + db2[0];
        deFreq[revDb] = (deFreq[revDb] || 0) + w * 0.7;
        digitFreq[db2[0]] = (digitFreq[db2[0]] || 0) + w;
        digitFreq[db2[1]] = (digitFreq[db2[1]] || 0) + w;
        var tong = (Number(db2[0]) + Number(db2[1])) % 10;
        sumFreq[String(tong)] = (sumFreq[String(tong)] || 0) + w;

        // Bạc nhớ đơn giản: ngày hôm sau khi ĐB hôm trước ra db2
        if (dayIdx > 0 && latestEnds.length) {
          bacNhoMap[db2] = (bacNhoMap[db2] || 0) + 1;
        }
      }

      if (!latestDb3 && dayIdx === 0) {
        var db3 = extractSpecial3(st.giai);
        if (db3 && db3.length === 3) latestDb3 = db3;
      }
      if (!latestG1 && dayIdx === 0) {
        latestG1 = extractG1Ending(st.giai);
      }
    });
  });

  // Cầu ghép Bạc Nhớ / Cầu Giải ĐB + G1
  var bridgeNums = [];
  if (latestDb2 && latestG1) {
    bridgeNums.push(latestDb2[0] + latestG1[1]);
    bridgeNums.push(latestG1[0] + latestDb2[1]);
  }
  if (latestDb3 && latestDb3.length === 3) {
    bridgeNums.push(latestDb3[0] + latestDb3[2]);
  }

  // Điểm tổng hợp Lô (ưu tiên tần suất 7 ngày + cầu ghép + lô rơi)
  var loRanked = Object.keys(loFreq).map(function (k) {
    var s = loFreq[k];
    if (bridgeNums.indexOf(k) >= 0) s += 1.4;
    if (latestEnds.indexOf(k) >= 0) s += 0.65; // lô rơi
    if (k === latestDb2) s += 0.85; // lô rơi từ ĐB
    return { num: k, score: s };
  }).sort(function (a, b) { return b.score - a.score; });

  // Điểm tổng hợp Đề (ưu tiên chạm nóng + tổng đề + cầu ghép)
  var chamRanked = Object.keys(digitFreq).map(function (dg) {
    return { d: dg, s: digitFreq[dg] };
  }).sort(function (a, b) { return b.s - a.s; });
  var chamDe = [chamRanked[0] ? chamRanked[0].d : '6', chamRanked[1] ? chamRanked[1].d : '8'];

  var sumRanked = Object.keys(sumFreq).map(function (dg) {
    return { t: dg, s: sumFreq[dg] };
  }).sort(function (a, b) { return b.s - a.s; });
  var tongDe = [sumRanked[0] ? sumRanked[0].t : '4', sumRanked[1] ? sumRanked[1].t : '9'];

  var deRanked = Object.keys(deFreq).map(function (k) {
    var s = deFreq[k] + loFreq[k] * 0.28;
    if (k[0] === chamDe[0] || k[1] === chamDe[0]) s += 1.1;
    if (k[0] === chamDe[1] || k[1] === chamDe[1]) s += 0.7;
    var t = String((Number(k[0]) + Number(k[1])) % 10);
    if (t === tongDe[0]) s += 0.9;
    if (bridgeNums.indexOf(k) >= 0) s += 1.0;
    return { num: k, score: s };
  }).sort(function (a, b) { return b.score - a.score; });

  var bachThuLo = loRanked[0] ? loRanked[0].num : '68';
  var bachThuDe = deRanked[0] ? deRanked[0].num : '86';

  var revLo = bachThuLo[1] + bachThuLo[0];
  var songThuLo = revLo !== bachThuLo ? [bachThuLo, revLo] : [bachThuLo, loRanked[1] ? loRanked[1].num : '86'];

  var revDe = bachThuDe[1] + bachThuDe[0];
  var songThuDe = revDe !== bachThuDe ? [bachThuDe, revDe] : [bachThuDe, deRanked[1] ? deRanked[1].num : '68'];

  var xien2 = [loRanked[0].num, loRanked[1].num];
  var xien3 = [loRanked[0].num, loRanked[1].num, loRanked[2].num];
  var xien4 = [loRanked[0].num, loRanked[1].num, loRanked[2].num, loRanked[3].num];

  // Lô kép (00, 11, ..., 99) xếp hạng cao nhất
  var keps = ['00','11','22','33','44','55','66','77','88','99'].map(function (k) {
    return { num: k, score: loFreq[k] + deFreq[k] };
  }).sort(function (a, b) { return b.score - a.score; });
  var loKep = [keps[0].num, keps[1].num];

  // Lô rơi: ưu tiên con về ở kỳ mới nhất có tần suất 7 ngày cao
  var roiSet = [];
  latestEnds.forEach(function (n2) {
    if (roiSet.indexOf(n2) < 0) roiSet.push(n2);
  });
  roiSet.sort(function (a, b) { return loFreq[b] - loFreq[a]; });
  var loRoi = roiSet.slice(0, 3);
  if (!loRoi.length) loRoi = [bachThuLo, loRanked[1].num];

  // Lô khung 2 ngày: cặp song thủ có độ ổn định cao thứ 2
  var k2Base = loRanked[2] ? loRanked[2].num : '79';
  var loKhung2N = k2Base[1] !== k2Base[0] ? [k2Base, k2Base[1] + k2Base[0]] : [k2Base, loRanked[3].num];

  // 3 càng đề (2 số đẹp nhất)
  var baCang1 = (chamDe[0] || '6') + bachThuDe;
  var baCang2 = (chamDe[1] || '8') + songThuDe[1];

  // Dàn Đề 10 số & 20 số
  var danDe10 = deRanked.slice(0, 10).map(function (r) { return r.num; });
  var danDe20 = deRanked.slice(0, 20).map(function (r) { return r.num; });

  // Lô gan
  var ganList = Object.keys(lastSeenDay).map(function (k) {
    var daysAbsent = lastSeenDay[k] === -1 ? daysList.length + 2 : lastSeenDay[k];
    return { num: k, daysAbsent: daysAbsent };
  }).sort(function (a, b) { return b.daysAbsent - a.daysAbsent; }).slice(0, 6);

  var topLo = loRanked.slice(0, 6).map(function (r) {
    return { num: r.num, score: Math.round(r.score * 10) / 10 };
  });

  var bacNhoNote = latestDb2
    ? ('ĐB kỳ trước ' + latestDb2 + ' → Bắt chạm ' + chamDe.join('/') + ' · Lô rơi ' + loRoi.slice(0, 2).join('-'))
    : ('Cầu tần suất & bóng tổng ' + tongDe.join('/'));

  var pct = totalDraws > 0 ? Math.min(88, Math.round(68 + Math.min(18, totalDraws * 1.4))) : 68;

  return {
    bachThu: bachThuDe,
    bachThuDe: bachThuDe,
    bachThuLo: bachThuLo,
    songThu: songThuLo,
    songThuDe: songThuDe,
    xien2: xien2,
    xien3: xien3,
    xien4: xien4,
    loKep: loKep,
    loRoi: loRoi,
    loKhung2N: loKhung2N,
    chamDe: chamDe,
    tongDe: tongDe,
    baCang: baCang1,
    baCangList: [baCang1, baCang2],
    danDe10: danDe10,
    danDe20: danDe20,
    bacNhoNote: bacNhoNote,
    loGan: ganList,
    topLo: topLo,
    pct: pct,
    cau: totalDraws >= 3 ? 'CẦU ĐB + BẠC NHỚ + LÔ RƠI ' + daysList.length + ' NGÀY' : 'SOI CẦU TẦN SUẤT HIỆN TẠI',
    totalDraws: totalDraws
  };
}

function buildDauStats(giai) {
  var buckets = {};
  for (var i = 0; i < 10; i++) buckets[String(i)] = [];
  var ends = extractEndingsFromGiai(giai);
  ends.forEach(function (n2) {
    buckets[n2[0]].push(n2);
  });
  return buckets;
}

function analyzeXoSo(liveData, historyByRegion) {
  historyByRegion = historyByRegion || {};
  var regionsRaw = Array.isArray(liveData && liveData.ket_qua) ? liveData.ket_qua : [];
  var regions = {};

  ['mb', 'mn', 'mt'].forEach(function (mien) {
    var liveReg = regionsRaw.filter(function (r) { return r && r.mien === mien; })[0] || null;
    var histDays = normalizeHistoryDays(historyByRegion[mien], mien);
    var combinedDays = [];
    if (liveReg) combinedDays.push(liveReg);
    histDays.forEach(function (hd) {
      if (!liveReg || hd.ngay !== liveReg.ngay) combinedDays.push(hd);
    });

    var pred = analyzeStationList(combinedDays);
    var stations = (liveReg && Array.isArray(liveReg.dai) ? liveReg.dai : []).map(function (st) {
      return {
        ma_dai: st.ma_dai || '',
        ten_dai: st.ten_dai || '',
        giai: st.giai || {},
        dauStats: buildDauStats(st.giai || {}),
        db2: extractSpecialEnding(st.giai || {})
      };
    });

    regions[mien] = {
      mien: mien,
      ten_mien: (liveReg && liveReg.ten_mien) || (mien === 'mb' ? 'Miền Bắc' : (mien === 'mn' ? 'Miền Nam' : 'Miền Trung')),
      ngay: (liveReg && liveReg.ngay) || (liveData && liveData.ngay_theo_mien && liveData.ngay_theo_mien[mien]) || (liveData && liveData.ngay) || '',
      dang_cho_ket_qua_hom_nay: !!(liveReg && liveReg.dang_cho_ket_qua_hom_nay),
      stations: stations,
      prediction: pred,
      historyDays: combinedDays.slice(0, 7).map(function (d) {
        var firstSt = Array.isArray(d.dai) && d.dai[0] ? d.dai[0] : d;
        return {
          ngay: d.ngay || '',
          ten_dai: firstSt.ten_dai || '',
          db: firstSt.giai && Array.isArray(firstSt.giai.giai_dac_biet) ? firstSt.giai.giai_dac_biet[0] : ''
        };
      })
    };
  });

  return {
    ngay: (liveData && liveData.ngay) || '',
    ngay_theo_mien: (liveData && liveData.ngay_theo_mien) || {},
    regions: regions
  };
}

module.exports = { analyzeXoSo: analyzeXoSo };
