// Security rule tests. Needs the Firebase emulators; see "Tests" in README.md.
const firebase = require('firebase/compat/app');
require('firebase/compat/auth'); require('firebase/compat/database');
firebase.database.enableLogging(() => {});
let fails = 0, count = 0;
const apps = [];
async function user(name) {
  const app = firebase.initializeApp({ apiKey: 'x', projectId: 'demo-ludo', databaseURL: 'http://127.0.0.1:9000?ns=demo-ludo-default-rtdb' }, name);
  apps.push(app);
  app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
  if (name !== 'nobody') await app.auth().signInAnonymously();
  return { uid: app.auth().currentUser?.uid, ref: p => app.database().ref(p) };
}
const report = (ok, msg) => { count++; if (!ok) { fails++; console.log('FAIL', msg); } };
const yes = (p, msg) => p.then(() => report(true), e => report(false, `${msg} should be allowed: ${e.message}`));
const no = (p, msg) => p.then(() => report(false, `${msg} should be denied`), () => report(true));

(async () => {
  const [host, ann, bob, nobody] = await Promise.all(['host', 'ann', 'bob', 'nobody'].map(user));
  const code = Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const R = 'rooms/' + code, now = firebase.database.ServerValue.TIMESTAMP;
  const room = (u, x) => ({ host: u.uid, created: now, size: 3, status: 'lobby', round: 0, seats: { 0: { uid: u.uid, name: 'Host' } }, ...x });
  const seat = (u, name = 'Name') => ({ uid: u.uid, name });
  const ev = (n, b, p, k, v) => ({ n, b, p, k, v });
  const start = (u, r) => u.ref(R).update({ status: 'playing', round: r });
  const E = (u, r, n, e) => u.ref(`${R}/events/${r}/${n}`).set(e);

  await no(nobody.ref(R).set(room(host)), 'creating a room without signing in');
  await no(host.ref('rooms/abc').set(room(host)), 'a short room code');
  await no(ann.ref(R).set(room(host)), 'creating a room for someone else');
  await no(host.ref(R).set(room(host, { extra: 1 })), 'unknown fields');
  await no(host.ref(R).set(room(host, { created: 5 })), 'a false creation time');
  await no(host.ref(R).set(room(host, { seats: { 0: seat(host), 1: seat(ann) } })), 'seating someone else at creation');
  await yes(host.ref(R).set(room(host)), 'creating a room');
  await no(ann.ref(R).set(room(ann)), 'replacing a room');
  await no(ann.ref('rooms').get(), 'listing rooms');
  await no(ann.ref('/').get(), 'reading everything');
  await no(nobody.ref(R).get(), 'reading a room without signing in');
  await yes(ann.ref(R).get(), 'reading a room with its code');

  await no(ann.ref(R + '/seats/0').set(seat(ann)), 'taking an occupied seat');
  await no(ann.ref(R + '/seats/1').set(seat(bob)), 'seating someone else');
  await no(ann.ref(R + '/seats/1').set(seat(ann, 'x'.repeat(17))), 'a long name');
  await no(ann.ref(R + '/seats/3').set(seat(ann)), 'a seat outside the room size');
  await yes(ann.ref(R + '/seats/1').set(seat(ann)), 'taking a seat');
  await no(ann.ref(R + '/seats/2').set(seat(ann)), 'taking two seats');
  await yes(ann.ref(R).update({ 'seats/1': null, 'seats/2': seat(ann) }), 'moving seat');
  await no(bob.ref(R + '/seats/2').remove(), 'removing another player');
  await yes(host.ref(R + '/seats/2').remove(), 'host freeing a seat');
  await yes(ann.ref(R + '/seats/1').set(seat(ann)), 'sitting again');
  await no(host.ref(R + '/size').set(2), 'shrinking over a taken seat');
  await no(ann.ref(R + '/size').set(4), 'guest changing the size');
  await yes(host.ref(R + '/size').set(4), 'host changing the size');
  await yes(bob.ref(R + '/seats/2').set(seat(bob)), 'third player sitting');

  await yes(host.ref(`${R}/online/${host.uid}/c1`).set(true), 'own presence');
  await yes(ann.ref(`${R}/online/${ann.uid}/c1`).set(true), 'own presence');
  await no(ann.ref(`${R}/online/${host.uid}`).remove(), 'removing someone else\'s presence');
  await no(ann.ref(`rooms/AAAAAAAA/online/${ann.uid}/c1`).set(true), 'presence in a missing room');
  await no(ann.ref(R + '/host').set(ann.uid), 'taking over as host');

  await no(E(host, 0, 0, ev(0, 0, 0, 'roll', 6)), 'playing before the start');
  await no(start(ann, 1), 'guest starting while the host is online');
  await no(start(host, 5), 'skipping rounds');
  await yes(start(host, 1), 'host starting');
  await no(ann.ref(R + '/seats/1').remove(), 'changing seats during a game');

  await no(E(ann, 1, 0, ev(0, 0, 0, 'roll', 6)), 'claiming to be another player');
  await no(E(ann, 1, 0, ev(0, 1, 0, 'roll', 6)), 'rolling for an online player');
  await no(E(host, 1, 0, ev(0, 0, 0, 'roll', 7)), 'rolling a 7');
  await no(E(host, 1, 0, ev(0, 0, 0, 'roll', 2.5)), 'rolling 2.5');
  await no(E(host, 1, 1, ev(1, 0, 0, 'roll', 6)), 'skipping an event');
  await no(E(host, 1, 0, ev(3, 0, 0, 'roll', 6)), 'a wrong event number');
  await no(E(host, 1, 0, { ...ev(0, 0, 0, 'roll', 6), x: 1 }), 'extra event fields');
  await no(E(host, 2, 0, ev(0, 0, 0, 'roll', 6)), 'writing to another round');
  await yes(E(host, 1, 0, ev(0, 0, 0, 'roll', 6)), 'rolling');
  await no(E(host, 1, 0, ev(0, 0, 0, 'roll', 5)), 'changing a roll');
  await no(host.ref(`${R}/events/1/0`).remove(), 'deleting a roll');
  await no(host.ref(`${R}/events/1`).remove(), 'deleting the history');
  await no(E(host, 1, 1, ev(1, 0, 0, 'move', 4)), 'moving token 5');
  await yes(E(host, 1, 1, ev(1, 0, 0, 'move', 0)), 'moving');
  await yes(E(ann, 1, 2, ev(2, 1, 3, 'roll', 4)), 'rolling for an empty (computer) seat');
  await no(E(ann, 1, 3, ev(3, 1, 2, 'move', 0)), 'moving for someone else');
  await no(E(ann, 1, 3, ev(3, 1, 0, 'cpu', 0)), 'replacing an online player');
  await yes(E(ann, 1, 3, ev(3, 1, 2, 'cpu', 0)), 'replacing an offline player');
  await no(E(ann, 1, 4, ev(4, 1, 2, 'back', 0)), 'returning as someone else');
  await yes(E(bob, 1, 4, ev(4, 2, 2, 'back', 0)), 'returning');

  await no(ann.ref(R + '/status').set('lobby'), 'guest ending the game');
  await yes(host.ref(`${R}/online/${host.uid}`).remove(), 'going offline');
  await yes(ann.ref(R + '/status').set('lobby'), 'guest leading while the host is offline');
  await no(nobody.ref(R + '/status').set('playing'), 'signed-out start');
  await no(ann.ref(R).remove(), 'guest deleting the room');
  await yes(host.ref(R).remove(), 'host deleting the room');

  console.log(fails ? `${fails} of ${count} failed` : `All ${count} security rule tests passed.`);
  process.exit(fails ? 1 : 0);
})();
