// Checks for docs/filters.js, the pin order filters shared by the pin order finder and the analyzer.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Clock = require("../docs/clock.js");
const Filters = require("../docs/filters.js");

const DIR = path.join(__dirname, "..", "docs", "data", "orders");
const SETS = fs.readFileSync(path.join(DIR, "sets.csv"), "utf8").trim().split("\n").slice(1).map((line) => {
  const c = line.split(",");
  return { n: +c[0], pins: c[1].split(" "), det: parseInt(c[2], 10), d: +c[3] };
});

// The same arrays orders-db.js builds in the browser, for a few sets (row numbers as in the full database).
function loadDb(setNos) {
  const N = SETS.length * 5040;
  const d = {
    N, sets: SETS.map((s) => ({ n: s.n, pins: s.pins.join(" "), det: s.det, thirds: Math.abs(s.det) !== 1 })),
    pins: new Uint8Array(N * 7), pinMask: new Uint16Array(N), setNo: new Uint16Array(N),
    stMin: new Uint8Array(N), stMax: new Uint8Array(N), stSum: new Uint8Array(N), stMem: new Uint8Array(N),
    stD: new Uint8Array(N), stPinSum: new Uint8Array(N), stPinMax: new Uint8Array(N),
  };
  const csv = {};
  for (const n of setNos) {
    const lines = fs.readFileSync(path.join(DIR, String(n).padStart(3, "0") + ".csv"), "utf8").trim().split("\n").slice(1);
    csv[n] = lines.map((l) => l.split(","));
    lines.forEach((line, k) => {
      const r = (n - 1) * 5040 + k, c = line.split(","), names = c[0].split(" ");
      names.forEach((p, j) => { d.pins[r * 7 + j] = Filters.PIN_INDEX[p]; d.pinMask[r] |= 1 << Filters.PIN_INDEX[p]; });
      d.setNo[r] = n;
      [d.stMin[r], d.stMax[r], d.stSum[r], d.stMem[r], d.stD[r], d.stPinSum[r], d.stPinMax[r]] = c.slice(1).map(Number);
    });
  }
  return { d, csv };
}

test("set filters: D-moves and det ±3 agree with sets.csv for all 272 sets", () => {
  assert.equal(SETS.length, Clock.PIN_SETS.length);
  SETS.forEach((s, k) => {
    assert.deepEqual(s.pins, Clock.PIN_SETS[k]);
    assert.equal(Filters.dMoves(s.pins), s.d);
    assert.equal(Filters.isThirds(s.pins), Math.abs(s.det) !== 1);
  });
  const f = Filters.empty();
  assert.equal(SETS.filter((s) => Filters.setPasses(s.pins, { ...f, hideThirds: true })).length, 268);
  assert.equal(SETS.filter((s) => Filters.setPasses(s.pins, { ...f, maxD: 2 })).length, SETS.filter((s) => s.d <= 2).length);
  const req = Filters.maskOf(["dl"]), exc = Filters.maskOf(["FS"]);
  assert.equal(SETS.filter((s) => Filters.setPasses(s.pins, { ...f, require: req, exclude: exc })).length,
    SETS.filter((s) => s.pins.includes("dl") && !s.pins.includes("FS")).length);
  // an order of a set passes exactly when the set does
  assert.equal(Filters.setPasses("dl R DR BS UL L ur".split(" "), { ...f, maxD: 2 }), Filters.dMoves("dl R DR BS UL L ur".split(" ")) <= 2);
});

test("order filters and sort agree with filtering the CSV directly", () => {
  const nos = [1, 56, 200];
  const { d, csv } = loadDb(nos);
  const f = { ...Filters.empty(), maxMemorized: 7, maxPinMax: 3, endSlash: true, sort: "pinSum", asc: false };
  const rows = [];
  for (const n of nos) { const [a, b] = Filters.setRows(d, SETS[n - 1].pins); assert.equal(b - a, 5040); for (let i = a; i < b; i++) if (Filters.rowPasses(d, i, f)) rows.push(i); }
  const direct = nos.flatMap((n) => csv[n].filter((c) => +c[4] <= 7 && +c[7] <= 3 && /(BS|FS)$/.test(c[0])));
  assert.equal(rows.length, direct.length);
  assert.ok(rows.length > 0);
  const sorted = Array.from(Filters.sortRows(d, rows, f), Filters.rowOf);
  for (let j = 1; j < sorted.length; j++) assert.ok(d.stPinSum[sorted[j - 1]] >= d.stPinSum[sorted[j]]);
  // mean is compared with the cap, not rounded first
  const mean = { ...Filters.empty(), maxMean: 4 };
  let n = 0; for (const i of rows) if (Filters.rowPasses(d, i, mean)) n++;
  assert.equal(n, rows.filter((i) => d.stSum[i] / d.stMem[i] <= 4).length);
});

test("findRow finds an order's own row", () => {
  const { d } = loadDb([56]);
  const connor = "ul R UR dr L DL FS".split(" ");
  const i = Filters.findRow(d, connor);
  assert.equal(d.setNo[i], 56);
  assert.deepEqual(Array.from(d.pins.subarray(i * 7, i * 7 + 7), (k) => Clock.PIN_STATES[k]), connor);
});

test("URL parameters round-trip, and old finder links still read", () => {
  const f = { ...Filters.empty(), require: Filters.maskOf(["dl", "BS"]), exclude: Filters.maskOf(["FS"]), hideThirds: true, endSlash: true,
    maxMemorized: 6, maxMean: 3.5, maxD: 2, sort: "memorized", asc: false };
  const p = Filters.writeParams(f, new URLSearchParams());
  assert.deepEqual(Filters.readParams(new URLSearchParams(p.toString())), f);
  assert.ok(Filters.hasParams(p) && Filters.hasOrderFilters(f) && Filters.hasSetFilters(f));
  // set filters only
  const s = Filters.readParams(Filters.writeParams(f, new URLSearchParams(), false));
  assert.equal(s.maxD, 2); assert.equal(s.maxMemorized, null); assert.equal(s.endSlash, false); assert.equal(s.sort, "sum");
  assert.ok(!Filters.hasOrderFilters(s));
  const old = Filters.readParams(new URLSearchParams("require=dl+\\&exclude=/&memorised=6&sort=memorized&dir=desc"));
  assert.equal(old.require, Filters.maskOf(["dl", "BS"])); assert.equal(old.exclude, Filters.maskOf(["FS"]));
  assert.equal(old.maxMemorized, 6); assert.equal(old.sort, "memorized"); assert.equal(old.asc, false);
  assert.ok(!Filters.hasParams(new URLSearchParams("scramble=x&orders=a")));
});
