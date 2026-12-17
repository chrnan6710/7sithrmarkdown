/*
 * The "Scramble" and "Clock state" cards shared by the Solver and the Analyzer, plus the x2 and arrow notation
 * switches in the nav.
 *
 *   const faces = ClockFaces.mount({ scrambleCard, facesCard, onChange, onX2, onArrows });
 *
 * The cards' markup is written into the two given <section> elements. onChange() is called whenever the clock,
 * the hold, the scramble switch or x2 mode changes; onX2() additionally when x2 mode is switched.
 * onArrows() and then onChange() are called when arrow notation is switched.
 *
 * The faces (scramble text, dials, hold, "Extra y2" switch) are kept in the URL by the page (faces.addParams),
 * copied into the links to the other pages (<a data-keep-faces>), and saved for this tab in sessionStorage, so
 * moving between the Solver and the Analyzer keeps them.
 */
(function (root) {
  "use strict";
  const FRONT_LAYOUT = ["UL", "U", "UR", "L", "C", "R", "DL", "D", "DR"];
  // Back face as seen after a y2: corners are the front corners mirrored and geared (hour = -front hour).
  const BACK_LAYOUT = ["UR*", "Ub", "UL*", "Lb", "Cb", "Rb", "DR*", "Db", "DL*"];
  const NS = "http://www.w3.org/2000/svg";
  const FACE_KEYS = ["scramble", "state", "front", "rot"];
  const SAVED = "clock7.faces";

  const SCRAMBLE_HTML = `
      <div class="scramble-head"><h2>Scramble</h2><button id="generate" title="Write a WCA scramble that gives the faces shown into the Scramble box">Write scramble from state</button></div>
      <label for="scramble">WCA notation, e.g. <code>UR2+ DR3- … y2 U5+ …</code></label>
      <textarea id="scramble" spellcheck="false" placeholder="UR3- DR4- DL3+ UL6+ U1+ R1- D5+ L2- ALL6+ y2 U3- R1- D1- L3- ALL5-"></textarea>
      <div class="row">
        <button class="primary" id="apply">Apply scramble</button>
        <button id="random">Random scramble</button>
        <button id="reset">Reset to solved</button>
      </div>
      <div class="row">
        <button class="switch" id="endFront" role="switch" aria-checked="false" aria-labelledby="endFrontLbl" title="Off: the faces show the clock as it is when the scramble ends. On: you do one more y2 after the scramble, so the faces show the original front. Applies to Apply scramble and Write scramble from state; flipping this doesn't change the faces."><span class="knob"></span></button>
        <span class="switch-label" id="endFrontLbl">Extra y2 after scrambling</span>
      </div>
      <div class="msg" id="scrambleMsg"></div>`;

  const FACES_HTML = `
      <div class="card-head"><span></span><h2>Clock state<span id="holdName"></span></h2><span></span></div>
      <div class="faces">
        <div class="face">
          <div class="title">Front</div>
          <div class="clockgrid" id="front"></div>
        </div>
        <div class="face">
          <div class="title" id="backTitle">Back (y2)</div>
          <div class="clockgrid" id="back"></div>
        </div>
      </div>
      <div class="row rotate">
        <button id="rotY" title="Flip the clock over its vertical axis (y2)">⬌ y2</button>
        <button id="rotX" title="Flip the clock over its horizontal axis (x2)">⬍ x2</button>
        <button id="rotCW" title="Spin the clock 90° clockwise (z)">↻ z</button>
        <button id="rotCCW" title="Spin the clock 90° anticlockwise (z')">↺ z'</button>
        <button id="rotReset" title="Hold the clock upright again">Reset</button>
      </div>
      <div class="msg" id="stateMsg">Tap or drag a dial to set its hand; arrow keys and digits work too. Dashed back corners are geared to the front ones.</div>`;

  function setMsg(id, text, cls) { const el = document.getElementById(id); el.textContent = text; el.className = "msg" + (cls ? " " + cls : ""); }

  function mount({ scrambleCard, facesCard, onChange = () => {}, onX2 = () => {}, onArrows = () => {} }) {
    scrambleCard.innerHTML = SCRAMBLE_HTML;
    facesCard.innerHTML = FACES_HTML;
    const $ = (id) => document.getElementById(id);
    const idx = (name) => Clock.CLOCKS.indexOf(name);

    const state = new Array(14).fill(0); // the clock upright, as the scramble leaves it
    // Off (default): the clock stays turned over after the scramble's y2, so the old back is shown as the front.
    let endFront = false;
    // x2 mode: the back is viewed after turning the clock over the horizontal axis (upside down); shared with the finder
    let x2 = true;
    // Arrow notation: formulas written with → and + (Clock.formatArrows) instead of + and -; shared with the finder
    let arrows = true;
    // How the clock is held: y2 (0/1) then z (0-3 quarter turns clockwise). The faces show `held`, the clock as held.
    let hold = { y2: 0, z: 0 };
    let held = state.slice();
    const dials = [];

    function svgEl(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

    function buildDial(container, name) {
      const linked = name.endsWith("*");
      const base = linked ? name.slice(0, -1) : name;
      const el = document.createElement("div");
      el.className = "dial" + (linked ? " linked" : "");
      el.tabIndex = 0; el.setAttribute("role", "slider"); el.setAttribute("aria-valuemin", 0); el.setAttribute("aria-valuemax", 11);
      el.setAttribute("aria-label", linked ? base + " seen from the back" : base);
      el.title = linked ? base + " corner seen from the back (geared to the front " + base + ")" : base;
      const svg = svgEl("svg", { viewBox: "0 0 100 100" });
      svg.appendChild(svgEl("circle", { class: "face-bg", cx: 50, cy: 50, r: 46 }));
      for (let hh = 0; hh < 12; hh++) {
        const a = (hh * 30 * Math.PI) / 180;
        svg.appendChild(svgEl("line", { class: "tick", x1: 50 + 40 * Math.sin(a), y1: 50 - 40 * Math.cos(a), x2: 50 + 35 * Math.sin(a), y2: 50 - 35 * Math.cos(a) }));
      }
      // The clock's own 12, drawn over the plain tick where it points; render() turns it with the hold.
      const twelve = svgEl("line", { class: "tick twelve", x1: 50, y1: 10, x2: 50, y2: 19 });
      svg.appendChild(twelve);
      const hand = svgEl("line", { class: "hand", x1: 50, y1: 50, x2: 50, y2: 20 });
      svg.appendChild(hand);
      svg.appendChild(svgEl("circle", { class: "hub", cx: 50, cy: 50, r: 5 }));
      el.appendChild(svg);
      const lbl = document.createElement("span"); lbl.className = "lbl"; lbl.textContent = base; el.appendChild(lbl);
      const hourLbl = document.createElement("span"); hourLbl.className = "hour"; el.appendChild(hourLbl);
      container.appendChild(el);

      const i = idx(base);
      const back = container.id === "back";
      // Back clocks are labelled as in the formulas: lower case, and in x2 mode by where they sit in that view.
      // The geared corners are only in the formulas in x2 mode; otherwise they keep the front corner's name.
      const rename = () => {
        if (!back) return;
        if (linked) {
          const twin = x2 ? Clock.showFormula(Clock.X2_TWIN[base]) : "";
          lbl.textContent = twin || base;
          el.title = (twin ? twin + ": " : "") + base + " corner seen from the back (geared to the front " + base + ")";
          return;
        }
        const name = Clock.showFormula(x2 ? Clock.X2_NAME[base] : base);
        lbl.textContent = name; el.title = name + " (back)"; el.setAttribute("aria-label", name.toUpperCase() + " on the back");
      };
      const shown = () => (linked ? (12 - held[i]) % 12 : held[i]); // as the dial's printed face shows it
      const setShown = (hour) => {
        finishSpin(); // an edit during a quarter turn goes to the clock now at this spot
        hour = ((hour % 12) + 12) % 12;
        if (hour === shown()) return; // a drag fires many times an hour; only a new hour is a change
        const h = held.slice(); h[i] = linked ? (12 - hour) % 12 : hour;
        setMsg("scrambleMsg", ""); setState(Clock.unrotateState(h, hold.y2, hold.z)); changed();
      };
      // in x2 mode the back dials are drawn upside down, so what the viewer reads is 6 off the printed face
      const view = () => (back && x2 ? (shown() + 6) % 12 : shown());
      const setView = (hour) => setShown(back && x2 ? hour - 6 : hour);
      const fromPointer = (ev) => {
        const r = el.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
        if (dx * dx + dy * dy < 16) return; // ignore the very centre
        const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
        setView(Math.round(((deg + 360) % 360) / 30));
      };
      let dragging = false;
      el.addEventListener("pointerdown", (ev) => { dragging = true; el.setPointerCapture(ev.pointerId); el.focus(); fromPointer(ev); ev.preventDefault(); });
      el.addEventListener("pointermove", (ev) => { if (dragging) fromPointer(ev); });
      el.addEventListener("pointerup", () => { dragging = false; });
      el.addEventListener("pointercancel", () => { dragging = false; });
      el.addEventListener("wheel", (ev) => { ev.preventDefault(); setShown(shown() + (ev.deltaY < 0 ? 1 : -1)); }, { passive: false });
      el.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowUp" || ev.key === "ArrowRight") { setShown(shown() + 1); ev.preventDefault(); }
        else if (ev.key === "ArrowDown" || ev.key === "ArrowLeft") { setShown(shown() - 1); ev.preventDefault(); }
        else if (/^[0-9]$/.test(ev.key)) { setView(parseInt(ev.key, 10)); ev.preventDefault(); }
        else if (ev.key === "Home") { setShown(0); ev.preventDefault(); }
      });
      dials.push({ el, hand, twelve, hourLbl, shown, view, back, rename });
    }
    function render() {
      held = Clock.rotateState(state, hold.y2, hold.z);
      const name = Clock.holdName(hold.y2, hold.z);
      $("holdName").textContent = name ? " (" + name + ")" : "";
      for (const d of dials) {
        const hr = d.shown(), seen = d.view();
        d.hand.setAttribute("transform", "rotate(" + hr * 30 + " 50 50)");
        // Held at z, the clock's own 12 is at 3z o'clock on the front and -3z on the back (seen from the back).
        // In x2 mode the back grid is drawn turned 180°, which carries this tick round with it.
        d.twelve.setAttribute("transform", "rotate(" + (d.back ? -90 : 90) * hold.z + " 50 50)");
        d.el.setAttribute("aria-valuenow", seen);
        d.hourLbl.textContent = seen === 0 ? "12" : seen;
      }
    }
    for (const n of FRONT_LAYOUT) buildDial($("front"), n);
    for (const n of BACK_LAYOUT) buildDial($("back"), n);

    function setState(s) { finishSpin(); for (let i = 0; i < 14; i++) state[i] = ((s[i] % 12) + 12) % 12; render(); }
    function renderSwitch() { $("endFront").setAttribute("aria-checked", endFront ? "true" : "false"); }
    function renderX2() {
      $("x2").setAttribute("aria-checked", x2 ? "true" : "false");
      $("back").classList.toggle("x2", x2);
      for (const d of dials) d.rename();
      $("backTitle").textContent = x2 ? "Back (x2)" : "Back (y2)";
      render();
    }

    /** The faces as URL parameters (scramble, state, front, rot), without x2, which is remembered on its own. */
    function faceParams() {
      const p = new URLSearchParams();
      const text = $("scramble").value.trim();
      if (text) p.set("scramble", text);
      if (state.some((h) => h !== 0)) p.set("state", state.join(","));
      if (endFront) p.set("front", "1");
      const hn = Clock.holdName(hold.y2, hold.z);
      if (hn) p.set("rot", hn);
      return p;
    }
    // Keep the faces for the other pages: in this tab's storage and in the links to them.
    function persist() {
      const qs = faceParams().toString();
      try { sessionStorage.setItem(SAVED, qs); } catch (e) {}
      for (const a of document.querySelectorAll("a[data-keep-faces]")) a.href = a.getAttribute("href").split("?")[0] + (qs ? "?" + qs : "");
    }
    function changed() { persist(); onChange(); }

    function applyScramble() {
      try {
        let s = Clock.parseScramble($("scramble").value);
        if (!endFront) s = Clock.flipState(s); // the clock stays turned over after the y2
        setState(s); setMsg("scrambleMsg", "Scramble applied to the faces.", "ok");
      }
      catch (e) { setMsg("scrambleMsg", e.message, "bad"); }
    }
    $("apply").addEventListener("click", () => { applyScramble(); changed(); });
    $("scramble").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); applyScramble(); changed(); } });
    $("scramble").addEventListener("input", changed);
    $("random").addEventListener("click", () => { $("scramble").value = Clock.randomScramble(); applyScramble(); changed(); });
    // The scramble that gives the faces shown (wcagen in the notebook), ending on the side the switch says.
    $("generate").addEventListener("click", () => {
      $("scramble").value = Clock.generateScramble(state, endFront);
      setMsg("scrambleMsg", "Scramble written from the faces.", "ok");
      changed();
    });
    // back to a solved clock, held upright
    $("reset").addEventListener("click", () => { finishSpin(); $("scramble").value = ""; hold = { y2: 0, z: 0 }; setState(new Array(14).fill(0)); setMsg("scrambleMsg", ""); changed(); });
    // The switch only says how scrambles are applied and generated; the faces stay as they are.
    $("endFront").addEventListener("click", () => {
      endFront = !endFront; renderSwitch();
      setMsg("scrambleMsg", endFront ? "Now doing an extra y2 after the scramble." : "No extra y2 after the scramble.", "ok");
      changed();
    });
    $("endFrontLbl").addEventListener("click", () => $("endFront").click());
    // x2 mode: remembered across pages (localStorage) and in the URL (x2=0 when off; on by default)
    $("x2").addEventListener("click", () => {
      finishSpin();
      x2 = !x2;
      try { localStorage.setItem("clock7.x2", x2 ? "1" : "0"); } catch (e) {}
      renderX2(); onX2(); changed();
    });
    $("x2Lbl").addEventListener("click", () => $("x2").click());
    // Arrow notation: remembered the same way (arrows=0 when off; on by default)
    function renderArrows() { $("arrows").setAttribute("aria-checked", arrows ? "true" : "false"); }
    $("arrows").addEventListener("click", () => {
      arrows = !arrows;
      try { localStorage.setItem("clock7.arrows", arrows ? "1" : "0"); } catch (e) {}
      renderArrows(); onArrows(); changed();
    });
    $("arrowsLbl").addEventListener("click", () => $("arrows").click());
    // Turning the clock in your hands: from y2^a z^b, a y2 gives y2^(a+1) z^(-b), an x2 (= y2 z2) gives y2^(a+1) z^(2-b).
    // next(hold) gives the new hold; a quarter turn still running is finished first.
    function turnClock(next) { finishSpin(); hold = next(hold); render(); changed(); }
    $("rotY").addEventListener("click", () => flipClock((h) => ({ y2: 1 - h.y2, z: (4 - h.z) % 4 }), "Y"));
    $("rotX").addEventListener("click", () => flipClock((h) => ({ y2: 1 - h.y2, z: (6 - h.z) % 4 }), "X"));
    $("rotCW").addEventListener("click", () => spinClock(1));
    $("rotCCW").addEventListener("click", () => spinClock(-1));
    $("rotReset").addEventListener("click", () => turnClock(() => ({ y2: 0, z: 0 })));

    // A quarter turn is animated like turning the real puzzle: the front grid turns 90° (the back, seen from behind,
    // turns the other way), so each dial travels to its new spot and spins. The labels and hour numbers counter-rotate
    // about the grid's centre with the same timing, so they stay put and upright. At the end the faces are redrawn for
    // the new hold, which is exactly what the turned grids show (Z_PERM moves UL to UR, readings +3 on the front).
    let spin = null; // { next, timer, els }
    const SPIN = "transform 0.45s ease-in-out";
    function spinClock(dir) {
      finishSpin();
      const next = { y2: hold.y2, z: (hold.z + dir + 4) % 4 };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { hold = next; render(); changed(); return; }
      const parts = []; // [element, start transform, end transform]
      for (const [grid, theta] of [[$("front"), 90 * dir], [$("back"), -90 * dir]]) {
        const flipped = grid.classList.contains("x2"); // the back seen after an x2, already turned 180°
        parts.push([grid, flipped ? "rotate(180deg) rotate(0deg)" : "rotate(0deg)", (flipped ? "rotate(180deg) " : "") + "rotate(" + theta + "deg)"]);
        const gx = grid.clientWidth / 2, gy = grid.clientHeight / 2;
        for (const lbl of grid.querySelectorAll(".lbl, .hour")) {
          const dial = lbl.parentElement;
          const ox = gx - (dial.offsetLeft + lbl.offsetLeft), oy = gy - (dial.offsetTop + lbl.offsetTop); // grid centre, in the label's own box
          lbl.style.transformOrigin = ox + "px " + oy + "px";
          // on the x2 back the CSS turns each label 180° about its own centre c; written out about the grid centre g
          const cx = lbl.offsetWidth / 2, cy = lbl.offsetHeight / 2;
          const base = flipped ? " translate(" + (cx - ox) + "px, " + (cy - oy) + "px) rotate(180deg) translate(" + (ox - cx) + "px, " + (oy - cy) + "px)" : "";
          parts.push([lbl, "rotate(0deg)" + base, "rotate(" + -theta + "deg)" + base]);
        }
      }
      for (const [el, start] of parts) { el.style.transition = "none"; el.style.transform = start; }
      void $("front").offsetWidth; // start from there
      for (const [el, , end] of parts) { el.style.transition = SPIN; el.style.transform = end; }
      const mine = spin = { next, els: parts.map((p) => p[0]), timer: setTimeout(finishSpin, 600) };
      $("front").addEventListener("transitionend", function done(ev) {
        if (ev.target !== ev.currentTarget) return;
        ev.currentTarget.removeEventListener("transitionend", done);
        if (spin === mine) finishSpin(); // not a later turn's
      });
    }
    // Ends whichever turn is running (spin or flip), applying its hold if that hasn't happened yet.
    function finishSpin() {
      if (!spin) return;
      const { next, els, timer, cleanup } = spin;
      spin = null; clearTimeout(timer);
      clearInline(els);
      if (cleanup) cleanup(); // first, so the travelling copies are gone whatever the page's onChange does
      if (next) { hold = next; render(); changed(); }
    }
    function clearInline(els) {
      for (const el of els) { el.style.transition = "none"; el.style.transform = ""; el.style.transformOrigin = ""; }
      void $("front").offsetWidth;
      for (const el of els) el.style.transition = "";
    }

    // y2 / x2 turn the clock over, so the dials travel across between the faces. The Back panel is drawn as the clock
    // looks after its own flip (y2, or x2 in x2 mode): for that flip the panels swap slot for slot; the other flip is
    // that one then z2, so each image also turns half round and lands at the opposite slot. Copies of the dial faces
    // make the trip over the card while the real dials (and the labels and hour numbers) stay put; at the end the
    // real dials are drawn for the new hold, which is exactly what the copies show.
    const TRAVEL = 600;
    function flipClock(nextOf, axis) {
      finishSpin();
      const next = nextOf(hold);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate) { hold = next; render(); changed(); return; }
      const half = (axis === "Y") === x2; // the other flip than the Back panel's: turn half round, opposite slot
      const card = $("front").closest(".card") || facesCard;
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      const base = card.getBoundingClientRect();
      // every dial's on-screen box, angle and slot, per panel
      const panels = [$("front"), $("back")].map((grid) => {
        const turned = grid.classList.contains("x2") ? 180 : 0;
        const ds = [...grid.querySelectorAll(".dial")].map((el) => ({ el, svg: el.querySelector("svg"), r: el.getBoundingClientRect(), turned }));
        const xs = [...new Set(ds.map((d) => Math.round(d.r.left)))].sort((p, q) => p - q);
        const ys = [...new Set(ds.map((d) => Math.round(d.r.top)))].sort((p, q) => p - q);
        for (const d of ds) { d.col = xs.indexOf(Math.round(d.r.left)); d.row = ys.indexOf(Math.round(d.r.top)); }
        return ds;
      });
      const at = (ds, row, col) => ds.find((d) => d.row === row && d.col === col);
      for (const [p, ds] of panels.entries()) for (const d of ds) d.to = half ? at(panels[1 - p], 2 - d.row, 2 - d.col) : at(panels[1 - p], d.row, d.col);
      if (panels.some((ds) => ds.some((d) => !d.to || !d.r.width))) { hold = next; render(); changed(); return; } // faces not laid out
      const gr = [$("front"), $("back")].map((g) => g.getBoundingClientRect());
      const cx = (gr[0].left + gr[0].right + gr[1].left + gr[1].right) / 4 - base.left, cy = (gr[0].top + gr[0].bottom + gr[1].top + gr[1].bottom) / 4 - base.top;
      const layer = document.createElement("div");
      layer.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:5";
      card.appendChild(layer);
      const anims = [], svgs = [], copies = [];
      panels.forEach((ds, p) => {
        const leavingFront = p === 0;
        for (const d of ds) {
          const to = d.to;
          const copy = d.el.cloneNode(true); // keeps the .dial styles (and the dashed geared corners)
          for (const extra of copy.querySelectorAll(".lbl, .hour")) extra.remove();
          copy.removeAttribute("id"); copy.removeAttribute("tabindex"); copy.setAttribute("aria-hidden", "true");
          const x0 = d.r.left - base.left, y0 = d.r.top - base.top;
          copy.style.cssText = "position:absolute;margin:0;left:" + x0 + "px;top:" + y0 + "px;width:" + d.r.width + "px;height:" + d.r.height + "px;z-index:" + (leavingFront ? 1 : 2);
          layer.appendChild(copy);
          const a0 = d.turned;
          if (half) {
            // the whole picture swings half round about the point between the panels, which takes every dial to the
            // opposite slot of the other panel, turned 180°: rotate about that point, then (x2 back) about its own centre
            const ox = cx - x0, oy = cy - y0, hx = d.r.width / 2, hy = d.r.height / 2;
            copy.style.transformOrigin = ox + "px " + oy + "px";
            const own = " translate(" + (hx - ox) + "px, " + (hy - oy) + "px) rotate(" + a0 + "deg) translate(" + (ox - hx) + "px, " + (oy - hy) + "px)";
            anims.push(copy.animate([ // drawn in a little on the way round, so the swing stays within the card
              { transform: "rotate(0deg) scale(1)" + own }, { transform: "rotate(90deg) scale(0.55)" + own }, { transform: "rotate(180deg) scale(1)" + own }],
              { duration: TRAVEL, easing: "ease-in-out", fill: "forwards" }));
          } else {
            // slot for slot: across to the other panel, the leaving front passing under the arriving back
            const dx = to.r.left - d.r.left, dy = to.r.top - d.r.top, sMid = leavingFront ? 0.88 : 1.08;
            anims.push(copy.animate([
              { transform: "translate(0px, 0px) rotate(" + a0 + "deg) scale(1)" },
              { transform: "translate(" + dx / 2 + "px, " + dy / 2 + "px) rotate(" + a0 + "deg) scale(" + sMid + ")" },
              { transform: "translate(" + dx + "px, " + dy + "px) rotate(" + a0 + "deg) scale(1)" },
            ], { duration: TRAVEL, easing: "ease-in-out", fill: "forwards" }));
          }
          copies.push([copy, to.el.className]);
          d.svg.style.visibility = "hidden"; svgs.push(d.svg);
        }
      });
      // half way across, each copy takes on its new face's look (geared corners are dashed on the back only)
      const restyle = setTimeout(() => { for (const [copy, cls] of copies) copy.className = cls; }, TRAVEL / 2);
      const mine = spin = {
        next, els: [], timer: setTimeout(finishSpin, TRAVEL + 200),
        cleanup() { clearTimeout(restyle); for (const an of anims) an.cancel(); layer.remove(); for (const svg of svgs) svg.style.visibility = ""; },
      };
      Promise.all(anims.map((an) => an.finished)).then(() => { if (spin === mine) finishSpin(); }, () => {});
    }

    /** Set everything up from the page's URL; a URL without any faces falls back to the faces saved in this tab. */
    function init(params) {
      let fp = params;
      if (!FACE_KEYS.some((k) => params.has(k))) {
        let saved = null; try { saved = sessionStorage.getItem(SAVED); } catch (e) {}
        if (saved) fp = new URLSearchParams(saved);
      }
      // ?front=1: an extra y2 after the scramble (default: the clock stays turned over)
      endFront = fp.get("front") === "1"; renderSwitch();
      // x2 mode is on unless ?x2=0 (or the remembered setting) turns it off
      let x2Saved = null; try { x2Saved = localStorage.getItem("clock7.x2"); } catch (e) {}
      x2 = params.has("x2") ? params.get("x2") !== "0" : x2Saved !== "0"; renderX2();
      if (params.has("x2")) { try { localStorage.setItem("clock7.x2", x2 ? "1" : "0"); } catch (e) {} } // a shared link sets it for the finder too
      let arrowsSaved = null; try { arrowsSaved = localStorage.getItem("clock7.arrows"); } catch (e) {}
      arrows = params.has("arrows") ? params.get("arrows") !== "0" : arrowsSaved !== "0"; renderArrows();
      if (params.has("arrows")) { try { localStorage.setItem("clock7.arrows", arrows ? "1" : "0"); } catch (e) {} }
      // ?rot=y2+z1: how the clock is held
      const rotParam = fp.get("rot") || "";
      const zMatch = rotParam.match(/z([0-3])/);
      hold = { y2: /y2/.test(rotParam) ? 1 : 0, z: zMatch ? parseInt(zMatch[1], 10) : 0 };
      render();
      // ?state=14 hours (dials as last set) wins over ?scramble=, which is applied fresh
      const q = fp.get("scramble");
      if (q) $("scramble").value = q;
      const urlState = (fp.get("state") || "").split(",").map((s) => parseInt(s, 10));
      if (urlState.length === 14 && urlState.every((h) => Number.isInteger(h))) setState(urlState);
      else if (q) applyScramble();
      persist();
    }

    return {
      init,
      /** The clock upright (as the scramble leaves it). */
      getState: () => state.slice(),
      /** The clock as held (what the faces show). */
      getHeld: () => held.slice(),
      get hold() { return { y2: hold.y2, z: hold.z }; },
      get x2() { return x2; },
      get arrows() { return arrows; },
      get endFront() { return endFront; },
      /** Add the faces, x2 and arrow notation to a page's URL parameters. */
      addParams(p) { for (const [k, v] of faceParams()) p.set(k, v); if (!x2) p.set("x2", "0"); if (!arrows) p.set("arrows", "0"); return p; },
      setMsg,
    };
  }

  root.ClockFaces = { mount, setMsg };
})(typeof self !== "undefined" ? self : this);
