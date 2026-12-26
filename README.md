# Missile Game

**A proper arcade game, free, open source and completely ad-free.**

[![Download APK](https://img.shields.io/badge/download-APK%20v1.0.0-brightgreen)](https://github.com/nikolasgannon/missile-game/releases/tag/v1.0.0)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Ads: none](https://img.shields.io/badge/ads-none-brightgreen.svg)](#the-promise)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Public board](https://img.shields.io/badge/board-public%20roadmap-blue)](https://github.com/users/nikolasgannon/projects/36)
[![Built in Google AI Studio](https://img.shields.io/badge/built%20in-Google%20AI%20Studio-4285F4?logo=google&logoColor=white)](https://aistudio.google.com/)

Missile Game is an Android arcade game built in Google AI Studio and released as open source. No ads, no paid gems, no energy timers, no in-app purchases. Just the game.

Started by [Nikolas Gannon](https://nikolasgannon.com.au).

> **Playtest v1.0.0.** The first signed ad-free APK is live on the [Releases page](https://github.com/nikolasgannon/missile-game/releases/tag/v1.0.0). See the [roadmap](ROADMAP.md) for what lands next.

## Install on your Android phone

1. Download [missile-game-v1.0.0-adfree.apk](https://github.com/nikolasgannon/missile-game/releases/download/v1.0.0/missile-game-v1.0.0-adfree.apk).
2. Open the file on your phone. If Android asks, allow installs from your browser or file manager (Settings > Apps > Special app access > Install unknown apps).
3. Install and play. No account, no ads, no purchases. Progress stays on your phone.

Needs Android 10 (API 29) or newer with Android System WebView 111 or newer. If an old phone shows an update message instead of the game, update **Android System WebView** in Google Play and reopen the app. All builds are listed on the [Releases page](https://github.com/nikolasgannon/missile-game/releases).

## Why this exists

Google Play is full of free games that interrupt you every two minutes, sell gems and push you towards the next purchase. Missile Game is a small stand against that. One focused arcade game, free to play, free to read, free to change.

This repository is the ad-free edition. An ad-supported Android build is maintained separately and is not part of this project.

## The promise

- **No ads.** No ad SDKs, no ad unit IDs, no pop-ups, no interstitials, no rewarded ads.
- **No microtransactions.** No real-money purchases, no paid gem packs, no energy timers, no paywalls. Cash and gems inside the game are earned by playing.
- **No tracking.** No analytics, no telemetry, no third-party trackers.
- **No lock-in.** MIT licence, plain and readable. Own the game, fork it, improve it.

If you ever find any of those here, report it privately through the [Security tab](https://github.com/nikolasgannon/missile-game/security/advisories/new) or open an issue.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for the full list, or follow live progress on the [public project board](https://github.com/users/nikolasgannon/projects/36). The short version

- [x] Import the Google AI Studio game source and publish run steps
- [x] Package the game as an Android app, test it on Android 10 to 17 and a real phone
- [x] Publish the signed v1.0.0 playtest APK
- [ ] Open up approachable gameplay, accessibility and docs issues for contributors
- [ ] Stable ad-free release with a proper icon and splash, screenshots and wider playtesting

## Ways to help

No coding needed to make a difference.

- **Star the repo** so other players can find it
- **Install the APK** and tell us what breaks on your phone
- **Share an idea** or report a bug with the short forms on GitHub
- **Pick up a good first issue** as issues open up
- **Tell a friend** who misses games that just let you play

[Report a bug](https://github.com/nikolasgannon/missile-game/issues/new?template=bug-report.yml) or [share an idea](https://github.com/nikolasgannon/missile-game/issues/new?template=feature-request.yml). Questions, ideas and show and tell are welcome in [Discussions](https://github.com/nikolasgannon/missile-game/discussions). Everyone is welcome here, and we follow a [Code of Conduct](CODE_OF_CONDUCT.md). Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a Pull Request.

## Run it locally

Requires Node.js 22 or newer and npm. Tested on Node 24.

```bash
git clone https://github.com/nikolasgannon/missile-game.git
cd missile-game
npm install
npm run dev
```

Open http://localhost:3000, tap **Tap to Launch**, hold and drag to aim, then release to fly. No API key or env file is needed. Progress saves in `localStorage`.

Checks before opening a Pull Request (also run in CI)

```bash
npm run lint
npm test
npm run build
```

`npm test` runs the game rule tests in `src/game/game.test.ts`.

## Build the Android app

The Android app wraps the same web build with Capacitor and lives in `android/`. It supports Android 10 (API 29) and newer and targets Android 17 (API 37). Requires JDK 21 and the Android SDK with platform 37 and build-tools 36.0.0. Point `ANDROID_HOME` at your SDK or create `android/local.properties` with `sdk.dir=/path/to/sdk`.

| Task | Command | Output |
|---|---|---|
| Sync web build into Android | `npm run android:sync` | `android/app/src/main/assets/public` |
| Debug APK | `npm run android:apk` | `android/app/build/outputs/apk/debug/app-debug.apk` |
| Signed release APK | `npm run android:release` | `android/app/build/outputs/apk/release/app-release.apk` |
| Install release on a connected phone | `adb install -r android/app/build/outputs/apk/release/app-release.apk` | |

Current ad-free Android version is **1.0.0** (versionCode 1).

Release signing reads a keystore kept outside this repository, using `~/.missile-game/keystore.properties` by default or `MISSILE_KEYSTORE_PROPERTIES` if set. That file points at your local release keystore (for example `~/.missile-game/release.jks`) plus the alias and passwords. No key material ever goes in this repo. Without that file the release build still compiles, as an unsigned APK.

The release APK uses a different signing key from the debug APK, so switching a phone from debug to release needs an uninstall first, which clears local saves. Back up the keystore offline. Losing it means future updates need a new signing identity.

Tested on Android 10 through 17 emulators (API 29, 30, 31, 33, 34, 35, 36 and 37) and on a CMF Phone 2 Pro running Android 16. The app icon and splash are still Capacitor placeholders.

See [docs/decisions/0001-android-packaging.md](docs/decisions/0001-android-packaging.md) for why Capacitor and the Android floor were chosen.

## What is in the game

A mobile-first 3D arcade flight game built with React, Three.js and Vite.

- 12 levels from Coral Atoll to Aether Fortress across tropical, desert, mountain, naval, arctic and sky biomes
- Five missile craft, from the MK-1 Stinger to the Valkyrie Mach-6
- Destructible targets, ground craters, fuel and glide physics, stage jettison and water skimming
- Upgrades for Craft, Fuel and Profit, plus Tech Lab hardware, the Aero Hangar and the Auxiliary Booster
- Supply Crates and the Tactical Spin Wheel that spend in-game cash and gems only
- Sound effects with a mute toggle, and local saves in `localStorage`

Imported from the Google AI Studio export "Missile & Aero Evolve" (app `9299d29f-c86e-41d7-b293-cf6449fc8bf7`) on 16 December 2026 and renamed to Missile Game for the open-source release.

## Project structure

```text
src/
  App.tsx              top-level UI state, modals, save wiring, HUD callbacks
  components/          HUDs, modals, upgrade dock and SVG icons
  game/                config, economy, physics, engine, models, textures, audio, pools, tests
android/               committed Capacitor Android project
.github/workflows/
  ci.yml               GitHub Actions checks for lint, tests and build
docs/                  architecture map and decision notes
capacitor.config.ts    Android app ID, name and web directory
```

See [docs/architecture.md](docs/architecture.md) for the full map, run flow and where to change things.

## Project focus

This project stays small on purpose. It is one ad-free arcade game and nothing else. No accounts, no servers, no telemetry, no storefront, no paid tier. If a change does not make the game more fun or easier to contribute to, it probably does not belong here.

## Licence

MIT. See [LICENSE](LICENSE).
