<p align="center">
  <a href="https://my.home-assistant.io/redirect/marketplace_repository/?owner=yannick80&repository=ha-house-alarm-card&category=plugin">
    <img alt="Open in the Home Assistant Marketplace" src="https://my.home-assistant.io/badges/marketplace_repository.svg"/>
  </a>
</p>
<p align="center">
  <a href="https://github.com/yannick80/ha-house-alarm-card/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/yannick80/ha-house-alarm-card?label=release"/></a>
  <a href="https://www.home-assistant.io"><img alt="HA 2024.12+" src="https://img.shields.io/badge/HA-2024.12%2B-blue.svg"/></a>
  <a href="https://github.com/yannick80/ha-house-alarm-card/actions/workflows/validate.yml"><img alt="Validate" src="https://img.shields.io/github/actions/workflow/status/yannick80/ha-house-alarm-card/validate.yml?branch=main&label=validate"/></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/yannick80/ha-house-alarm-card.svg"/></a>
</p>

# House Alarm Card

A Home Assistant dashboard card that shows your alarm panel in **one row**: name, since when, and the state as a coloured badge. Tap it for Home Assistant's own dialog with the keypad to arm or disarm.

Made for wall displays where every row counts, and to sit next to the [House Openings](https://github.com/yannick80/ha-house-openings-card), [House Climate](https://github.com/yannick80/ha-house-climate-card) and [House Weather](https://github.com/yannick80/ha-house-weather-card) cards.

![The card in light and dark theme: disarmed, armed home, armed away, arming and alarm](docs/preview.png)

<!-- ha-marketplace:exclude-start -->
**Contents:**
[What the card shows](#what-the-card-shows) ·
[Before you start](#before-you-start) ·
[Installation](#installation) ·
[Add the card](#add-the-card) ·
[Options](#options) ·
[Mode chips](#mode-chips) ·
[Countdown until arming](#countdown-until-arming) ·
[Notice on the screen](#notice-on-the-screen) ·
[For developers](#for-developers)
<!-- ha-marketplace:exclude-end -->

## What the card shows

| State | Badge | Colour |
|---|---|---|
| `disarmed` | *Disarmed* | green |
| `armed_home`, `armed_night`, `armed_custom_bypass` | *Armed · Home*, *Armed · Night*, *Armed · Custom* | orange |
| `armed_away`, `armed_vacation` | *Armed · Away*, *Armed · Vacation* | red |
| `arming` / `disarming` | *Arming* / *Disarming* | orange / green |
| `pending` | *Pending* (entry delay) | red |
| `triggered` | *ALARM*, the whole row turns red and its border pulses | red |
| `unavailable`, `unknown` | *Unavailable*, *Unknown* | grey |

Next to the name: *since 7:42 AM* today, *since Dec 5* before (from the state's `last_changed`).
The card is one row high and 6 columns wide in a sections dashboard; below 300 px the *since* text gives way.

<details>
<summary>German interface (Deutsch)</summary>

![Die Karte auf Deutsch, helles und dunkles Theme](docs/preview-de.png)

</details>

## Before you start

- [ ] **Home Assistant 2024.12 or newer.**
- [ ] **An `alarm_control_panel` entity**, from any integration (Homematic IP, Ajax, Manual alarm, …).

<!-- ha-marketplace:exclude-start -->
## Installation

### Home Assistant 2026.11 and newer (Marketplace)

[![Open Marketplace repository on My Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=yannick80&repository=ha-house-alarm-card&category=plugin)

Or go to **Settings** > **Marketplace** > **Add from link**, enter `https://github.com/yannick80/ha-house-alarm-card` (type **Dashboard**), install, and reload the browser.

### Home Assistant 2026.10 and older (HACS)

[![Open in HACS on My Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=yannick80&repository=ha-house-alarm-card&category=plugin)

In HACS, add `https://github.com/yannick80/ha-house-alarm-card` as a custom repository of type **Dashboard**, download it, and reload the browser.

### Manual installation

1. Download `house-alarm-card.js` from the [latest release](https://github.com/yannick80/ha-house-alarm-card/releases/latest) to `config/www/`.
2. Under **Settings** > **Dashboards** > three dots > **Resources**, add `/local/house-alarm-card.js?v=0.3.0` as **JavaScript module**.
3. Reload the browser. Raise the `?v=` number after each update.
<!-- ha-marketplace:exclude-end -->

## Add the card

Search for **House Alarm** in the card picker and pick your alarm panel.

```yaml
type: custom:house-alarm-card
entity: alarm_control_panel.alarmanlage
```

## Options

| Option | Default | Description |
|---|---|---|
| `entity` | – | **Required.** The `alarm_control_panel` entity |
| `name` | friendly name of the entity | Text in the row |
| `icon` | by state | Fixed icon instead of the state icon |
| `show_since` | `true` | `false` hides *since 7:42* |
| `keypad_trigger` | – | Entity whose change opens the card's own disarm keypad, e.g. a wall display button (`event.…`), an `input_button` or a `button` |
| `keypad_users` | everyone | Only these Home Assistant users (name or ID) get the keypad |
| `modes` | – | Select helpers shown as chips in the row, see [Mode chips](#mode-chips) |
| `arming_timer` | – | Timer helper that runs before an automation arms the alarm, see [Countdown until arming](#countdown-until-arming) |
| `notice` | – | Text helper whose text pops up on the screen when it changes, see [Notice on the screen](#notice-on-the-screen) |

## Mode chips

Show the modes your automations depend on, such as a house mode (*Normal*, *Vacation*) or a season, right next to the alarm state:

![Mode chips at 12, 6 and 3 columns, light and dark](docs/preview-modes.png)

```yaml
type: custom:house-alarm-card
entity: alarm_control_panel.alarmanlage
modes:
  - entity: input_select.hausmodus
    default: Normal
    icons:
      Normal: mdi:home
      Urlaub: mdi:beach
      Urlaub abwesend: mdi:airplane
  - input_select.saison
```

| Mode option | Default | Description |
|---|---|---|
| `entity` | – | **Required.** An `input_select` or `select` entity. A bare entity ID works too |
| `default` | – | The everyday option. The chip is grey on it and blue on any other; without it the chip is always grey |
| `icons` | – | Icon per option |
| `icon` | icon of the entity | Icon for options without their own |

- Tapping a chip opens Home Assistant's dialog of that helper, where you switch the option. The card itself changes nothing.
- Below 560 px the chips shrink to their icons; below 300 px there is no room and they are hidden.
- While the alarm is triggered, the chips make way for the alarm.
- A helper that is missing or unavailable shows as a grey chip.
- The visual editor picks the helpers; `default` and the icons are set in YAML and survive editing.

## Countdown until arming

If an automation gives you time to leave before it arms the alarm, let it run that time as a timer helper, and the row counts it down:

```yaml
type: custom:house-alarm-card
entity: alarm_control_panel.alarmanlage
arming_timer: timer.arming_countdown
```

- While the timer is active and the alarm is disarmed, the badge reads *Arming in 0:42*, the row turns orange and a bar along its bottom runs out with the time.
- The card only shows the timer. Starting it, cancelling it and arming the alarm when it finishes is your automation's job.
- The time left comes from the timer's `finishes_at`, so it is right after a page reload. It relies on the screen's clock being correct.
- A paused or idle timer shows nothing, and as soon as the alarm is armed the row shows the alarm's own state.

## Notice on the screen

Let an automation tell the person at the wall display why the alarm was not armed, for example because a window is still open:

```yaml
type: custom:house-alarm-card
entity: alarm_control_panel.alarmanlage
notice: input_text.alarm_notice
```

- When the automation writes a text into the helper, the screen shows it over the page. `|` starts a new line and the first line is the heading: `Cannot arm | Still open: | Bedroom window`.
- It closes with a tap, after 30 seconds, and when the helper is emptied. Writing the same text again shows nothing new, so let the automation empty the helper first.
- Only a text that changed in the last 60 seconds pops up, so a reload long after stays quiet.
- Every screen that shows the card with this option reacts; `keypad_users` limits the notice as well.
- The card only shows the text and calls no service.

## Disarm keypad on a button press

Press a button next to the wall display, and the display shows a keypad to disarm the alarm:

```yaml
type: custom:house-alarm-card
entity: alarm_control_panel.alarmanlage
keypad_trigger: event.shellywalldisplay_taste_4
keypad_users:
  - eg-main-walldisplay
```

- The keypad opens when `keypad_trigger` changes while the alarm is armed, pending or triggered, and only if the press is at most 60 seconds old. A reload or reconnect long after the press, or a Home Assistant restart, stays quiet.
- It shows digits for a numeric `code_format`, a text field for a text code, and just a **Disarm** button if the panel needs no code. The code goes to `alarm_control_panel.alarm_disarm`. The card never stores or logs it.
- Wrong codes show *Wrong code*, a locked panel shows *Too many wrong codes* (with the [HCU integration's alarm code](https://github.com/Ediminator/homematicip-hcu)), and other errors show their message.
- It closes after a successful disarm, after 60 seconds without input, with *Cancel*, Escape or a tap outside, and when the alarm is disarmed elsewhere.
- Every screen that shows the card reacts to the trigger, so use `keypad_users` to keep the keypad on the wall display.
- The card is only the input. Whether a code is needed and whether it is right is decided by the alarm panel in Home Assistant, so the check also holds for anything else that calls `alarm_disarm`.

Tapping the row still opens Home Assistant's own dialog, which asks for the code itself.

## For developers

One plain JavaScript file, `dist/house-alarm-card.js`, no build step or dependencies. Tests need only Node.js 22: `node --test tests/*.mjs`. Preview images: `sh docs/render-previews.sh` (Google Chrome and Python 3). See [AGENTS.md](AGENTS.md) and [CHANGELOG.md](CHANGELOG.md).

Icons from [Material Design Icons](https://pictogrammers.com/library/mdi/).

## License

[MIT](LICENSE)
