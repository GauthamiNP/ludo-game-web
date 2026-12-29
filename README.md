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
ludo/
  constants.js      Board geometry (track, home columns, yards) and constants
  Game.js           Ludo rules and computer player
  Board.js          Canvas drawing of the board and tokens
tests/
  rules.test.js     Rule tests: run with `node tests/rules.test.js`
screenshots/        Images for this README
```

## Tests

With Node.js installed:

```sh
node tests/rules.test.js
```

The tests check the board track, entering with a 6, exact finishing, captures, safe
squares, drawing of tokens that share a square, and play 300 full computer games to make sure every game finishes.
