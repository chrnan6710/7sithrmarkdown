/*
 * The "Scramble" and "Clock state" cards shared by the Solver and the Analyzer, plus the x2 switch in the nav.
 *
 *   const faces = ClockFaces.mount({ scrambleCard, facesCard, onChange, onX2 });
 *
 * The cards' markup is written into the two given <section> elements. onChange() is called whenever the clock,
 * the hold, the scramble switch or x2 mode changes; onX2() additionally when x2 mode is switched.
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
      <h2>Scramble</h2>
      <label for="scramble">WCA notation, e.g. <code>UR2+ DR3- … y2 U5+ …</code></label>
      <textarea id="scramble" spellcheck="false" placeholder="UR3- DR4- DL3+ UL6+ U1+ R1- D5+ L2- ALL6+ y2 U3- R1- D1- L3- ALL5-"></textarea>
      <div class="row">
        <button class="primary" id="apply">Apply scramble</button>
        <button id="random">Random scramble</button>
        <button id="reset">Reset to solved</button>
      </div>
      <div class="row">
        <button class="switch" id="endFront" role="switch" aria-checked="false" aria-labelledby="endFrontLbl" title="Off: the faces show the clock as it is when the scramble ends. On: you do one more y2 after the scramble, so the faces show the original front. Applies to Apply scramble and Generate scramble; flipping this doesn't change the faces."><span class="knob"></span></button>
        <span class="switch-label" id="endFrontLbl">Extra y2 after scrambling</span>
      </div>
      <div class="msg" id="scrambleMsg"></div>`;

  const FACES_HTML = `
      <div class="card-head"><button id="generate" title="Write a WCA scramble that gives these faces into the Scramble box">Generate scramble</button><h2>Clock state<span id="holdName"></span></h2><span></span></div>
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
        <button id="rotY" title="Flip the clock over its vertical axis (y2)">↔️ y2</button>
        <button id="rotX" title="Flip the clock over its horizontal axis (x2)">↕️ x2</button>
        <button id="rotCW" title="Spin the clock 90° clockwise (z)">↩️ z</button>
        <button id="rotCCW" title="Spin the clock 90° anticlockwise (z')">↪️ z'</button>
        <button id="rotReset" title="Hold the clock upright again">Reset</button>
      </div>
      <div class="msg" id="stateMsg">Tap or drag a dial to set its hand; arrow keys and digits work too. Dashed back corners are geared to the front ones.</div>`;

  function setMsg(id, text, cls) { const el = document.getElementById(id); el.textContent = text; el.className = "msg" + (cls ? " " + cls : ""); }

  function mount({ scrambleCard, facesCard, onChange = () => {}, onX2 = () => {} }) {
    scrambleCard.innerHTML = SCRAMBLE_HTML;
    facesCard.innerHTML = FACES_HTML;
    const $ = (id) => document.getElementById(id);
    const idx = (name) => Clock.CLOCKS.indexOf(name);

    const state = new Array(14).fill(0); // the clock upright, as the scramble leaves it
    // Off (default): the clock stays turned over after the scramble's y2, so the old back is shown as the front.
    let endFront = false;
    // x2 mode: the back is viewed after turning the clock over the horizontal axis (upside down); shared with the finder
    let x2 = false;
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
      const shown = () => (linked ? (12 - held[i]) % 12 : held[i]); // as the dial's printed face shows it
      const setShown = (hour) => {
        hour = ((hour % 12) + 12) % 12;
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
      dials.push({ el, hand, twelve, hourLbl, shown, view, back });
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

    function setState(s) { for (let i = 0; i < 14; i++) state[i] = ((s[i] % 12) + 12) % 12; render(); }
    function renderSwitch() { $("endFront").setAttribute("aria-checked", endFront ? "true" : "false"); }
    function renderX2() {
      $("x2").setAttribute("aria-checked", x2 ? "true" : "false");
      $("back").classList.toggle("x2", x2);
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
      setMsg("scrambleMsg", "Scramble generated from the faces.", "ok");
      changed();
    });
    // back to a solved clock, held upright
    $("reset").addEventListener("click", () => { $("scramble").value = ""; hold = { y2: 0, z: 0 }; setState(new Array(14).fill(0)); setMsg("scrambleMsg", ""); changed(); });
    // The switch only says how scrambles are applied and generated; the faces stay as they are.
    $("endFront").addEventListener("click", () => {
      endFront = !endFront; renderSwitch();
      setMsg("scrambleMsg", endFront ? "Now doing an extra y2 after the scramble." : "No extra y2 after the scramble.", "ok");
      changed();
    });
    $("endFrontLbl").addEventListener("click", () => $("endFront").click());
    // x2 mode: remembered across pages (localStorage) and in the URL (x2=1)
    $("x2").addEventListener("click", () => {
      x2 = !x2;
      try { localStorage.setItem("clock7.x2", x2 ? "1" : "0"); } catch (e) {}
      renderX2(); onX2(); changed();
    });
    $("x2Lbl").addEventListener("click", () => $("x2").click());
    // Turning the clock in your hands: from y2^a z^b, a y2 gives y2^(a+1) z^(-b), an x2 (= y2 z2) gives y2^(a+1) z^(2-b).
    function turnClock(next) { hold = next; render(); changed(); }
    $("rotY").addEventListener("click", () => turnClock({ y2: 1 - hold.y2, z: (4 - hold.z) % 4 }));
    $("rotX").addEventListener("click", () => turnClock({ y2: 1 - hold.y2, z: (6 - hold.z) % 4 }));
    $("rotCW").addEventListener("click", () => turnClock({ y2: hold.y2, z: (hold.z + 1) % 4 }));
    $("rotCCW").addEventListener("click", () => turnClock({ y2: hold.y2, z: (hold.z + 3) % 4 }));
    $("rotReset").addEventListener("click", () => turnClock({ y2: 0, z: 0 }));

    /** Set everything up from the page's URL; a URL without any faces falls back to the faces saved in this tab. */
    function init(params) {
      let fp = params;
      if (!FACE_KEYS.some((k) => params.has(k))) {
        let saved = null; try { saved = sessionStorage.getItem(SAVED); } catch (e) {}
        if (saved) fp = new URLSearchParams(saved);
      }
      // ?front=1: an extra y2 after the scramble (default: the clock stays turned over)
      endFront = fp.get("front") === "1"; renderSwitch();
      // ?x2=1 (or the remembered setting) shows the back as seen after an x2
      let x2Saved = null; try { x2Saved = localStorage.getItem("clock7.x2"); } catch (e) {}
      x2 = params.has("x2") ? params.get("x2") === "1" : x2Saved === "1"; renderX2();
      if (params.has("x2")) { try { localStorage.setItem("clock7.x2", x2 ? "1" : "0"); } catch (e) {} } // a shared link sets it for the finder too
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
      get endFront() { return endFront; },
      /** Add the faces and x2 to a page's URL parameters. */
      addParams(p) { for (const [k, v] of faceParams()) p.set(k, v); if (x2) p.set("x2", "1"); return p; },
      setMsg,
    };
  }

  root.ClockFaces = { mount, setMsg };
})(typeof self !== "undefined" ? self : this);
