'use strict';
/* THUẬT TOÁN SẢNH GAME NGOÀI v19.0 (SUNWIN, LC79, MAX789, BETVIP, HITCLUB)
 * - Dùng chung lõi v19.0: Bám cầu bệt + Cầu Khuôn 140 phiên (4-5 tay, >=80%) + Sunwin bẻ tay 4 theo lịch sử 150 phiên.
 */
var U = require('./thuat-toan-tien-ich');
var AutoAlg = require('./thuat-toan-auto-cuoc');
var VERSION = '19.0';

var GAME_PROFILES = {
  'lc79:md5':    { tag: 'LC79 MD5' },
  'lc79:tx':     { tag: 'LC79 HŨ' },
  'sunwin:tx':   { tag: 'SUNWIN' },
  'max789:md5':  { tag: 'MAX789 MD5' },
  'max789:tx':   { tag: 'MAX789 TX' },
  'hitclub:md5': { tag: 'HITCLUB MD5' },
  'hitclub:tx':  { tag: 'HITCLUB TX' },
  'betvip:md5':  { tag: 'BETVIP MD5' },
  'betvip:tx':   { tag: 'BETVIP TX' }
};

function mkRes(pick, pct, cau, agree, n, why, missStreak) {
  var p = Math.round(pct * 10) / 10;
  return {
    version: VERSION, pick: pick, side: pick === 'T' ? 'TÀI' : 'XỈU',
    inverted: false, prob: Math.round(p * 10) / 1000, conf: Math.round((p - 50) * 2),
    pct: p, level: p >= 67 ? 'STRONG' : 'PLAY', skip: false,
    guard: missStreak >= 2 ? 'WATCH' : 'SAFE', need: 50, missStreak: missStreak || 0, cool: 0,
    cau: cau, agree: agree, n: n, why: why
  };
}

function analyzeLobby(sessions, opts) {
  opts = opts || {};
  var ctx = U.buildContext(sessions || []);
  var S = ctx.S, sums = ctx.sums, n = ctx.n;
  var missStreak = Number(opts.missStreak || 0);
  var game = String(opts.game || 'lc79');
  if (n === 0) return mkRes('T', 55, 'KHỞI ĐỘNG', 60, 0, 'empty', 0);

  var meta = AutoAlg.metaSelect(S, sums, n, missStreak, game);
  return mkRes(meta.pick, meta.pct, meta.cau, meta.agree, n, meta.why, missStreak);
}

module.exports = { VERSION: VERSION, GAME_PROFILES: GAME_PROFILES, analyze: analyzeLobby };
