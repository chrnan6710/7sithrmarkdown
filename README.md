# 7-simul Rubik's Clock solver

`ClockClean.Rmd` is the research notebook: it models Rubik's Clock as linear algebra
(14 clocks, each pin state giving a front and a back wheel turn), finds the 272 sets of
seven pin states whose 14 turns can solve any scramble, and scores all 1.3 million orderings
of those sets by memo length, intuitive turns, pin changes and so on.

`docs/` is the same solver as a web page, so friends can use it without installing R.

## Use it online

Open `docs/index.html` in a browser, or host the `docs/` folder on GitHub Pages:
repository **Settings → Pages → Build and deployment → Source: Deploy from a branch →
Branch: `main`, folder `/docs`**. The page is static and runs entirely in the browser.

* Paste a WCA scramble (`UR2+ DR3- … y2 U5+ …`) or set the 14 clock dials by tapping or dragging the hands (arrow keys and digits work too). The back face shows the geared corner dials as on the real puzzle.
* **Clock names in formulas**: front clocks are in capitals and back clocks in lower case (`U - u`). The code and the notebook write the back ones with a `b` (`Ub`); `Clock.showFormula` converts them for display. The back dials are labelled the same way; the geared back corners only in x2 mode (`dr`), otherwise with the front corner's name (`UR`).
* **Arrow notation** (switch next to x2 mode on all three pages, on by default, remembered between them; off is kept in the URL as `?arrows=0`): formulas are written with only `→` and `+`, where `A → B` is the signed distance from A to B (`B - A`), so nothing has to be subtracted: `U - L + dr - r` becomes `L → U → r → dr`. They are read left to right with one running number: neighbouring terms of the same sign are joined by `+`, terms of opposite signs by `→`, and the last term is a positive one, so a rewrite is only a choice of order (`Clock.formatArrows`). The order keeps each face together (front first, unless only starting on the back lets it end on a positive term, which only happens with x2 mode off), then has the most arrows, then the shortest jumps between clocks. In x2 mode the corner read on the back is whichever gives the best order. Switched off, the formulas are the notebook's, with `+` and `-`.
* **x2 mode** (switch at the top of both pages, on by default, remembered between them; turning it off is kept in the URL as `?x2=0`): for solvers who turn the clock over the horizontal axis to look at the back. The back dials are drawn upside down ("12 bottom"), named by where they sit in that view, and the memo formulas come from the notebook's `memx2()`: when a formula's back coefficients add up to an odd number, the last front corner with an odd coefficient is read on the back instead (`dr` = the UR corner seen on the back), and the formula lists the front clocks first, then the back clocks, so the clock is turned over once. Formulas with thirds (determinant ±3 sets) cannot be read upside down, so they are only relabelled, marked with a † and the note under the pin order says to read those back dials by their printed numbers.
* **Write scramble from state** (top right of the Scramble box) writes a WCA scramble that gives the faces shown into the scramble box, replacing what was there (the notebook's `wcagen`). It follows the **Extra y2 after scrambling** switch: off, doing the scramble leaves the clock as drawn; on, you do one more `y2` at the end to get the drawing (the `y2` is not written). Applying the scramble with the same switch setting gives the same faces back.
* **Holding the clock turned** (port of the notebook's `rot()` and rotated `sol()`): the buttons under the faces flip the clock over its vertical (`y2`) or horizontal (`x2`) axis or spin it a quarter turn (`z`, `z'`); turns are animated: `z` turns the faces, `y2` / `x2` send the dials across between the front and back, and the position labels stay put, and **Reset** holds it upright again (as does **Reset to solved**). The drawing, memo formulas and turns are then for the clock as held, and the title shows the hold (`Clock state (y2 z1)`; nothing for no turn). The clocks must still finish at the clock's own 12, so the slash pin state's two turns get 3 per `z` added, shown in the formula as an orange `+ 3`, `+ 6` or `- 3`, and the last pin state always says `align to 12 tick`. The hold is kept in the URL as `?rot=y2+z1`; scrambles (applied or generated) are for the clock upright.
* For the first six pin states an intuitive turn also shows its memo formula in brackets after the alignment.
* By default the faces show the clock as it is when the scramble ends: the side that was the back is shown as the front. Switch on **Extra y2 after scrambling** if you turn the clock back over afterwards; the faces then show the original front. The switch only changes how scrambles are applied and generated: flipping it leaves the faces as they are.
* Pick a 7-simul pin order (the four from the notebook, Tommy, Bpaul, Connor and 7sh1, are presets; the last one you used is remembered).
* Read off the 14 turns, each with the memo formula you would use to compute it. Intuitive turns say what to line up instead (`align C to U/L`, `align L block to R`, `align to 12 tick`), as worked out by the notebook's `newIntFinder`.
* Everything on the form (scramble, the 14 faces, pin order) is kept in the URL as you change it, so the address bar is always a link to what you see; **Copy link** copies it. `?scramble=UR2%2B+DR3-+…` applies a scramble, `?state=11,9,…` sets the 14 faces directly, `?front=1` ends the scramble on the front, `?order=dl+R+DR+…` preselects a pin order.

## Analyzer

`docs/analyzer.html` has the same **Scramble** and **Clock state** cards as the solver (shared code in
`docs/faces.js`), side by side and the same height. Moving between the Solver and the Analyzer keeps the
scramble text, the dials, how the clock is held and the **Extra y2 after scrambling** switch: the nav links
carry them in the query string, and each page also saves them for the tab (sessionStorage), so a link without
them (e.g. from the pin order finder) still opens with the same clock.

Below them, **Enter pin orders** takes pin orders as input chips: type pin states separated by spaces (`UR`,
`dl`, `BS` or `\`, …; `u`/`l`/`r`/`d` mean `U`/`L`/`R`/`D`, and in two-letter names the first letter's case
picks the pin state, so `Ul` is `UL` and `dR` is `dr`) or click the on-screen keys (the finder's 14 pin states, and ⌫,
which removes the last whole pin state). Each pin
state becomes a chip, and every seven in a row join into one pin order block, green if it solves every scramble
(rank 14) and red if not, with an × to delete it. Backspace turns a block back into its seven pin states and a
pin state back into its letters. **Analyze** is a port of the notebook's `universalOrientFinder()`: it tries every
green pin order (or, with none, all 272 pin sets in their default order) at all eight holds, and lists the
lowest total magnitude (sum of the 14 turns' sizes), the most skipped moves (turns of 0) and the most skipped pin
states (both turns 0) in the **Results** box below, which stays empty until then. Each record is a dropdown listing
every pin order that ties for it, with a button per hold; clicking a hold shows that solution in full (drawn by
`docs/solution.js`, the same code as the solver's), and **Open in solver →** opens that pin order, hold, scramble
and clock in the solver. Two differences from the
R function: it uses exact arithmetic, so it finds ties R misses through rounding (R sees a turn of 1e-15 as not
0, and a total of 35.9999… as better than 36), and holds where a determinant ±3 set needs thirds of an hour are
left out. The green orders are kept in the URL as `?orders=dl+R+DR+%5C+UL+L+ur,…`.

Under the keyboard are the pin order finder's filters (shared code in `docs/filters.js`). The records depend only on
the pin set (every order of a set gives the same 14 turns), so the filters come in two kinds:

* **Set filters**, always shown: **D-moves ≤**, the required/excluded pin state chips and **Hide the 4 pin sets with
  determinant ±3**. They choose which of the 272 pin sets (or which of your green orders) are analyzed.
* **Order-dependent filters**, shown when **Include order-dependent filters** is ticked: memorized turns, memo
  lengths, pin changes, **End with slash move**, **Sort by** and **Clear order filters**. They are applied after the
  analysis, only to the orders of the pin sets that reach each record (loading the pin order database the first time).
  Each record then lists every one of those orders that passes, sorted, 100 at a time, with its statistics; with your
  own green orders only those orders are filtered. If none pass, the record keeps its value and says so. Changing these
  filters or the sort updates the results at once; changing a set filter asks for a new **Analyze**. **Clear all filters**
  (bottom right of the box) clears both kinds and empties the pin order field.

The filters are kept in the URL with the finder's names (plus `?orderfilters=1` while the box is ticked; the
order-dependent ones are only written then), and saved for the tab, so filters set on the pin order finder are
already filled in when you open the Analyzer, with the box ticked if any of them are order-dependent.

## Pin order finder

`docs/orders.html` searches all 1,370,880 orderings of the 272 working pin sets, scored the way
the notebook scores them (memo lengths, memorised vs. intuitive turns, D-wheel pin states, pin
changes). Require or exclude pin states, keep only orders that end with a slash move (`\` or `/`), cap any statistic, sort, and
open an order in the solver. Rows from the four determinant ±3 sets are marked `det ±3`. The filters
and sort live in the URL too (`?require=dl+\&exclude=/&endslash=1&memorized=6&sort=memorized&dir=desc`),
and **Copy link** copies it. The filters are shared with the Analyzer (`docs/filters.js`) and saved for the tab,
so they carry over between the two pages.

The numbers come from `node scripts/build-orders.js`, a port of the notebook's statistics loop,
and are committed as plain CSV so they can be read on GitHub:

* `docs/data/orders/sets.csv`: the 272 pin sets, numbered as in the notebook's `r14Sets`, with determinant.
* `docs/data/orders/NNN.csv`: the 5,040 orderings of set `NNN`, lowest total memo first, with columns
  `order, min_memo, max_memo, sum_memo, memorized, d_moves, pin_changes, max_pin_changes`.
  Mean memo length is `sum_memo / memorized`; mean pin changes per step is `pin_changes / 6`.

Regenerating takes a few seconds; the output is deterministic, so a rerun should produce no diff.
The script also writes `version.json`, a hash of the CSVs. `docs/orders-db.js` parses the files
once and keeps the result in the browser's IndexedDB under that version, so later visits open the
finder in well under a second instead of fetching 272 files; the solver page fills that cache in
the background while idle. Regenerating the data changes the version and the cache rebuilds itself.

Conventions match the notebook: both the front wheel (a pin that is up) and the back wheel
(a pin that is down) are turned as seen from the front, `+` is clockwise; back faces are
read with the puzzle flipped over. The pages show the two diagonal pin states as `\` (the
notebook's `BS`, UL and DR up) and `/` (`FS`, UR and DL up); the code and the CSV files keep
the `BS`/`FS` names, and `?order=` accepts either spelling.

## Files

| Path | What |
| --- | --- |
| `ClockClean.Rmd` | Original R notebook (derivation, method statistics) |
| `docs/clock.js` | Solver core in plain JavaScript: move matrices, exact rational inverse, intuitive-move finder, memo formulas, scramble parser |
| `docs/index.html` | The solver page |
| `docs/analyzer.html` | The analyzer page |
| `docs/faces.js` | The Scramble and Clock state cards and the x2 switch, shared by the solver and the analyzer |
| `docs/solution.js` | Draws a solution (steps, formulas, summary, check), shared by the solver and the analyzer |
| `docs/site.css` | Styles shared by the solver and the analyzer |
| `docs/theme.js` | ☀️/🌕 theme switch shared by both pages (follows the system theme until you pick one) |
| `docs/orders.html` | Pin order finder: filters and sorts the 1.37M scored orders in the browser |
| `docs/filters.js` | The pin order filters (set and order-dependent), their URL parameters and form, shared by the finder and the analyzer |
| `docs/data/orders/` | The scored orders as CSV, one file per pin set |
| `scripts/build-orders.js` | Generates `docs/data/orders/` (port of the notebook's statistics loop) |
| `tests/clock.test.js` | Checks against the states and pin orders recorded in the notebook |
| `tests/orders.test.js` | Checks the order statistics against direct computation and the CSVs on disk |
| `tests/filters.test.js` | Checks the shared filters against the CSVs and the URL round trip |

## Tests

```
node --test
```

The tests reproduce the notebook's two recorded scramble → state pairs, the count of 272 valid
pin sets, and verify that every produced solution really returns all 14 clocks to 12.

## A note on the maths

Of the 272 valid pin sets, 268 have a move matrix with determinant ±1 and solve every
scramble with whole-hour turns. The other 4 have determinant ±3: their inverse contains
thirds, so they only solve one scramble in three. The web solver warns when such an order
is chosen and says so when a given scramble has no solution with it. This is why the notebook
needed its "round to the nearest third" helper.
