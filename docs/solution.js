/*
 * Draws a 7-simul solution: one row per pin state with its pin diagram, both turns, and the memo formula or
 * what to align, then the summary line, the method's stats and the check message. Shared by the Solver and the
 * Analyzer's result details.
 *
 *   const sol = ClockSolution.render({ steps, summary, stats, check }, order, held, hold, x2);
 *
 * held is the clock as held at hold = { y2, z } (Clock.rotateState); x2 picks the formulas for the x2 view.
 * The order must already be valid (Clock.validateOrder).
 */
(function (root) {
  "use strict";
  const X2_THIRDS_NOTE = "In x2 mode, read this set's back dials by their printed numbers (12 at the bottom): formulas with thirds (†) cannot be read upside down.";
  const TWIN_NAMES = { DLb: "UL", DRb: "UR", ULb: "DL", URb: "DR" };

  function setMsgEl(el, text, cls) { el.textContent = text; el.className = "msg" + (cls ? " " + cls : ""); }

  function pinDiagram(pinsUp) {
    const d = document.createElement("div"); d.className = "pindiag"; d.title = "Pins up (UL UR / DL DR)";
    for (const up of pinsUp) { const s = document.createElement("span"); if (up) s.classList.add("up"); d.appendChild(s); }
    return d;
  }
  // Render a formula with its back-side clocks marked; a corner read on the back says which corner it is.
  function renderFormula(el, text) {
    el.textContent = "";
    for (const part of text.split(/(\s+)/)) {
      const name = part.match(/[A-Za-z]+$/);
      if (name && name[0].endsWith("b")) {
        const sp = document.createElement("span"); sp.className = "b" + (TWIN_NAMES[name[0]] ? " twin" : ""); sp.textContent = part;
        if (TWIN_NAMES[name[0]]) sp.title = "The " + TWIN_NAMES[name[0]] + " corner, read on the back (upside down)";
        el.appendChild(sp);
      } else el.appendChild(document.createTextNode(part));
    }
  }
  function tag(cls, text, title) { const t = document.createElement("span"); t.className = "tag" + (cls ? " " + cls : ""); t.textContent = text; if (title) t.title = title; return t; }

  function render(els, order, held, hold, x2) {
    // The 3z added to the slash moves, as " + 3" with the number boxed in orange.
    function appendAdjust(el, adj) {
      el.append(adj > 0 ? " + " : " - ");
      const sp = document.createElement("span"); sp.className = "adj"; sp.textContent = Math.abs(adj);
      sp.title = "Added because the clock is held at " + Clock.holdName(hold.y2, hold.z) + ": the clocks must finish at the clock's own 12";
      el.appendChild(sp);
    }
    // Where the clock's own 12 is on a dial as held: 3z on the front, -3z on the back (+6 when the back is seen after an x2).
    function finalTarget(side) {
      const h = side === "front" ? 3 * hold.z : -3 * hold.z + (x2 ? 6 : 0);
      const n = ((h % 12) + 12) % 12;
      return "align to " + (n === 0 ? 12 : n);
    }
    // One wheel turn: side is "front" or "back", i is the pin state's position (0-6).
    function turnBlock(label, side, st, i, adj) {
      const amount = st[side], intuitive = st[side + "Intuitive"], align = st[side + "Align"];
      const formula = x2 ? st[side + "FormulaX2"] : st[side + "Formula"];
      const t = document.createElement("div"); t.className = "turn " + side;
      const what = document.createElement("div"); what.className = "what"; what.textContent = label;
      if (intuitive) what.appendChild(tag("", "intuitive"));
      const impossible = Clock.isFraction(amount);
      if (impossible) what.appendChild(tag("bad", "impossible"));
      const num = document.createElement("div"); num.className = "num" + (amount === 0 ? " zero" : impossible ? " impossible" : ""); num.textContent = Clock.formatTurn(amount);
      const f = document.createElement("div"); f.className = "formula";
      const adjusted = st.slash && adj !== 0;
      if (!intuitive) { renderFormula(f, formula); if (adjusted) appendAdjust(f, adj); }
      else {
        f.textContent = i === 6 ? finalTarget(side) : align;
        if (i < 6) {
          const m = document.createElement("span"); m.className = "memo"; renderFormula(m, formula);
          if (adjusted) appendAdjust(m, adj);
          m.prepend(" ("); m.append(")"); f.appendChild(m);
        }
      }
      if (x2 && !st[side + "X2Exact"] && (!intuitive || i < 6)) { // thirds: see the note under the pin order
        const d = document.createElement("span"); d.className = "dagger"; d.textContent = "†"; d.title = X2_THIRDS_NOTE; f.appendChild(d);
      }
      t.append(what, num, f); return t;
    }

    els.steps.innerHTML = ""; els.summary.textContent = ""; els.stats.textContent = ""; setMsgEl(els.check, "");
    const sol = Clock.solve(order, held, hold.z);
    if (!sol.ok) { setMsgEl(els.check, sol.reason, "bad"); return sol; }
    const parts = [];
    sol.steps.forEach((st, i) => {
      const row = document.createElement("div"); row.className = "step";
      const name = document.createElement("div"); name.className = "name"; name.textContent = Clock.pinLabel(st.pin);
      row.style.setProperty("--i", i);
      row.append(pinDiagram(st.pinsUp), name, turnBlock("Front move", "front", st, i, sol.slashAdjust), turnBlock("Back move", "back", st, i, sol.slashAdjust));
      els.steps.appendChild(row);
      parts.push(Clock.pinLabel(st.pin) + " " + Clock.formatTurn(st.front) + "/" + Clock.formatTurn(st.back));
    });
    els.summary.textContent = parts.join("   ");
    const a = Clock.analyse(order);
    const memo = a.memoLength.filter((n) => n > 0);
    els.stats.textContent = "Method: " + (14 - a.intuitive.size) + " memorized turns, " + a.intuitive.size + " intuitive; "
      + "memo formulas total " + memo.reduce((x, y) => x + y, 0) + " clocks (longest " + (memo.length ? Math.max(...memo) : 0) + ").";
    if (sol.fractional) { setMsgEl(els.check, sol.reason, "bad"); return sol; }
    // turned back upright, every clock should be at 12
    const after = Clock.unrotateState(Clock.applyMoves(order, sol.raw, held), hold.y2, hold.z);
    const solved = after.every((h) => h === 0);
    setMsgEl(els.check, solved ? "Checked: applying these turns brings every clock back to 12." : "Internal check failed; please report this scramble.", solved ? "ok" : "bad");
    return sol;
  }

  root.ClockSolution = { render, X2_THIRDS_NOTE };
})(typeof self !== "undefined" ? self : this);
