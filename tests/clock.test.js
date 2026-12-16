// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const Clock = require("../docs/clock.js");

const TEST_SCRAMBLE = "UR2+ DR2+ DL2+ UL4+ U3+ R0+ D4+ L1+ ALL3- y2 U5+ R5- D4+ L2+ ALL5-";
const TEST_STATE = [10, 7, 0, 11, 3, 8, 10, 6, 2, 9, 6, 1, 11, 8]; // testclockstate in ClockClean.Rmd
const CONNOR_SCRAMBLE = "UR3- DR6+ DL5- UL3- U1- R0+ D4+ L0+ ALL2- y2 U1- R3- D5+ L6+ ALL3-";
const CONNOR_STATE = [1, 3, 4, 5, 8, 4, 10, 3, 0, 11, 7, 4, 10, 5]; // connorClockState in ClockClean.Rmd

const ORDERS = {
  tommy: "dl R DR BS UL L ur".split(" "),
  bpaul: "dl R DR ur L UL BS".split(" "),
  connor: "ul R UR dr L DL FS".split(" "),
};

test("scramble parser reproduces the states recorded in the notebook", () => {
  assert.deepEqual(Clock.parseScramble(TEST_SCRAMBLE), TEST_STATE);
  assert.deepEqual(Clock.parseScramble(CONNOR_SCRAMBLE), CONNOR_STATE);
});

test("scramble parser rejects garbage", () => {
  assert.throws(() => Clock.parseScramble("UR2+ XX3-"));
  assert.throws(() => Clock.parseScramble(""));
});

test("generateScramble matches the notebook's wcagen and round-trips", () => {
  // Expected strings from wcagen(testclockstate, TRUE) and wcagen(testclockstate) in ClockClean.Rmd
  assert.equal(Clock.generateScramble(TEST_STATE, true), TEST_SCRAMBLE);
  assert.equal(Clock.generateScramble(TEST_STATE), "UR4- DR2- DL2- UL2- U1- R1+ D4- L6+ ALL3- y2 U3- R4+ D4- L5- ALL1-");
  // Same dials, two scrambles: on means doing the scramble then one more y2 (which changes the view, not the state).
  const on = Clock.generateScramble(TEST_STATE, true), off = Clock.generateScramble(TEST_STATE);
  assert.notEqual(on, off);
  assert.deepEqual(Clock.parseScramble(on + " y2"), Clock.parseScramble(on));
  assert.equal(Clock.generateScramble(new Array(14).fill(0), true), "UR0+ DR0+ DL0+ UL0+ U0+ R0+ D0+ L0+ ALL0+ y2 U0+ R0+ D0+ L0+ ALL0+");
  let seed = 7;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let i = 0; i < 200; i++) {
    const s = Array.from({ length: 14 }, () => Math.floor(rng() * 12));
    const onFront = Clock.generateScramble(s, true), onBack = Clock.generateScramble(s);
    assert.deepEqual(Clock.parseScramble(onFront), s);
    assert.deepEqual(Clock.flipState(Clock.parseScramble(onBack)), s);
    for (const g of [onFront, onBack]) {
      const toks = g.split(" ");
      assert.equal(toks.length, 15);
      assert.deepEqual(toks.map((t, j) => (t === "y2" ? j : -1)).filter((j) => j >= 0), [9]);
    }
    // a random scramble comes back unchanged (both use turns in -5..6)
    const r = Clock.randomScramble(rng);
    assert.equal(Clock.generateScramble(Clock.parseScramble(r), true), r);
  }
});

test("rotateState and the rotated solve match the notebook's rot() and sol()", () => {
  assert.deepEqual(Clock.rotateState(TEST_STATE, 1, 1), [1, 9, 3, 11, 4, 0, 5, 2, 5, 5, 4, 0, 3, 8]); // rot(tcs, 1, 1)
  assert.deepEqual(Clock.rotateState(TEST_STATE, 0, 3), [9, 5, 11, 4, 0, 3, 7, 8, 7, 9, 11, 4, 0, 2]); // rot(tcs, 0, 3)
  assert.equal(Clock.holdName(0, 0), ""); assert.equal(Clock.holdName(1, 0), "y2");
  assert.equal(Clock.holdName(0, 3), "z3"); assert.equal(Clock.holdName(1, 2), "y2 z2");
  // sol(tcs, order, y2, z) from ClockClean.Rmd
  const R = {
    "tommy 0 1": [-2, 2, -5, 2, -4, 6, 1, 1, 5, -3, -1, -2, 3, -5],
    "tommy 1 3": [6, 4, -2, 5, -2, 2, -1, -1, 5, -3, 2, 1, 3, -5],
    "bpaul 0 2": [1, 5, 2, -3, 3, -3, 2, 4, 4, 3, 4, -2, 5, -3],
    "bpaul 1 1": [3, -5, 2, 1, 5, -3, 6, 4, -2, 5, -2, 2, -1, -1],
    "connor 0 3": [-2, 2, -4, 3, -4, 6, 5, -5, -2, -3, 5, -5, -1, 3],
    "connor 1 0": [1, -3, -2, -5, -5, 1, 2, -4, 2, -1, -4, -2, 5, 5],
    "connor 1 2": [2, -4, 2, -1, -4, -2, 1, -3, -2, -5, -5, 1, 5, 5],
  };
  for (const [k, want] of Object.entries(R)) {
    const [name, a, b] = k.split(" "); const y2 = +a, z = +b;
    assert.deepEqual(Clock.solve(ORDERS[name], Clock.rotateState(TEST_STATE, y2, z), z).raw, want, k);
  }
  let seed = 3;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let i = 0; i < 50; i++) {
    const s = Array.from({ length: 14 }, () => Math.floor(rng() * 12));
    for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) {
      const h = Clock.rotateState(s, a, b);
      assert.deepEqual(Clock.unrotateState(h, a, b), s);
      // the page's turn buttons: z, z', y2 and x2 (= y2 z2) applied to the clock as held
      assert.deepEqual(Clock.rotateState(h, 0, 1), Clock.rotateState(s, a, (b + 1) % 4));
      assert.deepEqual(Clock.rotateState(h, 0, 3), Clock.rotateState(s, a, (b + 3) % 4));
      assert.deepEqual(Clock.rotateState(h, 1, 0), Clock.rotateState(s, 1 - a, (4 - b) % 4));
      assert.deepEqual(Clock.rotateState(h, 1, 2), Clock.rotateState(s, 1 - a, (6 - b) % 4));
      // every hold is solved back to the clock's own 12
      for (const order of Object.values(ORDERS)) {
        const sol = Clock.solve(order, h, b);
        assert.deepEqual(Clock.unrotateState(Clock.applyMoves(order, sol.raw, h), a, b), new Array(14).fill(0));
      }
    }
  }
});

test("orientFinder matches the notebook's universalOrientFinder", () => {
  // uof(tcs, bpaul, connor) and uof(tcs) from ClockClean.Rmd, as [total, skips, pairs]: best value and "order | hold" hits.
  // R works in floating point, so it misses some exact ties (a turn of 1e-15 is not 0, 35.9999 beats 36): every R hit
  // must be among ours, and the best values must agree.
  const R = {"gaunt": [{"best": 42, "hits": ["dl R DR ur L UL BS | z1", "dl R DR ur L UL BS | z3", "dl R DR ur L UL BS | y2 z1", "dl R DR ur L UL BS | y2 z3", "ul R UR dr L DL FS | None", "ul R UR dr L DL FS | z2", "ul R UR dr L DL FS | y2", "ul R UR dr L DL FS | y2 z2"]}, {"best": 0, "hits": []}, {"best": 0, "hits": []}], "all": [{"best": 36, "hits": ["UR UL U D R dr FS | z2"]}, {"best": 2, "hits": ["UR DR U L R ur BS | z1", "UR DR L D dl dr BS | z2", "UR DR L D dl dr FS | y2 z1", "UR DR L R dr ul FS | z3", "UR DR L R dr ul FS | y2 z1", "UR DL U L R ul FS | z3", "UR DL U L R ul FS | y2 z1", "UR DL L D R dr FS | z1", "UR DL L D R dr FS | y2 z3", "UR DL L R dl ul FS | z3", "UR DL L R dl ul FS | y2 z1", "UR DL L R dr ur FS | z1", "UR DL L R dr ur FS | y2 z3", "UR UL U L D ul FS | None", "UR UL U D dl ur BS | z2", "UR UL U D dl ur BS | y2", "UR UL D R dr ur BS | y2", "UR U L D ur ul FS | y2", "UR L D R dr ul FS | z3", "UR L D R dr ul FS | y2 z1", "DR DL U L dl ul BS | y2 z2", "DR DL U L dl ul FS | z3", "DR DL U D R dr FS | z2", "DR DL U D dl ur BS | None", "DR DL U D dl ur BS | y2 z2", "DR UL U L D dl BS | z2", "DR UL U L D dl BS | y2", "DR UL U D R ur BS | None", "DR UL U D R ur BS | y2 z2", "DR UL U D dl dr BS | z2", "DR UL U D dl dr BS | y2", "DR UL U D ur ul BS | None", "DR UL U D ur ul BS | y2 z2", "DR U L D dl ur BS | None", "DR U L D dl ur BS | y2 z2", "DR U L R dr ur BS | y2 z1", "DL UL L D R dl BS | z3", "DL UL L R dr ul FS | z1", "DL UL L R dr ul FS | y2 z3", "DL U L R dr ul FS | z1", "DL U L R dr ul FS | y2 z3", "DL U D R dl dr FS | y2 z2", "UL U D R dl ur BS | z2", "UL U D R dl ur BS | y2", "UL L D R dl ul BS | y2 z3"]}, {"best": 0, "hits": []}]};
  const flat = (rec) => rec.hits.flatMap((h) => h.rots.map((r) => h.order.join(" ") + " | " + r));
  const check = (mine, theirs) => ["total", "skips", "pairs"].forEach((k, i) => {
    assert.equal(mine[k].best, theirs[i].best, k);
    const ours = flat(mine[k]);
    for (const h of theirs[i].hits) assert.ok(ours.includes(h), k + ": " + h);
  });
  check(Clock.orientFinder(TEST_STATE, [ORDERS.bpaul, ORDERS.connor]), R.gaunt);
  // exactly what R finds when there is no floating-point trouble
  assert.deepEqual(flat(Clock.orientFinder(TEST_STATE, [ORDERS.bpaul, ORDERS.connor]).total), R.gaunt[0].hits);
  const all = Clock.orientFinder(TEST_STATE);
  check(all, R.all);
  assert.equal(all.total.hits.length, 36); // 36 orders (40 order/hold pairs) total exactly 36; R keeps only its 35.9999
  assert.equal(flat(all.total).length, 40);
  // every hit really scores the best value, and nothing scores better (direct from solve, any slash position)
  for (const order of [...Clock.PIN_SETS.slice(0, 40), ORDERS.tommy]) {
    for (const [y2, z] of Clock.HOLDS) {
      const sol = Clock.solve(order, Clock.rotateState(TEST_STATE, y2, z), z);
      if (sol.fractional) continue;
      const total = sol.raw.reduce((a, v) => a + Math.abs(v), 0);
      assert.ok(total >= all.total.best);
    }
  }
  const t = Clock.holdScores(TEST_STATE, ORDERS.tommy)[5]; // y2 z1, slash 4th
  const direct = Clock.solve(ORDERS.tommy, Clock.rotateState(TEST_STATE, 1, 1), 1).raw;
  assert.equal(t.rot, "y2 z1");
  assert.equal(t.total, direct.reduce((a, v) => a + Math.abs(v), 0));
  assert.equal(t.skips, direct.filter((v) => v === 0).length);
});

test("flipState turns the clock over", () => {
  // The new front is the old back as the page shows it (corners mirrored and negated), the new back is the old front.
  const FLIPPED = [0, 9, 2, 6, 1, 11, 10, 8, 2, 7, 11, 3, 8, 6];
  assert.deepEqual(Clock.flipState(TEST_STATE), FLIPPED);
  assert.deepEqual(Clock.flipState(FLIPPED), TEST_STATE);
  assert.deepEqual(Clock.flipState(new Array(14).fill(0)), new Array(14).fill(0));
  // Turning over after "y2 B" is the same as doing B on the front: the puzzle is symmetric front to back.
  let seed = 9;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let i = 0; i < 50; i++) {
    const back = Clock.randomScramble(rng).split(" y2 ")[1];
    assert.deepEqual(Clock.flipState(Clock.parseScramble("y2 " + back)), Clock.parseScramble(back));
  }
  // The solver is happy with flipped states too.
  for (const order of Object.values(ORDERS)) {
    const state = Clock.flipState(CONNOR_STATE);
    const sol = Clock.solve(order, state);
    assert.ok(sol.ok);
    assert.deepEqual(Clock.applyMoves(order, sol.raw, state), new Array(14).fill(0));
  }
});

test("exactly 272 of the 3432 seven-pin sets have full rank, 268 of them with determinant ±1", () => {
  function* combos(arr, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
  }
  let valid = 0, unit = 0;
  for (const set of combos(Clock.PIN_STATES, 7)) {
    const { ok, det } = Clock.invertExact(Clock.moveMatrix(set));
    if (!ok) continue;
    valid++;
    if (det.n === 1n || det.n === -1n) unit++;
  }
  assert.equal(valid, 272);
  assert.equal(unit, 268);
});

test("solutions actually solve the puzzle for the notebook's pin orders", () => {
  for (const [name, order] of Object.entries(ORDERS)) {
    for (const state of [TEST_STATE, CONNOR_STATE]) {
      const sol = Clock.solve(order, state);
      assert.ok(sol.ok, name + ": " + sol.reason);
      const after = Clock.applyMoves(order, sol.raw, state);
      assert.deepEqual(after, new Array(14).fill(0), name + " left the clock unsolved");
      for (const v of sol.raw) assert.ok(v >= -5 && v <= 6);
    }
  }
});

test("solutions solve random scrambles", () => {
  let seed = 42;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let i = 0; i < 50; i++) {
    const state = Clock.parseScramble(Clock.randomScramble(rng));
    for (const order of Object.values(ORDERS)) {
      const sol = Clock.solve(order, state);
      assert.ok(sol.ok);
      assert.deepEqual(Clock.applyMoves(order, sol.raw, state), new Array(14).fill(0));
    }
  }
});

test("the last pin state is always intuitive and formulas look sane", () => {
  const a = Clock.analyse(ORDERS.tommy);
  assert.ok(a.intuitive.has(12) && a.intuitive.has(13));
  assert.equal(a.formulas.length, 14);
  for (const f of a.formulas) assert.match(f, /^-?(\d+(\/\d+)? )?[A-Z][A-Za-z]?b?( [+-] (\d+(\/\d+)? )?[A-Z][A-Za-z]?b?)*$|^0$/);
});

test("validateOrder catches bad input and warns about determinant ±3 sets", () => {
  assert.ok(Clock.validateOrder(["UR", "UR", "DL", "UL", "U", "L", "D"]).errors.length > 0);
  assert.ok(Clock.validateOrder(["UR", "DR", "DL"]).errors.length > 0);
  assert.ok(Clock.validateOrder(["UR", "DR", "DL", "UL", "U", "L", "D"]).errors.length > 0); // singular
  assert.deepEqual(Clock.validateOrder(ORDERS.tommy), { errors: [], warnings: [] });
  // find a det ±3 set and check that some scramble is unsolvable with it
  function* combos(arr, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
  }
  let found = null;
  for (const set of combos(Clock.PIN_STATES, 7)) {
    const { ok, det } = Clock.invertExact(Clock.moveMatrix(set));
    if (ok && (det.n === 3n || det.n === -3n)) { found = set; break; }
  }
  assert.ok(found);
  assert.equal(Clock.validateOrder(found).warnings.length, 1);
  let failures = 0;
  for (let h = 0; h < 12; h++) { const s = new Array(14).fill(0); s[4] = h; if (Clock.solve(found, s).fractional) failures++; }
  assert.ok(failures > 0, "expected some unsolvable states for a determinant-3 set");
});

test("fractional turns of determinant ±3 sets are reported as thirds, flagged impossible", () => {
  const cursed = "UR DL U D dr ul BS".split(" ");
  const sol = Clock.solve(cursed, Clock.parseScramble("ALL1+"));
  assert.equal(sol.ok, true);
  assert.equal(sol.fractional, true);
  assert.match(sol.reason, /thirds/);
  const fractions = sol.raw.filter(Clock.isFraction);
  assert.ok(fractions.length > 0);
  for (const q of fractions) {
    assert.equal(q.d, 3n); // only ±1/3 and ±2/3 (plus whole hours) can occur
    assert.ok(q.toNumber() > -6 && q.toNumber() <= 6);
  }
  for (const st of sol.steps) for (const t of [st.front, st.back]) assert.match(Clock.formatTurn(t), /^(0|\d+[+-]|\d?[⅓⅔][+-])$/);
  assert.equal(Clock.formatTurn(new Clock.Q(7n, 3n)), "2⅓+");
  assert.equal(Clock.formatTurn(new Clock.Q(-2n, 3n)), "⅔-");
  // a state this set can solve still comes out whole and passes the round-trip check
  const fine = Clock.solve(cursed, Clock.parseScramble("UR4+ DR2- DL5+ UL1+ U3- R0+ D1+ L1- ALL2- y2 U5+ R2+ D1- L3+ ALL2+"));
  assert.equal(fine.fractional, false);
  assert.ok(Clock.applyMoves(cursed, fine.raw, Clock.parseScramble("UR4+ DR2- DL5+ UL1+ U3- R0+ D1+ L1- ALL2- y2 U5+ R2+ D1- L3+ ALL2+")).every((h) => h === 0));
});

test("the pages show BS as a backslash and FS as a slash", () => {
  assert.equal(Clock.pinLabel("BS"), "\\");
  assert.equal(Clock.pinLabel("FS"), "/");
  assert.equal(Clock.pinLabel("dl"), "dl");
  assert.equal(Clock.pinFromLabel("\\"), "BS");
  assert.equal(Clock.pinFromLabel("/"), "FS");
  assert.deepEqual("dl R DR \\ UL L ur".split(" ").map(Clock.pinFromLabel), ORDERS.tommy);
});

test("newIntFinder port flags the same turns as intFinder and describes them", () => {
  function* combos(arr, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
  }
  let seed = 5;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const orders = [];
  for (const set of combos(Clock.PIN_STATES, 7)) {
    if (!Clock.invertExact(Clock.moveMatrix(set)).ok) continue;
    orders.push(set);
    if (rng() < 0.15) orders.push(set.slice().sort(() => rng() - 0.5));
  }
  assert.ok(orders.length > 300);
  for (const order of orders) {
    const cols = Clock.moveMatrix(order);
    const ints = Clock.intuitiveMoves(cols);
    const aligns = Clock.intuitiveAlignments(cols);
    for (let c = 0; c < 14; c++) {
      assert.equal(aligns[c] !== null, ints.has(c), "column " + c + " of " + order.join(" "));
      const text = Clock.describeAlignment(aligns[c]);
      if (ints.has(c)) assert.match(text, /^align /); else assert.equal(text, "");
    }
    assert.equal(Clock.describeAlignment(aligns[12]), "align to 12 tick");
    assert.equal(Clock.describeAlignment(aligns[13]), "align to 12 tick");
  }
});

test("alignment descriptions match the notebook's newIntFinder(tommy) examples", () => {
  const a = Clock.analyse(ORDERS.tommy);
  assert.equal(a.alignText[4], "align C to U/L");   // third pin state, front turn
  assert.equal(a.alignText[5], "align UL to U/L");  // third pin state, back turn
  assert.equal(a.alignText[10], "align L block to R"); // sixth pin state, front turn
  assert.equal(a.alignText[12], "align to 12 tick");
  const sol = Clock.solve(ORDERS.tommy, TEST_STATE);
  assert.equal(sol.steps[2].frontAlign, "align C to U/L");
  assert.equal(sol.steps[2].backAlign, "align UL to U/L");
  assert.equal(sol.steps[0].frontAlign, ""); // memorised turn
  assert.equal(Clock.describeAlignment({ pairs: ["UL", "U", "L", "C", "DL", "D"].map((c) => [c, "R"]) }), "align L block to R");
  assert.equal(Clock.describeAlignment({ pairs: [["C", "U"], ["C", "L"]] }), "align C to U/L");
});

test("x2 memo formulas (port of memx2) are right when the back is read upside down", () => {
  // Labels in an x2 formula: Db/Ub/Lb/Rb/Cb are x2-view positions (Db = the clock physically at Ub, read +6);
  // DLb/DRb/ULb/URb are front corners read on the back (6 - front value).
  const NAMES = Clock.CLOCKS;
  const PHYS = { Ub: "Db", Db: "Ub", Lb: "Rb", Rb: "Lb", Cb: "Cb" }, TWIN = { DLb: "UL", DRb: "UR", ULb: "DL", URb: "DR" };
  function evalX2(str, state) {
    let v = 0;
    for (const m of str.matchAll(/([+-])?\s*(\d*)\s*([A-Za-z]+)/g)) {
      const sign = m[1] === "-" ? -1 : 1, k = m[2] ? +m[2] : 1, lab = m[3];
      const r = lab in TWIN ? (6 - state[NAMES.indexOf(TWIN[lab])] + 24) % 12 : lab in PHYS ? (state[NAMES.indexOf(PHYS[lab])] + 6) % 12 : state[NAMES.indexOf(lab)];
      v += sign * k * r;
    }
    return ((v % 12) + 12) % 12;
  }
  function* combos(arr, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
  }
  let seed = 21;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let rows = 0, swapped = 0, inexact = 0;
  for (const set of combos(Clock.PIN_STATES, 7)) {
    const { ok, det, inv } = Clock.invertExact(Clock.moveMatrix(set));
    if (!ok) continue;
    for (const row of inv) {
      const f = Clock.formatFormulaX2(row);
      if (det.n !== 1n && det.n !== -1n) { if (!f.exact) inexact++; continue; }
      rows++;
      assert.ok(f.exact);
      if (/[A-Z][LR]b/.test(f.text)) swapped++;
      for (let t = 0; t < 8; t++) {
        const state = Array.from({ length: 14 }, () => Math.floor(rng() * 12));
        const truth = ((row.reduce((s, q, c) => s + Number(q.n) * -state[c], 0) % 12) + 12) % 12;
        assert.equal(evalX2(f.text, state), truth, f.text);
      }
    }
  }
  assert.equal(rows, 268 * 14);
  assert.equal(swapped, 1076); // formulas whose back coefficients add up to an odd number
  assert.ok(inexact > 0); // det ±3 rows with thirds are flagged, not "fixed"
});

test("arrow formulas read left to right give the right turn, keep each face together and avoid needless back-first", () => {
  const NAMES = Clock.CLOCKS;
  const PHYS = { Ub: "Db", Db: "Ub", Lb: "Rb", Rb: "Lb", Cb: "Cb" }, TWIN = { DLb: "UL", DRb: "UR", ULb: "DL", URb: "DR" };
  const read = (name, s, x2) => {
    const at = (c) => s[NAMES.indexOf(c)];
    if (name in TWIN) { assert.ok(x2); return (18 - at(TWIN[name])) % 12; }
    return x2 && name in PHYS ? (at(PHYS[name]) + 6) % 12 : at(name);
  };
  let seed = 5;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let checked = 0, thirds = 0;
  for (const set of Clock.PIN_SETS) {
    for (const row of Clock.analyse(set).inv) {
      const whole = row.every((q) => q.isInt());
      for (const x2 of [false, true]) {
        const f = Clock.formatArrows(row, x2);
        assert.equal(f.exact, whole || !x2);
        assert.ok(!f.text.includes("-") && !f.text.includes("12"), f.text);
        const terms = f.text.split(/ [+→] /), ops = f.text.match(/[+→]/g) || [];
        const sides = terms.map((t) => t.endsWith("b")), flips = sides.filter((b, i) => i && b !== sides[i - 1]).length;
        assert.ok(flips <= 1, f.text);
        if (x2 && whole) assert.ok(!flips || !sides[0], f.text); // x2 formulas never need to start on the back
        assert.equal(terms.length, row.filter((q) => !q.isZero()).length);
        if (!f.exact) { thirds++; continue; }
        for (let t = 0; t < 4; t++) {
          const state = NAMES.map(() => Math.floor(rng() * 12));
          let v = 0;
          terms.forEach((term, i) => {
            const m = term.match(/^(?:(\d+)(?:\/(\d+))? )?([A-Za-z]+)$/);
            const x = (m[1] ? +m[1] : 1) / (m[2] ? +m[2] : 1) * read(m[3], state, x2);
            v = i && ops[i - 1] === "→" ? x - v : v + x;
          });
          const truth = row.reduce((s, q, c) => s - q.toNumber() * state[c], 0);
          const off = (((v - truth) % 12) + 12) % 12;
          assert.ok(Math.min(off, 12 - off) < 1e-6, f.text);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 25000 && thirds > 0);
});

test("arrow formulas for known rows", () => {
  const a = Clock.analyse(ORDERS.tommy);
  const memo = (x2) => a.inv.filter((row, col) => !a.intuitive.has(col)).map((row) => Clock.formatArrows(row, x2).text);
  assert.deepEqual(memo(true), ["L → U → Rb → DRb", "Db → Cb", "Rb → Db", "UR → U → C → D → DL + Lb + Rb", "L + R → DR → DLb → Db → Cb → Ub"]);
  assert.equal(memo(false)[0], "Lb + L + UR → U"); // the only positive term is on the front
  const arrows = new Map();
  for (const set of Clock.PIN_SETS) for (const row of Clock.analyse(set).inv) arrows.set(Clock.formatFormulaX2(row).text, Clock.formatArrows(row, true).text);
  assert.equal(arrows.get("- UR + R + URb - Rb - Cb + Lb"), "DR → R → Rb → DRb → Cb → Lb");
  assert.equal(arrows.get("- C + R + D - DR + Db - 2Cb + Lb"), "R → C → D → DR → Db → 2 Cb → Lb");
  // nothing to end on: the distance to 12
  const only = Clock.CLOCKS.map((c) => new Clock.Q(c === "U" || c === "C" ? 1n : 0n));
  assert.equal(Clock.formatArrows(only).text, "U + C → 12");
});

test("formulas are shown with back clocks in lower case", () => {
  assert.equal(Clock.showFormula("U - Ub"), "U - u");
  assert.equal(Clock.showFormula("R → C → D → DR → Db → 2 Cb → Lb"), "R → C → D → DR → d → 2 c → l");
  assert.equal(Clock.showFormula("UL - URb - 2Cb"), "UL - ur - 2c");
  for (const set of Clock.PIN_SETS) for (const row of Clock.analyse(set).inv) {
    for (const t of [Clock.formatFormula(row), Clock.formatFormulaX2(row).text, Clock.formatArrows(row).text, Clock.formatArrows(row, true).text])
      assert.doesNotMatch(Clock.showFormula(t), /b/, t);
  }
});

test("x2 formulas for Tommy's order match the notebook's memx2 output", () => {
  const a = Clock.analyse(ORDERS.tommy);
  const got = a.inv.map((row, col) => (a.intuitive.has(col) ? null : a.formulasX2[col].text)).filter(Boolean);
  // memx2's terms, with the "b" clocks moved after the front clocks (Chris's request), e.g. "U + DRb - L - Rb" -> "U - L + DRb - Rb"
  assert.deepEqual(got, ["U - L + DRb - Rb", "- Db + Cb", "Db - Rb", "- U + UR + C + DL - D + Rb + Lb", "UL - L - R - URb + Db - Cb + Ub"]);
  for (const f of a.formulasX2) { // every x2 formula: no "b" clock before a front clock
    const names = [...f.text.matchAll(/[A-Za-z]+/g)].map((m) => m[0]);
    const firstB = names.findIndex((n) => n.endsWith("b"));
    if (firstB >= 0) assert.ok(names.slice(firstB).every((n) => n.endsWith("b")), f.text);
  }
  const sol = Clock.solve(ORDERS.tommy, TEST_STATE);
  assert.equal(sol.steps[0].frontFormulaX2, "U - L + DRb - Rb");
  assert.equal(sol.steps[0].frontX2Exact, true);
});
