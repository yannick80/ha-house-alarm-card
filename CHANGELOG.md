# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

## 0.4.0 - 2026-12-22

### Added

- Countdown until arming: with `arming_timer`, a running timer helper turns
  the row orange, shows *Arming in 0:42* in the badge and a bar that runs out
  with the time. For automations that arm the alarm after a delay; the card
  only shows the timer.
- Notice on the screen: with `notice`, a text helper's text pops up over the
  page when an automation changes it, for example which windows are still
  open. `|` starts a new line. It closes with a tap, after 30 seconds and
  when the helper is emptied; `keypad_users` limits it too.

## 0.3.0 - 2026-12-22

### Added

- Mode chips: with `modes`, select helpers (`input_select`, `select`) such as
  a house mode or a season sit in the row as chips with their current option.
  A chip is grey on its `default` option and blue on any other; `icons` sets
  an icon per option. Tapping a chip opens the helper's own dialog. Below
  560 px the chips show only their icons, below 300 px and while the alarm is
  triggered they are hidden.

## 0.2.0 - 2026-12-16

### Added

- Disarm keypad: with `keypad_trigger` (for example a wall display button),
  a fresh press opens the card's own keypad while the alarm is armed. The
  code goes to `alarm_control_panel.alarm_disarm`; wrong codes and a locked
  panel are shown in the keypad. `keypad_users` limits it to some users.
  Tapping the row still opens Home Assistant's own dialog.

## 0.1.0 - 2026-12-08

### Added

- House alarm card (`custom:house-alarm-card`): an `alarm_control_panel` in
  one row with state icon, name, *since …* and the state as a coloured badge
  (green disarmed, orange armed home/night/arming, red armed away/vacation,
  pending; the whole row red and pulsing when triggered). Tap opens the
  more-info dialog with the keypad.
- Options `entity`, `name`, `icon`, `show_since`; visual editor.
- One row × 6 columns in sections dashboards.
- English and German.
