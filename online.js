// online.js - private online rooms on Firebase Realtime Database.
//
// Every roll and token choice is one numbered event in rooms/<code>/events/<round>. All players run
// the same rules (Game.js) over the same events, so they see the same game, and anyone who
// reconnects catches up by replaying them. database.rules.json decides who may write what.
const SEATS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_FIELDS = ['host', 'size', 'status', 'round', 'seats', 'online'];

// Whether the rules allow an event now. Every player skips the ones that are not allowed.
function eventAllowed(g, ph, ev) {
  const pl = g.players[ev.p], own = ev.b === ev.p, turn = ev.p === g.current;
  if (!pl || !pl.active) return false;
  if (ev.k === 'roll') return ph === 'roll' && turn && (pl.cpu || own);
  if (ev.k === 'move') return ph === 'move' && turn && own && !pl.cpu && g.movable().includes(ev.v);
  if (ev.k === 'cpu') return !own && !pl.cpu;   // the computer takes over an absent player
  return ev.k === 'back' && own && pl.cpu;      // and hands back when they return
}

const store = {
  get(k) { try { return localStorage.getItem('ludo.' + k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem('ludo.' + k, v); } catch { /* private browsing */ } },
};
const prettyCode = c => c.slice(0, 4) + '-' + c.slice(4);
// Accepts a room code in any style, or a whole invitation link.
function parseCode(text) {
  const link = /[?&]room=([^&#\s]+)/.exec(text);
  const c = (link ? link[1] : text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 && [...c].every(x => CODE_CHARS.includes(x)) ? c : '';
}

let fb = null; // promise of { db, uid }
function connectFirebase() {
  const load = src => new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { s.remove(); fail(new Error('Could not load ' + src)); };
    document.head.appendChild(s);
  });
  fb = fb || (async () => {
    const cfg = window.FIREBASE_CONFIG;
    for (const part of ['app', 'auth', 'database']) await load(`vendor/firebase/firebase-${part}-compat.js`);
    if (!firebase.apps.length) {
      firebase.initializeApp(cfg);
      if (cfg.authEmulator) firebase.auth().useEmulator(cfg.authEmulator, { disableWarnings: true });
    }
    // The anonymous account is kept by the browser, so a reload returns to the same seat.
    const user = await new Promise((ok, fail) => {
      const stop = firebase.auth().onAuthStateChanged(u => { stop(); ok(u); }, fail);
    }) || (await firebase.auth().signInAnonymously()).user;
    return { db: firebase.database(), uid: user.uid };
  })();
  fb.catch(() => { fb = null; });
  return fb;
}

class OnlineRoom {
  constructor(code, { db, uid }) {
    this.code = code;
    this.uid = uid;
    this.db = db;
    this.ref = db.ref('rooms/' + code);
    this.room = {};
    this.connected = false;
    this.closed = false;
    this.playing = 0;       // round now on the board
    this.lobbyRound = -1;   // last round seen in the lobby
    this.eventsRef = null;
    this.resetEvents();
    this.loaded = new Promise((ok, fail) => { this.onLoaded = ok; this.onFailed = fail; });
    for (const f of ROOM_FIELDS) {
      this.ref.child(f).on('value', s => { this.room[f] = s.val(); this.refresh(); }, e => this.onFailed(e));
    }
    this.infoRef = db.ref('.info/connected');
    this.infoRef.on('value', s => this.setConnected(s.val() === true));
  }

  resetEvents() {
    this.queue = [];
    this.next = 0;          // number of the next event to write
    this.waiting = false;   // the game is waiting for an event
    this.sending = false;
    this.replaying = false;
    clearTimeout(this.timer);
  }

  // ---- who is who ----
  holder(p) { return (this.room.seats || {})[p] || null; }
  get seat() { return [0, 1, 2, 3].find(p => this.holder(p)?.uid === this.uid) ?? -1; }
  get size() { return this.room.size || 4; }
  isOnline(uid) { return !!(this.room.online || {})[uid]; }
  isAway(p) { const h = this.holder(p); return !!h && h.uid !== this.uid && !this.isOnline(h.uid); }
  // The host starts games; if the host is away any seated player can.
  get leads() {
    return this.room.host === this.uid || (this.seat >= 0 && !this.isOnline(this.room.host));
  }
  who(p) { return p === this.seat ? 'You' : this.holder(p)?.name || 'CPU'; }

  // ---- connection ----
  setConnected(on) {
    this.connected = on;
    if (on) this.loaded.then(() => this.announce(), () => {});
    if (this.playing && game) updatePanel();
    if (on && this.waiting) this.idle();
  }

  // Shows this player as online until the connection drops, which the server notices by itself.
  announce() {
    if (this.closed || !this.connected) return;
    if (this.presence) this.presence.onDisconnect().cancel().catch(() => {});
    this.presence = this.ref.child('online/' + this.uid).push();
    this.presence.onDisconnect().remove().catch(() => {});
    this.presence.set(true).catch(() => {});
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    ROOM_FIELDS.forEach(f => this.ref.child(f).off());
    this.infoRef.off();
    if (this.eventsRef) this.eventsRef.off();
    if (this.presence) {
      this.presence.onDisconnect().cancel().catch(() => {});
      this.presence.remove().catch(() => {});
    }
  }

  // ---- room changes ----
  refresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      if (this.closed || !ROOM_FIELDS.every(f => f in this.room)) return;
      this.onLoaded();
      if (online !== this) return;
      if (!this.room.host) return leaveOnline('That room has been closed.');
      if (this.room.status !== 'playing') {
        if (this.playing) this.stopRound();
        this.lobbyRound = this.room.round;
        renderLobby();
        show('online');
      } else if (this.room.round === this.lobbyRound) {
        // The new status arrived before the new round number, which follows at once.
      } else if (this.room.round !== this.playing) this.startRound();
      else { updatePanel(); renderOverButtons(); }
    }, 0);
  }

  stopRound() {
    this.playing = 0;
    if (this.eventsRef) this.eventsRef.off();
    this.eventsRef = null;
    this.resetEvents();
    clearGame();
  }

  startRound() {
    this.stopRound();
    this.playing = this.room.round;
    newGame(this.size, [0, 1, 2, 3].map(p => !this.holder(p)));
    this.eventsRef = this.ref.child('events/' + this.playing);
    this.eventsRef.on('child_added', s => {
      this.queue.push(s.val());
      this.next = +s.key + 1;
      clearTimeout(this.pumpTimer);
      this.pumpTimer = setTimeout(() => { if (this.waiting) this.ready(); }, 0);
    });
  }

  claim(p) {
    const old = this.seat, up = { ['seats/' + p]: { uid: this.uid, name: playerName() } };
    if (old >= 0 && old !== p) up['seats/' + old] = null;
    return this.ref.update(up);
  }

  // ---- events ----
  // main.js calls this whenever the game needs a roll or a token choice.
  ready() {
    clearTimeout(this.timer);
    this.waiting = true;
    this.replaying = this.queue.length > 3; // catch up without animation
    while (this.queue.length) {
      const ev = this.queue.shift();
      if (!eventAllowed(game, phase, ev)) continue;
      if (ev.k === 'roll') { this.waiting = false; return void rollDice(ev.v); }
      if (ev.k === 'move') { this.waiting = false; return void moveToken(ev.v); }
      game.players[ev.p].cpu = ev.k === 'cpu';
      log(ev.k === 'cpu' ? `Computer takes over for ${name(ev.p)}` : `${name(ev.p)} is back`);
      if (ev.k === 'cpu' && phase === 'move' && ev.p === game.current) {
        this.waiting = false;
        return void moveToken(game.cpuChoice());
      }
    }
    this.replaying = false;
    this.idle();
  }

  // Nothing left to play: take back my seat, or roll for the computer.
  idle() {
    clearTimeout(this.timer);
    updatePanel();
    const me = this.seat;
    if (me < 0 || !this.connected || game.over) return;
    if (game.players[me].cpu) return this.send('back', me, 0);
    if (!game.players[game.current].cpu) return;
    // One player rolls for the computer; the others step in if that player is slow.
    const present = [0, 1, 2, 3].filter(p => p === me || (this.holder(p) && !this.isAway(p)));
    this.timer = setTimeout(() => this.send('roll', game.current, rollValue()),
      (600 + present.indexOf(me) * 4000) / SPEED);
  }

  // Each event number can be written once, so when two players send at the same time one wins.
  send(k, p, v) {
    if (this.sending || !this.waiting || this.queue.length || !this.connected || this.seat < 0) return;
    this.sending = true;
    const n = this.next, round = this.playing, ev = { n, b: this.seat, p, k, v };
    const done = ok => {
      if (this.closed || round !== this.playing) return;
      this.sending = false;
      if (this.waiting) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.waiting) this.idle(); }, ok ? 0 : 1500); }
    };
    this.ref.child(`events/${round}/${n}`)
      .transaction(cur => (cur === null ? ev : undefined), null, false)
      .then(r => done(r.committed), () => done(false));
  }
}

// ---- lobby screens ----
const playerName = () => $('online-name').value.trim().slice(0, 16) || 'Player';
const inviteLink = code => location.origin + location.pathname + '?room=' + code;

function setRoomInAddress(code) {
  const q = new URLSearchParams(location.search);
  if (code) q.set('room', code); else q.delete('room');
  try { history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); } catch { /* file:// */ }
}

function onlineMessage(text) { $('online-message').textContent = text; }

function explain(e) {
  console.error(e);
  const code = String(e && e.code || '');
  if (/admin-restricted|operation-not-allowed|configuration-not-found/.test(code)) return 'Anonymous sign-in is not turned on in Firebase yet.';
  if (/permission/i.test(code + (e && e.message))) return 'Firebase refused that. Someone may have been faster, or the database rules are not published yet.';
  return 'Could not reach the online service. Check your connection and try again.';
}

function showEntry(text = '') {
  $('entry').classList.remove('hidden');
  $('lobby').classList.add('hidden');
  onlineMessage(text);
  show('online');
}

// Runs one lobby action at a time, with its buttons disabled and any error shown.
async function busy(text, action) {
  const buttons = [...document.querySelectorAll('#online button')];
  onlineMessage(text);
  buttons.forEach(b => { b.disabled = true; });
  try { await action(); if ($('online-message').textContent === text) onlineMessage(''); }
  catch (e) { onlineMessage(e.friendly || explain(e)); }
  buttons.forEach(b => { b.disabled = false; });
  if (online) renderLobby();
}

const problem = text => Object.assign(new Error(text), { friendly: text });
const timeout = ms => new Promise((_, fail) => setTimeout(() => fail(problem('This is taking too long. Check your connection and try again.')), ms));

async function openRoom(code, onlyIfSeated) {
  const room = new OnlineRoom(code, await Promise.race([connectFirebase(), timeout(20000)]));
  try {
    await Promise.race([room.loaded, timeout(20000)]);
    if (!room.room.host) throw problem('No room has that code. Check it, or ask for a new link.');
  } catch (e) { room.close(); throw e; }
  if (room.seat < 0 && onlyIfSeated) { room.close(); return; }
  if (room.seat < 0 && room.room.status === 'lobby') {
    const free = SEATS[room.size].filter(p => !room.holder(p));
    // With no seat left, or if someone takes it first, the visitor watches.
    for (const p of free) { try { await room.claim(p); break; } catch (e) { if (p === free[free.length - 1]) console.warn(e); } }
  }
  online = room;
  store.set('room', code);
  setRoomInAddress(code);
  room.refresh();
}

async function createRoom() {
  const { db, uid } = await Promise.race([connectFirebase(), timeout(20000)]);
  const code = [...crypto.getRandomValues(new Uint8Array(8))].map(x => CODE_CHARS[x % 32]).join('');
  await Promise.race([timeout(20000), db.ref('rooms/' + code).set({
    host: uid, created: firebase.database.ServerValue.TIMESTAMP, size: numPlayers, status: 'lobby', round: 0,
    seats: { 0: { uid, name: playerName() } },
  })]);
  // Remove this browser's rooms from earlier days, so the free storage does not fill up.
  const day = 864e5, mine = (JSON.parse(store.get('hosted') || '[]'));
  mine.filter(r => Date.now() - r.at > day).forEach(r => db.ref('rooms/' + r.code).remove().catch(() => {}));
  store.set('hosted', JSON.stringify([...mine.filter(r => Date.now() - r.at <= day), { code, at: Date.now() }]));
  await openRoom(code);
}

function leaveOnline(text = '') {
  const room = online;
  if (!room) return showEntry(text);
  if (room.room.status === 'lobby' && room.seat >= 0) room.ref.child('seats/' + room.seat).remove().catch(() => {});
  online = null;
  room.close();
  clearGame();
  setRoomInAddress('');
  $('online-code').value = room.room.status === 'playing' ? prettyCode(room.code) : '';
  if (text) showEntry(text); else show('menu');
}

function renderLobby() {
  const r = online, host = r.room.host === r.uid;
  $('entry').classList.add('hidden');
  $('lobby').classList.remove('hidden');
  $('room-code').textContent = prettyCode(r.code);
  $('invite').value = inviteLink(r.code);
  $('share').classList.toggle('hidden', !navigator.share);
  $('room-size').classList.toggle('hidden', !host);
  document.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('selected', +b.dataset.size === r.size));
  $('room-seats').innerHTML = SEATS[r.size].map(p => {
    const h = r.holder(p), mine = p === r.seat;
    const text = !h ? 'Open' : mine ? `${esc(h.name)} (You)` : esc(h.name) + (r.isAway(p) ? ' &middot; offline' : '');
    const button = !h ? `<button class="human" data-sit="${p}">Sit here</button>`
      : host && !mine ? `<button class="cpu" data-free="${p}">Remove</button>` : '';
    return `<li><span><i style="background:${COLOR_HEX[COLORS[p]]}"></i>${name(p)}: ${text}</span>${button}</li>`;
  }).join('');
  $('lobby-start').classList.toggle('hidden', !r.leads);
  $('lobby-hint').textContent = r.leads ? 'Open seats are played by the computer.'
    : r.seat < 0 ? 'You are watching. Sit on an open seat to play.' : 'Waiting for the host to start the game...';
}

// Only the player leading the room can call everyone back to it after a game.
function renderOverButtons() {
  const wait = online && !online.leads;
  $('again').classList.toggle('hidden', !!wait);
  $('again-hint').classList.toggle('hidden', !wait);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const a = b.dataset.online, r = online;
  if (a === 'open') showEntry();
  if (a === 'close') { setRoomInAddress(''); show('menu'); }
  if (a === 'create') busy('Creating a private room...', createRoom);
  if (a === 'join') {
    const code = parseCode($('online-code').value);
    if (!code) return onlineMessage('A room code has 8 letters and numbers, like ABCD-2345.');
    busy('Joining...', () => openRoom(code));
  }
  if (a === 'copy') {
    $('invite').select();
    Promise.resolve().then(() => navigator.clipboard.writeText($('invite').value))
      .then(() => onlineMessage('Invitation link copied.'), () => onlineMessage('Copy the selected link and send it to your friends.'));
  }
  if (a === 'share') navigator.share({ title: 'Ludo', text: 'Join my Ludo game', url: $('invite').value }).catch(() => {});
  if (!r) return;
  if (a === 'leave') leaveOnline();
  if (a === 'start') busy('', () => r.ref.update({ status: 'playing', round: r.room.round + 1 }));
  if (a === 'takeover' && r.waiting) r.send('cpu', game.current, 0);
  if (b.dataset.sit) busy('', () => r.claim(+b.dataset.sit));
  if (b.dataset.free) busy('', () => r.ref.child('seats/' + b.dataset.free).remove());
  if (b.dataset.size) {
    const size = +b.dataset.size, up = { size };
    [0, 1, 2, 3].filter(p => !SEATS[size].includes(p) && r.holder(p)).forEach(p => { up['seats/' + p] = null; });
    busy('', () => r.ref.update(up));
  }
});

$('online-name').value = store.get('name');
$('online-name').addEventListener('input', () => store.set('name', $('online-name').value.trim().slice(0, 16)));
$('online-code').addEventListener('keydown', e => { if (e.key === 'Enter') document.querySelector('[data-online="join"]').click(); });

// The button appears once firebase-config.js is filled in.
if (window.FIREBASE_CONFIG) {
  document.querySelector('[data-online="open"]').classList.remove('hidden');
  const invited = parseCode(location.search);
  const last = parseCode(store.get('room'));
  if (invited) {
    $('online-code').value = prettyCode(invited);
    showEntry();
    // Someone who already has a seat goes straight back to it; others enter a name first.
    busy('Connecting...', () => openRoom(invited, true));
  } else if (last) $('online-code').value = prettyCode(last);
} else if (/[?&]room=/.test(location.search)) {
  showEntry('Online play is not set up on this site yet.');
}
