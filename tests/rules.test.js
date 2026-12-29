// Run with: node tests/rules.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({ Math, module: undefined });
for (const f of ['constants.js', 'Game.js', 'Board.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../ludo', f), 'utf8'), ctx);
vm.runInContext('this.Game = Game; this.Board = Board; this.C = { IN_YARD, FINISH, TRACK, START_INDEX };', ctx);
const { Game, Board, C } = ctx;
let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; console.log('FAIL', msg); } };

check(C.TRACK.length === 52 && new Set(C.TRACK.map(String)).size === 52, 'track has 52 unique squares');
let g = new Game(4, []);
check(g.roll(3).movable.length === 0, 'need a six to leave the yard');
g.pass(); check(g.current === 1, 'turn passes');
g.roll(6); check(g.move(0).extra && g.current === 1, 'six gives extra roll');
g = new Game(2, []); g.players[0].progress[0] = 53;
check(!g.canMove(0, 0, 4) && g.canMove(0, 0, 3), 'exact roll to finish');
g = new Game(4, []); g.players[1].progress[0] = (5 - 13 + 52) % 52; g.players[0].progress[0] = 3; g.roll(2);
check(g.move(0).captured === 1 && g.players[1].progress[0] === C.IN_YARD, 'capture');
g = new Game(4, []); g.players[1].progress[0] = (8 - 13 + 52) % 52; g.players[0].progress[0] = 4; g.roll(4);
check(g.move(0).captured === null, 'star square is safe');
g = new Game(4, []); g.players[0].progress = [8, 8, 8, 8]; g.players[1].progress[0] = 47;
const spots = new Board({ width: 750, getContext: () => null }).layout(g, null).map(a => a.x + ',' + a.y);
check(new Set(spots).size === 16, 'tokens sharing a square are drawn apart');
for (let i = 0; i < 300; i++) {
  const n = 2 + (i % 3); g = new Game(n, [1, 1, 1, 1]); let turns = 0;
  while (!g.over && turns++ < 20000) { const r = g.roll(); if (r.forfeited) continue; if (!r.movable.length) { g.pass(); continue; } g.move(g.cpuChoice()); }
  check(g.over && g.finishOrder.length === n, 'game ' + i + ' finished');
}
console.log(fails ? fails + ' failures' : 'All rule tests passed.');
process.exit(fails ? 1 : 0);
