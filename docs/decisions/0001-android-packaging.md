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

Android 10 (API 29) is the oldest supported version. It needs Android System WebView 111 or newer (Chrome 111, March 2023). Android 10 and newer get Android System WebView updates from Google Play for as long as Google supports that Android version. A phone frozen on an old WebView, such as the 2021 WebView 91 inside the stock Android 10 emulator image, fails to parse the modern bundle and shows a blank screen until Android System WebView is updated in Google Play.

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

Tested on three emulators with hardware GPU, all 1080 wide in portrait. Each run installed the debug APK, opened the 3D launch pad, tapped **Tap to Launch** into aim mode, then dragged and released to fly the missile with HUD and craters:

- Android 10 (API 29), WebView 124. This is the minimum supported version. Stock WebView 91 failed with a JavaScript syntax error until WebView was updated to 124, the same update Google Play provides.
- Android 15 (API 35), WebView 124. Closest to the CMF Phone 2 Pro software.
- Android 17 (API 37), WebView 145. Newest release.

`aapt2 dump badging`: package `com.nikolasgannon.missilegame`, label Missile Game, minSdk 29, targetSdk 37, supports small to xlarge screens, portrait and landscape allowed, only the INTERNET permission plus Capacitor's internal receiver permission.

Not yet tested on a physical phone.
