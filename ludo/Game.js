// Game.js - Ludo rules (no drawing code here)
class Game {
  constructor(numPlayers, cpu) {
    const seats = numPlayers === 2 ? [0, 2] : numPlayers === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    this.players = [0, 1, 2, 3].map(p => ({
      active: seats.includes(p), cpu: !!cpu[p], progress: [IN_YARD, IN_YARD, IN_YARD, IN_YARD], place: 0,
    }));
    this.current = seats[0];
    this.dice = 0;
    this.sixes = 0;
    this.finishOrder = [];
    this.over = false;
  }

  canMove(p, t, dice) {
    const pr = this.players[p].progress[t];
    if (pr === FINISH) return false;
    if (pr === IN_YARD) return dice === 6;
    return pr + dice <= FINISH; // exact roll needed to finish
  }

  movable(p = this.current, dice = this.dice) {
    return [0, 1, 2, 3].filter(t => this.canMove(p, t, dice));
  }

  // Returns { value, forfeited, movable }
  roll(value = 1 + Math.floor(Math.random() * 6)) {
    this.dice = value;
    if (value === 6 && ++this.sixes === 3) {
      this.nextPlayer();
      return { value, forfeited: true, movable: [] };
    }
    return { value, forfeited: false, movable: this.movable() };
  }

  // Called when a roll gave no move. A six still earns another roll.
  pass() {
    if (this.dice !== 6) this.nextPlayer();
  }

  move(t) {
    const p = this.current, pl = this.players[p];
    if (!this.canMove(p, t, this.dice)) return null;
    const from = pl.progress[t];
    const to = from === IN_YARD ? 0 : from + this.dice;
    pl.progress[t] = to;
    const res = { from, to, captured: null, home: to === FINISH, done: false, extra: false };

    const idx = trackIndex(p, to);
    if (idx >= 0 && !isSafe(idx)) {
      this.players.forEach((op, c) => {
        if (c === p || !op.active) return;
        op.progress.forEach((pr, k) => {
          if (trackIndex(c, pr) === idx) { op.progress[k] = IN_YARD; res.captured = c; }
        });
      });
    }
    if (res.home && pl.progress.every(x => x === FINISH)) {
      res.done = true;
      this.finishOrder.push(p);
      pl.place = this.finishOrder.length;
      const left = this.players.filter(x => x.active && !x.place);
      if (left.length <= 1) {
        left.forEach(x => { this.finishOrder.push(this.players.indexOf(x)); x.place = this.finishOrder.length; });
        this.over = true;
        return res;
      }
    }
    res.extra = !res.done && (this.dice === 6 || res.captured !== null || res.home);
    if (!res.extra) this.nextPlayer();
    return res;
  }

  nextPlayer() {
    this.sixes = 0;
    for (let i = 1; i <= 4; i++) {
      const c = (this.current + i) % 4;
      if (this.players[c].active && !this.players[c].place) { this.current = c; return; }
    }
  }

  // Simple computer strategy: capture > finish > leave yard > reach home column > safety > progress.
  cpuChoice() {
    const p = this.current, pl = this.players[p];
    let best = -1, bestScore = -Infinity;
    for (const t of this.movable()) {
      const from = pl.progress[t], to = from === IN_YARD ? 0 : from + this.dice;
      const idx = trackIndex(p, to);
      let s = from === IN_YARD ? 0 : from;
      if (to === FINISH) s += 800;
      if (from === IN_YARD) s += 600;
      if (to >= HOME_FIRST && from <= LAST_TRACK) s += 400;
      if (isSafe(idx)) s += 150;
      if (idx >= 0 && !isSafe(idx)) {
        this.players.forEach((op, c) => {
          if (c === p || !op.active) return;
          op.progress.forEach(pr => {
            const oi = trackIndex(c, pr);
            if (oi < 0) return;
            if (oi === idx) s += 1000;
            const d = (idx - oi + TRACK_LEN) % TRACK_LEN;
            if (d >= 1 && d <= 6) s -= 300;
          });
        });
      }
      if (s > bestScore) { bestScore = s; best = t; }
    }
    return best;
  }
}

if (typeof module !== 'undefined') module.exports = { Game };
