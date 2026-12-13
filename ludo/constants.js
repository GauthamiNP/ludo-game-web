// constants.js - board geometry and game constants
const COLORS = ['red', 'green', 'yellow', 'blue'];
const COLOR_HEX = { red: '#dd2e2e', green: '#22a84a', yellow: '#f9cc1a', blue: '#296be0' };
const TRACK_LEN = 52, LAST_TRACK = 50, HOME_FIRST = 51, FINISH = 56, IN_YARD = -1;
const START_INDEX = [0, 13, 26, 39];

// Shared track: 52 cells [col,row] on a 15x15 grid, clockwise from Red's start.
const TRACK = (() => {
  const t = [];
  for (let c = 1; c <= 5; c++) t.push([c, 6]);
  for (let r = 5; r >= 0; r--) t.push([6, r]);
  t.push([7, 0]);
  for (let r = 0; r <= 5; r++) t.push([8, r]);
  for (let c = 9; c <= 14; c++) t.push([c, 6]);
  t.push([14, 7]);
  for (let c = 14; c >= 9; c--) t.push([c, 8]);
  for (let r = 9; r <= 14; r++) t.push([8, r]);
  t.push([7, 14]);
  for (let r = 14; r >= 9; r--) t.push([6, r]);
  for (let c = 5; c >= 0; c--) t.push([c, 8]);
  t.push([0, 7], [0, 6]);
  return t;
})();

function homeCell(p, i) {
  return [[1 + i, 7], [7, 1 + i], [13 - i, 7], [7, 13 - i]][p];
}
const YARD_ORIGIN = [[0, 0], [9, 0], [9, 9], [0, 9]];
function yardSlot(p, t) {
  const [ox, oy] = YARD_ORIGIN[p];
  return [ox + 2 + (t % 2) * 2, oy + 2 + Math.floor(t / 2) * 2];
}
function finishSpot(p, t) {
  const off = (t - 1.5) * 0.28;
  return [[6.5, 7.5 + off], [7.5 + off, 6.5], [8.5, 7.5 + off], [7.5 + off, 8.5]][p];
}
function trackIndex(p, progress) {
  if (progress < 0 || progress > LAST_TRACK) return -1;
  return (START_INDEX[p] + progress) % TRACK_LEN;
}
function isSafe(idx) { return idx >= 0 && (idx % 13 === 0 || idx % 13 === 8); }

// Centre of a token in grid units.
function tokenPos(p, t, progress) {
  if (progress === IN_YARD) return yardSlot(p, t);
  if (progress >= FINISH) return finishSpot(p, t);
  const [c, r] = progress <= LAST_TRACK ? TRACK[trackIndex(p, progress)] : homeCell(p, progress - HOME_FIRST);
  return [c + 0.5, r + 0.5];
}
