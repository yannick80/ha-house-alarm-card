/**
 * House Alarm Card – a Home Assistant dashboard card that shows an alarm
 * control panel in a single row: name, since when, and the state as a
 * coloured badge. Tap opens Home Assistant's dialog with the keypad.
 * https://github.com/yannick80/ha-house-alarm-card
 *
 * Plain custom element, no build step and no dependencies.
 */

(function () {
"use strict";

const VERSION = "0.1.0";
const CARD = "house-alarm-card";
const DOMAIN = "alarm_control_panel";

// state -> look. `tone` picks the colour, `alarm` paints the whole row.
const LOOK = {
  disarmed: { icon: "mdi:shield-off-outline", tone: "good" },
  armed_home: { icon: "mdi:shield-home", tone: "warn" },
  armed_night: { icon: "mdi:shield-moon", tone: "warn" },
  armed_away: { icon: "mdi:shield-lock", tone: "bad" },
  armed_vacation: { icon: "mdi:shield-airplane", tone: "bad" },
  armed_custom_bypass: { icon: "mdi:security", tone: "warn" },
  arming: { icon: "mdi:shield-sync", tone: "warn" },
  disarming: { icon: "mdi:shield-sync", tone: "good" },
  pending: { icon: "mdi:shield-alert", tone: "bad" },
  triggered: { icon: "mdi:bell-ring", tone: "bad", alarm: true },
};
const OFF_LOOK = { icon: "mdi:shield-remove-outline", tone: "off" };

const STRINGS = {
  de: {
    name: "Alarmanlage",
    states: {
      disarmed: "Deaktiviert",
      armed_home: "Scharf · Zuhause",
      armed_night: "Scharf · Nacht",
      armed_away: "Scharf · Abwesend",
      armed_vacation: "Scharf · Urlaub",
      armed_custom_bypass: "Scharf · Eigene",
      arming: "Wird scharf",
      disarming: "Wird deaktiviert",
      pending: "Eingangsverzögerung",
      triggered: "ALARM",
      unavailable: "Nicht verfügbar",
      unknown: "Unbekannt",
    },
    since: "seit {v}",
    no_entity: "Bitte eine Alarmanlage auswählen (alarm_control_panel).",
    missing: "Entität {e} nicht gefunden",
    editor: {
      entity: "Alarmanlage",
      name: "Name (leer = Name der Entität)",
      show_since: "„seit …“ anzeigen",
    },
  },
  en: {
    name: "Alarm",
    states: {
      disarmed: "Disarmed",
      armed_home: "Armed · Home",
      armed_night: "Armed · Night",
      armed_away: "Armed · Away",
      armed_vacation: "Armed · Vacation",
      armed_custom_bypass: "Armed · Custom",
      arming: "Arming",
      disarming: "Disarming",
      pending: "Pending",
      triggered: "ALARM",
      unavailable: "Unavailable",
      unknown: "Unknown",
    },
    since: "since {v}",
    no_entity: "Please pick an alarm panel (alarm_control_panel).",
    missing: "Entity {e} not found",
    editor: {
      entity: "Alarm panel",
      name: "Name (empty = entity name)",
      show_since: "Show “since …”",
    },
  },
};

function langOf(hass) {
  const l = (hass && ((hass.locale && hass.locale.language) || hass.language)) || "en";
  return String(l).toLowerCase();
}

function strings(hass) {
  return STRINGS[langOf(hass).split("-")[0]] || STRINGS.en;
}

function fmt(template, values) {
  return template.replace(/\{(\w+)\}/g, (m, k) => (values[k] !== undefined ? values[k] : m));
}

function sameDay(a, b) {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

// "7:42" today, "5.12." (or "Dec 5") before
function sinceText(t, now, lang) {
  const d = new Date(t);
  const de = lang.indexOf("de") === 0;
  if (sameDay(t, now)) {
    if (de) return `${d.getHours()}:${d.getMinutes() < 10 ? "0" : ""}${d.getMinutes()}`;
    try {
      return d.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });
    } catch (e) {
      return `${d.getHours()}:${d.getMinutes() < 10 ? "0" : ""}${d.getMinutes()}`;
    }
  }
  if (de) return `${d.getDate()}.${d.getMonth() + 1}.`;
  try {
    return d.toLocaleDateString(lang, { day: "numeric", month: "short" });
  } catch (e) {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
}

// Everything the card shows, without DOM
function model(hass, config, now) {
  const t = strings(hass);
  const id = config.entity;
  if (!id) return { hint: t.no_entity };
  const st = hass && hass.states && hass.states[id];
  if (!st) return { hint: fmt(t.missing, { e: id }) };
  const a = st.attributes || {};
  const state = String(st.state);
  const look = LOOK[state] || OFF_LOOK;
  let label = t.states[state];
  if (!label && hass.formatEntityState) {
    try {
      label = hass.formatEntityState(st);
    } catch (e) {
      /* fall through */
    }
  }
  if (!label) label = state;
  let since = "";
  const changed = Date.parse(st.last_changed);
  if (config.show_since !== false && LOOK[state] && isFinite(changed) && changed <= now + 60000) {
    since = fmt(t.since, { v: sinceText(changed, now, langOf(hass)) });
  }
  return {
    entity: id,
    name: config.name || a.friendly_name || t.name,
    icon: config.icon || look.icon,
    tone: look.tone,
    alarm: !!look.alarm,
    label,
    since,
  };
}

// ------------------------------------------------------------ DOM helpers

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const STYLE = `
  :host { display: block; height: 100%; container-type: inline-size; }
  ha-card {
    height: 100%;
    min-height: 56px;
    box-sizing: border-box;
    overflow: hidden;
    padding: 0 10px;
    display: flex;
    align-items: center;
    cursor: pointer;
    transition: background-color 300ms ease-in-out, border-color 300ms ease-in-out;
  }
  ha-card.hint { cursor: default; padding: 8px 14px; color: var(--secondary-text-color); font-size: 13px; line-height: 1.4; }
  ha-card.warning { cursor: default; padding: 8px 14px; color: var(--error-color, #db4437); font-size: 13px; }
  .badge {
    flex: none;
    width: 36px;
    height: 36px;
    margin-right: 10px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--c);
    --mdc-icon-size: 20px;
    background: rgba(127, 127, 127, 0.15);
    background: color-mix(in srgb, var(--c) 18%, transparent);
  }
  .name {
    flex: 0 1 auto;
    min-width: 0;
    font-size: 16px;
    color: var(--primary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .since {
    flex: 0 100 auto;
    min-width: 0;
    margin-left: 8px;
    font-size: 12px;
    color: var(--secondary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .state {
    flex: none;
    margin-left: auto;
    padding-left: 8px;
  }
  .pill {
    display: block;
    font-size: 13px;
    padding: 5px 11px;
    border-radius: 14px;
    white-space: nowrap;
    color: var(--c);
    background: rgba(127, 127, 127, 0.15);
    background: color-mix(in srgb, var(--c) 15%, transparent);
  }
  ha-card.alarm {
    background: rgba(219, 68, 55, 0.3);
    background: color-mix(in srgb, var(--ha-bad) 28%, var(--ha-card-background, var(--card-background-color, #fff)));
    border-color: rgba(219, 68, 55, 0.5);
    border-color: color-mix(in srgb, var(--ha-bad) 50%, transparent);
    animation: ha-pulse 1.6s ease-in-out infinite;
  }
  ha-card.alarm .badge { color: #fff; background: var(--ha-bad); }
  ha-card.alarm .pill { color: #fff; background: var(--ha-bad); font-weight: 500; }
  ha-card.alarm .since { color: var(--primary-text-color); }
  @keyframes ha-pulse { 50% { border-color: var(--ha-bad); } }
  @media (prefers-reduced-motion: reduce) { ha-card.alarm { animation: none; } }
  @container (max-width: 300px) {
    .since { display: none; }
    .badge { width: 32px; height: 32px; margin-right: 8px; }
    .name { font-size: 15px; }
    .pill { font-size: 12px; padding: 4px 9px; }
  }
`;

const TONES = {
  good: "var(--ha-good)",
  warn: "var(--ha-warn)",
  bad: "var(--ha-bad)",
  off: "var(--disabled-text-color, #9e9e9e)",
};

// ------------------------------------------------------------ card

class HouseAlarmCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement(`${CARD}-editor`);
  }

  static getStubConfig(hass) {
    const ids = Object.keys((hass && hass.states) || {}).filter((id) => id.indexOf(`${DOMAIN}.`) === 0);
    return ids.length ? { entity: ids[0] } : {};
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._signature = "";
  }

  setConfig(config) {
    if (config === null || config === undefined) config = {};
    if (typeof config !== "object") throw new Error("Invalid configuration");
    if (config.entity && String(config.entity).indexOf(`${DOMAIN}.`) !== 0) {
      throw new Error("'entity' must be an alarm_control_panel entity");
    }
    this._config = { ...config };
    this._signature = "";
    if (this._hass) this._safeUpdate();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) this._safeUpdate();
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    return 1;
  }

  getGridOptions() {
    return { columns: 6, min_columns: 3, rows: 1, min_rows: 1, max_rows: 1 };
  }

  // Layout options of the pre-2024.11 sections grid (4 columns)
  getLayoutOptions() {
    return { grid_columns: 2, grid_rows: 1 };
  }

  connectedCallback() {
    // "since 7:42" becomes a date after midnight
    this._timer = setInterval(() => {
      if (this._hass && this._config) this._safeUpdate();
    }, 60000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
  }

  _safeUpdate() {
    try {
      this._update();
    } catch (e) {
      console.error(`${CARD}: render failed`, e);
      this._signature = "";
      const card = this._shell("warning");
      card.textContent = `${CARD}: ${(e && e.message) || e}`;
    }
  }

  _update() {
    const data = model(this._hass, this._config, Date.now());
    const sig = JSON.stringify(data);
    if (sig === this._signature) return;
    this._signature = sig;
    this._render(data);
  }

  _shell(cls) {
    const root = this.shadowRoot;
    root.innerHTML = "";
    const style = el("style");
    style.textContent = STYLE;
    root.appendChild(style);
    const card = el("ha-card", cls);
    card.style.setProperty("--ha-good", "var(--success-color, #43a047)");
    card.style.setProperty("--ha-warn", "var(--warning-color, #ffa600)");
    card.style.setProperty("--ha-bad", "var(--error-color, #db4437)");
    root.appendChild(card);
    return card;
  }

  _render(data) {
    if (data.hint) {
      const hint = this._shell("hint");
      hint.textContent = data.hint;
      return;
    }
    const card = this._shell(data.alarm ? "alarm" : "");
    card.style.setProperty("--c", TONES[data.tone]);
    const badge = card.appendChild(el("div", "badge"));
    const i = badge.appendChild(el("ha-icon"));
    i.setAttribute("icon", data.icon);
    card.appendChild(el("div", "name", data.name));
    if (data.since) card.appendChild(el("div", "since", data.since));
    const state = card.appendChild(el("div", "state"));
    state.appendChild(el("span", "pill", data.label));
    card.addEventListener("click", () => this._moreInfo(data.entity));
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }
}

// ------------------------------------------------------------ editor

class HouseAlarmCardEditor extends HTMLElement {
  constructor() {
    super();
    this._config = {};
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  connectedCallback() {
    this._ensureForm();
  }

  async _ensureForm() {
    if (customElements.get("ha-form")) return;
    // ha-form is loaded lazily by HA; loading the editor of a built-in card pulls it in.
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: "button", entity: "sun.sun" });
      if (card && card.constructor && card.constructor.getConfigElement) {
        await card.constructor.getConfigElement();
      }
    } catch (e) {
      /* ignore – the form will appear once ha-form is defined */
    }
    await customElements.whenDefined("ha-form");
    this._render();
  }

  _schema() {
    return [
      { name: "entity", selector: { entity: { filter: [{ domain: DOMAIN }] } } },
      { name: "name", selector: { text: {} } },
      { name: "show_since", selector: { boolean: {} } },
    ];
  }

  _render() {
    if (!this._hass || !customElements.get("ha-form")) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => strings(this._hass).editor[s.name] || s.name;
      this._form.addEventListener("value-changed", (ev) => this._onFormValue(ev.detail.value));
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = { show_since: true, ...this._config };
  }

  _onFormValue(value) {
    const config = { ...this._config, ...value };
    for (const k of Object.keys(config)) {
      const v = config[k];
      if (v === "" || v === undefined || v === null) delete config[k];
    }
    if (config.show_since === true) delete config.show_since;
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

if (!customElements.get(CARD)) customElements.define(CARD, HouseAlarmCard);
if (!customElements.get(`${CARD}-editor`)) customElements.define(`${CARD}-editor`, HouseAlarmCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD)) {
  window.customCards.push({
    type: CARD,
    name: "House Alarm Card",
    description: "Your alarm panel in one row: state as a coloured badge, tap for the keypad",
    preview: true,
    documentationURL: "https://github.com/yannick80/ha-house-alarm-card",
  });
}

console.info(`%c ${CARD} %c ${VERSION} `, "color:#fff;background:#555;font-weight:700", "color:#555;background:#eee");

// Test hook: only active when evaluated with a CommonJS-style `module` (node tests)
if (typeof module !== "undefined" && module && module.exports) {
  module.exports = {
    HouseAlarmCard: HouseAlarmCard,
    HouseAlarmCardEditor: HouseAlarmCardEditor,
    model: model,
    sinceText: sinceText,
    STRINGS: STRINGS,
  };
}
})();
