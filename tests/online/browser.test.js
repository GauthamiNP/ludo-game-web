// Plays online games in separate browser sessions. Needs the Firebase emulators; see "Tests" in README.md.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const CONFIG = `window.FIREBASE_CONFIG = { apiKey: 'x', projectId: 'demo-ludo',
  databaseURL: 'http://127.0.0.1:9000?ns=demo-ludo-default-rtdb', authEmulator: 'http://127.0.0.1:9099' };`;
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(d); });
});
let fails = 0, count = 0;
const check = (ok, msg) => { count++; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', msg); };
const errors = [];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  // Each session is a separate browser profile, so a separate player.
  async function session(who, { configured = true, ...opts } = {}) {
    const ctx = await browser.newContext(opts);
    // Never the real project: the emulator settings, or none.
    await ctx.route('**/firebase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: configured ? CONFIG : 'window.FIREBASE_CONFIG = null;' }));
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => errors.push(`${who}: ${e.stack}`));
    return page;
  }
  const state = p => p.evaluate(() => game && JSON.stringify([game.players, game.current, game.finishOrder, game.over, online.next, phase]));
  const settled = p => p.evaluate(() => !!game && (game.over || (online.waiting && !online.sending && !online.queue.length)));
  async function same(pages, msg) {
    let s;
    for (let i = 0; i < 100; i++) {
      s = await Promise.all(pages.map(state));
      if (s[0] && s.every(x => x === s[0]) && (await Promise.all(pages.map(settled))).every(Boolean)) return check(true, msg);
      await pages[0].waitForTimeout(100);
    }
    check(false, msg + '\n' + s.join('\n'));
  }
  // Plays by clicking the real dice and pressing the real keys until test() is true in the first page.
  async function play(pages, test, ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      for (const p of pages) {
        await p.evaluate(() => {
          if (!game || game.over || !mine(game.current) || !online.waiting || online.sending) return;
          if (phase === 'roll') document.getElementById('dice').click();
          else if (phase === 'move') document.body.dispatchEvent(new KeyboardEvent('keydown', { key: String(game.cpuChoice() + 1), bubbles: true }));
        }).catch(() => {});
      }
      if (await pages[0].evaluate(test)) return true;
      await pages[0].waitForTimeout(15);
    }
    return false;
  }
  const openWith = async (page, url, name) => {
    await page.goto(url);
    await page.fill('#online-name', name);
  };

  // ---- the game without online play ----
  const plain = await session('plain', { configured: false });
  await plain.goto(base);
  check(await plain.isHidden('[data-online="open"]'), 'online button is hidden until Firebase is configured');
  await plain.click('[data-seat="1"]');
  await plain.click('[data-action="start"]');
  await plain.click('#dice', { force: true });
  await plain.waitForFunction(() => /Red rolled/.test(document.getElementById('log').textContent));
  check(true, 'local game starts and rolls');
  await plain.goto(base + '?demo&speed=1000');
  await plain.waitForFunction(() => game && game.over, null, { timeout: 60000 });
  check(await plain.isVisible('#winner'), 'four computer players finish a local game');
  await plain.context().close();

  // ---- lobby ----
  const q = '?speed=200';
  const host = await session('host');
  await host.goto(base + q);
  await host.click('[data-players="3"]');
  await host.click('[data-online="open"]');
  await host.fill('#online-name', 'Asha');
  await host.click('[data-online="create"]');
  await host.waitForSelector('#lobby-start:visible');
  const link = await host.inputValue('#invite') + '&speed=200';
  const code = await host.textContent('#room-code');
  check(/\?room=[A-Z2-9]{8}&/.test(link) && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), 'host gets a room code and an invitation link');

  const ann = await session('ann', { viewport: { width: 390, height: 780 }, hasTouch: true });
  await openWith(ann, link, '<b>Ben</b>');
  await ann.click('[data-online="join"]');
  await ann.waitForSelector('#lobby:visible');
  await host.waitForFunction(() => /Green: <b>Ben<\/b>/.test(document.getElementById('room-seats').textContent));
  check(await host.locator('#room-seats b').count() === 0, 'friend joins by link; names are shown as plain text');
  check(await ann.isHidden('#lobby-start') && await ann.isHidden('#room-size'), 'only the host can start or resize');

  const cat = await session('cat');
  await cat.goto(base + q);
  await cat.click('[data-online="open"]');
  await cat.fill('#online-code', 'ZZZZ-ZZZZ');
  await cat.click('[data-online="join"]');
  await cat.waitForFunction(() => /No room has that code/.test(document.getElementById('online-message').textContent));
  check(true, 'wrong room code is explained');
  await cat.fill('#online-name', 'Chitra');
  await cat.fill('#online-code', code.toLowerCase());
  await cat.click('[data-online="join"]');
  await cat.waitForSelector('#lobby:visible');
  await host.waitForFunction(() => /Yellow: Chitra/.test(document.getElementById('room-seats').textContent));
  check(true, 'friend joins by room code');
  const dan = await session('dan');
  await openWith(dan, link, 'Dan');
  await dan.click('[data-online="join"]');
  await dan.waitForFunction(() => /You are watching/.test(document.getElementById('lobby-hint').textContent));
  check(true, 'extra visitor only watches');
  await host.click('[data-size="4"]');
  await dan.click('[data-sit="3"]');
  await host.waitForFunction(() => /Blue: Dan/.test(document.getElementById('room-seats').textContent));
  await dan.click('[data-online="leave"]');
  await host.waitForFunction(() => /Blue: Open/.test(document.getElementById('room-seats').textContent));
  check(true, 'host resizes the room; leaving the lobby frees the seat');

  // ---- play ----
  await host.click('#lobby-start');
  const three = [host, ann, cat];
  await Promise.all(three.map(p => p.waitForSelector('#game:visible')));
  await same(three, 'all three sessions start from the same position');
  check(/your turn/.test(await host.textContent('#turn')) && /Red \(Asha\) is playing/.test(await ann.textContent('#turn')), 'each player sees whose turn it is');
  const before = await ann.evaluate(() => online.next);
  await ann.click('#dice', { force: true });
  await ann.waitForTimeout(300);
  check(await ann.evaluate(() => online.next) === before, 'clicking the dice out of turn does nothing');
  // A tampered page can write an out-of-turn event, but every player ignores it.
  await ann.evaluate(() => online.ref.child(`events/${online.playing}/${online.next}`).set({ n: online.next, b: 1, p: 1, k: 'roll', v: 6 }));
  await host.waitForFunction(n => online.next === n + 1, before);
  await same(three, 'forged out-of-turn roll leaves all games in step');
  check(await host.evaluate(() => game.current === 0 && game.dice === 0), 'forged roll is ignored');
  check(await play(three, () => online.next >= 60), 'three people and a computer play together');
  await same(three, 'positions match after 60 events');

  // ---- reconnection ----
  await ann.reload();
  await ann.waitForSelector('#game:visible');
  check(await ann.evaluate(() => online.seat) === 1, 'reload returns to the same seat without joining again');
  await same(three, 'reloaded page catches up');
  await ann.evaluate(() => firebase.database().goOffline());
  await ann.waitForFunction(() => /Reconnecting/.test(document.getElementById('hint').textContent));
  await host.waitForFunction(() => online.isAway(1));
  check(await play([host, cat], () => game.current === 1 && online.waiting), 'the others play on until the missing player\'s turn');
  await host.waitForSelector('#takeover:visible');
  check(true, 'missing player is shown as offline');
  await ann.evaluate(() => firebase.database().goOnline());
  await host.waitForSelector('#takeover', { state: 'hidden' });
  await same(three, 'reconnected player catches up');
  check(await ann.evaluate(() => online.seat === 1 && !game.players[1].cpu), 'and still has the seat');

  // ---- a player leaves for good, then returns ----
  await cat.goto('about:blank');
  await host.waitForFunction(() => online.isAway(2));
  await play([host, ann], () => game.current === 2 && online.waiting);
  await host.click('#takeover');
  const at = await host.evaluate(() => online.next);
  await host.waitForFunction(() => game.players[2].cpu);
  check(await play([host, ann], `online.next > ${at + 15}`), 'the computer plays for a player who left');
  await cat.goto(link);
  await cat.waitForSelector('#game:visible');
  await host.waitForFunction(() => !game.players[2].cpu);
  await same(three, 'returning player takes the seat back');
  // The host drops out: the computer's turns still go on.
  await host.goto('about:blank');
  await ann.waitForFunction(() => online.isAway(0));
  await play([ann, cat], () => game.current === 0 && online.waiting);
  await ann.click('#takeover');
  const at2 = await ann.evaluate(() => online.next);
  check(await play([ann, cat], `online.next > ${at2 + 15}`), 'the game goes on without the host');
  await host.goto(link);
  await host.waitForSelector('#game:visible');
  await same(three, 'returning host catches up');

  // ---- finish and play again ----
  check(await play(three, () => game.over, 240000), 'the online game finishes');
  await Promise.all(three.map(p => p.waitForSelector('#over:visible')));
  await same(three, 'everyone sees the same result');
  check(await ann.isHidden('#again') && await ann.isVisible('#again-hint'), 'only the host is offered another game');
  await ann.reload();
  await ann.waitForSelector('#over:visible');
  await same(three, 'a finished game can be reopened');
  await host.click('#again');
  await Promise.all(three.map(p => p.waitForSelector('#lobby:visible')));
  await host.click('#lobby-start');
  await Promise.all(three.map(p => p.waitForFunction(() => online.playing === 2 && !!game)));
  await same(three, 'the same group starts a second game');
  await ann.click('[data-action="menu"]');
  check(await ann.isVisible('#menu') && !/room=/.test(ann.url()), 'leaving returns to the menu');
  await ann.click('[data-action="start"]');
  await ann.click('#dice', { force: true });
  await ann.waitForFunction(() => /Red rolled/.test(document.getElementById('log').textContent));
  check(await ann.evaluate(() => online === null), 'a local game still works after online play');

  check(!errors.length, 'no page errors ' + errors.join('; '));
  console.log(fails ? `${fails} of ${count} failed` : `All ${count} online browser tests passed.`);
  await browser.close(); server.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
