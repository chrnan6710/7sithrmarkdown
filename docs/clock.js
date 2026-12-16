/*
 * Rubik's Clock 7-simul solver — core maths.
 *
 * A straight port of the linear-algebra model in ClockClean.Rmd.
 *
 * Clock state: 14 integers (hours mod 12), in this order:
 *   front  UL U UR L C R DL D DR   (as seen from the front)
 *   back   Ub Lb Cb Rb Db          (as seen from the back)
 * The four back corner clocks are geared to the front ones, so they are not stored.
 *
 * Every pin state has two moves: the FRONT move (turn a wheel whose pin is up)
 * and the BACK move (turn a wheel whose pin is down). Both are described as
 * seen from the front: +1 = one hour clockwise as you look at the front face.
 *
 * Works in the browser (window.Clock) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Clock = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CLOCKS = ["UL", "U", "UR", "L", "C", "R", "DL", "D", "DR", "Ub", "Lb", "Cb", "Rb", "Db"];
  const PIN_STATES = ["UR", "DR", "DL", "UL", "U", "L", "D", "R", "dl", "dr", "ur", "ul", "BS", "FS"];

  // Effect of each move on the 14 clocks. First 14 numbers = front move, next 14 = back move.
  const RAW = {
    UR: [0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, -1, -1, -1, -1, -1],
    DR: [0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, -1, -1, -1, -1, -1],
    DL: [0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, -1, -1, -1, -1, -1],
    UL: [1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, -1, -1, -1, -1, -1],
    U:  [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, -1, -1, -1, -1],
    L:  [1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, -1, -1, -1, 0, -1],
    D:  [0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, 0],
    R:  [0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, -1, -1, -1],
    dl: [1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, -1],
    dr: [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, -1, -1, 0, -1],
    ur: [1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, -1, -1, -1, 0, 0],
    ul: [0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, -1, -1, 0],
    BS: [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, -1, -1, -1, -1],
    FS: [0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, -1, -1, -1, -1, -1],
    // ALL pins up: only needed to apply scrambles, never part of a 7-simul method.
    ALL: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, -1, -1, -1, -1, -1],
  };
  const MOVES = {};
  for (const k in RAW) MOVES[k] = { front: RAW[k].slice(0, 14), back: RAW[k].slice(14) };

  // How the pages show the two diagonal pin states: BS (backslash, UL+DR up) and FS (forward slash, UR+DL up).
  const PIN_LABELS = { BS: "\\", FS: "/" };
  const LABEL_PINS = { "\\": "BS", "/": "FS" };
  function pinLabel(p) { return PIN_LABELS[p] || p; }
  function pinFromLabel(s) { return LABEL_PINS[s] || s; }

  // Which pins are up (1) for each pin state, order UL UR DL DR (as seen from the front).
  const PINS_UP = {
    UR: [0, 1, 0, 0], DR: [0, 0, 0, 1], DL: [0, 0, 1, 0], UL: [1, 0, 0, 0],
    U: [1, 1, 0, 0], L: [1, 0, 1, 0], D: [0, 0, 1, 1], R: [0, 1, 0, 1],
    dl: [1, 1, 0, 1], dr: [1, 1, 1, 0], ur: [1, 0, 1, 1], ul: [0, 1, 1, 1],
    BS: [1, 0, 0, 1], FS: [0, 1, 1, 0], ALL: [1, 1, 1, 1],
  };

  // ---------- exact rational arithmetic (BigInt) ----------
  function gcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; }
  class Q {
    constructor(n, d = 1n) {
      if (d === 0n) throw new Error("division by zero");
      if (d < 0n) { n = -n; d = -d; }
      const g = gcd(n, d) || 1n;
      this.n = n / g; this.d = d / g;
    }
    add(o) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
    sub(o) { return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
    mul(o) { return new Q(this.n * o.n, this.d * o.d); }
    div(o) { return new Q(this.n * o.d, this.d * o.n); }
    neg() { return new Q(-this.n, this.d); }
    isZero() { return this.n === 0n; }
    isInt() { return this.d === 1n; }
    toNumber() { return Number(this.n) / Number(this.d); }
    toString() { return this.d === 1n ? this.n.toString() : this.n + "/" + this.d; }
  }

  /** Columns of the 14x14 move matrix for a pin order: [front1, back1, front2, back2, ...]. */
  function moveMatrix(order) {
    const cols = [];
    for (const p of order) {
      if (!MOVES[p]) throw new Error("Unknown pin state: " + p);
      cols.push(MOVES[p].front, MOVES[p].back);
    }
    return cols;
  }

  /** Exact inverse of a 14x14 integer matrix given as columns. Returns {ok, det, inv} (inv as rows of Q). */
  function invertExact(cols) {
    const n = cols.length;
    const A = [];
    for (let i = 0; i < n; i++) {
      A.push([]);
      for (let j = 0; j < n; j++) A[i].push(new Q(BigInt(cols[j][i])));
      for (let j = 0; j < n; j++) A[i].push(new Q(i === j ? 1n : 0n));
    }
    let det = new Q(1n);
    for (let c = 0; c < n; c++) {
      let p = -1;
      for (let r = c; r < n; r++) if (!A[r][c].isZero()) { p = r; break; }
      if (p < 0) return { ok: false, det: new Q(0n), inv: null };
      if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; det = det.neg(); }
      det = det.mul(A[c][c]);
      const pv = A[c][c];
      for (let j = c; j < 2 * n; j++) A[c][j] = A[c][j].div(pv);
      for (let r = 0; r < n; r++) {
        if (r === c || A[r][c].isZero()) continue;
        const f = A[r][c];
        for (let j = c; j < 2 * n; j++) A[r][j] = A[r][j].sub(f.mul(A[c][j]));
      }
    }
    return { ok: true, det, inv: A.map((row) => row.slice(n)) };
  }

  const cache = new Map();
  function analyse(order) {
    const key = order.join(" ");
    if (cache.has(key)) return cache.get(key);
    const cols = moveMatrix(order);
    const { ok, det, inv } = invertExact(cols);
    const result = { order: order.slice(), cols, ok, det, inv };
    if (ok) {
      result.intuitive = intuitiveMoves(cols);
      result.alignments = intuitiveAlignments(cols);
      result.alignText = result.alignments.map(describeAlignment);
      result.formulas = inv.map((row, i) => formatFormula(row));
      result.formulasX2 = inv.map((row) => formatFormulaX2(row));
      result.memoLength = inv.map((row, i) => (result.intuitive.has(i) ? 0 : row.filter((q) => !q.isZero()).length));
    }
    cache.set(key, result);
    return result;
  }

  /**
   * Port of intFinder: a move is "intuitive" if it aligns a front clock with another front clock
   * that it is never separated from again. Returns a Set of column indices (0-based) that are intuitive.
   */
  function intuitiveMoves(cols) {
    const anal = [];
    for (let clock = 0; clock < 9; clock++) {
      anal.push([]);
      for (let op = 0; op < 7; op++) anal[clock].push(cols[2 * op][clock] - cols[2 * op + 1][clock]);
    }
    const ints = new Set();
    for (let op = 0; op < 6; op++) {
      for (let clock = 0; clock < 9; clock++) {
        if (anal[clock][op] !== 0) continue;
        for (let other = 0; other < 9; other++) {
          if (other === clock) continue;
          let same = true;
          for (let op2 = op + 1; op2 < 7; op2++) if (anal[other][op2] !== anal[clock][op2]) { same = false; break; }
          if (!same) continue;
          const v = anal[other][op];
          if (v === 1) ints.add(2 * op);
          else if (v === -1) ints.add(2 * op + 1);
        }
      }
    }
    ints.add(12); ints.add(13); // the last pin state is always intuitive: everything gets aligned to 12
    return ints;
  }

  // Groups of front clocks that are aligned together often enough to deserve a name (from newIntFinder in the notebook).
  const BLOCKS = [
    { name: "UL block", clocks: ["UL", "U", "L", "C"] },
    { name: "UR block", clocks: ["U", "UR", "C", "R"] },
    { name: "DL block", clocks: ["L", "C", "DL", "D"] },
    { name: "DR block", clocks: ["C", "R", "D", "DR"] },
    { name: "U block", clocks: ["UL", "U", "UR", "L", "C", "R"] },
    { name: "L block", clocks: ["UL", "U", "L", "C", "DL", "D"] },
    { name: "D block", clocks: ["L", "C", "R", "DL", "D", "DR"] },
    { name: "R block", clocks: ["U", "UR", "C", "R", "D", "DR"] },
  ];

  /**
   * Port of newIntFinder: like intuitiveMoves, but says what to align to what. Returns an array of
   * 14 entries (one per column): null for a memorised turn, { pairs: [[moved, target], ...] } for an
   * intuitive one (clock names), and { final: true } for the two turns of the last pin state.
   */
  function intuitiveAlignments(cols) {
    const score = []; // 0 = not moved by this pin state, 1 = moved by its front turn, 2 = by its back turn
    for (let clock = 0; clock < 9; clock++) {
      score.push([]);
      for (let op = 0; op < 7; op++) score[clock].push(cols[2 * op][clock] + 2 * cols[2 * op + 1][clock]);
    }
    const out = new Array(14).fill(null);
    for (let op = 0; op < 6; op++) {
      for (let still = 0; still < 9; still++) {
        if (score[still][op] !== 0) continue;
        for (let moving = 0; moving < 9; moving++) {
          const s = score[moving][op];
          if (s === 0) continue;
          let same = true;
          for (let op2 = op + 1; op2 < 7; op2++) if (score[moving][op2] !== score[still][op2]) { same = false; break; }
          if (!same) continue;
          const col = s === 1 ? 2 * op : 2 * op + 1;
          if (!out[col]) out[col] = { pairs: [] };
          out[col].pairs.push([CLOCKS[moving], CLOCKS[still]]);
        }
      }
    }
    out[12] = { final: true }; out[13] = { final: true };
    return out;
  }

  /** Name a set of front clocks: "C", "U/L", or a block name when it is exactly one of the BLOCKS. */
  function clockSetName(clocks) {
    const set = new Set(clocks);
    const block = BLOCKS.find((b) => b.clocks.length === set.size && b.clocks.every((c) => set.has(c)));
    if (block) return block.name;
    return CLOCKS.filter((c) => set.has(c)).join("/");
  }

  /** "align C to U/L", "align L block to R", "align to 12 tick"; "" for a memorised turn. */
  function describeAlignment(entry) {
    if (!entry) return "";
    if (entry.final) return "align to 12 tick";
    const targets = new Map(); // moved clock -> set of clocks it is aligned to
    for (const [moved, target] of entry.pairs) {
      if (!targets.has(moved)) targets.set(moved, new Set());
      targets.get(moved).add(target);
    }
    const moved = [...targets.keys()];
    const first = clockSetName([...targets.get(moved[0])]);
    if (moved.every((m) => clockSetName([...targets.get(m)]) === first)) return "align " + clockSetName(moved) + " to " + first;
    return moved.map((m) => "align " + m + " to " + clockSetName([...targets.get(m)])).join("; ");
  }

  /** Port of mem(): human-readable formula "UL - U + 2 Cb" for the amount of one move. */
  function formatFormula(invRow) {
    const terms = [];
    for (let c = 0; c < 14; c++) {
      const coef = invRow[c].neg(); // solution = inverse * (-state)
      if (coef.isZero()) continue;
      const neg = coef.n < 0n;
      const abs = neg ? coef.neg() : coef;
      const mag = abs.n === 1n && abs.d === 1n ? "" : abs.toString() + " ";
      terms.push({ neg, text: mag + CLOCKS[c] });
    }
    if (!terms.length) return "0";
    return terms.map((t, i) => (i === 0 ? (t.neg ? "-" : "") : t.neg ? " - " : " + ") + t.text).join("");
  }

  // ---------- x2 mode: the back seen after turning the clock over the horizontal axis ----------
  // Port of memx2() from ClockClean.Rmd. The back dials are upside down to the solver and read relative to
  // the viewer, so every back reading is 6 off. When the back coefficients add up to an odd number, the last
  // front corner with an odd coefficient is read on the back instead (its geared twin, sign flipped), which
  // makes the number of upside-down readings even and the error a multiple of 12. Back clocks are then named
  // by where they sit in the x2 view (Ub <-> Db, Lb <-> Rb). The string pipeline mirrors the R code.
  const X2_TWIN = { UL: "DLb", UR: "DRb", DL: "ULb", DR: "URb" };
  const X2_ODD_CORNER = /(?<=[13579])(?:UL|UR|DL|DR)(?!.*(?<=[13579])(?:UL|UR|DL|DR))/;
  /**
   * x2 memo formula for one move (a row of the inverse). Returns { text, exact }.
   * exact is false for a row with fractional coefficients (determinant ±3 sets): no static rewrite is right for
   * those under upside-down reading, so they are only relabelled and must be read by the dials' printed numbers.
   */
  function formatFormulaX2(invRow) {
    const thisMove = invRow.map((q) => q.neg()); // thisMove = -1 * memMat[move,]
    if (!thisMove.every((q) => q.isInt())) {
      const names = CLOCKS.map((n, i) => (i >= 9 ? { Ub: "Db", Lb: "Rb", Cb: "Cb", Rb: "Lb", Db: "Ub" }[n] : n));
      return { text: formatTerms(thisMove, names), exact: false };
    }
    let s = "";
    for (let c = 0; c < 14; c++) {
      const v = Number(thisMove[c].n);
      if (v < 0) s += String(v) + CLOCKS[c];
      if (v > 0) s += "+" + v + CLOCKS[c];
    }
    let backSum = 0; for (let c = 9; c < 14; c++) backSum += Number(thisMove[c].n);
    if (backSum % 2 !== 0) {
      const m = s.match(X2_ODD_CORNER);
      if (m) {
        const lastCorner = m[0], loc = m.index; // sign sits two characters before the corner's name
        let flipped = false;
        if (s[loc - 2] === "+") { s = s.slice(0, loc - 2) + "-" + s.slice(loc - 1); flipped = true; }
        if (s[loc - 2] === "-" && !flipped) s = s.slice(0, loc - 2) + "+" + s.slice(loc - 1);
        s = s.replace(new RegExp(X2_ODD_CORNER.source, "g"), X2_TWIN[lastCorner]);
      }
    }
    // Chris: keep the "b" clocks together, so the solver turns the clock over once. Front clocks first, then the
    // corner read on the back (if any), then the back clocks, each group in its original order.
    const toks = s.match(/[+-]\d+[A-Za-z]+/g) || [];
    const isTwin = (t) => /[UD][LR]b$/.test(t), isBack = (t) => !isTwin(t) && /(?:Ub|Lb|Cb|Rb|Db)$/.test(t);
    s = toks.filter((t) => !isTwin(t) && !isBack(t)).concat(toks.filter(isTwin), toks.filter(isBack)).join("");
    // in x2 mode Lb and Rb swap, as do Ub and Db; the "p" keeps the next replacement from undoing the previous one
    s = s.replace(/(?<![DU])Lb(?!p)/g, "Rbp").replace(/(?<![DU])Rb(?!p)/g, "Lbp").replace(/Ub(?!p)/g, "Dbp").replace(/Db(?!p)/g, "Ubp").replace(/p/g, "");
    // space nicely, remove coefficient 1s, remove leading +
    s = s.replace(/1/g, "").replace(/^\+/, "").replace(/-/g, " - ").replace(/\+/g, " + ");
    return { text: s.trim(), exact: true };
  }
  /** "UL - U + 2 Cb" from coefficients (Q) and clock names. */
  function formatTerms(coefs, names) {
    const terms = [];
    for (let c = 0; c < 14; c++) {
      const coef = coefs[c];
      if (coef.isZero()) continue;
      const neg = coef.n < 0n;
      const abs = neg ? coef.neg() : coef;
      const mag = abs.n === 1n && abs.d === 1n ? "" : abs.toString() + " ";
      terms.push({ neg, text: mag + names[c] });
    }
    if (!terms.length) return "0";
    return terms.map((t, i) => (i === 0 ? (t.neg ? "-" : "") : t.neg ? " - " : " + ") + t.text).join("");
  }

  // ---------- arrow notation: formulas with only "→" and "+" ----------
  // "A → B" is the signed distance from A to B (B - A). Read strictly left to right with one running number, each
  // clock after a "→" flips the sign of everything before it, so neighbouring terms of the same sign are joined by
  // "+", terms of opposite signs by "→", and the last term must be a positive one. Rewriting a formula is then only
  // choosing an order for its terms.
  const GRID = { UL: [0, 0], U: [0, 1], UR: [0, 2], L: [1, 0], C: [1, 1], R: [1, 2], DL: [2, 0], D: [2, 1], DR: [2, 2] };
  const X2_NAME = { Ub: "Db", Lb: "Rb", Cb: "Cb", Rb: "Lb", Db: "Ub" };
  const onBack = (name) => name.endsWith("b");
  /** Distance between two clocks as they appear on the dial grid: 1 to a neighbour, 1.4 diagonally. */
  function jump(a, b) {
    const p = GRID[a.replace(/b$/, "")], q = GRID[b.replace(/b$/, "")];
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }
  // What an order costs, most important first: no positive term to end on, starting on the back, fewer arrows,
  // longer jumps within a face, a longer jump across the turn-over. Each weight outweighs all the later ones.
  const COST = { noEnd: 1e6, backFirst: 1e4, arrow: -100, jump: 1, across: 0.001 };
  /** The cheapest order for some terms [{ neg, name, ... }], each face kept together: { cost, terms }. Ties keep the given order. */
  function orderTerms(terms) {
    const n = terms.length, all = (1 << n) - 1;
    const back = terms.reduce((m, t, i) => (onBack(t.name) ? m | (1 << i) : m), 0), front = all & ~back;
    const step = terms.map((a) => terms.map((b) => jump(a.name, b.name) * (onBack(a.name) === onBack(b.name) ? COST.jump : COST.across)
      + (a.neg !== b.neg ? COST.arrow : 0)));
    let best = null;
    for (const first of front && back ? [front, back] : [all]) {
      const memo = new Map(); // (terms used, last term) -> { cost, next } of the best way to finish
      const finish = (used, last) => {
        if (used === all) return { cost: terms[last].neg ? COST.noEnd : 0, next: -1 };
        const key = used * 16 + last;
        if (memo.has(key)) return memo.get(key);
        const open = (used & first) === first ? all & ~used : first & ~used;
        let r = null;
        for (let j = 0; j < n; j++) {
          if (!((open >> j) & 1)) continue;
          const cost = step[last][j] + finish(used | (1 << j), j).cost;
          if (!r || cost < r.cost - 1e-9) r = { cost, next: j };
        }
        memo.set(key, r);
        return r;
      };
      for (let i = 0; i < n; i++) {
        if (!((first >> i) & 1)) continue;
        const cost = finish(1 << i, i).cost + (front && first === back ? COST.backFirst : 0);
        if (best && cost >= best.cost - 1e-9) continue;
        const path = [];
        for (let used = 1 << i, at = i; at >= 0;) { path.push(terms[at]); at = finish(used, at).next; used |= 1 << at; }
        best = { cost, terms: path };
      }
    }
    return best;
  }
  const arrowCache = new Map(); // the 272 sets share a few hundred different rows
  /**
   * Memo formula for one move (a row of the inverse) in arrow notation, e.g. "L → U → Rb → DRb". Returns { text, exact }.
   * With x2 it is for the x2 view: as in formatFormulaX2, one front corner is read on the back when the back
   * coefficients add up to an odd number, but here it is the corner that gives the best order. exact is false for
   * x2 formulas with thirds (see formatFormulaX2).
   */
  function formatArrows(invRow, x2 = false) {
    const key = (x2 ? "x2 " : "") + invRow.join(" ");
    if (arrowCache.has(key)) return arrowCache.get(key);
    const coefs = invRow.map((q) => q.neg());
    const whole = coefs.every((q) => q.isInt());
    const terms = [];
    coefs.forEach((q, c) => {
      if (q.isZero()) return;
      const neg = q.n < 0n, abs = neg ? q.neg() : q;
      terms.push({ neg, mag: abs.n === 1n && abs.d === 1n ? "" : abs + " ", name: x2 && c >= 9 ? X2_NAME[CLOCKS[c]] : CLOCKS[c], odd: whole && abs.n % 2n === 1n });
    });
    let choices = [terms];
    if (x2 && whole && terms.filter((t) => onBack(t.name) && t.odd).length % 2) {
      const corners = terms.filter((t) => t.odd && X2_TWIN[t.name]);
      if (corners.length) choices = corners.map((corner) => terms.map((t) => (t === corner ? { ...t, neg: !t.neg, name: X2_TWIN[t.name] } : t)));
    }
    let text = "0";
    if (terms.length) {
      const best = choices.map(orderTerms).reduce((a, b) => (b.cost < a.cost - 1e-9 ? b : a)).terms;
      text = best.map((t, i) => (i === 0 ? "" : t.neg === best[i - 1].neg ? " + " : " → ") + t.mag + t.name).join("");
      if (best[best.length - 1].neg) text += " → 12"; // only negative terms: the distance from their sum to 12
    }
    const result = { text, exact: whole || !x2 };
    arrowCache.set(key, result);
    return result;
  }

  /** A formula as shown to the user: back clocks in lower case instead of with a "b", "U - Ub" -> "U - u". */
  function showFormula(text) { return text.replace(/([UDLRC]+)b\b/g, (_, name) => name.toLowerCase()); }

  /** Normalise a turn to the range -5..6 hours. */
  function normTurn(v) { return ((((v + 5) % 12) + 12) % 12) - 5; }
  /** Normalise a fractional turn (a Q) to the range (-6, 6]. Such turns only occur with determinant ±3 pin sets. */
  function normFrac(q) {
    const m = 12n * q.d;
    let n = ((q.n % m) + m) % m;
    if (n > 6n * q.d) n -= m;
    return new Q(n, q.d);
  }
  function isFraction(v) { return v instanceof Q && !v.isInt(); }
  const VULGAR = { "1/3": "⅓", "2/3": "⅔" };
  /** "3+", "2-", "0", or for fractional turns "⅓+", "2⅔-". */
  function formatTurn(v) {
    if (v instanceof Q) {
      if (v.isInt()) return formatTurn(Number(v.n));
      const neg = v.n < 0n, n = neg ? -v.n : v.n;
      const whole = n / v.d, rem = n % v.d + "/" + v.d;
      const frac = VULGAR[rem] || (whole ? " " : "") + rem;
      return (whole ? whole : "") + frac + (neg ? "-" : "+");
    }
    return v === 0 ? "0" : Math.abs(v) + (v > 0 ? "+" : "-");
  }

  /** Validate a pin order. Returns a list of problems (empty = fine) and warnings. */
  function validateOrder(order) {
    const errors = [], warnings = [];
    if (order.length !== 7) errors.push("A 7-simul method needs exactly 7 pin states.");
    for (const p of order) if (!PIN_STATES.includes(p)) errors.push("Unknown pin state: " + p);
    if (new Set(order).size !== order.length) errors.push("Each pin state may only be used once.");
    if (errors.length) return { errors, warnings };
    const a = analyse(order);
    if (!a.ok) errors.push("This pin set cannot solve all scrambles (the move matrix is singular).");
    else if (!(a.det.n === 1n || a.det.n === -1n))
      warnings.push("This pin set only solves 1 in " + a.det.n.toString().replace("-", "") + " scrambles (determinant " + a.det + "). Some states will have no integer solution.");
    return { errors, warnings };
  }

  /**
   * Solve a clock state with a pin order.
   * Returns {ok, reason?, steps:[{pin, front, back, frontIntuitive, backIntuitive, frontFormula, backFormula}], raw}
   */
  function solve(order, state, z = 0) {
    const v = validateOrder(order);
    if (v.errors.length) return { ok: false, reason: v.errors.join(" "), warnings: v.warnings };
    const a = analyse(order);
    const neg = state.map((h) => new Q(BigInt(-(((h % 12) + 12) % 12))));
    const x = a.inv.map((row) => row.reduce((acc, q, c) => acc.add(q.mul(neg[c])), new Q(0n)));
    // With a determinant ±3 pin set the turns can come out in thirds of an hour. They are still
    // reported (as Q values, flagged `fractional`) so the page can show them, but they cannot be done.
    const fractional = x.some((q) => !q.isInt());
    // Held at z (90° clockwise turns), the clocks must end at the true 12, which reads 3z on the held front:
    // add 3z to both turns of the slash pin state (its two turns together move every clock by the same amount).
    const slashAdjust = normTurn(3 * z);
    const slash = order.findIndex((p) => p === "BS" || p === "FS");
    const adjusted = x.map((q, j) => (slashAdjust && slash >= 0 && (j >> 1) === slash ? q.add(new Q(BigInt(3 * z))) : q));
    const raw = adjusted.map((q) => (q.isInt() ? normTurn(Number(q.n)) : normFrac(q)));
    const steps = order.map((pin, i) => ({
      pin,
      pinsUp: PINS_UP[pin],
      front: raw[2 * i],
      back: raw[2 * i + 1],
      frontIntuitive: a.intuitive.has(2 * i),
      backIntuitive: a.intuitive.has(2 * i + 1),
      frontFormula: a.formulas[2 * i],
      backFormula: a.formulas[2 * i + 1],
      frontFormulaX2: a.formulasX2[2 * i].text,
      backFormulaX2: a.formulasX2[2 * i + 1].text,
      frontX2Exact: a.formulasX2[2 * i].exact,
      backX2Exact: a.formulasX2[2 * i + 1].exact,
      slash: i === slash,
      frontAlign: a.alignText[2 * i],
      backAlign: a.alignText[2 * i + 1],
    }));
    const result = { ok: true, steps, raw, warnings: v.warnings, det: a.det.toString(), fractional, slashAdjust: slash >= 0 ? slashAdjust : 0 };
    if (fractional) result.reason = "This scramble has no solution with this pin order: the turns marked in red come out in thirds of an hour, which the puzzle cannot do. Pick another order.";
    return result;
  }

  /** Apply a list of 14 raw move amounts (same column order as moveMatrix) to a state. */
  function applyMoves(order, raw, state) {
    const cols = moveMatrix(order);
    const s = state.slice();
    for (let j = 0; j < cols.length; j++) for (let i = 0; i < 14; i++) s[i] = (((s[i] + raw[j] * cols[j][i]) % 12) + 12) % 12;
    return s;
  }

  const SCRAMBLE_TOKEN = /^(UR|DR|DL|UL|U|R|D|L|ALL)(\d+)([+-])$/i;
  // After y2 the pins are named from the back; translate to the front-view pin state whose BACK move does the job.
  const BACK_VIEW = { U: "D", D: "U", L: "L", R: "R", ALL: "ALL", UR: "UL", UL: "UR", DR: "DL", DL: "DR" };

  /** Apply a WCA scramble (e.g. "UR2+ DR3- ... y2 U5+ ...") to the solved clock, returning the state. */
  function parseScramble(text) {
    const s = new Array(14).fill(0);
    let flipped = false;
    const tokens = text.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) throw new Error("Scramble is empty.");
    for (const tok of tokens) {
      if (/^y2$/i.test(tok)) { flipped = !flipped; continue; }
      const m = tok.match(SCRAMBLE_TOKEN);
      if (!m) throw new Error("Cannot read move \"" + tok + "\". Expected something like UR3+ or ALL2- or y2.");
      let name = m[1].length > 2 ? m[1].toUpperCase() : m[1];
      if (!(name in PINS_UP)) name = name.toUpperCase();
      if (!(name in PINS_UP)) throw new Error("Unknown pins \"" + m[1] + "\" in scramble.");
      let k = parseInt(m[2], 10) * (m[3] === "+" ? 1 : -1);
      let col;
      if (!flipped) col = MOVES[name].front;
      else { col = MOVES[BACK_VIEW[name]].back; k = -k; } // clockwise from the back = anticlockwise from the front
      for (let i = 0; i < 14; i++) s[i] = (((s[i] + k * col[i]) % 12) + 12) % 12;
    }
    return s;
  }

  /**
   * The state as seen after turning the clock over (a y2): the back face becomes the front.
   * The new front is the old back as it looks from the back (corners mirrored and geared, so negated),
   * and the new back is the old front. Applying it twice gives the original state back.
   */
  function flipState(state) {
    const s = new Array(14);
    const at = (name) => ((state[CLOCKS.indexOf(name)] % 12) + 12) % 12;
    const neg = (name) => (12 - at(name)) % 12;
    const out = {
      UL: neg("UR"), U: at("Ub"), UR: neg("UL"), L: at("Lb"), C: at("Cb"), R: at("Rb"), DL: neg("DR"), D: at("Db"), DR: neg("DL"),
      Ub: at("U"), Lb: at("L"), Cb: at("C"), Rb: at("R"), Db: at("D"),
    };
    for (let i = 0; i < 14; i++) s[i] = out[CLOCKS[i]];
    return s;
  }

  // The pins of a WCA scramble: nine moves, then y2, then five more (named from the back).
  const SCRAMBLE_FIRST = ["UR", "DR", "DL", "UL", "U", "R", "D", "L", "ALL"];
  const SCRAMBLE_SECOND = ["U", "R", "D", "L", "ALL"];
  /** A turn as WCA scrambles write it: "3+", "2-", "0+". */
  function wcaTurn(k) { return k === 0 ? "0+" : Math.abs(k) + (k > 0 ? "+" : "-"); }

  // ---------- holding the clock at another angle (port of rot() in ClockClean.Rmd) ----------
  // One z (90° clockwise as seen from the front): the clock at DL moves to UL and so on; every hand turns with the
  // puzzle, so front readings go up 3 and back readings (seen from the back) go down 3.
  const Z_PERM = [7, 4, 1, 8, 5, 2, 9, 6, 3, 13, 10, 12, 14, 11].map((i) => i - 1);
  function rotateZ(state) { return Z_PERM.map((from, i) => (((state[from] + (i < 9 ? 3 : -3)) % 12) + 12) % 12); }
  /** The state as seen holding the clock turned by y2 (0 or 1) then z (0-3). Hours 0-11. */
  function rotateState(state, y2 = 0, z = 0) {
    let s = state.map((h) => ((h % 12) + 12) % 12);
    if (y2 % 2) s = flipState(s);
    for (let k = 0; k < ((z % 4) + 4) % 4; k++) s = rotateZ(s);
    return s;
  }
  /** Inverse of rotateState: the unrotated state from the one seen held at y2, z. */
  function unrotateState(held, y2 = 0, z = 0) {
    let s = held.map((h) => ((h % 12) + 12) % 12);
    for (let k = 0; k < (4 - (((z % 4) + 4) % 4)) % 4; k++) s = rotateZ(s); // z^-1 = z^3
    if (y2 % 2) s = flipState(s);
    return s;
  }
  /** "", "y2", "z1", "y2 z3", ...: y2 first, then z, leaving out y0 and z0. */
  function holdName(y2, z) { return [y2 % 2 ? "y2" : "", z % 4 ? "z" + (z % 4) : ""].filter(Boolean).join(" "); }

  // The 272 pin sets that solve every scramble, in the notebook's r14Sets order (tests check this list).
  const PIN_SETS = [
    "UR DR U L D R BS", "UR DR U L D R FS", "UR DR U L D dl BS", "UR DR U L D dl FS", "UR DR U L D ul BS",
    "UR DR U L D ul FS", "UR DR U L R ur BS", "UR DR U L R ur FS", "UR DR U L R ul BS", "UR DR U L R ul FS",
    "UR DR U L dl ur BS", "UR DR U L dl ur FS", "UR DR U L dl ul BS", "UR DR U L dl ul FS", "UR DR U L ur ul BS",
    "UR DR U L ur ul FS", "UR DR L D R dl BS", "UR DR L D R dl FS", "UR DR L D R dr BS", "UR DR L D R dr FS",
    "UR DR L D dl dr BS", "UR DR L D dl dr FS", "UR DR L D dl ul BS", "UR DR L D dl ul FS", "UR DR L D dr ul BS",
    "UR DR L D dr ul FS", "UR DR L R dl ur BS", "UR DR L R dl ur FS", "UR DR L R dl ul BS", "UR DR L R dl ul FS",
    "UR DR L R dr ul BS", "UR DR L R dr ul FS", "UR DL U L D ul BS", "UR DL U L D ul FS", "UR DL U L R ul BS",
    "UR DL U L R ul FS", "UR DL U L dl ul BS", "UR DL U L dl ul FS", "UR DL U L ur ul BS", "UR DL U L ur ul FS",
    "UR DL U D R dr BS", "UR DL U D R dr FS", "UR DL U D dl dr BS", "UR DL U D dl dr FS", "UR DL U D dr ul BS",
    "UR DL U D dr ul FS", "UR DL U D ur ul BS", "UR DL U D ur ul FS", "UR DL L D R dr BS", "UR DL L D R dr FS",
    "UR DL L R dl ul BS", "UR DL L R dl ul FS", "UR DL L R dr ur BS", "UR DL L R dr ur FS", "UR DL L R dr ul BS",
    "UR DL L R dr ul FS", "UR DL D R dl dr BS", "UR DL D R dl dr FS", "UR DL D R dr ur BS", "UR DL D R dr ur FS",
    "UR UL U L D R BS", "UR UL U L D R FS", "UR UL U L D dl BS", "UR UL U L D dl FS", "UR UL U L D ul BS",
    "UR UL U L D ul FS", "UR UL U D R dr BS", "UR UL U D R dr FS", "UR UL U D R ur BS", "UR UL U D R ur FS",
    "UR UL U D dl dr BS", "UR UL U D dl dr FS", "UR UL U D dl ur BS", "UR UL U D dl ur FS", "UR UL U D dr ul BS",
    "UR UL U D dr ul FS", "UR UL L D R dl BS", "UR UL L D R dl FS", "UR UL L D R dr BS", "UR UL L D R dr FS",
    "UR UL L D dl dr BS", "UR UL L D dl dr FS", "UR UL L D dl ul BS", "UR UL L D dl ul FS", "UR UL L D dr ul BS",
    "UR UL L D dr ul FS", "UR UL D R dl dr BS", "UR UL D R dl dr FS", "UR UL D R dl ur BS", "UR UL D R dl ur FS",
    "UR UL D R dr ur BS", "UR UL D R dr ur FS", "UR U L D R dr BS", "UR U L D R dr FS", "UR U L D R ul BS",
    "UR U L D R ul FS", "UR U L D dl dr BS", "UR U L D dl dr FS", "UR U L D dl ul BS", "UR U L D dl ul FS",
    "UR U L D dr ul BS", "UR U L D dr ul FS", "UR U L D ur ul BS", "UR U L D ur ul FS", "UR L D R dl dr BS",
    "UR L D R dl dr FS", "UR L D R dl ul BS", "UR L D R dl ul FS", "UR L D R dr ur BS", "UR L D R dr ur FS",
    "UR L D R dr ul BS", "UR L D R dr ul FS", "DR DL U L D R BS", "DR DL U L D R FS", "DR DL U L D dl BS",
    "DR DL U L D dl FS", "DR DL U L D ul BS", "DR DL U L D ul FS", "DR DL U L R ur BS", "DR DL U L R ur FS",
    "DR DL U L R ul BS", "DR DL U L R ul FS", "DR DL U L dl ur BS", "DR DL U L dl ur FS", "DR DL U L dl ul BS",
    "DR DL U L dl ul FS", "DR DL U L ur ul BS", "DR DL U L ur ul FS", "DR DL U D R dr BS", "DR DL U D R dr FS",
    "DR DL U D R ur BS", "DR DL U D R ur FS", "DR DL U D dl ur BS", "DR DL U D dl ur FS", "DR DL U D dr ul BS",
    "DR DL U D dr ul FS", "DR DL U D ur ul BS", "DR DL U D ur ul FS", "DR DL U R dr ur BS", "DR DL U R dr ur FS",
    "DR DL U R dr ul BS", "DR DL U R dr ul FS", "DR DL U R ur ul BS", "DR DL U R ur ul FS", "DR UL U L D dl BS",
    "DR UL U L D dl FS", "DR UL U L R ur BS", "DR UL U L R ur FS", "DR UL U D R ur BS", "DR UL U D R ur FS",
    "DR UL U D dl dr BS", "DR UL U D dl dr FS", "DR UL U D dl ur BS", "DR UL U D dl ur FS", "DR UL U D ur ul BS",
    "DR UL U D ur ul FS", "DR UL U R dr ur BS", "DR UL U R dr ur FS", "DR UL U R ur ul BS", "DR UL U R ur ul FS",
    "DR UL L D R dl BS", "DR UL L D R dl FS", "DR UL L D dl dr BS", "DR UL L D dl dr FS", "DR UL L D dl ul BS",
    "DR UL L D dl ul FS", "DR UL L R dl ur BS", "DR UL L R dl ur FS", "DR UL L R dl ul BS", "DR UL L R dl ul FS",
    "DR UL L R dr ur BS", "DR UL L R dr ur FS", "DR U L D R dl BS", "DR U L D R dl FS", "DR U L D R ur BS",
    "DR U L D R ur FS", "DR U L D dl dr BS", "DR U L D dl dr FS", "DR U L D dl ur BS", "DR U L D dl ur FS",
    "DR U L D dl ul BS", "DR U L D dl ul FS", "DR U L D ur ul BS", "DR U L D ur ul FS", "DR U L R dl ur BS",
    "DR U L R dl ur FS", "DR U L R dl ul BS", "DR U L R dl ul FS", "DR U L R dr ur BS", "DR U L R dr ur FS",
    "DR U L R ur ul BS", "DR U L R ur ul FS", "DL UL U L D R BS", "DL UL U L D R FS", "DL UL U L R ur BS",
    "DL UL U L R ur FS", "DL UL U L R ul BS", "DL UL U L R ul FS", "DL UL U D R dr BS", "DL UL U D R dr FS",
    "DL UL U D R ur BS", "DL UL U D R ur FS", "DL UL U R dr ur BS", "DL UL U R dr ur FS", "DL UL U R dr ul BS",
    "DL UL U R dr ul FS", "DL UL U R ur ul BS", "DL UL U R ur ul FS", "DL UL L D R dl BS", "DL UL L D R dl FS",
    "DL UL L D R dr BS", "DL UL L D R dr FS", "DL UL L R dl ur BS", "DL UL L R dl ur FS", "DL UL L R dr ur BS",
    "DL UL L R dr ur FS", "DL UL L R dr ul BS", "DL UL L R dr ul FS", "DL UL D R dl dr BS", "DL UL D R dl dr FS",
    "DL UL D R dl ur BS", "DL UL D R dl ur FS", "DL UL D R dr ur BS", "DL UL D R dr ur FS", "DL U L D R dr BS",
    "DL U L D R dr FS", "DL U L D R ul BS", "DL U L D R ul FS", "DL U L R dl ul BS", "DL U L R dl ul FS",
    "DL U L R dr ur BS", "DL U L R dr ur FS", "DL U L R dr ul BS", "DL U L R dr ul FS", "DL U L R ur ul BS",
    "DL U L R ur ul FS", "DL U D R dl dr BS", "DL U D R dl dr FS", "DL U D R dr ur BS", "DL U D R dr ur FS",
    "DL U D R dr ul BS", "DL U D R dr ul FS", "DL U D R ur ul BS", "DL U D R ur ul FS", "UL U L D R dl BS",
    "UL U L D R dl FS", "UL U L D R ur BS", "UL U L D R ur FS", "UL U D R dl dr BS", "UL U D R dl dr FS",
    "UL U D R dl ur BS", "UL U D R dl ur FS", "UL U D R dr ur BS", "UL U D R dr ur FS", "UL U D R ur ul BS",
    "UL U D R ur ul FS", "UL L D R dl dr BS", "UL L D R dl dr FS", "UL L D R dl ur BS", "UL L D R dl ur FS",
    "UL L D R dl ul BS", "UL L D R dl ul FS", "UL L D R dr ur BS", "UL L D R dr ur FS", "U L D R dl dr BS",
    "U L D R dl dr FS", "U L D R dl ul BS", "U L D R dl ul FS", "U L D R dr ur BS", "U L D R dr ur FS",
    "U L D R ur ul BS", "U L D R ur ul FS",
  ].map((s) => s.split(" "));

  // ---------- the best way to hold the clock (port of universalOrientFinder in ClockClean.Rmd) ----------
  // The eight holds in the notebook's order: [y2, z].
  const HOLDS = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [1, 3]];
  /** For one pin order, the solution's total magnitude, skipped turns and skipped pin states at each hold. */
  function holdScores(state, order) {
    return HOLDS.map(([y2, z]) => {
      const sol = solve(order, rotateState(state, y2, z), z);
      const rot = holdName(y2, z) || "None";
      if (!sol.ok) return { rot, ok: false };
      if (sol.fractional) return { rot, ok: true, fractional: true };
      const r = sol.raw;
      let total = 0, skips = 0, pairs = 0;
      for (let j = 0; j < 14; j++) { total += Math.abs(r[j]); if (r[j] === 0) skips++; }
      for (let i = 0; i < 7; i++) if (r[2 * i] === 0 && r[2 * i + 1] === 0) pairs++;
      return { rot, ok: true, fractional: false, total, skips, pairs };
    });
  }
  /**
   * Collects holdScores into the three records, keeping every tie: {total, skips, pairs}, each
   * { best, hits: [{ order, rots: [...] }] }, ties grouped by order in the order they were found.
   * Solutions in thirds (determinant ±3 sets) cannot be done on the puzzle and are left out.
   */
  function orientRecords() {
    const metrics = { total: { better: (a, b) => a < b }, skips: { better: (a, b) => a > b }, pairs: { better: (a, b) => a > b } };
    const rec = {};
    for (const k in metrics) rec[k] = { best: null, hits: [] };
    return {
      add(order, scores) {
        for (const s of scores) {
          if (!s.ok || s.fractional) continue;
          for (const k in metrics) {
            const r = rec[k], v = s[k];
            if (r.best === null || metrics[k].better(v, r.best)) { r.best = v; r.hits = []; }
            if (v !== r.best) continue;
            const last = r.hits[r.hits.length - 1];
            if (last && last.order === order) last.rots.push(s.rot);
            else r.hits.push({ order, rots: [s.rot] });
          }
        }
      },
      result() { return rec; },
    };
  }
  /** universalOrientFinder: the best pin orders and holds for a state (all 272 sets by default). */
  function orientFinder(state, orders = PIN_SETS) {
    const recs = orientRecords();
    for (const order of orders) recs.add(order, holdScores(state, order));
    return recs.result();
  }

  /** Random WCA-style scramble. */
  function randomScramble(rng = Math.random) {
    const turn = () => wcaTurn(Math.floor(rng() * 12) - 5);
    const first = SCRAMBLE_FIRST.map((p) => p + turn());
    const second = SCRAMBLE_SECOND.map((p) => p + turn());
    return [...first, "y2", ...second].join(" ");
  }

  // Inverse of the scramble matrix (columns = the 14 scramble moves, applied as parseScramble does). Determinant 1.
  let scrambleInverse = null;
  function getScrambleInverse() {
    if (!scrambleInverse) {
      const cols = SCRAMBLE_FIRST.map((p) => MOVES[p].front)
        .concat(SCRAMBLE_SECOND.map((p) => MOVES[BACK_VIEW[p]].back.map((x) => -x)));
      scrambleInverse = invertExact(cols).inv;
    }
    return scrambleInverse;
  }

  /**
   * Port of wcagen(): the WCA scramble (turns in -5..6) that gives a state. With endOnFront false the state is the
   * clock as left turned over after the y2, as the solver page shows it by default; with true, the original front.
   * Either way parseScramble (then flipState when endOnFront is false) gives the state back.
   */
  function generateScramble(state, endOnFront = false) {
    const target = (endOnFront ? state : flipState(state)).map((h) => new Q(BigInt(((h % 12) + 12) % 12)));
    const turns = getScrambleInverse().map((row) => normTurn(Number(row.reduce((acc, q, c) => acc.add(q.mul(target[c])), new Q(0n)).n)));
    const first = SCRAMBLE_FIRST.map((p, i) => p + wcaTurn(turns[i]));
    const second = SCRAMBLE_SECOND.map((p, i) => p + wcaTurn(turns[9 + i]));
    return [...first, "y2", ...second].join(" ");
  }

  return {
    CLOCKS, PIN_STATES, MOVES, PINS_UP, PIN_LABELS, pinLabel, pinFromLabel, Q,
    moveMatrix, invertExact, analyse, intuitiveMoves, intuitiveAlignments, describeAlignment, BLOCKS, validateOrder, solve, applyMoves,
    parseScramble, flipState, randomScramble, generateScramble, rotateState, unrotateState, holdName, PIN_SETS, HOLDS, holdScores, orientRecords, orientFinder, formatTurn, normTurn, normFrac, isFraction, formatFormula, formatFormulaX2, formatArrows, showFormula, X2_TWIN, X2_NAME,
  };
});
