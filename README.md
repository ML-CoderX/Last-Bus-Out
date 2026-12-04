# Last Bus Out

A portrait dispatch puzzle with a 60-second rush-hour rescue and three classic offline shifts. In Last Ferry Home, Bus A starts ready at Market. Tap School to board four students or Jetty to board two ferry riders. The clock starts on dispatch. Hold a destination for a route preview and slide off to cancel. A bus carries up to four riders going directly to its destination. Rescue automatically selects the bus at each drop-off.

## Web

Last Ferry Home and the campaign opener, First Pickup, each teach the first delivery on the map. The clock waits while you read or choose. Tap **Skip** to play freely, or **Play on** after the first drop-off. To repeat a lesson, open Pause and choose **Restart with tutorial**.

Use Node.js 26 with npm. From the project directory run:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run dev
npm.cmd run build
npx.cmd vite preview
```

Serve the contents of `dist` at the root of a static host. The rescue opens on first launch, including upgrades from the original build. After the first rescue dispatch, subsequent launches open shift selection. Pause → Level select opens the original campaign. Rescue records and campaign stars are saved separately on the device.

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

## Comparing the two builds

The original control APK is preserved at `android/app/build/outputs/apk/last-bus-out-original.apk`. The rescue APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Both use the same Android package ID. For a fresh comparison, use separate test devices or Android user profiles for each build.

Recruit ten first-time testers. Have five start with each build, then swap. Say “Play for as long as you like.” Before giving any hints, note whether they understand the opening choice and whether they choose to retry. For each build, record what they change on the next attempt. After play, ask “What would you try differently?” The local log in Pause can confirm rescue openings and post-result retries.

Try a larger test if at least six testers voluntarily retry the rescue, more retry it than the original, and at least five name a specific dispatch change. A seven-timetable Daily Rush and next-day/week return study depend on that result.

