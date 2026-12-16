# 1. Android packaging with Capacitor

- Date: 17 December 2026
- Status: Accepted
- Card: `#3` Pick Android packaging path and build a debug APK

## Context

Missile Game is a web game built in Google AI Studio with React 19, Vite 8 and Three.js. It runs in any modern browser and saves progress in `localStorage`. We want an Android APK now, with room to grow into the ad-supported Play build later, without rewriting the game.

## Decision

Wrap the production web build (`dist/`) with [Capacitor](https://capacitorjs.com) 9 and commit the generated Android project in `android/`.

- App ID: `com.nikolasgannon.missilegame`
- App name: Missile Game
- Web directory: `dist`
- `minSdkVersion` 29 (Android 10, 2019) and newer
- `compileSdkVersion` and `targetSdkVersion` 37 (Android 17)
- Orientation follows the device. The layout works in portrait and landscape.
- Java 21, Gradle 9.8.2 and Android Gradle Plugin 9.4.1 (the Capacitor 9 template)

## Why Capacitor

- It packages the existing web build with no gameplay rewrite.
- It produces a normal Android Gradle project in `android/` that opens in Android Studio, builds from the command line and ships to Google Play.
- Capacitor plugins can add native features later (status bar, haptics, Play Billing) without changing the web codebase.
- Every Android 10+ device gets an updated Android System WebView from Google Play, so the same Chromium engine that runs the browser build runs on the phone.

## Alternatives considered

- **Trusted Web Activity**: needs a hosted HTTPS site and Digital Asset Links, and offline play is weaker. Not chosen.
- **Cordova**: older tooling and fewer maintained plugins than Capacitor. Not chosen.
- **Native rewrite**: throws away the working Three.js build. Not chosen.

## Compatibility floor

Android 10 (API 29) is the oldest supported version. Older phones are excluded on purpose: they no longer receive current Android System WebView and Chrome releases, and the 3D game needs a current WebView.

## Consequences

- Web changes need `npm run android:sync` (Vite build plus `cap sync android`) before the Android build picks them up. Copied web assets are ignored by git.
- `android/local.properties`, Gradle build folders and copied assets stay untracked.
- The app icon and splash screen are Capacitor defaults until a release card replaces them.
- A release build needs a keystore kept outside the repo, which is a later card.
- Google Fonts load from the network. Offline, the game falls back to system fonts.

## Build a debug APK

Requires JDK 21 and the Android SDK platform 37 plus build-tools 36.0.0.

```bash
npm run android:apk
```

Or step by step

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK lands at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Verification

- Android 17 (API 37) emulator, 1080x2400, hardware GPU: the debug APK installs, opens to the 3D launch pad, launch enters aim mode, and drag and release flies the missile.
- `aapt2 dump badging`: package `com.nikolasgannon.missilegame`, label Missile Game, minSdk 29, targetSdk 37, portrait and landscape allowed, only the INTERNET permission plus Capacitor's own internal receiver permission.
- Not yet tested on a physical phone or on Android 10 to 16 devices.
