/* SPIDERMAN AI — Bộ điều phối thuật toán dự đoán
 * Toàn bộ các tệp thuật toán tại thư mục gốc:
 *  - thuat-toan-tien-ich.js   : Tiện ích dùng chung (chuẩn hóa phiên, học cầu liên tục)
 *  - thuat-toan-sanh-ngoai.js : Thuật toán cho các sảnh game ngoài (v19.0)
 *  - thuat-toan-auto-cuoc.js  : Thuật toán cho Auto Cược LC79 MD5 & Hũ (v19.0)
 */
'use strict';

var utils = require('./thuat-toan-tien-ich');
var lobby = require('./thuat-toan-sanh-ngoai');
var autobet = require('./thuat-toan-auto-cuoc');

var MIN_HIST = 15;

function grade(list) {
  var win = 0, lose = 0, streak = 0, worst = 0;
  for (var i = 0; i < list.length; i++) {
    if (list[i].hit === true) { win++; streak = 0; }
    else if (list[i].hit === false) { lose++; streak++; if (streak > worst) worst = streak; }
  }
  var dec = win + lose;
  return {
    win: win, lose: lose, total: dec,
    rate: dec ? Math.round(win * 1000 / dec) / 10 : 0,
    streak: streak, worst: worst
  };
}

function backtest(sessions, opts) {
  opts = opts || {};
  var res = { total: 0, win: 0, lose: 0, skipped: 0, rate: 0, worst: 0, streak: 0 };
  if (!sessions || sessions.length < MIN_HIST + 1) return res;
  var missStreak = 0, currentStreak = 0;
  var fn = opts.lobbyOnly ? lobby.analyze : autobet.analyzeAutoBet;
  for (var i = MIN_HIST; i < sessions.length; i++) {
    var a = fn(sessions.slice(0, i), { game: opts.game, mode: opts.mode, missStreak: missStreak });
    if (a.skip) { res.skipped++; continue; }
    var actual = sessions[i].side || utils.sideOfSum(sessions[i].sum);
    var ok = a.pick === actual;
    res.total++;
    if (ok) { res.win++; missStreak = 0; currentStreak = 0; }
    else { res.lose++; missStreak++; currentStreak++; if (currentStreak > res.worst) res.worst = currentStreak; }
  }
  res.rate = res.total ? Math.round(res.win * 1000 / res.total) / 10 : 0;
  res.streak = currentStreak;
  return res;
}

module.exports = {
  VERSION: lobby.VERSION,
  analyze: lobby.analyze,
  analyzeAutoBet: autobet.analyzeAutoBet,
  grade: grade,
  backtest: backtest,
  sideOfSum: utils.sideOfSum,
  isBao: utils.isBao,
  profiles: lobby.GAME_PROFILES
};
