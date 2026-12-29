# Ludo Game in Vanilla JavaScript

A Ludo board game for **2 to 4 players** that runs in the browser. Plain HTML, CSS and
JavaScript: no frameworks, no build step, no dependencies.

Originally a mini project by **Gauthami N P (1KG19CS034)**, Department of CSE,
K.S. School of Engineering and Management, Bengaluru (2021-2022).

**Live demo:** https://gauthaminp.github.io/ludo-game-web/

![Gameplay](screenshots/gameplay.png)

## Features

- 2, 3 or 4 players; each colour can be a **human or the computer**
- Board drawn on an HTML canvas: yards, track, home columns, safe star squares, centre
- **Online play** in private rooms: share a link and play from separate devices, with
  reconnection and computer players for empty seats
- Animated dice and token movement, highlighted movable tokens
- Mouse and keyboard controls, move log and player standings
- Rules engine kept separate from the drawing code, with tests

## How to run

Download or clone the repository and open **`index.html`** in any modern browser.
That's it. Or play the [live demo](https://gauthaminp.github.io/ludo-game-web/) on a computer or phone.

Optional URL parameters: `index.html?demo` starts a game with four computer players,
and `&speed=4` speeds up the animations.

## Deployment (GitHub Pages)

The game is a static site, so GitHub Pages hosts it for free with no build step and no backend.

1. Open the repository on GitHub and go to **Settings > Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Choose the **main** branch and the **/ (root)** folder, then click **Save**.
4. After a minute or two the game is live at https://gauthaminp.github.io/ludo-game-web/

Every push to `main` updates the site automatically. In a fork, the address is
`https://<your-username>.github.io/<repository-name>/`.

## Online play

1. Choose the number of players in the menu, click **Play Online with Friends**, enter a name
   and click **Create Private Room**.
2. Send the invitation link or the room code to your friends. Nobody needs an account.
3. Everyone picks a colour, and the host clicks **Start Game**. The computer plays any open seats.

Every roll and move appears on all screens at once. After a lost connection, a reload or a closed
tab, open the same link in the same browser to return to your seat. While someone is offline, the others can
click **Let the computer play** on that player's turn; the seat is handed back when they return.

### Setting up Firebase (free Spark plan)

Online play uses Firebase Realtime Database and Anonymous sign-in. The free **Spark** plan is
enough: do not upgrade to Blaze or add a payment method. In a fork, use your own project; the button is hidden while `firebase-config.js` is `null`.

1. Create a project in the [Firebase console](https://console.firebase.google.com/). Google Analytics is not needed.
2. **Databases & Storage > Realtime Database > Create database**: pick a location and **Locked mode**.
3. **Security > Authentication > Sign-in method**: enable **Anonymous**.
4. In the Realtime Database **Rules** tab, replace everything with the contents of
   [`database.rules.json`](database.rules.json) and click **Publish**.
5. **Project settings > Your apps > Web (`</>`)**: register an app and copy its settings into
   [`firebase-config.js`](firebase-config.js), including `databaseURL`:

   ```js
   window.FIREBASE_CONFIG = {
     apiKey: '...', authDomain: '...', databaseURL: 'https://...', projectId: '...', appId: '...',
   };
   ```

These settings identify the project and are
[safe to publish](https://firebase.google.com/docs/projects/api-keys). The rules protect the data.
Never add a service account key to this repository.

The [Spark plan](https://firebase.google.com/pricing) allows 100 devices connected at once, 1 GB stored
and 10 GB downloaded a month. Beyond that, online play stops until usage drops or the month ends;
nothing is charged. Local games never use Firebase.

### What the database rules protect

- Only signed-in (anonymous) players can open a room, and only with its code. Rooms cannot be listed.
- Players can take only a free seat, act only as themselves, and change seats only before the game.
- Rolls and moves can be added in order but never changed or deleted.
- Nobody can play for a person who is online.

Turn order and legal moves are checked by every player's browser, which ignores events that break the rules.

### Limitations

- **Dice are rolled in the players' browsers.** There is no server to roll them, because that would
  need a paid plan (Cloud Functions) or a separate server. The rules check that a roll is from 1 to 6 and
  cannot be changed afterwards, but they cannot tell whether it was random. Someone who modifies the page or
  uses developer tools can choose their own rolls, and those of a computer player.
  Play with people you trust, and do not use it for money, prizes or rankings.
- Anyone with the link can watch, or take an open seat before the game starts.
- A seat belongs to one browser. Private windows, cleared site data or another device count as a new person.
- It can take a minute or so before a player whose connection dropped is shown as offline.
- A room stays stored until its host creates another room more than a day later in the same browser. Old rooms
  can also be deleted in the Firebase console.

## Rules

1. Each player's four tokens start in their yard.
2. A **6** is needed to bring a token out onto the starting square.
3. Tokens move **clockwise** around the 52-square track, then up their own home column.
4. Reaching the centre needs an **exact roll**.
5. Landing on an opponent's token sends it back to its yard, except on the **star** and
   **starting** squares, which are safe.
6. A 6, a capture or bringing a token home gives **another roll**. Three 6s in a row
   loses the turn.
7. The first player with all four tokens home wins; the others play on for 2nd-4th place.

## Controls

| Action | Input |
|---|---|
| Roll the dice | Click or tap the dice, or `SPACE` / `ENTER` |
| Move a token | Click or tap a highlighted token, or press `1`-`4` |

If only one move is possible it is played automatically.

## Project structure

```
index.html          Page layout: menu, help, game and game-over screens
style.css           Styling
main.js             Turn flow, animation, screens and input
online.js           Online rooms: lobby, syncing and reconnection
firebase-config.js  Firebase web app settings (null switches online play off)
database.rules.json Security rules for the Realtime Database
firebase.json       Local Firebase emulator settings, for the tests
ludo/
  constants.js      Board geometry (track, home columns, yards) and constants
  Game.js           Ludo rules and computer player
  Board.js          Canvas drawing of the board and tokens
tests/
  rules.test.js     Game rule tests: run with `node tests/rules.test.js`
  online/           Security rule and multi-browser tests for online play
vendor/firebase/    Firebase SDK, loaded only for online play
screenshots/        Images for this README
```

## Tests

With Node.js installed:

```sh
node tests/rules.test.js
```

The tests check the board track, entering with a 6, exact finishing, captures, safe
squares, drawing of tokens that share a square, and play 300 full computer games to make sure every game finishes.

The online tests run against the local Firebase emulators (Java 21 or newer needed), never a real project:

```sh
npm install --no-save firebase@13 firebase-tools@15 playwright && npx playwright install chromium
npx firebase emulators:exec --project demo-ludo "node tests/online/rules.test.js && node tests/online/browser.test.js"
```

They check the security rules, then play full games in separate browser sessions: joining by link and
code, matching positions, forged events, reloads, lost connections, computer takeover and a rematch.
