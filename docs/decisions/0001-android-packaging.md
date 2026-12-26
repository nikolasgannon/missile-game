# 1. Android packaging with Capacitor

- Date, 17 December 2026
- Status, Accepted
- Card `#3`, Pick Android packaging path and build a debug APK

## Context

Missile Game is a web game built in Google AI Studio with React 19, Vite 8 and Three.js. It runs in any modern browser and saves progress in `localStorage`. We want an Android APK now, with room to grow into the ad-supported Play build later, without rewriting the game.

## Decision

Wrap the production web build (`dist/`) with [Capacitor](https://capacitorjs.com) 9 and commit the generated Android project in `android/`.

- App ID `com.nikolasgannon.missilegame`
- App name Missile Game
- Web directory `dist`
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

- **Trusted Web Activity** needs a hosted HTTPS site and Digital Asset Links, and offline play is weaker. Not chosen.
- **Cordova** has older tooling and fewer maintained plugins than Capacitor. Not chosen.
- **Native rewrite** throws away the working Three.js build. Not chosen.

## Compatibility floor

Android 10 (API 29) is the oldest supported version. It needs Android System WebView 111 or newer (Chrome 111, March 2023), the browser baseline for Tailwind 4 and the Vite 8 build. Android 10 and newer get Android System WebView updates from Google Play for as long as Google supports that Android version.

When the WebView is older than 111, or the app has not booted within 6 seconds, `index.html` shows an **Update Android System WebView** message with instructions to update it in Google Play. That covers the stock Android 10 to 12 emulator images (WebView 91, JavaScript syntax error, blank screen) and Android 13 (WebView 109, the game runs without colours or 3D background). Updating WebView to 124 makes those versions work fully.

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

Tested on eight emulators with hardware GPU, all 1080 wide in portrait. Each passing run installed the debug APK, opened the 3D launch pad, tapped **Tap to Launch** into aim mode, then dragged and released to fly the missile with HUD and craters.

| Android | API | WebView | Result |
|---|---|---|---|
| 10 | 29 | 124 | Pass, WebView updated from stock 91 |
| 11 | 30 | 124 | Pass, WebView updated from stock 91 |
| 12 | 31 | 124 | Pass, WebView updated from stock 91 |
| 13 | 33 | 124 | Pass, WebView updated from stock 109 |
| 14 | 34 | 113 | Pass on stock WebView |
| 15 | 35 | 124 | Pass on stock WebView, closest to the CMF Phone 2 Pro software |
| 16 | 36 | 133 | Pass on stock WebView |
| 17 | 37 | 145 | Pass on stock WebView |

- Stock WebView 91 (Android 10 to 12 images) fails with a JavaScript syntax error. With the help overlay in place the player sees the update message instead of a blank screen. Updating WebView to 124 makes those versions work.
- Stock WebView 109 (Android 13 image) runs the game but loses colours and the 3D background. The overlay catches it by version. Updating to 124 makes it work.
- One freshly booted Android 14 emulator run needed more than 30 seconds to draw its first frame, then rendered normally.

`aapt2 dump badging` shows package `com.nikolasgannon.missilegame`, label Missile Game, minSdk 29, targetSdk 37, supports small to xlarge screens, portrait and landscape allowed, only the INTERNET permission plus Capacitor's internal receiver permission.

Physical phone testing used a CMF Phone 2 Pro (Nothing A001, Android 16, API 36, WebView 159, 1080x2392) over USB with adb. The debug APK installed, the 3D launch pad rendered edge to edge, and launch, aim and glide worked with the flight reaching 109 m and no crash.
