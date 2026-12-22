# AGENTS.md – ha-house-alarm-card

Dashboard card that shows an alarm control panel in one row, distributed
through HACS as a **Dashboard** (plugin) repository. Sister project of
ha-house-openings-card, ha-house-climate-card and ha-house-weather-card;
same rules.

## Working agreement

- Work on a feature branch. Commit locally, never push. Push, tags on remotes
  and GitHub releases only on explicit request.
- Commit as the agent with the attribution trailers the session provides.
- Release = two commits: the change, then `vX.Y.Z -- <summary>` that bumps
  `VERSION` in `dist/house-alarm-card.js` and moves the CHANGELOG entry from
  *Unreleased* to the new version. Annotated tag `vX.Y.Z` locally.
  The release workflow refuses a tag that does not match `VERSION`.
- Semver: feature = minor, fix = patch.
- TDD: every bug gets a regression test that fails on the old code (check it).
- Never claim "tested in Home Assistant" when only the node tests and a
  mocked browser ran.

## Project structure

```
dist/house-alarm-card.js     the card (single file, no build step, no deps)
tests/card.test.mjs          node tests (vm + minimal DOM stub)
hacs.json                    HACS metadata (filename, min. HA version)
.github/workflows/           validate.yml (HACS, syntax, tests), release.yml
docs/                        preview.html + render-previews.sh -> README images
README.md, CHANGELOG.md, LICENSE
```

## Card rules

- Whole file in `(function () { … })();`, syntax ≤ ES2019 (no `?.`, `??`,
  logical assignment, `.at()`, `replaceAll`, `replaceChildren`, `#private`,
  regex lookbehind).
- Every `color-mix()` has a plain fallback declaration directly before it;
  no flex/grid `gap`, no `inset`.
- Registration guarded (`customElements.get`, `window.customCards` by type).
- Render errors are caught and shown in the card (`_safeUpdate`).
- DOM built with `createElement`; names only via `textContent`.
- Tapping the row opens HA's more-info dialog (keypad, code handling).
  The only service the card calls is `alarm_control_panel.alarm_disarm`
  from its own keypad, which opens on a fresh change of `keypad_trigger`
  (≤ 60 s old, alarm disarmable, `keypad_users`). The code is never stored,
  shown or logged; the alarm panel decides whether it is right.
- The keypad lives in its own shadow host on `document.body` (fixed overlay,
  no `<dialog>`), so the card's re-renders and its container query never
  touch it. It closes on success, 60 s idle, cancel, Escape, outside tap,
  disarm elsewhere and disconnect.
- Mode chips (`modes`, select helpers) only show state and open the helper's
  more-info on tap (`stopPropagation`, so the row's tap stays the alarm's);
  no service call. Grey on `default`, `--ha-info` otherwise, hidden on
  `alarm`. Container query: ≤ 560 px icons only, ≤ 300 px hidden.
- Countdown (`arming_timer`, a timer helper): shown only while the timer is
  `active` and the alarm `disarmed`; time left from `finishes_at`, clamped to
  0…`duration`. The card never starts, cancels or finishes the timer. While
  it runs, a 1 s interval repaints pill and bar in place (no re-render).
- Notice (`notice`, a text entity): pops up on a fresh change (≤ 60 s) to a
  non-empty text, for `keypad_users`; `|` splits lines, first line = heading,
  text only via `textContent`. Own shadow host on `document.body` like the
  keypad; closes on tap, 30 s, emptied text, new text and disconnect. No
  service call.
- One row: fixed 56 px in sections (`rows: 1`, min and max 1). Narrow
  (< 300 px, container query) hides *since*.
- Look per state in `LOOK` (icon, tone good/warn/bad, `alarm` for the red
  row). Unknown states: grey, label from `formatEntityState`, else raw.
- All logic (`model`, `sinceText`) is DOM-free and exported through the test
  hook.
- No silent empty card: no entity and missing entity are shown as text.
- Editor: load `ha-form` via `loadCardHelpers()` before use; it drops empty
  values and the default `show_since`.

## Tests

`node --test tests/*.mjs` (Node 22, no dependencies).

Keypad check: `docs/keypad-demo.html` (mock hass, code 4711, `?dark`,
`?lang=en`, `?format=number|text|none`).

Visual check: `docs/preview.html` with mocked `ha-card`/`ha-icon`, light and
dark, clock fixed to Tuesday 8 Dec 2026 12:10 (`sh docs/render-previews.sh`).
`?countdown` runs a live 60 s arming countdown with the real clock,
`?notice` (`&dark`) shows the notice.
