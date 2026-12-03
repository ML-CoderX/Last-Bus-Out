# Last Bus Out

A portrait dispatch puzzle with three offline shifts. Tap an idle bus, hold a stop for a route preview, then release to dispatch. Slide off the stop to cancel. Each bus boards up to four riders going directly to its selected stop.

## Web

Use Node.js 26 with npm. From the project directory run:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run dev
npm.cmd run build
npx.cmd vite preview
```

Serve the contents of `dist` at the root of a static host. All art, sound and gameplay run locally. First launch opens First Pickup. Subsequent launches open level selection.

## Android debug build on Windows

Install Android Studio with SDK platform 37 and matching build tools. On this machine:

```powershell
$env:ANDROID_HOME = 'C:\Android\Sdk'
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
npm.cmd run build
npx.cmd cap sync android
.\android\gradlew.bat -p android assembleDebug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.lastbusout.game/.MainActivity
```

The APK bundles the web assets. Gradle needs network access for its first dependency resolution.

