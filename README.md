# Ludo Game in Vanilla JavaScript

A Ludo board game for **2 to 4 players** that runs in the browser. Plain HTML, CSS and
JavaScript: no frameworks, no build step, no dependencies.

Originally a mini project by **Gauthami N P (1KG19CS034)**, Department of CSE,
K.S. School of Engineering and Management, Bengaluru (2021-2022).

![Gameplay](screenshots/gameplay.png)

## Features

- 2, 3 or 4 players; each colour can be a **human or the computer**
- Board drawn on an HTML canvas: yards, track, home columns, safe star squares, centre
- Animated dice and token movement, highlighted movable tokens
- Mouse and keyboard controls, move log and player standings
- Rules engine kept separate from the drawing code, with tests

## How to run

Download or clone the repository and open **`index.html`** in any modern browser.
That's it. (It also works when hosted on GitHub Pages.)

Optional URL parameters: `index.html?demo` starts a game with four computer players,
and `&speed=4` speeds up the animations.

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
| Roll the dice | Click the dice, or `SPACE` / `ENTER` |
| Move a token | Click a highlighted token, or press `1`-`4` |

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
squares, and play 300 full computer games to make sure every game finishes.
