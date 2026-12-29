// main.js - screens, turn flow, animation and input
const $ = id => document.getElementById(id);
const board = new Board($('board'));
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

let game = null, phase = 'idle', anim = null, numPlayers = 4, gen = 0;
let online = null; // the open online room (online.js), or null for a game on this device
const cpu = [false, true, true, true];
// Resolves after ms, or never if a new game started meanwhile (stops stale turn loops).
const SPEED = +(new URLSearchParams(location.search).get('speed')) || 1;
const wait = ms => { if (online && online.replaying) return Promise.resolve(); const g = gen; ms /= SPEED; return new Promise(r => setTimeout(() => { if (g === gen) r(); }, ms)); };
const name = p => COLORS[p][0].toUpperCase() + COLORS[p].slice(1);
const label = p => `${name(p)} (${game.players[p].cpu ? 'CPU' : online ? online.who(p) : 'You'})`;
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Whether the person at this screen plays colour p.
const mine = p => !game.players[p].cpu && (!online || online.seat === p);
const rollValue = () => 1 + Math.floor(Math.random() * 6);

function log(msg) {
  const li = document.createElement('li');
  li.textContent = msg;
  $('log').prepend(li);
  while ($('log').children.length > 8) $('log').lastChild.remove();
}

function showDice(v) {
  const d = $('dice');
  d.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const s = document.createElement('span');
    if ((PIPS[v] || []).includes(i)) s.className = 'pip' + (v === 1 ? ' one' : '');
    d.appendChild(s);
  }
}

function updatePanel() {
  const p = game.current, pl = game.players[p];
  const turn = $('turn');
  turn.textContent = mine(p) ? `${name(p)} - your turn` : `${label(p)} is playing`;
  turn.style.background = COLOR_HEX[COLORS[p]];
  turn.style.color = p === 2 ? '#222' : '#fff';
  $('dice').classList.toggle('ready', phase === 'roll' && mine(p));
  const away = !!online && !pl.cpu && online.isAway(p);
  $('takeover').classList.toggle('hidden', !(away && online.seat >= 0 && online.waiting));
  $('room-line').classList.toggle('hidden', !online);
  if (online) $('room-line').textContent = `Room ${prettyCode(online.code)}${online.seat < 0 ? ' - watching' : ''}`;
  $('hint').textContent = online && !online.connected ? 'Connection lost. Reconnecting...' :
    pl.cpu ? 'Computer is playing...' : away ? `${online.who(p)} is offline. Waiting for them to return...` :
    !mine(p) ? `Waiting for ${online.who(p)}...` :
    phase === 'roll' ? 'Click the dice or press SPACE' : phase === 'move' ? 'Click a highlighted token' : '';
  $('players').innerHTML = game.players.map((x, i) => x.active
    ? `<li><i style="background:${COLOR_HEX[COLORS[i]]}"></i>${esc(label(i))}${online && online.isAway(i) ? ' &middot; offline' : ''} &middot; home ${x.progress.filter(v => v === FINISH).length}/4${x.place ? ' &middot; #' + x.place : ''}</li>`
    : '').join('');
}

function draw(t = performance.now()) {
  if (game) {
    board.drawBoard();
    const hl = phase === 'move' ? game.movable() : [];
    board.drawTokens(game, hl, anim, 0.5 + 0.5 * Math.sin(t / 140));
  }
  requestAnimationFrame(draw);
}

// ---- turn flow ----
async function startTurn() {
  if (game.over) return endGame();
  phase = 'roll';
  updatePanel();
  if (online) return online.ready();
  if (game.players[game.current].cpu) { await wait(600); rollDice(); }
}

async function rollDice(value) {
  if (phase !== 'roll') return;
  phase = 'rolling';
  updatePanel();
  $('dice').classList.add('spin');
  for (let i = 0; i < 8; i++) { showDice(1 + Math.floor(Math.random() * 6)); await wait(70); }
  $('dice').classList.remove('spin');
  const p = game.current, r = game.roll(value);
  showDice(r.value);
  log(`${name(p)} rolled ${r.value}`);
  if (r.forfeited) { log('Three sixes - turn lost!'); await wait(800); return startTurn(); }
  if (!r.movable.length) {
    log(r.value === 6 ? 'No move possible, roll again' : 'No move possible');
    await wait(800);
    game.pass();
    return startTurn();
  }
  phase = 'move';
  updatePanel();
  if (game.players[p].cpu || r.movable.length === 1) {
    await wait(500);
    moveToken(game.players[p].cpu ? game.cpuChoice() : r.movable[0]);
  } else if (online) online.ready();
}

async function moveToken(t) {
  if (phase !== 'move' || !game.movable().includes(t)) return;
  phase = 'moving';
  updatePanel();
  const p = game.current, from = game.players[p].progress[t];
  const to = from === IN_YARD ? 0 : from + game.dice;
  anim = { p, t, pos: from };
  while (anim.pos !== to) { anim.pos = anim.pos === IN_YARD ? 0 : anim.pos + 1; await wait(110); }
  anim = null;
  const res = game.move(t);
  if (res.from === IN_YARD) log(`${name(p)} brings a token out`);
  if (res.captured !== null) log(`${name(p)} captures ${name(res.captured)}!`);
  if (res.home) log(`${name(p)} token reached home`);
  if (res.done) log(`${name(p)} finishes #${game.players[p].place}!`);
  if (res.extra) log(`${name(p)} gets another roll`);
  startTurn();
}

function endGame() {
  phase = 'over';
  updatePanel();
  const ord = ['1st', '2nd', '3rd', '4th'];
  $('standings').innerHTML = game.finishOrder.map((p, i) =>
    `<li><i style="background:${COLOR_HEX[COLORS[p]]}"></i>${ord[i]} &nbsp; ${esc(label(p))}</li>`).join('');
  $('winner').textContent = `${name(game.finishOrder[0])} wins!`;
  renderOverButtons();
  show('over');
}

// ---- screens ----
function show(id) {
  ['menu', 'help', 'over', 'online'].forEach(s => $(s).classList.toggle('hidden', s !== id));
  $('game').classList.toggle('hidden', !(id === 'game' || id === 'over'));
}

function renderMenu() {
  document.querySelectorAll('[data-players]').forEach(b =>
    b.classList.toggle('selected', +b.dataset.players === numPlayers));
  const seats = numPlayers === 2 ? [0, 2] : numPlayers === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  $('seats').innerHTML = seats.map(p =>
    `<li><i style="background:${COLOR_HEX[COLORS[p]]}"></i>${name(p)}
       <button class="${cpu[p] ? 'cpu' : 'human'}" data-seat="${p}">${cpu[p] ? 'Computer' : 'Human'}</button></li>`).join('');
}

function clearGame() { gen++; phase = 'idle'; anim = null; game = null; }

function newGame(players = numPlayers, computers = cpu) {
  gen++;
  game = new Game(players, computers);
  anim = null;
  $('log').innerHTML = '';
  showDice(0);
  log(`New game - ${label(game.current)} starts`);
  show('game');
  startTurn();
}

// ---- input ----
// Online, a roll or move is sent to the room and played when it arrives, like everyone else's.
function askRoll() {
  if (!game || phase !== 'roll' || !mine(game.current)) return;
  if (online) online.send('roll', game.current, rollValue()); else rollDice();
}
function askMove(t) {
  if (phase !== 'move' || !game.movable().includes(t)) return;
  if (online) online.send('move', game.current, t); else moveToken(t);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.players) { numPlayers = +b.dataset.players; renderMenu(); }
  if (b.dataset.seat) { cpu[b.dataset.seat] = !cpu[b.dataset.seat]; renderMenu(); }
  if (b.dataset.action === 'start') {
    if (online) online.ref.child('status').set('lobby').catch(console.error); else newGame();
  }
  if (b.dataset.action === 'help') show('help');
  if (b.dataset.action === 'menu') { if (online) leaveOnline(); else { clearGame(); show('menu'); } }
  if (b.dataset.action === 'back') show(game ? 'game' : 'menu');
});

$('dice').addEventListener('click', askRoll);

$('board').addEventListener('click', e => {
  if (!game || phase !== 'move' || !mine(game.current)) return;
  const r = $('board').getBoundingClientRect();
  const sx = $('board').width / r.width;
  const tk = board.hit(game, (e.clientX - r.left) * sx, (e.clientY - r.top) * sx, game.movable());
  if (tk) askMove(tk.t);
});

document.addEventListener('keydown', e => {
  if (!game || !mine(game.current)) return;
  // Leave keys alone behind Help, and on a visible focused button (offsetParent is null when hidden).
  if ($('game').classList.contains('hidden') || e.target.closest('button')?.offsetParent) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); askRoll(); }
  if (e.key >= '1' && e.key <= '4') askMove(+e.key - 1);
});

// Optional ?demo in the URL: four computer players.
if (location.search.includes('demo')) { cpu.fill(true); numPlayers = 4; newGame(); }
renderMenu();
showDice(0);
requestAnimationFrame(draw);
