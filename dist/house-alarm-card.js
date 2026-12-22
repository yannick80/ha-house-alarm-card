/**
 * House Alarm Card – a Home Assistant dashboard card that shows an alarm
 * control panel in a single row: name, since when, and the state as a
 * coloured badge. Tap opens Home Assistant's dialog with the keypad.
 * Optionally a trigger entity (a wall display button, an input_button) opens
 * the card's own disarm keypad on the screen that shows the card, and select
 * helpers (house mode, season) sit in the row as small chips. A timer helper
 * that runs before an automation arms the alarm is shown as a countdown, and
 * a text helper can put a notice on the screen (e.g. "window still open").
 * https://github.com/yannick80/ha-house-alarm-card
 *
 * Plain custom element, no build step and no dependencies.
 */

(function () {
"use strict";

const VERSION = "0.4.0";
const CARD = "house-alarm-card";
const DOMAIN = "alarm_control_panel";
const MODE_DOMAINS = ["input_select", "select"];
const MODE_ICON = "mdi:tune-variant";
const MODE_MISSING_ICON = "mdi:help-circle-outline";
const TIMER_DOMAIN = "timer";
const COUNTDOWN_ICON = "mdi:shield-sync";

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

// States in which the disarm keypad makes sense
const DISARMABLE = ["armed_home", "armed_night", "armed_away", "armed_vacation", "armed_custom_bypass", "arming", "pending", "triggered"];
// A trigger older than this (or from the future) does not open the keypad,
// so a reconnect or a page reload long after the press stays quiet.
const TRIGGER_WINDOW_MS = 60000;
// The keypad closes itself after this long without input.
const KEYPAD_IDLE_MS = 60000;
const CODE_MAX_LENGTH = 12;
// A notice text older than this does not pop up (reload, reconnect, restart).
const NOTICE_WINDOW_MS = 60000;
// The notice closes itself after this long.
const NOTICE_SHOW_MS = 30000;
const NOTICE_ICON = "mdi:alert-circle-outline";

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
    arming_in: "Scharf in {v}",
    no_entity: "Bitte eine Alarmanlage auswählen (alarm_control_panel).",
    missing: "Entität {e} nicht gefunden",
    keypad: {
      title: "Alarm deaktivieren",
      code: "Code eingeben",
      disarm: "Deaktivieren",
      cancel: "Abbrechen",
      clear: "Löschen",
      wrong: "Falscher Code",
      locked: "Zu viele falsche Codes. Bitte später erneut versuchen.",
      failed: "Deaktivieren fehlgeschlagen",
    },
    notice_ok: "OK",
    editor: {
      entity: "Alarmanlage",
      name: "Name (leer = Name der Entität)",
      show_since: "„seit …“ anzeigen",
      keypad_trigger: "Tastenfeld öffnen bei (z. B. Taste am Wanddisplay)",
      keypad_users: "Tastenfeld nur für diese Benutzer (leer = alle)",
      modes: "Modus-Chips (Auswahl-Helfer, z. B. Hausmodus, Saison)",
      arming_timer: "Countdown bis zum Scharfschalten (Timer-Helfer)",
      notice: "Hinweis auf dem Bildschirm (Text-Helfer)",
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
    arming_in: "Arming in {v}",
    no_entity: "Please pick an alarm panel (alarm_control_panel).",
    missing: "Entity {e} not found",
    keypad: {
      title: "Disarm alarm",
      code: "Enter code",
      disarm: "Disarm",
      cancel: "Cancel",
      clear: "Clear",
      wrong: "Wrong code",
      locked: "Too many wrong codes. Please try again later.",
      failed: "Disarming failed",
    },
    notice_ok: "OK",
    editor: {
      entity: "Alarm panel",
      name: "Name (empty = entity name)",
      show_since: "Show “since …”",
      keypad_trigger: "Open the keypad on (e.g. a wall display button)",
      keypad_users: "Keypad only for these users (empty = everyone)",
      modes: "Mode chips (select helpers, e.g. house mode, season)",
      arming_timer: "Countdown until arming (timer helper)",
      notice: "Notice on the screen (text helper)",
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

// `modes` as written in the config -> [{ entity, default, icon, icons }]
function modeList(modes) {
  if (!Array.isArray(modes)) return [];
  return modes.map((m) => (typeof m === "string" ? { entity: m } : m)).filter((m) => m && m.entity);
}

// One chip per mode helper: its current option, grey on the default option,
// highlighted on any other. Without `default` a chip is never highlighted.
function modeChips(hass, modes, t) {
  return modeList(modes).map((m) => {
    const id = String(m.entity);
    const st = hass && hass.states && hass.states[id];
    if (!st) return { entity: id, title: id, label: id, icon: MODE_MISSING_ICON, active: false, off: true };
    const a = st.attributes || {};
    const state = String(st.state);
    const off = state === "unavailable" || state === "unknown";
    const icons = m.icons && typeof m.icons === "object" ? m.icons : {};
    return {
      entity: id,
      title: a.friendly_name || id,
      label: off ? t.states[state] : state,
      icon: (!off && icons[state]) || m.icon || a.icon || MODE_ICON,
      active: !off && m.default !== undefined && m.default !== null && state !== String(m.default),
      off,
    };
  });
}

// 42 -> "0:42"
function clockText(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${s % 60 < 10 ? "0" : ""}${s % 60}`;
}

// "0:01:00" -> 60
function durationSeconds(v) {
  const parts = String(v === undefined || v === null ? "" : v).split(":").map(Number);
  if (!parts.length || parts.some((n) => !isFinite(n))) return NaN;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}

// Seconds left on a running timer helper: { left, total }, else null.
// The end comes from `finishes_at`, so it is right after a page reload too.
function countdown(hass, id, now) {
  if (!id) return null;
  const st = hass && hass.states && hass.states[id];
  if (!st || st.state !== "active") return null;
  const a = st.attributes || {};
  const end = Date.parse(a.finishes_at);
  if (!isFinite(end)) return null;
  const total = durationSeconds(a.duration);
  let left = Math.max(0, Math.ceil((end - now) / 1000));
  // A display clock that runs behind must not show more than the timer has
  if (total > 0 && left > total) left = total;
  return { left, total: total > 0 ? total : left };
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
  const data = {
    entity: id,
    name: config.name || a.friendly_name || t.name,
    icon: config.icon || look.icon,
    tone: look.tone,
    alarm: !!look.alarm,
    label,
    since,
  };
  // An automation is about to arm: the row counts down instead of "since"
  const cd = state === "disarmed" ? countdown(hass, config.arming_timer, now) : null;
  if (cd) {
    data.icon = config.icon || COUNTDOWN_ICON;
    data.tone = "warn";
    data.label = fmt(t.arming_in, { v: clockText(cd.left) });
    data.since = "";
    data.countdown = cd;
  }
  // Nothing next to a triggered alarm
  const chips = look.alarm ? [] : modeChips(hass, config.modes, t);
  if (chips.length) data.modes = chips;
  return data;
}

// ------------------------------------------------------------ keypad logic

// "number" -> digit keypad, "text" -> text field, "none" -> confirm button
function keypadKind(st) {
  const f = st && st.attributes && st.attributes.code_format;
  if (f === "number") return "number";
  return f ? "text" : "none";
}

// When the trigger fired: event, button and input_button entities hold the
// time of the last press as their state, which survives a restart (unlike
// last_changed). Anything else falls back to last_changed.
function triggerTime(st) {
  if (!st || st.state === "unavailable" || st.state === "unknown") return NaN;
  const t = Date.parse(st.state);
  return isFinite(t) && /^\d{4}-\d\d-\d\dT/.test(String(st.state)) ? t : Date.parse(st.last_changed);
}

function triggerSignature(st) {
  return st ? `${st.state}|${st.last_changed}` : "";
}

function userAllowed(hass, users) {
  if (!users) return true;
  const list = (Array.isArray(users) ? users : [users]).map((u) => String(u).toLowerCase());
  if (!list.length) return true;
  const u = hass && hass.user;
  if (!u) return false;
  return list.indexOf(String(u.name || "").toLowerCase()) !== -1 || list.indexOf(String(u.id || "").toLowerCase()) !== -1;
}

// Should this hass update open the keypad? `prevSig` is the trigger's last
// seen signature (undefined on the first update after loading).
function shouldOpenKeypad(hass, config, prevSig, now) {
  if (!config.keypad_trigger || !config.entity || !hass || !hass.states) return false;
  const trig = hass.states[config.keypad_trigger];
  const sig = triggerSignature(trig);
  if (!trig || sig === prevSig) return false;
  const t = triggerTime(trig);
  if (!isFinite(t) || now - t > TRIGGER_WINDOW_MS || t - now > TRIGGER_WINDOW_MS) return false;
  const alarm = hass.states[config.entity];
  if (!alarm || DISARMABLE.indexOf(String(alarm.state)) === -1) return false;
  return userAllowed(hass, config.keypad_users);
}

// Text for a failed disarm call; the HCU integration sends translation keys.
function codeError(err, t) {
  const key = err && (err.translation_key || (err.error && err.error.translation_key));
  if (key === "alarm_code_invalid" || key === "invalid_code") return t.keypad.wrong;
  if (key === "alarm_code_locked") return t.keypad.locked;
  return (err && err.message) || t.keypad.failed;
}

// ------------------------------------------------------------ notice logic

// The lines of a notice entity's text: "|" starts a new line, the first line
// is the heading. Empty, unknown and unavailable mean "no notice".
function noticeLines(st) {
  if (!st || st.state === "unavailable" || st.state === "unknown") return [];
  return String(st.state === undefined || st.state === null ? "" : st.state)
    .split("|")
    .map((l) => l.trim())
    .filter(Boolean);
}

// Should this hass update pop the notice up? Only a text that has just
// changed does, for the users the keypad is for.
function shouldShowNotice(hass, config, prevSig, now) {
  if (!config.notice || !hass || !hass.states) return false;
  const st = hass.states[config.notice];
  if (!st || triggerSignature(st) === prevSig) return false;
  if (!noticeLines(st).length) return false;
  const t = Date.parse(st.last_changed);
  if (!isFinite(t) || now - t > NOTICE_WINDOW_MS || t - now > NOTICE_WINDOW_MS) return false;
  return userAllowed(hass, config.keypad_users);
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
    position: relative;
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
  .modes {
    flex: 0 1 auto;
    min-width: 0;
    margin-left: auto;
    padding-left: 8px;
    display: flex;
    align-items: center;
    overflow: hidden;
  }
  .modes + .state { margin-left: 0; }
  .chip {
    flex: none;
    display: flex;
    align-items: center;
    margin-left: 6px;
    padding: 5px 10px;
    border-radius: 14px;
    font-size: 13px;
    white-space: nowrap;
    color: var(--secondary-text-color);
    background: rgba(127, 127, 127, 0.15);
    --mdc-icon-size: 16px;
  }
  .chip:first-child { margin-left: 0; }
  .chip ha-icon { flex: none; margin-right: 5px; }
  .chip.active {
    color: var(--ha-info);
    background: rgba(3, 155, 229, 0.15);
    background: color-mix(in srgb, var(--ha-info) 15%, transparent);
  }
  .chip.off { color: var(--disabled-text-color, #9e9e9e); }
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
  ha-card.countdown {
    background: rgba(255, 166, 0, 0.12);
    background: color-mix(in srgb, var(--ha-warn) 12%, var(--ha-card-background, var(--card-background-color, #fff)));
  }
  ha-card.countdown .pill { font-weight: 500; font-variant-numeric: tabular-nums; }
  .bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 4px;
    background: var(--c);
    transition: width 1s linear;
  }
  @media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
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
  @container (max-width: 560px) {
    .chip { padding: 5px 7px; }
    .chip ha-icon { margin-right: 0; }
    .chip .txt { display: none; }
  }
  @container (max-width: 300px) {
    .modes { display: none; }
    .modes + .state { margin-left: auto; }
    .since { display: none; }
    .badge { width: 32px; height: 32px; margin-right: 8px; }
    .name { font-size: 15px; }
    .pill { font-size: 12px; padding: 4px 9px; }
  }
`;

const KEYPAD_STYLE = `
  .veil {
    position: fixed;
    top: 0; right: 0; bottom: 0; left: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.55);
    font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif));
  }
  .pad {
    width: 300px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 20px;
    border-radius: 24px;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    color: var(--primary-text-color, #212121);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  }
  .title { font-size: 20px; text-align: center; margin: 0 0 4px; }
  .entity { font-size: 13px; text-align: center; color: var(--secondary-text-color, #727272); margin-bottom: 10px; }
  .dots { height: 30px; text-align: center; font-size: 28px; letter-spacing: 8px; line-height: 30px; }
  .dots.empty { font-size: 14px; letter-spacing: 0; color: var(--secondary-text-color, #727272); }
  .msg { min-height: 20px; text-align: center; font-size: 14px; color: var(--error-color, #db4437); margin: 4px 0 8px; }
  .keys { display: flex; flex-wrap: wrap; justify-content: space-between; }
  button {
    font: inherit;
    border: none;
    cursor: pointer;
    border-radius: 16px;
    color: var(--primary-text-color, #212121);
    background: rgba(127, 127, 127, 0.15);
    -webkit-tap-highlight-color: transparent;
  }
  button:active { background: rgba(127, 127, 127, 0.35); }
  button[disabled] { opacity: 0.45; cursor: default; }
  .keys button { width: 31%; height: 60px; margin-bottom: 8px; font-size: 26px; }
  .keys button.small { font-size: 15px; }
  input {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-size: 18px;
    padding: 10px 12px;
    margin-bottom: 8px;
    border-radius: 12px;
    border: 1px solid var(--divider-color, #ccc);
    color: inherit;
    background: transparent;
  }
  .actions { display: flex; justify-content: space-between; margin-top: 4px; }
  .actions button { width: 48%; height: 48px; font-size: 16px; }
  .actions button.go { color: #fff; background: var(--error-color, #db4437); }
`;

const NOTICE_STYLE = `
  .veil {
    position: fixed;
    top: 0; right: 0; bottom: 0; left: 0;
    z-index: 9998;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.55);
    font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif));
  }
  .box {
    width: 420px;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 32px);
    overflow: auto;
    box-sizing: border-box;
    padding: 24px;
    border-radius: 24px;
    text-align: center;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    color: var(--primary-text-color, #212121);
    border-top: 6px solid var(--warning-color, #ffa600);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  }
  ha-icon { color: var(--warning-color, #ffa600); --mdc-icon-size: 44px; }
  .title { font-size: 22px; line-height: 1.3; margin: 10px 0 6px; }
  .line { font-size: 18px; line-height: 1.4; color: var(--secondary-text-color, #727272); margin-top: 6px; }
  button {
    font: inherit;
    font-size: 16px;
    width: 100%;
    height: 48px;
    margin-top: 20px;
    border: none;
    cursor: pointer;
    border-radius: 16px;
    color: var(--primary-text-color, #212121);
    background: rgba(127, 127, 127, 0.15);
    -webkit-tap-highlight-color: transparent;
  }
  button:active { background: rgba(127, 127, 127, 0.35); }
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
    if (config.modes !== undefined && config.modes !== null) {
      const ok =
        Array.isArray(config.modes) &&
        config.modes.every((m) => (typeof m === "string" && m) || (m && typeof m === "object" && typeof m.entity === "string" && m.entity));
      if (!ok) throw new Error("'modes' must be a list of entities, each an entity ID or an object with 'entity'");
    }
    if (config.arming_timer && String(config.arming_timer).indexOf(`${TIMER_DOMAIN}.`) !== 0) {
      throw new Error("'arming_timer' must be a timer entity");
    }
    this._config = { ...config };
    this._signature = "";
    if (this._hass) this._safeUpdate();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) {
      this._safeUpdate();
      this._checkKeypad();
      this._checkNotice();
    }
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
    // Back on the page while a countdown runs: pick the seconds up again
    if (this._hass && this._config) this._safeUpdate();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._tick(false);
    this._closeNotice();
    this._closeKeypad();
  }

  // ---------------------------------------------------------- notice

  _checkNotice() {
    const hass = this._hass;
    const config = this._config;
    if (!config.notice) return;
    const prev = this._noticeSig;
    const st = hass && hass.states && hass.states[config.notice];
    this._noticeSig = triggerSignature(st);
    if (this._noticeSig === prev) return;
    const show = shouldShowNotice(hass, config, prev, Date.now());
    // A new text replaces the one on screen, an emptied text takes it away
    this._closeNotice();
    if (show) this._openNotice(noticeLines(st));
  }

  _openNotice(lines) {
    if (this._notice || !document.body) return;
    const host = document.createElement("div");
    host.setAttribute("data-house-alarm-notice", "");
    const root = host.attachShadow({ mode: "open" });
    this._notice = { host };
    const style = el("style");
    style.textContent = NOTICE_STYLE;
    root.appendChild(style);
    const veil = root.appendChild(el("div", "veil"));
    // Nothing to decide here: a tap anywhere puts it away
    veil.addEventListener("click", () => this._closeNotice());
    const box = veil.appendChild(el("div", "box"));
    const icon = box.appendChild(el("ha-icon"));
    icon.setAttribute("icon", NOTICE_ICON);
    box.appendChild(el("div", "title", lines[0]));
    lines.slice(1).forEach((l) => box.appendChild(el("div", "line", l)));
    box.appendChild(el("button", "ok", strings(this._hass).notice_ok));
    document.body.appendChild(host);
    this._noticeTimer = setTimeout(() => this._closeNotice(), NOTICE_SHOW_MS);
  }

  _closeNotice() {
    const n = this._notice;
    if (!n) return;
    this._notice = null;
    clearTimeout(this._noticeTimer);
    if (n.host.parentNode) n.host.parentNode.removeChild(n.host);
  }

  // ---------------------------------------------------------- keypad

  _checkKeypad() {
    const hass = this._hass;
    const config = this._config;
    if (!config.keypad_trigger) return;
    const prev = this._triggerSig;
    const trig = hass && hass.states && hass.states[config.keypad_trigger];
    this._triggerSig = triggerSignature(trig);
    if (this._keypad) {
      // Disarmed elsewhere (or the panel went away): nothing left to do here.
      const alarm = hass && hass.states && hass.states[config.entity];
      if (!alarm || DISARMABLE.indexOf(String(alarm.state)) === -1) this._closeKeypad();
      else if (keypadKind(alarm) !== this._keypad.kind) this._renderKeypad();
      return;
    }
    if (shouldOpenKeypad(hass, config, prev, Date.now())) this._openKeypad();
  }

  _openKeypad() {
    if (this._keypad || !document.body) return;
    const host = document.createElement("div");
    host.setAttribute("data-house-alarm-keypad", "");
    const root = host.attachShadow({ mode: "open" });
    this._keypad = { host, root, code: "", msg: "", busy: false };
    this._onKey = (ev) => this._keyPressed(ev);
    if (document.addEventListener) document.addEventListener("keydown", this._onKey);
    document.body.appendChild(host);
    this._renderKeypad();
    this._armIdle();
  }

  _closeKeypad() {
    const k = this._keypad;
    if (!k) return;
    this._keypad = null;
    clearTimeout(this._idle);
    if (document.removeEventListener) document.removeEventListener("keydown", this._onKey);
    if (k.host.parentNode) k.host.parentNode.removeChild(k.host);
  }

  _armIdle() {
    clearTimeout(this._idle);
    this._idle = setTimeout(() => this._closeKeypad(), KEYPAD_IDLE_MS);
  }

  _keyPressed(ev) {
    const k = this._keypad;
    if (!k || k.busy) return;
    if (/^[0-9]$/.test(ev.key) && keypadKind(this._alarmState()) === "number") this._press(ev.key);
    else if (ev.key === "Backspace" && keypadKind(this._alarmState()) === "number") this._press("del");
    else if (ev.key === "Enter") this._submit();
    else if (ev.key === "Escape") this._closeKeypad();
  }

  _alarmState() {
    return this._hass && this._hass.states && this._hass.states[this._config.entity];
  }

  _press(key) {
    const k = this._keypad;
    if (!k || k.busy) return;
    if (key === "del") k.code = k.code.slice(0, -1);
    else if (key === "clr") k.code = "";
    else if (k.code.length < CODE_MAX_LENGTH) k.code += key;
    k.msg = "";
    this._armIdle();
    this._renderKeypad();
  }

  _submit() {
    const k = this._keypad;
    if (!k || k.busy) return;
    const kind = keypadKind(this._alarmState());
    if (kind !== "none" && !k.code) return;
    const data = { entity_id: this._config.entity };
    if (kind !== "none") data.code = k.code;
    k.busy = true;
    k.msg = "";
    this._renderKeypad();
    const t = strings(this._hass);
    Promise.resolve()
      .then(() => this._hass.callService(DOMAIN, "alarm_disarm", data))
      .then(
        () => this._closeKeypad(),
        (err) => {
          if (this._keypad !== k) return;
          k.busy = false;
          k.code = "";
          k.msg = codeError(err, t);
          this._armIdle();
          this._renderKeypad();
        }
      );
  }

  _renderKeypad() {
    const k = this._keypad;
    if (!k) return;
    const t = strings(this._hass);
    const st = this._alarmState();
    const kind = keypadKind(st);
    k.kind = kind;
    const root = k.root;
    root.innerHTML = "";
    const style = el("style");
    style.textContent = KEYPAD_STYLE;
    root.appendChild(style);
    const veil = root.appendChild(el("div", "veil"));
    veil.addEventListener("click", (ev) => {
      if (ev.target === veil) this._closeKeypad();
    });
    const pad = veil.appendChild(el("div", "pad"));
    pad.appendChild(el("div", "title", t.keypad.title));
    pad.appendChild(el("div", "entity", this._config.name || (st && st.attributes && st.attributes.friendly_name) || t.name));
    if (kind === "number") {
      pad.appendChild(el("div", k.code ? "dots" : "dots empty", k.code ? k.code.replace(/./g, "●") : t.keypad.code));
    } else if (kind === "text") {
      const input = pad.appendChild(el("input"));
      input.setAttribute("type", "password");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("placeholder", t.keypad.code);
      input.value = k.code;
      input.addEventListener("input", () => {
        k.code = input.value;
        k.msg = "";
        this._armIdle();
      });
    }
    pad.appendChild(el("div", "msg", k.msg));
    if (kind === "number") {
      const keys = pad.appendChild(el("div", "keys"));
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clr", "0", "del"].forEach((key) => {
        const label = key === "clr" ? t.keypad.clear : key === "del" ? "⌫" : key;
        const b = keys.appendChild(el("button", key === "clr" ? `small k-${key}` : `k-${key}`, label));
        if (k.busy) b.setAttribute("disabled", "");
        b.addEventListener("click", () => this._press(key));
      });
    }
    const actions = pad.appendChild(el("div", "actions"));
    const cancel = actions.appendChild(el("button", "cancel", t.keypad.cancel));
    cancel.addEventListener("click", () => this._closeKeypad());
    const go = actions.appendChild(el("button", "go", t.keypad.disarm));
    if (k.busy || (kind === "number" && !k.code)) go.setAttribute("disabled", "");
    go.addEventListener("click", () => this._submit());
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
    this._tick(!!data.countdown);
    // The seconds of a countdown are painted into the row that is there,
    // so the bar can glide and nothing flickers once a second.
    const sig = JSON.stringify(data.countdown ? { ...data, label: "", countdown: true } : data);
    if (sig === this._signature) {
      if (data.countdown) this._paintCountdown(data);
      return;
    }
    this._signature = sig;
    this._render(data);
  }

  // Once a second while a countdown runs, otherwise the minute timer is enough
  _tick(on) {
    if (on && !this._second) {
      this._second = setInterval(() => {
        if (this._hass && this._config) this._safeUpdate();
      }, 1000);
    } else if (!on && this._second) {
      clearInterval(this._second);
      this._second = null;
    }
  }

  _paintCountdown(data) {
    const c = this._cd;
    if (!c) return;
    const cd = data.countdown;
    c.pill.textContent = data.label;
    c.bar.style.setProperty("width", `${cd.total > 0 ? Math.round((cd.left / cd.total) * 1000) / 10 : 0}%`);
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
    card.style.setProperty("--ha-info", "var(--info-color, #039be5)");
    root.appendChild(card);
    return card;
  }

  _render(data) {
    this._cd = null;
    if (data.hint) {
      const hint = this._shell("hint");
      hint.textContent = data.hint;
      return;
    }
    const card = this._shell(data.alarm ? "alarm" : [data.countdown ? "countdown" : "", data.modes ? "has-modes" : ""].filter(Boolean).join(" "));
    card.style.setProperty("--c", TONES[data.tone]);
    const badge = card.appendChild(el("div", "badge"));
    const i = badge.appendChild(el("ha-icon"));
    i.setAttribute("icon", data.icon);
    card.appendChild(el("div", "name", data.name));
    if (data.since) card.appendChild(el("div", "since", data.since));
    if (data.modes) {
      const modes = card.appendChild(el("div", "modes"));
      data.modes.forEach((m) => {
        const chip = modes.appendChild(el("div", m.off ? "chip off" : m.active ? "chip active" : "chip"));
        chip.setAttribute("title", m.off ? m.label : `${m.title}: ${m.label}`);
        const mi = chip.appendChild(el("ha-icon"));
        mi.setAttribute("icon", m.icon);
        chip.appendChild(el("span", "txt", m.label));
        // The helper's own dialog switches the option; the card calls no service for it.
        chip.addEventListener("click", (ev) => {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          this._moreInfo(m.entity);
        });
      });
    }
    const state = card.appendChild(el("div", "state"));
    const pill = state.appendChild(el("span", "pill", data.label));
    if (data.countdown) {
      this._cd = { pill, bar: card.appendChild(el("div", "bar")) };
      this._paintCountdown(data);
    }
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
      { name: "keypad_trigger", selector: { entity: {} } },
      { name: "keypad_users", selector: { text: { multiple: true } } },
      { name: "modes", selector: { entity: { multiple: true, filter: [{ domain: MODE_DOMAINS }] } } },
      { name: "arming_timer", selector: { entity: { filter: [{ domain: TIMER_DOMAIN }] } } },
      { name: "notice", selector: { entity: { filter: [{ domain: ["input_text", "sensor"] }] } } },
    ];
  }

  // The form only picks the helpers; `default`, `icon` and `icons` are YAML.
  _formData() {
    const data = { show_since: true, ...this._config };
    if (Array.isArray(data.modes)) data.modes = modeList(data.modes).map((m) => m.entity);
    return data;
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
    this._form.data = this._formData();
  }

  _onFormValue(value) {
    const config = { ...this._config, ...value };
    if (Array.isArray(value.modes)) {
      // Keep the YAML settings of helpers that are still picked
      const known = Array.isArray(this._config.modes) ? this._config.modes : [];
      config.modes = value.modes.map((id) => known.find((m) => m && typeof m === "object" && m.entity === id) || id);
      if (!config.modes.length) delete config.modes;
    }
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
    modeChips: modeChips,
    sinceText: sinceText,
    countdown: countdown,
    noticeLines: noticeLines,
    shouldShowNotice: shouldShowNotice,
    clockText: clockText,
    keypadKind: keypadKind,
    triggerTime: triggerTime,
    shouldOpenKeypad: shouldOpenKeypad,
    codeError: codeError,
    STRINGS: STRINGS,
  };
}
})();
