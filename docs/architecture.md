# Project structure and architecture

Missile Game is a React 19 and Three.js game bundled with Vite 8 and wrapped as an Android app with Capacitor 9. This page is the map for contributors.

## Layout

```text
src/
  App.tsx              Top-level UI state, menus, modals, save wiring, HUD callbacks
  main.tsx             React mount plus old-WebView guard flag
  index.css            Tailwind import, fonts, shared animation keyframes
  components/
    TopHud.tsx         Cash, gems, level name, distance progress
    FlightHud.tsx      Speed, fuel, pitch, target bracket, economy status
    UpgradeDock.tsx    CRAFT, FUEL and PROFIT upgrade buttons
    Modals.tsx         Run summary, Tech Lab, Aero Hangar, Supply Crates, Spin Wheel, Settings, Pause, Booster
    SvgIcons.tsx       Inline SVG icons
  game/
    config.ts          Data tables for craft, levels, upgrades, hardware, crates, wheel
    economy.ts         Save data, payouts, upgrade pricing, hardware and booster rules
    physics.ts         Terrain, launch, flight, glide, fuel, skid, craters and targets
    engine.ts          Three.js scene, game loop, camera, effects and HUD snapshot callbacks
    models.ts          Procedural 3D meshes for craft, launchers, targets, boss and sky dome
    textures.ts        Procedural canvas textures
    audio.ts           Web Audio sound engine and mute state
    pools.ts           Zero-allocation visual effect pools
    game.test.ts       Node test rules covering economy and physics
android/               Committed Capacitor Android project (Gradle, manifest, resources)
.github/workflows/
  ci.yml               GitHub Actions checks for lint, tests and build
docs/decisions/        Short decision notes (Android packaging)
capacitor.config.ts    App ID, app name and webDir for Capacitor
index.html             HTML shell, fonts, favicon, old-WebView help overlay
vite.config.ts         Vite plugins, path alias and build settings
```

## How a run flows

1. `App.tsx` loads the player save from `localStorage` through `economy.ts` and shows the upgrade pad.
2. `App.tsx` mounts `MissileGameEngine` in `engine.ts` once on initial load inside the canvas container. Tapping **Tap to Launch** calls `enterReadyToAim()` to start aiming.
3. Each frame the engine steps `physics.ts` for the missile, terrain and targets, updates `audio.ts`, and reports a `HudSnapshot` to `App.tsx` for the HUD components.
4. When the run ends, `economy.ts` calculates the payout, `App.tsx` shows the run summary modal and saves progress.
5. `config.ts` is the single place for balance tables and level data. `game.test.ts` locks the rules.

## Where to make a change

| Change | Start here |
|---|---|
| Level, craft, upgrade or crate data | `src/game/config.ts` |
| Save data, costs, payout rules | `src/game/economy.ts` and `src/game/game.test.ts` |
| Flight, terrain, fuel or target behaviour | `src/game/physics.ts` and `src/game/game.test.ts` |
| Scene, camera, effects, HUD snapshots | `src/game/engine.ts` |
| 3D models and textures | `src/game/models.ts`, `src/game/textures.ts` |
| Sound | `src/game/audio.ts` |
| Buttons, HUD, modals | `src/components/` and `src/App.tsx` |
| Android shell, icons, permissions, app ID | `android/` and `capacitor.config.ts` |
| CI workflow checks | `.github/workflows/ci.yml` |

## Rules that keep it clean

- **No network calls, ads or analytics in game code.** Google Fonts are the only external request, and the game falls back to system fonts offline.
- **Pure rules in `src/game/`.** Economy and physics functions stay testable without a browser, and `npm test` covers them.
- **One save key.** `SAVE_STORAGE_KEY` in `economy.ts` (`missile_game_save_v2`) is the only storage key.
- **Checks before a Pull Request.** `npm run lint`, `npm test`, `npm run build`. CI runs the same three on every Pull Request.
- **Android is a thin shell.** Web changes need `npm run android:sync` before an Android build so `android/` receives the new `dist/`.
