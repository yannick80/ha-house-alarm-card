# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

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
