// Card tests: `node --test tests/*.mjs` – no npm dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../dist/house-alarm-card.js", import.meta.url), "utf8");

// ------------------------------------------------------------ minimal DOM stub

class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.className = "";
    this._text = "";
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    const props = {};
    this.style = { setProperty: (k, v) => (props[k] = v), getPropertyValue: (k) => props[k] || "", _props: props };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { this.children = []; this._text = ""; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow"); return this.shadowRoot; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  getAttribute(k) { return this.attributes[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  matches(sel) {
    if (sel.startsWith(".")) return sel.slice(1).split(".").every((c) => this.className.split(" ").includes(c));
    return this.tagName === sel.toUpperCase();
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c); });
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function makeContext(extra = {}) {
  const registry = new Map();
  class HTMLElement {
    constructor() { this.dispatched = []; this.children = []; }
    attachShadow() { this.shadowRoot = new FakeEl("#shadow"); return this.shadowRoot; }
    dispatchEvent(ev) { this.dispatched.push(ev); return true; }
    appendChild(c) { this.children.push(c); return c; }
  }
  const ctx = {
    console: { info() {}, error(...a) { ctx.__errors.push(a); }, warn() {} },
    __errors: [],
    HTMLElement,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    customElements: {
      get: (t) => registry.get(t),
      define: (t, c) => { if (registry.has(t)) throw new Error(`already defined: ${t}`); registry.set(t, c); },
      whenDefined: () => new Promise(() => {}),
    },
    document: {
      createElement: (t) => { const C = registry.get(t); return C ? new C() : new FakeEl(t); },
      body: new FakeEl("body"),
      keyListeners: [],
      addEventListener(type, fn) { if (type === "keydown") this.keyListeners.push(fn); },
      removeEventListener(type, fn) { this.keyListeners = this.keyListeners.filter((f) => f !== fn); },
    },
    setInterval: () => 1,
    clearInterval: () => {},
    timeouts: [],
    setTimeout(fn, ms) { ctx.timeouts.push({ fn, ms }); return ctx.timeouts.length; },
    clearTimeout() {},
    Intl, Date, Math, JSON, Number, String, Object, Array, Promise, Error, RegExp, Set, parseFloat, isFinite,
    ...extra,
  };
  ctx.window = ctx;
  return vm.createContext(ctx);
}

// Date.now fixed to NOW (defined below, read at call time)
const FixedDate = class extends Date {};
FixedDate.now = () => NOW;

function loadCard() {
  const ctx = makeContext({ module: { exports: {} }, Date: FixedDate });
  vm.runInContext(SOURCE, ctx, { filename: "house-alarm-card.js" });
  return ctx;
}

const plain = (v) => JSON.parse(JSON.stringify(v));

// ------------------------------------------------------------ mock hass

// Local times on Tuesday, 8 December 2026
const NOW = new Date(2026, 11, 8, 12, 10).getTime();
const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const ID = "alarm_control_panel.alarmanlage";

function mkHass(state = "disarmed", opts = {}) {
  const lang = opts.lang || "de";
  return {
    locale: { language: lang }, language: lang,
    states: {
      [ID]: { entity_id: ID, state, last_changed: opts.changed || at(8, 7, 42), attributes: { friendly_name: "Alarmanlage", ...(opts.attrs || {}) } },
      "light.flur": { entity_id: "light.flur", state: "on", attributes: {} },
    },
  };
}

function render(config, hass) {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig(config);
  card.hass = hass;
  const c = card.shadowRoot.querySelector("ha-card");
  const q = (s) => { const e = c.querySelector(s); return e && e.textContent; };
  return { card, root: c, cls: c.className, name: q(".name"), since: q(".since"), pill: q(".pill"),
    icon: c.querySelector("ha-icon") && c.querySelector("ha-icon").getAttribute("icon"), color: c.style.getPropertyValue("--c") };
}

// ------------------------------------------------------------ old WebViews

test("card evaluates as a classic script in one shared context, twice", () => {
  const ctx = makeContext();
  vm.runInContext(SOURCE, ctx);
  vm.runInContext(SOURCE, ctx);
  assert.ok(ctx.customElements.get("house-alarm-card"));
  assert.ok(ctx.customElements.get("house-alarm-card-editor"));
  assert.equal(ctx.window.customCards.filter((c) => c.type === "house-alarm-card").length, 1);
});

test("source uses no syntax newer than ES2019", () => {
  const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const forbidden = [
    [/\?\.(?!\d)/, "optional chaining ?."],
    [/\?\?/, "nullish coalescing ??"],
    [/(\|\||&&)=/, "logical assignment"],
    [/\.at\(/, ".at()"],
    [/\.replaceAll\(/, "replaceAll"],
    [/\.replaceChildren\(/, "replaceChildren"],
    [/this\.#\w|^\s*(static\s+)?#\w+\s*[=(;]/m, "#private class members"],
    [/\(\?<[=!]/, "regex lookbehind"],
  ];
  for (const [re, name] of forbidden) assert.doesNotMatch(code, re, `forbidden syntax: ${name}`);
});

test("whole file is wrapped in its own function scope", () => {
  const code = SOURCE.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, "").trim();
  assert.match(code, /^\(function \(\) \{/);
  assert.match(code, /\}\)\(\);$/);
});

test("every color-mix() has a plain fallback right before it, no gap or inset", () => {
  const lines = SOURCE.split("\n");
  let count = 0;
  lines.forEach((line, i) => {
    const m = line.match(/^\s*([a-z-]+)\s*:.*color-mix\(/);
    if (!m) return;
    count++;
    const prev = lines.slice(0, i).reverse().find((l) => l.trim() !== "");
    assert.ok(prev && new RegExp(`^\\s*${m[1]}\\s*:`).test(prev) && !/color-mix\(/.test(prev), `no fallback before line ${i + 1}`);
  });
  assert.ok(count > 0);
  assert.doesNotMatch(SOURCE, /^\s*(gap|inset)\s*:/m);
});

// ------------------------------------------------------------ states

test("disarmed: green badge with since time", () => {
  const { model } = loadCard().module.exports;
  assert.deepEqual(plain(model(mkHass(), { entity: ID }, NOW)), {
    entity: ID, name: "Alarmanlage", icon: "mdi:shield-off-outline", tone: "good", alarm: false, label: "Deaktiviert", since: "seit 7:42",
  });
});

test("armed states, arming and pending have their own look", () => {
  const { model } = loadCard().module.exports;
  const look = (s) => { const d = model(mkHass(s), { entity: ID }, NOW); return [d.label, d.tone, d.icon, d.alarm]; };
  assert.deepEqual(look("armed_home"), ["Scharf · Zuhause", "warn", "mdi:shield-home", false]);
  assert.deepEqual(look("armed_night"), ["Scharf · Nacht", "warn", "mdi:shield-moon", false]);
  assert.deepEqual(look("armed_away"), ["Scharf · Abwesend", "bad", "mdi:shield-lock", false]);
  assert.deepEqual(look("armed_vacation"), ["Scharf · Urlaub", "bad", "mdi:shield-airplane", false]);
  assert.deepEqual(look("armed_custom_bypass"), ["Scharf · Eigene", "warn", "mdi:security", false]);
  assert.deepEqual(look("arming"), ["Wird scharf", "warn", "mdi:shield-sync", false]);
  assert.deepEqual(look("disarming"), ["Wird deaktiviert", "good", "mdi:shield-sync", false]);
  assert.deepEqual(look("pending"), ["Eingangsverzögerung", "bad", "mdi:shield-alert", false]);
  assert.deepEqual(look("triggered"), ["ALARM", "bad", "mdi:bell-ring", true]);
});

test("unavailable and unknown are grey and show no since", () => {
  const { model } = loadCard().module.exports;
  for (const [s, label] of [["unavailable", "Nicht verfügbar"], ["unknown", "Unbekannt"]]) {
    const d = model(mkHass(s), { entity: ID }, NOW);
    assert.equal(d.label, label);
    assert.equal(d.tone, "off");
    assert.equal(d.since, "");
  }
});

test("English labels and times", () => {
  const { model } = loadCard().module.exports;
  const d = model(mkHass("armed_away", { lang: "en" }), { entity: ID }, NOW);
  assert.equal(d.label, "Armed · Away");
  assert.match(d.since, /^since 7:42\sAM$/);
});

test("since: a date before today, hidden with show_since: false, never in the future", () => {
  const { model } = loadCard().module.exports;
  assert.equal(model(mkHass("armed_away", { changed: at(5, 22, 10) }), { entity: ID }, NOW).since, "seit 5.12.");
  assert.equal(model(mkHass("armed_away", { changed: at(5, 22, 10), lang: "en" }), { entity: ID }, NOW).since, "since Dec 5");
  assert.equal(model(mkHass(), { entity: ID, show_since: false }, NOW).since, "");
  assert.equal(model(mkHass("disarmed", { changed: at(9, 7, 0) }), { entity: ID }, NOW).since, "");
  assert.equal(model(mkHass("disarmed", { changed: "nonsense" }), { entity: ID }, NOW).since, "");
});

test("name and icon from the config win", () => {
  const { model } = loadCard().module.exports;
  const d = model(mkHass(), { entity: ID, name: "Haus", icon: "mdi:home-lock" }, NOW);
  assert.equal(d.name, "Haus");
  assert.equal(d.icon, "mdi:home-lock");
  const hass = mkHass();
  delete hass.states[ID].attributes.friendly_name;
  assert.equal(model(hass, { entity: ID }, NOW).name, "Alarmanlage");
  assert.equal(model(mkHass("disarmed", { lang: "en", attrs: { friendly_name: "" } }), { entity: ID }, NOW).name, "Alarm");
});

test("unknown state names come from formatEntityState, else the raw state", () => {
  const { model } = loadCard().module.exports;
  const hass = mkHass("armed_special");
  assert.equal(model(hass, { entity: ID }, NOW).label, "armed_special");
  hass.formatEntityState = () => "Sonder";
  assert.equal(model(hass, { entity: ID }, NOW).label, "Sonder");
});

// ------------------------------------------------------------ card

test("rendered row: badge, name, since, pill; tap opens more-info", () => {
  const r = render({ entity: ID }, mkHass());
  assert.equal(r.name, "Alarmanlage");
  assert.equal(r.since, "seit 7:42");
  assert.equal(r.pill, "Deaktiviert");
  assert.equal(r.icon, "mdi:shield-off-outline");
  assert.match(r.color, /--ha-good/);
  assert.equal(r.cls, "");
  r.root.click();
  const ev = r.card.dispatched[0];
  assert.equal(ev.type, "hass-more-info");
  assert.equal(ev.detail.entityId, ID);
});

test("triggered paints the whole row", () => {
  const r = render({ entity: ID }, mkHass("triggered"));
  assert.equal(r.cls, "alarm");
  assert.equal(r.pill, "ALARM");
  assert.match(r.color, /--ha-bad/);
});

test("hints without entity and for a missing entity, no silent empty card", () => {
  const a = render({}, mkHass());
  assert.equal(a.cls, "hint");
  assert.match(a.root.textContent, /alarm_control_panel/);
  const b = render({ entity: "alarm_control_panel.weg" }, mkHass());
  assert.match(b.root.textContent, /alarm_control_panel\.weg nicht gefunden/);
});

test("invalid config is rejected", () => {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  assert.throws(() => card.setConfig("x"), /Invalid/);
  assert.throws(() => card.setConfig({ entity: "light.flur" }), /alarm_control_panel/);
  card.setConfig({});
});

test("render errors are shown inside the card", () => {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID });
  const hass = mkHass();
  Object.defineProperty(hass, "states", { get() { throw new Error("boom"); } });
  card.hass = hass;
  const c = card.shadowRoot.querySelector("ha-card");
  assert.equal(c.className, "warning");
  assert.match(c.textContent, /boom/);
});

test("one row in sections, stub config picks the first alarm panel", () => {
  const ctx = loadCard();
  const Card = ctx.customElements.get("house-alarm-card");
  const card = new Card();
  assert.deepEqual(plain(card.getGridOptions()), { columns: 6, min_columns: 3, rows: 1, min_rows: 1, max_rows: 1 });
  assert.deepEqual(plain(card.getLayoutOptions()), { grid_columns: 2, grid_rows: 1 });
  assert.equal(card.getCardSize(), 1);
  assert.deepEqual(plain(Card.getStubConfig(mkHass())), { entity: ID });
  assert.deepEqual(plain(Card.getStubConfig({ states: {} })), {});
});

// ------------------------------------------------------------ editor

test("editor: alarm panels only, drops empty values and the default", () => {
  const ctx = loadCard();
  const ed = new (ctx.customElements.get("house-alarm-card-editor"))();
  ed.setConfig({ type: "custom:house-alarm-card", entity: ID });
  const schema = plain(ed._schema());
  assert.deepEqual(schema[0].selector.entity.filter, [{ domain: "alarm_control_panel" }]);
  ed._onFormValue({ entity: ID, name: "", show_since: true });
  assert.deepEqual(plain(ed.dispatched[0].detail.config), { type: "custom:house-alarm-card", entity: ID });
  ed._onFormValue({ entity: ID, name: "Haus", show_since: false });
  assert.deepEqual(plain(ed.dispatched[1].detail.config), { type: "custom:house-alarm-card", entity: ID, name: "Haus", show_since: false });
});

// ------------------------------------------------------------ disarm keypad

const TRIG = "event.walldisplay_taste_4";
const ago = (s) => new Date(NOW - s * 1000).toISOString();

function hassWith(state, trigger, opts = {}) {
  const h = mkHass(state, opts);
  if (trigger !== undefined) {
    h.states[TRIG] = { entity_id: TRIG, state: trigger, last_changed: opts.trigChanged || trigger, attributes: { event_type: "single_push" } };
  }
  h.user = { id: "u1", name: opts.user || "eg-main-walldisplay" };
  h.calls = [];
  h.callService = (domain, service, data) => {
    h.calls.push({ domain, service, data });
    return opts.reject ? Promise.reject(opts.reject) : Promise.resolve();
  };
  return h;
}

const flush = () => new Promise((r) => setImmediate(r));

function keypadCard(config, hass) {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID, keypad_trigger: TRIG, ...config });
  card.hass = hass;
  const pad = () => {
    const host = ctx.document.body.children[0];
    return host ? host.shadowRoot.querySelector(".pad") : null;
  };
  const key = (k) => pad().querySelector(`.k-${k}`);
  return { ctx, card, pad, key };
}

test("keypad: only a fresh trigger opens it, and only while armed", () => {
  const { shouldOpenKeypad } = loadCard().module.exports;
  const cfg = { entity: ID, keypad_trigger: TRIG };
  const open = (h, prev) => shouldOpenKeypad(h, cfg, prev, NOW);
  assert.equal(open(hassWith("armed_home", ago(5))), true);
  assert.equal(open(hassWith("armed_away", ago(5))), true);
  assert.equal(open(hassWith("triggered", ago(5))), true);
  assert.equal(open(hassWith("disarmed", ago(5))), false);
  assert.equal(open(hassWith("unavailable", ago(5))), false);
  assert.equal(open(hassWith("armed_home", ago(120))), false, "stale press");
  assert.equal(open(hassWith("armed_home", new Date(NOW + 120000).toISOString())), false, "future press");
  assert.equal(open(hassWith("armed_home", "unavailable", { trigChanged: ago(1) })), false);
  assert.equal(open(hassWith("armed_home", undefined)), false, "missing trigger entity");
  assert.equal(shouldOpenKeypad(hassWith("armed_home", ago(5)), { entity: ID }, undefined, NOW), false, "no trigger configured");
  const h = hassWith("armed_home", ago(5));
  const sig = `${h.states[TRIG].state}|${h.states[TRIG].last_changed}`;
  assert.equal(open(h, sig), false, "same press seen before");
});

test("keypad: a restored old press with a fresh last_changed (HA restart) stays quiet", () => {
  const { shouldOpenKeypad } = loadCard().module.exports;
  const h = hassWith("armed_home", ago(3600), { trigChanged: ago(2) });
  assert.equal(shouldOpenKeypad(h, { entity: ID, keypad_trigger: TRIG }, "old", NOW), false);
  // Entities whose state is no timestamp use last_changed
  h.states[TRIG] = { entity_id: TRIG, state: "on", last_changed: ago(2), attributes: {} };
  assert.equal(shouldOpenKeypad(h, { entity: ID, keypad_trigger: TRIG }, "old", NOW), true);
});

test("keypad: keypad_users limits who sees it", () => {
  const { shouldOpenKeypad } = loadCard().module.exports;
  const cfg = { entity: ID, keypad_trigger: TRIG, keypad_users: ["eg-main-walldisplay"] };
  assert.equal(shouldOpenKeypad(hassWith("armed_home", ago(5)), cfg, undefined, NOW), true);
  assert.equal(shouldOpenKeypad(hassWith("armed_home", ago(5), { user: "Yann" }), cfg, undefined, NOW), false);
  assert.equal(shouldOpenKeypad(hassWith("armed_home", ago(5), { user: "EG-Main-Walldisplay" }), { ...cfg, keypad_users: "eg-main-walldisplay" }, undefined, NOW), true);
  assert.equal(shouldOpenKeypad(hassWith("armed_home", ago(5)), { ...cfg, keypad_users: [] }, undefined, NOW), true);
});

test("keypad: kind follows code_format, errors map to plain text", () => {
  const { keypadKind, codeError, STRINGS } = loadCard().module.exports;
  assert.equal(keypadKind({ attributes: { code_format: "number" } }), "number");
  assert.equal(keypadKind({ attributes: { code_format: "text" } }), "text");
  assert.equal(keypadKind({ attributes: {} }), "none");
  const t = STRINGS.de;
  assert.equal(codeError({ translation_key: "alarm_code_invalid", message: "Wrong or missing alarm code" }, t), "Falscher Code");
  assert.equal(codeError({ translation_key: "alarm_code_locked" }, t), t.keypad.locked);
  assert.equal(codeError({ code: "home_assistant_error", message: "Boom" }, t), "Boom");
  assert.equal(codeError(undefined, t), t.keypad.failed);
});

test("keypad: button press opens it, the code goes to alarm_disarm, success closes it", async () => {
  const before = hassWith("armed_home", ago(600), { attrs: { code_format: "number" } });
  const { ctx, card, pad, key } = keypadCard({}, before);
  assert.equal(ctx.document.body.children.length, 0, "old press on load: no keypad");

  const h = hassWith("armed_home", ago(2), { attrs: { code_format: "number" } });
  card.hass = h;
  assert.equal(ctx.document.body.children.length, 1);
  assert.equal(pad().querySelector(".title").textContent, "Alarm deaktivieren");
  assert.ok(pad().querySelector(".go").hasAttribute("disabled"), "Disarm needs a code");

  ["9", "9", "clr", "4", "7", "1", "2", "del", "1"].forEach((k) => key(k).click());
  assert.equal(pad().querySelector(".dots").textContent, "●●●●");
  assert.ok(!pad().textContent.includes("4711"), "code never shown");
  pad().querySelector(".go").click();
  await flush();
  assert.deepEqual(plain(h.calls), [{ domain: "alarm_control_panel", service: "alarm_disarm", data: { entity_id: ID, code: "4711" } }]);
  assert.equal(ctx.document.body.children.length, 0, "closed after success");

  // The same press does not open it again
  card.hass = hassWith("armed_home", h.states[TRIG].state, { attrs: { code_format: "number" } });
  assert.equal(ctx.document.body.children.length, 0);
});

test("keypad: wrong code shows the error and clears the entry", async () => {
  const h = hassWith("armed_away", ago(2), { attrs: { code_format: "number" }, reject: { translation_key: "alarm_code_invalid", message: "x" } });
  const { ctx, pad, key } = keypadCard({}, h);
  ["0", "0", "0", "0"].forEach((k) => key(k).click());
  pad().querySelector(".go").click();
  await flush();
  assert.equal(ctx.document.body.children.length, 1, "stays open");
  assert.equal(pad().querySelector(".msg").textContent, "Falscher Code");
  assert.equal(pad().querySelector(".dots").textContent, "Code eingeben");
});

test("keypad: digits from a hardware keyboard, Escape closes", () => {
  const h = hassWith("armed_home", ago(2), { attrs: { code_format: "number" } });
  const { ctx, pad } = keypadCard({}, h);
  const send = (key) => ctx.document.keyListeners.forEach((fn) => fn({ key }));
  send("1"); send("2"); send("x");
  assert.equal(pad().querySelector(".dots").textContent, "●●");
  send("Escape");
  assert.equal(ctx.document.body.children.length, 0);
  assert.equal(ctx.document.keyListeners.length, 0);
});

test("keypad: closes when disarmed elsewhere, after idle time, and with the card", () => {
  const h = hassWith("armed_home", ago(2), { attrs: { code_format: "number" } });
  const { ctx, card } = keypadCard({}, h);
  assert.equal(ctx.document.body.children.length, 1);
  card.hass = hassWith("disarmed", h.states[TRIG].state, { attrs: { code_format: "number" } });
  assert.equal(ctx.document.body.children.length, 0);

  const k2 = keypadCard({}, hassWith("armed_home", ago(2), { attrs: { code_format: "number" } }));
  const idle = k2.ctx.timeouts[k2.ctx.timeouts.length - 1];
  assert.equal(idle.ms, 60000);
  idle.fn();
  assert.equal(k2.ctx.document.body.children.length, 0);

  const k3 = keypadCard({}, hassWith("armed_home", ago(2), { attrs: { code_format: "number" } }));
  k3.card.disconnectedCallback();
  assert.equal(k3.ctx.document.body.children.length, 0);
});

test("keypad: without code_format it is a confirm button that sends no code", async () => {
  const h = hassWith("armed_home", ago(2));
  const { ctx, pad } = keypadCard({}, h);
  assert.equal(pad().querySelector(".keys"), null);
  pad().querySelector(".go").click();
  await flush();
  assert.deepEqual(plain(h.calls[0].data), { entity_id: ID });
  assert.equal(ctx.document.body.children.length, 0);
});

test("keypad: tap on the row still opens more-info, never the keypad", () => {
  const h = hassWith("armed_home", ago(600), { attrs: { code_format: "number" } });
  const { ctx, card } = keypadCard({}, h);
  card.shadowRoot.querySelector("ha-card").click();
  assert.equal(card.dispatched[0].type, "hass-more-info");
  assert.equal(ctx.document.body.children.length, 0);
});

// ------------------------------------------------------------ mode chips

const HM = "input_select.hausmodus";
const SA = "input_select.saison";
const MODES = [
  { entity: HM, default: "Normal", icons: { Normal: "mdi:home", Urlaub: "mdi:beach", "Urlaub abwesend": "mdi:airplane" } },
  SA,
];

function hassModes(alarm = "disarmed", haus = "Normal", saison = "Winter") {
  const h = mkHass(alarm);
  h.states[HM] = { entity_id: HM, state: haus, attributes: { friendly_name: "Hausmodus", icon: "mdi:home-account", options: ["Normal", "Urlaub", "Urlaub abwesend"] } };
  if (saison !== null) h.states[SA] = { entity_id: SA, state: saison, attributes: { friendly_name: "Saison", icon: "mdi:sun-snowflake-variant" } };
  return h;
}

test("modes: without the option the model and the row stay as they were", () => {
  const { model } = loadCard().module.exports;
  assert.equal("modes" in model(hassModes(), { entity: ID }, NOW), false);
  assert.equal("modes" in model(hassModes(), { entity: ID, modes: [] }, NOW), false);
  const r = render({ entity: ID }, hassModes());
  assert.equal(r.root.querySelector(".modes"), null);
  assert.equal(r.root.querySelectorAll(".chip").length, 0);
});

test("modes: one chip per helper with its state, icon per option, grey on the default", () => {
  const { model } = loadCard().module.exports;
  assert.deepEqual(plain(model(hassModes(), { entity: ID, modes: MODES }, NOW).modes), [
    { entity: HM, title: "Hausmodus", label: "Normal", icon: "mdi:home", active: false, off: false },
    { entity: SA, title: "Saison", label: "Winter", icon: "mdi:sun-snowflake-variant", active: false, off: false },
  ]);
});

test("modes: a state other than `default` is highlighted, without `default` never", () => {
  const { model } = loadCard().module.exports;
  const m = plain(model(hassModes("armed_away", "Urlaub abwesend", "Sommer"), { entity: ID, modes: MODES }, NOW).modes);
  assert.deepEqual(m[0], { entity: HM, title: "Hausmodus", label: "Urlaub abwesend", icon: "mdi:airplane", active: true, off: false });
  assert.equal(m[1].label, "Sommer");
  assert.equal(m[1].active, false);
});

test("modes: icon falls back to the mode's `icon`, the entity's icon, then a generic one", () => {
  const { model } = loadCard().module.exports;
  const h = hassModes("disarmed", "Urlaub");
  const one = (mode) => plain(model(h, { entity: ID, modes: [mode] }, NOW).modes[0].icon);
  assert.equal(one({ entity: HM, icons: { Normal: "mdi:home" }, icon: "mdi:tag" }), "mdi:tag");
  assert.equal(one({ entity: HM, icons: { Normal: "mdi:home" } }), "mdi:home-account");
  delete h.states[HM].attributes.icon;
  assert.equal(one(HM), "mdi:tune-variant");
});

test("modes: missing and unavailable helpers are shown as grey chips, never dropped silently", () => {
  const { model } = loadCard().module.exports;
  const h = hassModes("disarmed", "unavailable", null);
  const m = plain(model(h, { entity: ID, modes: MODES }, NOW).modes);
  assert.deepEqual(m[0], { entity: HM, title: "Hausmodus", label: "Nicht verfügbar", icon: "mdi:home-account", active: false, off: true });
  assert.deepEqual(m[1], { entity: SA, title: SA, label: SA, icon: "mdi:help-circle-outline", active: false, off: true });
});

test("modes: hidden while the alarm is triggered", () => {
  const { model } = loadCard().module.exports;
  assert.equal("modes" in model(hassModes("triggered", "Urlaub"), { entity: ID, modes: MODES }, NOW), false);
  const r = render({ entity: ID, modes: MODES }, hassModes("triggered", "Urlaub"));
  assert.equal(r.cls, "alarm");
  assert.equal(r.root.querySelectorAll(".chip").length, 0);
});

test("modes: chips sit between since and the state pill, the active one is marked", () => {
  const r = render({ entity: ID, modes: MODES }, hassModes("disarmed", "Urlaub"));
  assert.equal(r.cls, "has-modes");
  const order = r.root.children.map((c) => c.className);
  assert.deepEqual(order, ["badge", "name", "since", "modes", "state"]);
  const chips = r.root.querySelectorAll(".chip");
  assert.deepEqual(chips.map((c) => c.className), ["chip active", "chip"]);
  assert.deepEqual(chips.map((c) => c.querySelector(".txt").textContent), ["Urlaub", "Winter"]);
  assert.deepEqual(chips.map((c) => c.querySelector("ha-icon").getAttribute("icon")), ["mdi:beach", "mdi:sun-snowflake-variant"]);
  assert.equal(chips[0].getAttribute("title"), "Hausmodus: Urlaub");
  assert.equal(r.pill, "Deaktiviert");
});

test("modes: tap on a chip opens that helper's more-info, not the alarm's, and calls no service", () => {
  const h = hassModes();
  h.calls = [];
  h.callService = (...a) => { h.calls.push(a); return Promise.resolve(); };
  const r = render({ entity: ID, modes: MODES }, h);
  let stopped = 0;
  const chip = r.root.querySelectorAll(".chip")[1];
  chip.listeners.click.forEach((fn) => fn({ target: chip, stopPropagation() { stopped++; } }));
  assert.equal(stopped, 1);
  assert.equal(r.card.dispatched.length, 1);
  assert.equal(r.card.dispatched[0].type, "hass-more-info");
  assert.equal(r.card.dispatched[0].detail.entityId, SA);
  r.root.click();
  assert.equal(r.card.dispatched[1].detail.entityId, ID);
  assert.equal(h.calls.length, 0);
});

test("modes: the row re-renders when a helper changes", () => {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID, modes: MODES });
  card.hass = hassModes();
  const txt = () => card.shadowRoot.querySelectorAll(".txt").map((c) => c.textContent);
  assert.deepEqual(txt(), ["Normal", "Winter"]);
  card.hass = hassModes("disarmed", "Urlaub abwesend", "Sommer");
  assert.deepEqual(txt(), ["Urlaub abwesend", "Sommer"]);
});

test("modes: invalid `modes` is rejected", () => {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  assert.throws(() => card.setConfig({ entity: ID, modes: "input_select.x" }), /modes/);
  assert.throws(() => card.setConfig({ entity: ID, modes: [{ default: "Normal" }] }), /modes/);
  assert.throws(() => card.setConfig({ entity: ID, modes: [42] }), /modes/);
  card.setConfig({ entity: ID, modes: MODES });
});

test("modes: narrow cards drop the chip text, very narrow ones have no room for chips", () => {
  const block = (w) => SOURCE.split(`@container (max-width: ${w}px) {`)[1].split("\n  }\n")[0];
  assert.match(block(560), /\.chip \.txt \{ display: none; \}/);
  assert.doesNotMatch(block(560), /\.modes \{ display: none; \}/);
  assert.match(block(300), /\.modes \{ display: none; \}\n\s*\.modes \+ \.state \{ margin-left: auto; \}/);
});

test("editor: modes are picked as select helpers, per-mode settings from YAML survive", () => {
  const ctx = loadCard();
  const ed = new (ctx.customElements.get("house-alarm-card-editor"))();
  ed.setConfig({ type: "custom:house-alarm-card", entity: ID, modes: MODES });
  const field = plain(ed._schema()).find((s) => s.name === "modes");
  assert.deepEqual(field.selector.entity, { multiple: true, filter: [{ domain: ["input_select", "select"] }] });
  assert.deepEqual(plain(ed._formData().modes), [HM, SA]);
  ed._onFormValue({ entity: ID, modes: [SA, HM, "select.neu"] });
  assert.deepEqual(plain(ed.dispatched[0].detail.config.modes), [SA, MODES[0], "select.neu"]);
  ed._onFormValue({ entity: ID, modes: [] });
  assert.equal("modes" in ed.dispatched[1].detail.config, false);
});

// ------------------------------------------------------------ arming countdown

const TIMER = "timer.vollschutz_countdown";

// A timer helper that ends `left` seconds after NOW
function withTimer(hass, left, opts = {}) {
  hass.states[TIMER] = {
    entity_id: TIMER,
    state: opts.state || "active",
    attributes: { duration: opts.duration || "0:01:00", finishes_at: new Date(NOW + left * 1000).toISOString(), ...(opts.attrs || {}) },
  };
  return hass;
}

test("countdown: without the option or with an idle timer the row stays as it was", () => {
  const { model } = loadCard().module.exports;
  const base = plain(model(mkHass(), { entity: ID }, NOW));
  assert.deepEqual(plain(model(withTimer(mkHass(), 42), { entity: ID }, NOW)), base);
  for (const state of ["idle", "paused", "unavailable"]) {
    assert.deepEqual(plain(model(withTimer(mkHass(), 42, { state }), { entity: ID, arming_timer: TIMER }, NOW)), base, state);
  }
  assert.deepEqual(plain(model(mkHass(), { entity: ID, arming_timer: TIMER }, NOW)), base, "missing timer");
});

test("countdown: a running timer shows the seconds left instead of since", () => {
  const { model, clockText } = loadCard().module.exports;
  const d = model(withTimer(mkHass(), 42), { entity: ID, arming_timer: TIMER }, NOW);
  assert.equal(d.label, "Scharf in 0:42");
  assert.equal(d.since, "");
  assert.equal(d.tone, "warn");
  assert.equal(d.icon, "mdi:shield-sync");
  assert.deepEqual(plain(d.countdown), { left: 42, total: 60 });
  assert.equal(model(withTimer(mkHass("disarmed", { lang: "en" }), 42), { entity: ID, arming_timer: TIMER }, NOW).label, "Arming in 0:42");
  assert.equal(clockText(60), "1:00");
  assert.equal(clockText(125), "2:05");
  assert.equal(clockText(-3), "0:00");
});

test("countdown: clamped to the timer's duration, never below zero, partial seconds round up", () => {
  const { countdown } = loadCard().module.exports;
  assert.deepEqual(plain(countdown(withTimer(mkHass(), 75), TIMER, NOW)), { left: 60, total: 60 });
  assert.deepEqual(plain(countdown(withTimer(mkHass(), -5), TIMER, NOW)), { left: 0, total: 60 });
  assert.deepEqual(plain(countdown(withTimer(mkHass(), 41.2), TIMER, NOW)), { left: 42, total: 60 });
  assert.deepEqual(plain(countdown(withTimer(mkHass(), 90, { duration: "0:02:00" }), TIMER, NOW)), { left: 90, total: 120 });
  assert.equal(countdown(withTimer(mkHass(), 42, { attrs: { finishes_at: undefined } }), TIMER, NOW), null);
});

test("countdown: only while disarmed, an armed or triggered alarm shows its own state", () => {
  const { model } = loadCard().module.exports;
  for (const state of ["armed_home", "armed_away", "arming", "pending", "triggered", "unavailable"]) {
    const d = model(withTimer(mkHass(state), 42), { entity: ID, arming_timer: TIMER }, NOW);
    assert.equal(d.countdown, undefined, state);
    assert.notEqual(d.label, "Scharf in 0:42", state);
  }
});

test("countdown: the row gets a bar, and the seconds are painted into the same row", () => {
  const ticks = [];
  const ctx = makeContext({ module: { exports: {} }, Date: FixedDate, setInterval: (fn, ms) => { ticks.push(ms); return ticks.length; }, clearInterval: (id) => ticks.push(`clear ${id}`) });
  vm.runInContext(SOURCE, ctx);
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID, arming_timer: TIMER });
  card.hass = withTimer(mkHass(), 60);
  const row = card.shadowRoot.querySelector("ha-card");
  const pill = row.querySelector(".pill");
  const bar = row.querySelector(".bar");
  assert.equal(row.className, "countdown");
  assert.equal(pill.textContent, "Scharf in 1:00");
  assert.equal(bar.style.getPropertyValue("width"), "100%");
  assert.equal(row.querySelector(".since"), null);
  assert.deepEqual(ticks, [1000], "ticks once a second while it runs");

  card.hass = withTimer(mkHass(), 15);
  assert.equal(card.shadowRoot.querySelector("ha-card"), row, "no re-render for a second");
  assert.equal(pill.textContent, "Scharf in 0:15");
  assert.equal(bar.style.getPropertyValue("width"), "25%");
  assert.deepEqual(ticks, [1000]);

  // Cancelled or finished: back to the plain row, the second timer stops
  card.hass = mkHass();
  const after = card.shadowRoot.querySelector("ha-card");
  assert.equal(after.className, "");
  assert.equal(after.querySelector(".bar"), null);
  assert.equal(after.querySelector(".pill").textContent, "Deaktiviert");
  assert.deepEqual(ticks, [1000, "clear 1"]);
});

test("countdown: mode chips stay, the second timer stops with the card", () => {
  const ticks = [];
  const ctx = makeContext({ module: { exports: {} }, Date: FixedDate, setInterval: (fn, ms) => { ticks.push(ms); return ticks.length; }, clearInterval: (id) => ticks.push(`clear ${id}`) });
  vm.runInContext(SOURCE, ctx);
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID, arming_timer: TIMER, modes: ["input_select.hausmodus"] });
  const hass = withTimer(mkHass(), 30);
  hass.states["input_select.hausmodus"] = { entity_id: "input_select.hausmodus", state: "Normal", attributes: { friendly_name: "Hausmodus" } };
  card.hass = hass;
  const row = card.shadowRoot.querySelector("ha-card");
  assert.equal(row.className, "countdown has-modes");
  assert.equal(row.querySelectorAll(".chip").length, 1);
  card.disconnectedCallback();
  assert.ok(ticks.includes("clear 1"));
});

test("countdown: `arming_timer` must be a timer, the editor offers timers only", () => {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  assert.throws(() => card.setConfig({ entity: ID, arming_timer: "light.flur" }), /arming_timer/);
  card.setConfig({ entity: ID, arming_timer: TIMER });
  const editor = new (ctx.customElements.get("house-alarm-card-editor"))();
  const field = editor._schema().find((s) => s.name === "arming_timer");
  assert.deepEqual(plain(field.selector), { entity: { filter: [{ domain: "timer" }] } });
  for (const lang of ["de", "en"]) assert.ok(ctx.module.exports.STRINGS[lang].editor.arming_timer, lang);
});

// ------------------------------------------------------------ notice

const NOTE = "input_text.vollschutz_hinweis";
const NOTE_TEXT = "Vollschutz nicht möglich | Noch offen: | EG Schlafzimmer Fensterkontakt";

function withNote(hass, text, ageSeconds = 1) {
  hass.states[NOTE] = { entity_id: NOTE, state: text, last_changed: new Date(NOW - ageSeconds * 1000).toISOString(), attributes: {} };
  return hass;
}

function noticeCard(config = {}) {
  const ctx = loadCard();
  const card = new (ctx.customElements.get("house-alarm-card"))();
  card.setConfig({ entity: ID, notice: NOTE, ...config });
  const hosts = () => ctx.document.body.children.filter((c) => c.hasAttribute("data-house-alarm-notice"));
  return { ctx, card, hosts };
}

test("notice: `|` splits the text into heading and lines, empty and unknown mean none", () => {
  const { noticeLines } = loadCard().module.exports;
  assert.deepEqual(plain(noticeLines({ state: NOTE_TEXT })), ["Vollschutz nicht möglich", "Noch offen:", "EG Schlafzimmer Fensterkontakt"]);
  assert.deepEqual(plain(noticeLines({ state: " Nur eine Zeile " })), ["Nur eine Zeile"]);
  for (const state of ["", "  ", " | ", "unknown", "unavailable"]) assert.deepEqual(plain(noticeLines({ state })), [], JSON.stringify(state));
  assert.deepEqual(plain(noticeLines(undefined)), []);
});

test("notice: only a text that has just changed pops up", () => {
  const { shouldShowNotice } = loadCard().module.exports;
  const cfg = { entity: ID, notice: NOTE };
  const fresh = withNote(mkHass(), NOTE_TEXT);
  assert.equal(shouldShowNotice(fresh, cfg, "old", NOW), true);
  assert.equal(shouldShowNotice(fresh, cfg, undefined, NOW), true, "page loaded right after the press");
  assert.equal(shouldShowNotice(fresh, cfg, `${NOTE_TEXT}|${fresh.states[NOTE].last_changed}`, NOW), false, "unchanged");
  assert.equal(shouldShowNotice(withNote(mkHass(), NOTE_TEXT, 120), cfg, undefined, NOW), false, "old text after a reload");
  assert.equal(shouldShowNotice(withNote(mkHass(), ""), cfg, "old", NOW), false, "emptied");
  assert.equal(shouldShowNotice(fresh, { entity: ID }, "old", NOW), false, "no option");
  assert.equal(shouldShowNotice(mkHass(), cfg, "old", NOW), false, "missing entity");
  const user = (name) => ({ ...fresh, user: { name, id: "1" } });
  assert.equal(shouldShowNotice(user("ug-main-walldisplay"), { ...cfg, keypad_users: ["ug-main-walldisplay"] }, "old", NOW), true);
  assert.equal(shouldShowNotice(user("yann"), { ...cfg, keypad_users: ["ug-main-walldisplay"] }, "old", NOW), false);
});

test("notice: shown over the page with heading and lines, tap or 30 s close it", () => {
  const { ctx, card, hosts } = noticeCard();
  card.hass = withNote(mkHass(), "", 300);
  assert.equal(hosts().length, 0);
  card.hass = withNote(mkHass(), NOTE_TEXT);
  assert.equal(hosts().length, 1);
  const root = hosts()[0].shadowRoot;
  assert.equal(root.querySelector(".title").textContent, "Vollschutz nicht möglich");
  assert.deepEqual(root.querySelectorAll(".line").map((l) => l.textContent), ["Noch offen:", "EG Schlafzimmer Fensterkontakt"]);
  assert.equal(root.querySelector("button").textContent, "OK");
  assert.equal(root.querySelector("ha-icon").getAttribute("icon"), "mdi:alert-circle-outline");
  // The same state again (any other entity changed) opens no second one
  card.hass = withNote(mkHass("disarmed", { changed: at(8, 12, 9) }), NOTE_TEXT);
  assert.equal(hosts().length, 1);
  root.querySelector(".veil").click();
  assert.equal(hosts().length, 0);

  const b = noticeCard();
  b.card.hass = withNote(mkHass(), NOTE_TEXT);
  const timer = b.ctx.timeouts.find((t) => t.ms === 30000);
  assert.ok(timer, "closes by itself");
  timer.fn();
  assert.equal(b.hosts().length, 0);
});

test("notice: an emptied text takes it away, a new text replaces it, the card takes it along", () => {
  const { card, hosts } = noticeCard();
  card.hass = withNote(mkHass(), NOTE_TEXT, 3);
  assert.equal(hosts().length, 1);
  card.hass = withNote(mkHass(), "", 2);
  assert.equal(hosts().length, 0);
  card.hass = withNote(mkHass(), NOTE_TEXT, 1);
  assert.equal(hosts().length, 1, "the same text after a clear shows again");
  card.hass = withNote(mkHass(), "Anderer Hinweis", 0);
  assert.equal(hosts().length, 1);
  assert.equal(hosts()[0].shadowRoot.querySelector(".title").textContent, "Anderer Hinweis");
  assert.equal(hosts()[0].shadowRoot.querySelectorAll(".line").length, 0);
  card.disconnectedCallback();
  assert.equal(hosts().length, 0);
});

test("notice: calls no service and leaves the row alone; the editor offers text helpers and sensors", () => {
  const { ctx, card } = noticeCard();
  const calls = [];
  const hass = withNote(mkHass(), NOTE_TEXT);
  hass.callService = (...a) => calls.push(a);
  card.hass = hass;
  assert.equal(card.shadowRoot.querySelector(".pill").textContent, "Deaktiviert");
  ctx.document.body.children[0].shadowRoot.querySelector(".veil").click();
  assert.equal(calls.length, 0);
  const editor = new (ctx.customElements.get("house-alarm-card-editor"))();
  const field = editor._schema().find((s) => s.name === "notice");
  assert.deepEqual(plain(field.selector), { entity: { filter: [{ domain: ["input_text", "sensor"] }] } });
  for (const lang of ["de", "en"]) assert.ok(ctx.module.exports.STRINGS[lang].editor.notice, lang);
});
