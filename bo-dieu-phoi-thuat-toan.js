/* TUNG METSI — Bộ điều phối thuật toán dự đoán
 * Toàn bộ các tệp thuật toán đã được đặt ngay tại thư mục gốc bằng tiếng Việt:
 *  - thuat-toan-tien-ich.js   : Tiện ích dùng chung (chuẩn hóa phiên, học cầu liên tục, EWMA & Z-score)
 *  - thuat-toan-sanh-ngoai.js : Thuật toán cho các sảnh game ngoài (v13.0)
 *  - thuat-toan-auto-cuoc.js  : Thuật toán riêng cho Auto Cược LC79 MD5 & Hũ (v14.0)
 *  - thuat-toan-baccarat.js   : Thuật toán riêng cho Baccarat Live
 *  - thuat-toan-xo-so.js      : Thuật toán riêng cho Xổ Số 3 Miền
 */
'use strict';

var utils = require('./thuat-toan-tien-ich');
var lobby = require('./thuat-toan-sanh-ngoai');
var autobet = require('./thuat-toan-auto-cuoc');
var baccarat = require('./thuat-toan-baccarat');
var xoso = require('./thuat-toan-xo-so');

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
  analyzeBaccarat: baccarat.analyzeBaccarat,
  analyzeXoSo: xoso.analyzeXoSo,
  grade: grade,
  backtest: backtest,
  sideOfSum: utils.sideOfSum,
  isBao: utils.isBao,
  profiles: lobby.GAME_PROFILES,
  detectors: [
    'triple_guard',
    'adaptive_chop',
    'continuous_pattern_learn',
    'empirical_streak_break',
    'markov_order2',
    'multi_window_ewma',
    'dice_sum_zscore',
    'loss_streak_cooldown'
  ]
};
