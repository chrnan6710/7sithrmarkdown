/*
 * The pin order filters, shared by the pin order finder (orders.html) and the analyzer (analyzer.html).
 *
 * Two kinds of filter:
 *  - set filters depend only on which seven pin states are used: required / excluded pin states, D-moves and
 *    hiding the determinant ±3 sets. They can be checked on a pin set alone, without the order database.
 *  - order filters depend on the order too: the memo statistics, the pin changes and ending with a slash move.
 *    They (and the sort) need the scored rows that orders-db.js loads.
 *
 * A filter object f: { require, exclude (bit masks over Clock.PIN_STATES), hideThirds, maxD, endSlash,
 * maxMemorized, maxMax, maxSum, maxMean, maxPinMax, maxPinSum (number or null), sort, asc }.
 *
 * Needs clock.js. Exposes window.Filters (or module.exports under node).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./clock.js"));
  else root.Filters = factory(root.Clock);
})(typeof self !== "undefined" ? self : this, function (Clock) {
  "use strict";
  const PINS = Clock.PIN_STATES;
  const PIN_INDEX = Object.fromEntries(PINS.map((p, i) => [p, i]));
  const BS = PIN_INDEX.BS, FS = PIN_INDEX.FS;
  // Pin states whose front move is on a D wheel (as scripts/build-orders.js counts d_moves).
  const D_PINS = new Set(["U", "D", "DL", "DR", "dl", "dr"]);

  // Number fields: form id -> URL key. maxD is a set filter, the rest are order filters.
  const NUM_PARAMS = { maxMemorized: "memorized", maxMax: "maxmemo", maxSum: "memo", maxMean: "mean", maxD: "d", maxPinMax: "pinstep", maxPinSum: "pins" };
  const NUM_IDS = Object.keys(NUM_PARAMS);
  const ORDER_NUM_IDS = NUM_IDS.filter((id) => id !== "maxD");
  const SORTS = ["sum", "memorized", "mean", "max", "min", "d", "pinSum", "pinMax"];
  // Every URL key that holds a filter, for "does this URL say anything about filters?"
  const URL_KEYS = ["require", "exclude", "endslash", "hidethirds", "sort", "dir", "memorised", ...Object.values(NUM_PARAMS)];

  function empty() {
    const f = { require: 0, exclude: 0, hideThirds: false, endSlash: false, sort: "sum", asc: true };
    for (const id of NUM_IDS) f[id] = null;
    return f;
  }
  const maskOf = (pins) => pins.reduce((m, p) => m | (1 << PIN_INDEX[p]), 0);

  /** True when any order filter, or a sort other than the default, is set. */
  function hasOrderFilters(f) {
    return f.endSlash || ORDER_NUM_IDS.some((id) => f[id] !== null) || f.sort !== "sum" || !f.asc;
  }
  /** True when any set filter is set. */
  function hasSetFilters(f) { return !!(f.require || f.exclude || f.hideThirds || f.maxD !== null); }

  // ---------- set filters ----------
  const thirdsCache = new Map(); // pin mask -> whether the set has determinant ±3
  function isThirds(pins) {
    const m = maskOf(pins);
    if (!thirdsCache.has(m)) {
      const a = Clock.analyse(pins);
      thirdsCache.set(m, !(a.ok && (a.det.n === 1n || a.det.n === -1n)));
    }
    return thirdsCache.get(m);
  }
  const dMoves = (pins) => pins.filter((p) => D_PINS.has(p)).length;
  /** Does a pin set (or an order of it) pass the set filters? */
  function setPasses(pins, f) {
    const m = maskOf(pins);
    if ((m & f.require) !== f.require || (m & f.exclude) !== 0) return false;
    if (f.maxD !== null && dMoves(pins) > f.maxD) return false;
    if (f.hideThirds && isThirds(pins)) return false;
    return true;
  }

  // ---------- order filters, on row i of the database d (orders-db.js) ----------
  /** Does row i pass the order filters? (Set filters are not checked here.) */
  function rowPasses(d, i, f) {
    if (f.endSlash) { const last = d.pins[i * 7 + 6]; if (last !== BS && last !== FS) return false; }
    if (f.maxMemorized !== null && d.stMem[i] > f.maxMemorized) return false;
    if (f.maxMax !== null && d.stMax[i] > f.maxMax) return false;
    if (f.maxSum !== null && d.stSum[i] > f.maxSum) return false;
    if (f.maxMean !== null && d.stMem[i] && d.stSum[i] / d.stMem[i] > f.maxMean + 1e-9) return false;
    if (f.maxPinMax !== null && d.stPinMax[i] > f.maxPinMax) return false;
    if (f.maxPinSum !== null && d.stPinSum[i] > f.maxPinSum) return false;
    return true;
  }
  /** Does row i pass every filter? (What the finder shows.) */
  function rowPassesAll(d, i, f) {
    const m = d.pinMask[i];
    if ((m & f.require) !== f.require || (m & f.exclude) !== 0) return false;
    if (f.maxD !== null && d.stD[i] > f.maxD) return false;
    if (f.hideThirds && d.sets[d.setNo[i] - 1].thirds) return false;
    return rowPasses(d, i, f);
  }
  /** The sort key of row i (an integer; mean is kept to three decimals). */
  function keyFor(d, i, by) {
    switch (by) {
      case "sum": return d.stSum[i];
      case "memorized": return d.stMem[i];
      case "mean": return d.stMem[i] ? Math.round((d.stSum[i] / d.stMem[i]) * 1000) : 0;
      case "max": return d.stMax[i];
      case "min": return d.stMin[i];
      case "d": return d.stD[i];
      case "pinSum": return d.stPinSum[i];
      case "pinMax": return d.stPinMax[i];
    }
    return 0;
  }
  const IDX_BITS = 2097152; // 2^21 > 1,370,880 rows: sort key and row index packed into one float
  const KMAX = 100000;
  /** Sort row numbers by f.sort and f.asc (ties by row number). Returns a Float64Array of packed keys; row = key % IDX_BITS. */
  function sortRows(d, rows, f, count = rows.length) {
    const keys = new Float64Array(count);
    for (let r = 0; r < count; r++) { const i = rows[r], k = keyFor(d, i, f.sort); keys[r] = (f.asc ? k : KMAX - k) * IDX_BITS + i; }
    return keys.sort();
  }
  const rowOf = (packed) => packed % IDX_BITS;
  /** The row of an order (an array of 7 pin states) in the database, or -1. */
  function findRow(d, order) {
    const m = maskOf(order);
    const want = order.map((p) => PIN_INDEX[p]);
    for (const s of d.sets) {
      const base = (s.n - 1) * 5040;
      if (d.pinMask[base] !== m) continue;
      for (let i = base; i < base + 5040; i++) {
        let k = 0;
        while (k < 7 && d.pins[i * 7 + k] === want[k]) k++;
        if (k === 7) return i;
      }
    }
    return -1;
  }
  /** The rows of the set an order (or pin set) belongs to: [first, end). */
  function setRows(d, pins) {
    const m = maskOf(pins);
    for (const s of d.sets) { const base = (s.n - 1) * 5040; if (d.pinMask[base] === m) return [base, base + 5040]; }
    return [0, 0];
  }

  // ---------- URL ----------
  function hasParams(p) { return URL_KEYS.some((k) => p.has(k)); }
  function readParams(p) {
    const f = empty();
    const pinsOf = (key) => (p.get(key) || "").split(/[\s,]+/).filter(Boolean).map(Clock.pinFromLabel).filter((x) => x in PIN_INDEX);
    f.require = maskOf(pinsOf("require"));
    f.exclude = maskOf(pinsOf("exclude")) & ~f.require;
    f.endSlash = p.get("endslash") === "1";
    f.hideThirds = p.get("hidethirds") === "1";
    for (const id of NUM_IDS) {
      let v = p.get(NUM_PARAMS[id]);
      if (v === null && id === "maxMemorized") v = p.get("memorised"); // older links used the British spelling
      if (v !== null && v.trim() !== "" && !isNaN(Number(v))) f[id] = Number(v);
    }
    const sort = p.get("sort");
    if (SORTS.includes(sort)) f.sort = sort;
    f.asc = p.get("dir") !== "desc";
    return f;
  }
  /** Add f to URL parameters p. With orders = false, only the set filters are written. */
  function writeParams(f, p, orders = true) {
    const names = (mask) => PINS.filter((_, i) => mask & (1 << i)).map(Clock.pinLabel).join(" ");
    if (f.require) p.set("require", names(f.require));
    if (f.exclude) p.set("exclude", names(f.exclude));
    if (orders && f.endSlash) p.set("endslash", "1");
    if (f.hideThirds) p.set("hidethirds", "1");
    for (const id of NUM_IDS) if (f[id] !== null && (orders || id === "maxD")) p.set(NUM_PARAMS[id], String(f[id]));
    if (orders && f.sort !== "sum") p.set("sort", f.sort);
    if (orders && !f.asc) p.set("dir", "desc");
    return p;
  }

  // ---------- kept for this tab, so the finder and the analyzer share their filters ----------
  const SAVED = "clock7.filters";
  function save(f) { try { sessionStorage.setItem(SAVED, writeParams(f, new URLSearchParams()).toString()); } catch (e) {} }
  /** The filters from the URL if it has any, else the ones saved in this tab. */
  function load(p) {
    if (hasParams(p)) return readParams(p);
    let saved = null; try { saved = sessionStorage.getItem(SAVED); } catch (e) {}
    return readParams(new URLSearchParams(saved || ""));
  }

  // ---------- the form (both pages use the same element ids) ----------
  /**
   * Wire up the filter form: the required/excluded chips (#chips), #hideThirds, #endSlash, the number fields,
   * #sortBy, #dir, and the buttons #clearFilters (every filter) and #clearOrderFilters (only the order filters and
   * the sort), where the page has them. onChange(kind) is called with "set", "order" or "all" for what changed.
   * Returns { get(), set(f) }.
   */
  function mountForm({ $, onChange }) {
    const chipState = new Array(14).fill(0); // 0 neutral, 1 require, 2 exclude
    const chips = [];
    let asc = true;
    const setChip = (i, v) => { chipState[i] = v; chips[i].className = "chip" + (v === 1 ? " require" : v === 2 ? " exclude" : ""); };
    PINS.forEach((p, i) => {
      const b = document.createElement("span"); b.className = "chip"; b.textContent = Clock.pinLabel(p); b.setAttribute("role", "button"); b.tabIndex = 0;
      const cycle = () => { setChip(i, (chipState[i] + 1) % 3); onChange("set"); };
      b.addEventListener("click", cycle);
      b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(); } });
      $("chips").appendChild(b); chips.push(b);
    });
    const showDir = () => { $("dir").textContent = asc ? "Ascending ↑" : "Descending ↓"; };
    function get() {
      const f = empty();
      chipState.forEach((s, i) => { if (s === 1) f.require |= 1 << i; else if (s === 2) f.exclude |= 1 << i; });
      f.hideThirds = $("hideThirds").checked; f.endSlash = $("endSlash").checked;
      for (const id of NUM_IDS) { const v = $(id).value.trim(); f[id] = v === "" || isNaN(Number(v)) ? null : Number(v); }
      f.sort = $("sortBy").value; f.asc = asc;
      return f;
    }
    function set(f) {
      for (let i = 0; i < 14; i++) setChip(i, f.require & (1 << i) ? 1 : f.exclude & (1 << i) ? 2 : 0);
      $("hideThirds").checked = f.hideThirds; $("endSlash").checked = f.endSlash;
      for (const id of NUM_IDS) $(id).value = f[id] === null ? "" : String(f[id]);
      $("sortBy").value = f.sort; asc = f.asc; showDir();
    }
    let timer = null;
    const debounced = (kind) => () => { clearTimeout(timer); timer = setTimeout(() => onChange(kind), 150); };
    for (const id of NUM_IDS) $(id).addEventListener("input", debounced(id === "maxD" ? "set" : "order"));
    $("hideThirds").addEventListener("change", () => onChange("set"));
    $("endSlash").addEventListener("change", () => onChange("order"));
    $("sortBy").addEventListener("change", () => onChange("order"));
    $("dir").addEventListener("click", () => { asc = !asc; showDir(); onChange("order"); });
    const clearAll = $("clearFilters"), clearOrder = $("clearOrderFilters");
    if (clearAll) clearAll.addEventListener("click", () => { set(empty()); onChange("all"); });
    if (clearOrder) clearOrder.addEventListener("click", () => {
      const f = get(), e = empty();
      set({ ...e, require: f.require, exclude: f.exclude, hideThirds: f.hideThirds, maxD: f.maxD });
      onChange("order");
    });
    return { get, set };
  }

  return {
    PINS, PIN_INDEX, NUM_PARAMS, NUM_IDS, ORDER_NUM_IDS, SORTS, empty, maskOf, dMoves, isThirds,
    hasOrderFilters, hasSetFilters, setPasses, rowPasses, rowPassesAll, keyFor, sortRows, rowOf, findRow, setRows,
    hasParams, readParams, writeParams, save, load, mountForm,
  };
});
