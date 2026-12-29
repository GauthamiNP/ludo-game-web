// Board.js - draws the board, tokens and highlights on a <canvas>
class Board {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cell = canvas.width / 15;
  }

  rect(c, r, w, h, fill) {
    const s = this.cell, x = this.ctx;
    x.fillStyle = fill;
    x.fillRect(c * s, r * s, w * s, h * s);
  }

  star(cx, cy, ro, ri, fill) {
    const x = this.ctx;
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? ri : ro;
      x.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    x.closePath();
    x.fillStyle = fill;
    x.fill();
  }

  circle(cx, cy, r, fill, stroke, lw = 2) {
    const x = this.ctx;
    x.beginPath();
    x.arc(cx, cy, r, 0, Math.PI * 2);
    if (fill) { x.fillStyle = fill; x.fill(); }
    if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
  }

  drawBoard() {
    const x = this.ctx, s = this.cell;
    x.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.rect(0, 0, 15, 15, '#fff');

    // yards
    COLORS.forEach((col, p) => {
      const [ox, oy] = YARD_ORIGIN[p];
      this.rect(ox, oy, 6, 6, COLOR_HEX[col]);
      this.rect(ox + 1, oy + 1, 4, 4, '#fff');
      for (let t = 0; t < 4; t++) {
        const [cx, cy] = yardSlot(p, t);
        this.circle(cx * s, cy * s, s * 0.55, COLOR_HEX[col] + '55', COLOR_HEX[col]);
      }
      for (let i = 0; i < 5; i++) { const [c, r] = homeCell(p, i); this.rect(c, r, 1, 1, COLOR_HEX[col]); }
      const [sc, sr] = TRACK[START_INDEX[p]];
      this.rect(sc, sr, 1, 1, COLOR_HEX[col]);
    });

    // grid lines
    x.strokeStyle = '#333';
    x.lineWidth = 1;
    const cells = TRACK.concat(...[0, 1, 2, 3].map(p => [0, 1, 2, 3, 4].map(i => homeCell(p, i))));
    cells.forEach(([c, r]) => x.strokeRect(c * s, r * s, s, s));

    // safe squares
    for (let p = 0; p < 4; p++) {
      const [c, r] = TRACK[START_INDEX[p] + 8];
      this.star((c + 0.5) * s, (r + 0.5) * s, s * 0.36, s * 0.15, '#8c8c99');
      const [c2, r2] = TRACK[START_INDEX[p]];
      this.star((c2 + 0.5) * s, (r2 + 0.5) * s, s * 0.36, s * 0.15, 'rgba(255,255,255,0.85)');
    }

    // centre triangles
    const tri = (pts, fill) => {
      x.beginPath();
      pts.forEach(([a, b]) => x.lineTo(a * s, b * s));
      x.closePath();
      x.fillStyle = fill;
      x.fill();
      x.stroke();
    };
    tri([[6, 6], [6, 9], [7.5, 7.5]], COLOR_HEX.red);
    tri([[6, 6], [9, 6], [7.5, 7.5]], COLOR_HEX.green);
    tri([[9, 6], [9, 9], [7.5, 7.5]], COLOR_HEX.yellow);
    tri([[6, 9], [9, 9], [7.5, 7.5]], COLOR_HEX.blue);

    x.lineWidth = 3;
    x.strokeRect(0, 0, 15 * s, 15 * s);
  }

  // Screen positions of every token; tokens sharing a square are spread out.
  layout(game, anim) {
    const s = this.cell, out = [];
    game.players.forEach((pl, p) => {
      if (!pl.active) return;
      pl.progress.forEach((pr, t) => {
        if (anim && anim.p === p && anim.t === t) pr = anim.pos;
        const [gx, gy] = tokenPos(p, t, pr);
        out.push({ p, t, gx, gy, x: gx * s, y: gy * s, r: s * (pr >= FINISH ? 0.2 : 0.36) });
      });
    });
    // Group first, then move: tokens on one square go into a small grid (2x2, 3x3 or 4x4).
    const squares = new Map();
    out.filter(a => a.r >= s * 0.3).forEach(a => {
      const key = a.gx + ',' + a.gy;
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key).push(a);
    });
    squares.forEach(same => {
      if (same.length < 2) return;
      const cols = Math.ceil(Math.sqrt(same.length)), rows = Math.ceil(same.length / cols);
      const step = (s * 0.8) / cols;
      same.forEach((a, i) => {
        a.x += (i % cols - (cols - 1) / 2) * step;
        a.y += (Math.floor(i / cols) - (rows - 1) / 2) * step;
        a.r = (s * 0.48) / cols;
      });
    });
    return out;
  }

  drawTokens(game, highlight, anim, pulse) {
    for (const tk of this.layout(game, anim)) {
      const col = COLOR_HEX[COLORS[tk.p]];
      if (highlight.includes(tk.t) && tk.p === game.current) {
        this.circle(tk.x, tk.y, tk.r * (1.35 + 0.15 * pulse), 'rgba(255,255,255,0.9)', '#111');
      }
      this.circle(tk.x + 2, tk.y + 3, tk.r, 'rgba(0,0,0,0.3)');
      this.circle(tk.x, tk.y, tk.r, col, '#111', 1.5);
      this.circle(tk.x, tk.y, tk.r * 0.45, 'rgba(255,255,255,0.6)');
      this.circle(tk.x, tk.y, tk.r * 0.3, col);
    }
  }

  // Nearest highlighted token to the point, with a margin so small screens are easy to tap.
  hit(game, mx, my, movable) {
    const dist = tk => Math.hypot(mx - tk.x, my - tk.y);
    return this.layout(game, null)
      .filter(tk => tk.p === game.current && movable.includes(tk.t) && dist(tk) <= this.cell * 0.7)
      .sort((a, b) => dist(a) - dist(b))[0];
  }
}
