# CLAUDE.md — EyeOn Vehicle GPS Tracking Platform

> This file is the canonical specification for building the Vehicle GPS Tracking Platform with Claude Code.
> When working in this codebase, Claude Code MUST read this file first and align all changes to its decisions.
> Updates to architecture, data model, or stack must be reflected here in the same PR.

---

## 1. Project Overview

**Product Name (brand):** EyeOn

**Origin:** EyeOn was forked from the MotoLink/PingPath codebase on 2026-09-21 (working tree copy, fresh git history, no shared remote). The two products evolve independently from that point; changes are not synced back.

**Naming (full rename completed 2026-09-21):** Everything says **EyeOn** / `eyeon`. Java package `com.webinnovation.eyeon`, main class `EyeOnApplication`, Maven `artifactId`/`finalName` `eyeon`, `spring.application.name: eyeon`, config-property prefix `eyeon.*`, env vars `EYEON_*`, Postgres database + user `eyeon`/`eyeon_dev`, Docker container names `eyeon-*`, frontend package `eyeon-frontend`, mobile package `eyeon-mobile`, Android package `com.webinnovation.eyeon` (the iOS bundle id is `com.eyeoniot.app` since 2026-11-28, see below), URL scheme `eyeon`, nginx upstreams `eyeon_backend`/`eyeon_frontend`, deploy path `/opt/eyeon`. Flyway migrations V1-V5 kept their filenames and version numbers but their header comments now say EyeOn; this is safe because EyeOn starts from an empty database. **Never point EyeOn at a PingPath/MotoLink database** - the Flyway checksums will not match and the DB/user names differ.

No inherited `motolink`/`pingpath` identifiers remain in the tree. (Correction 2026-09-21: `frontend/public/eyeon-logo.png` and `.jpg` were still the MOTOLINK wordmark and were shown in the marketing header/footer; both were deleted and replaced by the inline `components/brand/EyeOnLogo.tsx`.) The one deliberate exception is `wordpress-theme/brands-data.json`, which lists an unrelated third-party electronics brand also called "Motolink".

**Own domain (since 2026-11-21):** `https://eyeoniot.com` (www redirects to it; Let's Encrypt certificate through `edge-certbot`, renewed automatically; DNS at Hosttier, plain A records to `103.159.37.145`). `eyeon.motolinkgps.com` stays: it answers `/api/v1` and the live feed for apps built before the move (0.3.29 and older call it directly) and redirects its pages to eyeoniot.com, and every tracker and watch dials `eyeon.motolinkgps.com:5024` until it is re-pointed (`SERVER,1,eyeoniot.com,5024,0#` for the PL601; the watches' server address is set by the supplier) - **never remove that DNS record**. nginx site: `infra/nginx/eyeoniot.shared.conf`, installed as `/root/edge/nginx/conf.d/eyeon.conf`. Server `.env`: `EYEON_CORS_ALLOWED_ORIGINS` lists both names (the live feed's origin check comes from it), `EYEON_SHARE_BASE_URL=https://eyeoniot.com`, `NEXT_PUBLIC_WS_BASE` empty so the website opens the live feed on whichever name it was loaded from. A browser login is per domain, so web users sign in once more on the new name.

**Times are always 12-hour and picked on a clock face (owner, 2026-11-21).** Every time of day on the web and in the app is shown as "8:05 AM" / "সকাল ৮:০৫" (the server's notification wording: রাত / ভোর / সকাল / দুপুর / বিকাল / সন্ধ্যা) through `clock12` / `clockText` (`frontend/src/lib/format.ts`, `mobile/src/format.ts`; the web's `formatClockTime` uses them). No screen takes a typed time any more: arrival / leaving times, the alarm-rule window, the tracker's night rest and quiet hours and the app's report date range use `ClockTimePicker` (`frontend/src/components/time/`, `mobile/src/components/ClockTimePicker.tsx`): a button with a small clock showing the chosen time, opening a dial - tap the hour, then the minutes (5-minute steps), AM / PM. Values stay "HH:mm" 24-hour towards the server. The app's picker is drawn with plain views (no SVG module). Not yet used on a phone.

**EyeOn AI Watch product page (2026-11-21):** `/products/eyeon-ai-watch` (`components/landing/pages/WatchProductPage.tsx`, texts `watchPage.*`): the owner's ten-point feature list in Bengali and English, a picture gallery of the owner's pictures (2026-11-23: the poster `public/images/eyeon-ai-watch-poster.jpg`, then the watch in black, pink and blue, `eyeon-ai-watch-{black,pink,blue}.jpg`; thumbnails switch the large picture; the poster is also the page's link-preview image - `metadataBase` in `app/layout.tsx` is `https://eyeoniot.com` so previews get an absolute address), and **Call for price** - the sales number and WhatsApp with a message naming the watch; no price is published. Since 2026-11-23 the website names the product **EyeOn AI Watch** everywhere instead of "tracker" (owner), `/products` redirects to the watch page (the old tracker page with its lanyard / bag illustration is gone), the home page highlights the watch right under the facts band (`WatchSpotlight` in `pages/HomePage.tsx`: the three colour photos, four points from the feature list, "See the EyeOn AI Watch" and "Call for price"; the hero also links to it), and the home page's phone shows a real screenshot of a parent's notifications (`public/images/eyeon-notifications-real.jpg`, cropped above an older wording of the "left" message) instead of a drawn mock-up.

**`https://eyeoniot.com/app` is printed as a QR code on every watch by the maker (2026-11-21) - this path must never move or be removed.** `frontend/src/app/app/` (`/download` redirects to it; the site footer links to it with both store badges, `components/brand/StoreBadges.tsx`, and offers the web app): Bengali/English, detects Android / iPhone, opens the matching store by itself after 1.5 s when a link is set (`?stay` stops that), "Coming soon" for a store without a link, and "Open EyeOn in the browser" (`/dashboard`, which sends a visitor to the login). The links are read per request from the frontend container's environment - `EYEON_PLAY_STORE_URL`, `EYEON_APP_STORE_URL`, `EYEON_ANDROID_APK_URL` (https only; the APK is offered on Android when there is no Play link) - so they change with an `.env` edit and `docker compose ... up -d eyeon-frontend`, no rebuild.

**iOS bundle ID is `com.eyeoniot.app` (2026-11-28, owner's choice); Android stays `com.webinnovation.eyeon`.** The free test builds had registered `com.webinnovation.eyeon` to the owner's Personal Team, and Apple would not give it to the paid team ("cannot be registered ... not available"; a free team's App ID is only released after about a week), so the App Store app got a new ID. It cannot be changed once the app exists. **Signing for the App Store** goes through an App Store Connect API key of the paid team `B4ZTN6YPL5` (an individual enrolment of a third person, who will be the seller shown on the store; the owner is an Admin user there): the key file, Key ID and Issuer ID are in `~/EyeOn-signing/` on the build Mac, never in the repo. The owner's Apple ID in Xcode only offers its Personal Team to `xcodebuild` ("No Account for Team"), so the key is what works: `xcodebuild ... -allowProvisioningUpdates -authenticationKeyPath <.p8> -authenticationKeyID <id> -authenticationKeyIssuerID <issuer> DEVELOPMENT_TEAM=B4ZTN6YPL5 -archivePath build/EyeOn.xcarchive archive`, then `-exportArchive` with method `app-store-connect`, then `xcrun altool --upload-app` (with `API_PRIVATE_KEYS_DIR`). 1.0.5 (3) archived and exported that way: Apple Distribution signature, `aps-environment` production. Do not make free Personal Team builds of `com.eyeoniot.app`, or the same lock happens again; a test install on a phone now goes through TestFlight.

**iOS 27 needs the scene lifecycle (2026-12-03).** Apple rejected 1.0.5 (3) under 2.1.0 "crashed on launch": an app built with the iOS 27 SDK (Xcode 27.x) that does not adopt `UIScene` is stopped by UIKit at launch on iOS 27 (`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`, SIGTRAP; 7 identical crash logs from an iPhone on 27.2.1). It ran fine on iOS 26, which is why the simulators and the phone on 26.6 showed nothing. Expo SDK 54 / RN 0.81 still generate a window-based AppDelegate, so `mobile/plugins/withSceneLifecycle.js` adds `UIApplicationSceneManifest`, writes `SceneDelegate.swift` (creates the window, starts React Native, forwards links and active / background changes to the AppDelegate, where Expo's subscribers and `RCTLinkingManager` listen) and removes the window from `AppDelegate`. It survives `expo prebuild --clean`; drop it when Expo generates a scene-based AppDelegate. 1.0.5 (4) opened and signed in on iOS 27.2.1 through TestFlight and was resubmitted the same day. **Test every iOS build on the newest iOS before submitting** - Apple reviews on it; crash logs come off a phone with `xcrun devicectl device info files --domain-type systemCrashLogs` (retry if the disk-image mount fails once).

**iPhone push set up (2026-11-28).** An APNs auth key of team `B4ZTN6YPL5` (Key ID `V8A6F5MHBX`, file in `~/EyeOn-signing/`, never in the repo) is stored in the Expo project `@mahfuz/eyeon` as the push key of `com.eyeoniot.app` (Expo GraphQL: `createAppleTeam`, `createApplePushKey`, `createAppleAppIdentifier`, `createIosAppCredentials`). Checked against Apple directly: a request to `api.push.apple.com` signed with the key for topic `com.eyeoniot.app` and a dummy device answers `BadDeviceToken`, i.e. the key, team and bundle id are accepted. **Not yet seen:** a notification arriving on an iPhone - that needs the TestFlight / App Store build installed and signed in. The listing was filled through the App Store Connect API (texts en-US and bn-BD, screenshots, categories, age rating with advertising and shared location answered yes, review notes, build attached); China mainland was switched off in availability because it demands government filings; version 1.0.5 was submitted for review by the owner the same day.

**App 1.0.5 (2026-11-28, Android code 42, iOS build 3) and the App Store kit.** Adds the second routes batch to the app, and two layout fixes found when the screens were first seen on an iPhone simulator: the map's person card sits just above the bottom controls whatever their height (`ctlHeight`; it was a fixed 84 px and covered them on an iPhone), and on the route screen the row of route chips no longer shrinks under the map and a saved route opens framed whole instead of on the place only. Android `.aab` checked as before and in the owner's Play folder. **App Store kit** in the owner's `~/Desktop/EyeOn-AppStore/` (not in the repo): name "EyeOn - Family Safety", subtitle, keywords, description (en / bn), App Privacy answers, review notes with the demo login, and six 1320 x 2868 screenshots per language taken in the iPhone 17 Pro Max simulator from the demo account. For them the demo account got a route "Home → School", its user was renamed "Demo parent" (it said "Google Play reviewer"), and the simulated tracker was walked from Home to School on 28 Nov 2026 (so the reviewer notes now point at that day). The screenshots were taken with a temporary build that signed in and opened screens by itself; that code was removed and is not in the repo or in either build (checked in the bundles). **Still open for iOS:** the Mac's Xcode account is a free personal team, so no App Store build can be signed yet (an archive attempt fails on the Push Notifications capability); the paid developer account must be added to Xcode, the app record created in App Store Connect, and an APNs key uploaded to Expo.

**App 1.0.4 (2026-11-28, Android code 41, iOS build 2):** named routes, the filled map-card actions and the playback glide. Android `.aab` and test APK built and checked (upload key, minSdk 24, target 36, 64-bit libraries 16 KB-aligned) and put in the owner's Play folder; iOS built for the owner's iPhone with a free Apple ID (push entitlement removed for that build only, expires after 7 days). Neither build has been confirmed on a phone.

**Playback glides (2026-11-28, owner: "the playback is not working smoothly"):** the app's player (`HistoryTab`) used to move the arrow by a fixed number of points every 600 / speed ms and the map placed it there at once, so it jumped, crawled where points lie 15 m apart and leapt where they lie hundreds of metres apart, and at 8x re-rendered and messaged the map every 75 ms. Now a step covers the same distance each time (the route in about 150 steps; 4x and 8x cover more ground per step at 300 ms instead of ticking faster), and the step is sent to the map with its points and duration (`MapPoint.ms` / `path`): the WebView page moves the arrow along the line frame by frame (`startPlay` / `playStep` in `WebMap.tsx`) and turns it the short way to the line's direction. A seek, a jump to an event or "Start" still jumps. Like the marker glide, a timer lands the arrow when no frame comes and so does hiding the page. Checked by typecheck, lint and a frame-by-frame simulation of the page code; installed on the owner's iPhone, not yet confirmed there or on Android (needs a new build).

**Playback, road geofence, SOS numbers, bKash / Nagad (2026-12-16, branch `feature/playback-road-geofence-sos-pay`, client list):**
- **Playback runs in one loop at an even pace** (the whole route in ~90 s at 1x, at least 25 m/s; 1 / 2 / 4 / 8x). Web: `lib/playback.ts` (pure track), `hooks/usePlayback.ts` (animation frames), `components/map/playbackMarker.ts` (arrow, follow); used by the person page's history and the map's playback panel, which both hopped from point to point before. App: the WebView page plays by itself (`MLMap.setPlayer / playerSeek / playerRun`, `WebMap` props `player` / `onPlayback`) and reports its position 5 times a second; this replaces the step-by-step glide of 2026-11-28 ("Playback glides", above), which stopped and started because each step arrived early or late. Never drive the marker through React state.
- **Geofence along a road:** a third shape in both boundary editors. The carer taps 2-25 points, `/routes/snap` makes the road line, `/routes/corridor` (PostGIS `ST_Buffer`, 50-300 m each side) the area, and it is saved as an ordinary POLYGON - no migration, and alerts work as for any boundary. The road and its points are not stored, so editing opens a polygon; choosing the shape again draws a new road. A road that closes on itself covers the block inside it. Routes with times and "stopped on the way" remain the usual routes of trusted places.
- **SOS numbers are easy to find:** app Home tile, More and a button in Controls (`app/sos-numbers.tsx` picks the person, then `watch-sos` or `tracker-settings`); web "SOS numbers" in a person's row menu. Tracker settings now warn when numbers are set but the SOS button only tells the app (factory `SOSALM` method 0), because then nobody is called.
- **bKash / Nagad buttons** in Subscription (web and app) and on the app's Home. **There is still no payment gateway:** a button opens WhatsApp to the EyeOn number with the method and the IMEIs to renew. The badges are plain coloured text, not the official logos. Apple and Google have rules about paying for digital subscriptions outside their stores; check them before the next store upload.
- Checked: web typecheck and lint, route tests, both playback loops in headless Chrome (constant speed). **Not run:** the screens in a browser with real data, and anything on a phone; the app was only type-checked without its packages.
- **Deployed 2026-12-19** (backend and frontend rebuilt and restarted; no migration, schema stays at 39; backup of the previous sources in `/root/eyeon-pre-20261216-work-backup-20261219.tgz`). The corridor query was run by hand on the production PostGIS first (a 3-point line, 100 m: a 24-point ring about 100 m around it). The backend started clean and the connected watch reported again 80 s later. `POST /geofences/routes/corridor` itself was only called without a login (401); nobody has drawn a road geofence on the live site yet.

**iPhone app prepared (2026-11-27, branch `feature/ios-app`):** `mobile/ios` is the generated Xcode project (`CI=1 npx expo prebuild --platform ios --clean --no-install`, then `pod install` in `mobile/ios`; `Pods/` and `build/` are not in git). `app.json` `ios`: bundle id `com.webinnovation.eyeon`, `buildNumber` "1" (raise it for every upload, like `versionCode`), **iPhone only** (`supportsTablet: false`, so the App Store asks for no iPad screenshots; an iPad runs it as a phone app), `usesNonExemptEncryption: false`, photo and when-in-use location texts; the Face ID and "always" location texts the plugins add by default are switched off (`faceIDPermission: false`, `locationAlways*: false`) because the app uses neither. `plugins/withFmtCxx17.js` compiles React Native 0.81's `fmt` pod as C++17: Xcode 26.4+ refuses its `consteval` format checks otherwise (the build failed on Xcode 27.2 without it). `eas.json` has iOS profiles (`preview` = simulator) and the Android `production` profile now builds an `.aab`. Verified: Release build for the iPhone simulator (Xcode 27.2, iOS 26.5 runtime) succeeds and the app opens to the login screen; a build made with `CODE_SIGNING_ALLOWED=NO` cannot use the keychain (SecureStore error -34018), so build the simulator app signed. **Not done, all needing the owner's Apple Developer account:** signing team and distribution certificate, the App Store Connect app record, an APNs key uploaded to the Expo project (without it an iPhone gets no push; the server already registers `IOS` tokens and sends `sound: default`), a device or TestFlight build, and nobody has signed in or used the app on iOS yet. The store page's App Store button stays "Coming soon" until `EYEON_APP_STORE_URL` is set.

**Expo SDK 54 (2026-11-26, app 1.0.3 / 40):** Play refused 1.0.2 with "Your app does not support 16 KB memory page sizes": every native library came 4 KB-aligned from React Native 0.74's prebuilt packages, which no Gradle setting changes. The app is now on Expo SDK 54 / React Native 0.81.5 / React 19 (NDK 27.1, Gradle 8.14, legacy architecture kept with `newArchEnabled: false`, edge-to-edge is always on); all arm64-v8a and x86_64 libraries are 16 KB-aligned (checked with `llvm-readelf`; the 32-bit ones are 4 KB, which is allowed). Dropped with it: `patch-package` and both patches (expo-modules-core for API 36, expo-notifications sound - fixed upstream), the compile/target/buildTools overrides in `expo-build-properties` (only `minSdkVersion: 24` is left). Code changes: `expo-file-system/legacy` in `exportFile.ts`, `shouldShowBanner` / `shouldShowList` in the notification handler, `mediaTypes: ["images"]` for the photo picker, `@expo/vector-icons` and `babel-preset-expo` as direct dependencies (the bundler could not find the preset otherwise), ESLint flat config (`eslint.config.js`). Install with `npm install --legacy-peer-deps`. The paragraph below describes the SDK 51 build and is history where it differs. Typecheck, lint, JS export and the release build pass; **the SDK 54 app has not been run on a phone or emulator**.

**Login screen and the Android keyboard (2026-12-25, branch `fix/login-keyboard-android`, owner: "keyboard and submit button not user-friendly, scrolling issue").** Read from the code, not reproduced (no emulator or phone on the dev machine): every form in the app gives `KeyboardAvoidingView` no behaviour on Android and relies on the window being resized for the keyboard (`adjustResize`), which an edge-to-edge app (always on since SDK 54, app 1.0.3) no longer gets, so the keyboard would cover the password field and Sign in with nothing to scroll. `app/login.tsx` now wraps the whole screen in `KeyboardAvoidingView behavior="padding"` on both platforms; the email field's keyboard key is Next (moves to the password), the password's is Go (signs in); the password has a show / hide eye; dragging the form closes the keyboard; Sign in is always tappable and says what is missing instead of being greyed out and dead. **The same pattern is still in** `components/settings/kit.tsx` (`FormScreen`), `components/BottomSheet.tsx`, `components/alarm/Sheet.tsx` and `app/alarm-rule-edit.tsx`; change them once the login fix is confirmed on a phone. Only syntax-checked (no packages installed: the disk is full); needs a new app build.

**Google Play release (2026-11-23):** the app is built for the Play Store as an `.aab`: version 1.0.0 / versionCode 37 (raise `android.versionCode` in `app.json` for every upload), **targetSdk / compileSdk 36** through `expo-build-properties` (Play refuses new apps and updates below API 36 since 31 Aug 2026), and Expo SDK 51's `expo-modules-core` needs a one-line nullability fix to compile against API 35+ (`mobile/patches/expo-modules-core+1.12.26.patch`, applied by `patch-package` on `postinstall`). Release builds are signed with the **upload key** through `mobile/plugins/withReleaseSigning.js`, which reads `EYEON_UPLOAD_STORE_FILE` / `_KEY_ALIAS` / `_STORE_PASSWORD` / `_KEY_PASSWORD` from `~/.gradle/gradle.properties` on the build Mac (key and password in `~/EyeOn-signing/`, never in the repo; without them the release falls back to the debug key, which Play refuses). Build: `CI=1 npx expo prebuild --platform android --clean --no-install`, then `./gradlew bundleRelease assembleRelease` in `mobile/android`. Unused permissions are removed with `android.blockedPermissions` (no overlay, storage write, biometrics or activity recognition) - the Data safety answers rely on that list. The app built for Play talks to `https://eyeoniot.com` (`mobile/.env`). Users who installed a hand-delivered APK (debug key) must uninstall it before installing from Play. The upload kit (texts, graphics, form answers) is in the owner's `~/Desktop/EyeOn-PlayStore/`. The website has the two pages Play requires, `/privacy` and `/delete-account` (`components/landing/pages/LegalPages.tsx`, linked from the footer) - keep them true to what the app sends and to whom. The map popup no longer has a Details button (owner, same day). **Reviewer login (2026-11-26):** `playreview@eyeoniot.com` in the demo school (ORG_USER; password only in the owner's Play folder, never in the repo) sees one made-up person, "Demo child" (simulated GT06 tracker IMEI `864290069990100`, not a real device), with Home and School places at public spots in Dhaka and one simulated trip on 2026-11-26; its trial subscription ends 2026-12-29. Do not delete this user or tracker while the app is in review. The bundle sent to Play is 1.0.2 (39), minSdk 24.

**Production (since 2026-09-21):** `https://eyeon.motolinkgps.com` on a shared VPS (moved 2026-10-18 from `ns.tracker.com` / `103.187.22.131` to `103.159.37.145`), which also runs PingPath/MotoLink production and other apps. Use `docker-compose.shared.yml`, never `scripts/deploy_vps.sh`, on that box - see `docs/DEPLOYMENT.md` "Shared server", including the rule that compose services must be named `eyeon-*` (a generic `frontend`/`backend` service name took kosailagbe.com down for ~25 s). Trackers connect to **`eyeon.motolinkgps.com:5024` by domain name** (`SERVER,1,eyeon.motolinkgps.com,5024,0#`; MotoLink trackers use `motolinkgps.com:5023`), so a future server move only needs a DNS change. Both records must stay plain A records (never behind a CDN proxy, which cannot carry raw TCP) with a short TTL. Trackers configured before 2026-10-18 point at the old IP and must be re-pointed.

**Contact details (owner; address and second number added 2026-12-19):** phone **01408-500100** (calls and WhatsApp, since 2026-12-04) and **01408-500200** (calls only); office **Road-03, House-50-51, 2nd floor, Jonota Housing Society, Ring Road, Adabor, Mohammodpur, Dhaka.** (written as the owner gave it, in English on both language versions). They live in `frontend/src/lib/contact.ts` and `mobile/src/contact.ts` (`CONTACT`, `ADDRESS_MAP_LINK`) - keep the two in sync. The website shows both numbers and the address in the footer and on `/contact`; the app on More → Support (`app/support.tsx`); the address opens a Google Maps search. WhatsApp links and the "Call" buttons use the first number only. There is still no email and no opening hours: do not add them until the owner supplies real ones. Web typecheck and lint pass; the app files were only syntax-checked; nothing opened in a browser or on a phone; the app needs a new build. **"Pre-order" removed (owner, 2026-12-19: the watch is in stock):** the website says "In stock now" / "এখন স্টকে আছে" (top bar, hero badge, pricing title, FAQ, closing call-to-action, About) and the header button is "Order"; do not bring pre-order wording back. `/contact` has an embedded Google map of the office (`ADDRESS_MAP_EMBED`, the keyless `output=embed` address search - where the pin lands has not been looked at). **Deployed 2026-12-19, website files only:** `lib/contact.ts` and the eight changed `components/landing` files were copied to `/opt/eyeon` and `eyeon-frontend` rebuilt (backup `/root/eyeon-landing-backup-20261219.tgz`). The 2026-12-16 work followed later the same day (below); after it the server's `backend/`, `frontend/`, `watch-server/`, `infra/`, `scripts/` and compose files match `main` by checksum.

**Domain placeholders:** `eyeongps.com`, `app.eyeongps.com`, `api.eyeongps.com`, `mobile.eyeongps.app`, `admin@eyeon.local`, SMS sender id `EYEON`. Replace these with the real EyeOn domain/sender before any deploy.

**Primary audience (changed 2026-09-21): family safety.** EyeOn is sold mainly as a tracker for **children and elderly relatives** - a small device in a bag, on a lanyard or on the wrist, and a phone app for the carer (poster tagline: `চোখে চোখে রাখুন, ও যেখানেই থাকুক।`). Headline features: live location, safe-zone (trusted place) alerts, geofence, SOS button, route history, long battery, fully Bengali app. The app user is the carer, never the wearer. The roadmap for this audience is [`docs/FAMILY_SAFETY_PLAN.md`](docs/FAMILY_SAFETY_PLAN.md); it audits each poster feature against the code and takes precedence over §16 Phases 7-14 for prioritisation. The vehicle/fleet capability below is inherited, still works, and remains a secondary market - but no fleet vocabulary (vehicle, driver, fuel, ignition) should appear on a screen a family user can reach.

**People, not vehicles (decided 2026-09-21).** The tracked thing is a **person** - a child such as Rafi, Mahim or Jannatun - never a vehicle, and the corporate customer is a **school** (also coaching centres, madrasas, day-care); a family is simply a small organization. Consequences that are now implemented:
- **No trips.** Trips are an ignition concept. `TripService` is off unless `eyeon.trips.enabled=true` (default false; `TripServiceDisabledTest`), and the trips page, trip reports/exports, the Drivers and Scheduled-commands sections and every engine cut/restore control are removed from web and mobile (mobile: track tab, controls tab, the engine-locked badge and the `cutFuel`/`restoreFuel` client functions; the backend `/commands/cut-fuel` and `/restore-fuel` endpoints still exist but nothing calls them). Day statistics come from **`GET /devices/{imei}/activity`** and **`/activity/daily`** (`ActivityRepository`, window functions over `locations`): distance and moving time count only segments where the tracker reported >= 2 km/h, segments faster than 45 m/s (GPS jumps) or spanning a gap over 10 min are ignored. The history tab is the whole day's route with playback plus a plain-language timeline built from `PLACE_ARRIVED` / `PLACE_LEFT` / `GEOFENCE_*` / `SOS` alarms.
- **Vocabulary.** UI says person/people (`সদস্য`), never vehicle/fleet/driver/plate. `devices.vehicle_plate` is shown as "Class / ID (optional)"; `devices.vehicle_type` stores a person type `BOY` / `GIRL` / `OLD_MAN` / `PERSON` (`OLD_MAN` added 2026-10-01; anything else, including legacy `CAR`, renders as `PERSON`). `PATCH /devices/:imei` validates the type against `domain.enums.PersonType` and answers 400 `INVALID_PERSON_TYPE` otherwise (until 2026-09-21 it still required CAR/MOTORBIKE/..., so saving the edit form failed). Labels always put the **name first**, then class/ID, then IMEI. Column and DTO names (`vehiclePlate`, `vehicleType`) are inherited and unchanged - do not rename them without a migration plan.
- **Markers** are upright round portraits from `frontend/src/lib/personIcons.ts` (a person's face is never rotated): since 2026-10-01 a full-colour boy, girl, old man or generic adult inside a ring tinted by state, about 42px across on the map (`buildPersonSvg`) and cropped tight for lists and pickers (`buildPersonAvatar`). The SVG must stay free of `id`s (no `clipPath`/`filter` references) because it is repeated per marker; the state ring is painted over the portrait to crop it. A small heading pointer appears only while moving. A tracker that has never had a GPS fix and reports (0,0) gets **no marker** (`LocationView.hasPosition`, `useLiveLocations`); the web list shows "Waiting for GPS" for it instead. The mobile WebView map (`mobile/src/components/WebMap.tsx`) draws the same avatars: the badge never rotates, a separate `.ptr` layer carries the heading pointer, and callers set `MapVehicle.moving` so it only appears while moving. Keep the two implementations visually in sync.
- **Website** (`components/landing/*`) is rewritten for parents and schools and opens in Bengali. It must never show clients, testimonials, statistics, certifications, prices or specs that are not real: `PARTNER_SCHOOLS` in `pages/HomePage.tsx` and the testimonials array are empty by design and render nothing until real, consenting entries are added. The inherited site displayed logos of companies that were never EyeOn customers, invented testimonials and "150+ companies / BTRC certified"; all removed. The old `components/marketing/*`, `/industries` and `/products/[id]` are deleted.

**Product (inherited platform):** Multi-tenant SaaS platform for vehicle GPS fleet tracking, built around the Concox GT06 family of cellular GPS hardware trackers. Targets the Bangladesh market initially: motorbike anti-theft, ride-sharing fleets, delivery riders (Pathao/Foodpanda partners), CNG/taxi operators, school van services, logistics fleets. Native **Android + iOS** apps serve professional and corporate fleet clients (see §16 Phase 5).

**Owner:** Mahfuz Ahmed — Web Innovation
**Region:** Bangladesh (primary), with architecture that can serve other South Asian markets without rework.

**Business model:**
- One-time hardware sale: ৳3,000–8,000 per device + installation (benchmark: AutoNemo ৳4,000–9,000; see §23)
- Recurring SaaS subscription: ৳200–500/month per vehicle
- Tiered plans: Basic (live tracking + history), Pro (geofencing + alerts), Enterprise (API + multi-user + custom reports)

**Why this exists:**
- Existing Bangladesh GPS providers (FleetGuru, Tracker BD, Sebadex) ship dated UIs and English-only dashboards
- The market leader, **AutoNemo, is a GPSWox white-label reseller** (Android pkg `com.autonemovtsgpswox.track`) — they rent a generic platform and cannot deeply customize it. EyeOn owns its full stack, which is the core competitive edge. See `docs/COMPETITIVE_ANALYSIS.md`.
- Motorbike anti-theft is an underserved high-volume segment in Dhaka
- bKash/Nagad billing integration is missing from international platforms (Wialon, GPSWox)
- Bengali UI is required for last-mile workshop and end-user adoption

---

## 2. Tech Stack — Locked Decisions

| Layer | Technology | Version | Rationale |
|---|---|---|---|
| Backend language | Java | 21 (LTS) | Aligns with team expertise, virtual threads for connection scaling |
| Backend framework | Spring Boot | 3.3.4 | Modern, AOT support, latest virtual thread integration |
| TCP server | Netty | 4.1.114.Final | Industry standard for binary protocol servers |
| Database | PostgreSQL | 16.x | Reliable, mature; PostGIS for geospatial |
| Geospatial extension | PostGIS | 3.4 | Geofencing, distance queries, spatial indexes |
| Cache + pub/sub | Redis | 7.x | Last-known position cache, location event broadcasting |
| Message queue (later phase) | RabbitMQ | 3.13.x | Only when scaling beyond ~10K vehicles |
| Migrations | Flyway | 10.x | Versioned schema, no Liquibase XML |
| Auth | Spring Security + JJWT | 0.12.6 | Stateless JWT, refresh tokens |
| Frontend framework | Next.js | 15.x (App Router) | SSR + RSC, file-based routing |
| Frontend language | TypeScript | 5.x (strict mode) | No `any` allowed |
| UI framework | Tailwind CSS | 3.4.x | Utility-first, no design system framework |
| Map library | Leaflet + Google, OpenStreetMap fallback | Leaflet 1.9.x, `leaflet.gridlayer.googlemutant` 0.14.x | **Default is Google again since 2026-10-21 (owner's request): every map opens on Google roadmap (`DEFAULT_BASE_LAYER = "google-street"`; mobile `WebMap` switches to Google as soon as a key is known, the map tab's view menu starts on Google), falling back to OpenStreetMap without a key. Each opened map is a billed Google map load. The 2026-10-02 to 2026-10-21 setting, kept for history:** Default was free OpenStreetMap (owner's decision, to cut Google cost): every Google map shown is a billed map load, so all maps open on OSM (`DEFAULT_BASE_LAYER` in `frontend/src/lib/leaflet.ts`; mobile `baseLayer="street"`), a free Esri satellite view is offered, and the Google JS API is only downloaded when a user picks a Google layer (web live-map layer menu; mobile view menu "Google Maps"). The choice is not remembered between visits. Geocoding was already Nominatim. Trade-off: OSM shows fewer Bangladesh roads/buildings/POIs. History: switched from OSM to Google 2026-07-12 for that reason. Google JS API rendered as a Leaflet layer (web `frontend/src/lib/leaflet.ts`, mobile WebView `mobile/src/components/WebMap.tsx`); free OSM/Esri fallback when `*_GOOGLE_MAPS_API_KEY` is unset. Mapbox no longer used. **Per-org key (2026-09-16, V14):** `organizations.google_maps_api_key` lets a customer bring their own browser key (Settings → Organization → Map, ORG_ADMIN; `PATCH /orgs/me { googleMapsApiKey }`, blank clears). Web applies it via `setGoogleMapsApiKey()` in `DashboardShell`; mobile reads it from `/orgs/me` on session start. Falls back to the platform env key. **Production** (2026-09-21) uses the same browser key as MotoLink (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in `/opt/eyeon/.env`, compiled into the frontend at build time - a rebuild is needed after changing it); verified in a real browser with no `*MapError`. The mobile app reads the org key from `/orgs/me` or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` at build time, otherwise it shows OpenStreetMap. |
| WebSocket client | @stomp/stompjs | 7.x | STOMP over WebSocket, matches Spring's broker |
| Mobile (Phase 5) | React Native + Expo | 54.x (since 2026-11-26; 51.x before) | Cross-platform end-user app |
| Container | Docker | 24+ | Local dev + production parity |
| Cloud | AWS Mumbai (ap-south-1) | — | Lowest latency to Bangladesh; consider OCI later for cost |
| CI/CD | GitHub Actions | — | Test, build, push image, deploy |
| Logging | Logback + JSON | — | Structured logs to CloudWatch |
| Monitoring | Prometheus + Grafana | — | Self-hosted on AWS EC2 |

**Forbidden choices** (do not introduce without updating this doc):
- Hibernate / JPA for hot-write paths — use `JdbcTemplate` for location inserts (orders of magnitude faster for time-series writes)
- MongoDB — PostgreSQL with PostGIS handles our scale
- Kafka — RabbitMQ is sufficient until proven otherwise
- React Router or Pages Router on the frontend — App Router only
- CSS-in-JS — Tailwind only
- Material UI / Ant Design / Chakra — custom Tailwind components only

---

## 3. Architecture

### 3.1 High-Level Components

```
┌─────────────────────┐
│ GT06 Vehicle Device │  Concox GT06N / Teltonika / Coban
│ (cellular SIM)      │
└──────────┬──────────┘
           │ TCP binary (port 5024)
           ▼
┌─────────────────────┐
│ Netty TCP Server    │  GT06 frame decoder + protocol handler
│ (in Spring Boot)    │  Sends ACK responses synchronously
└──────────┬──────────┘
           │ Decoded LocationData / AlarmData
           ▼
┌─────────────────────┐
│ Spring Boot Service │  LocationService → save + publish
│ Layer               │  AlarmService, GeofenceService, TripService
└──────┬───────┬──────┘
       │       │
       ▼       ▼
  ┌────────┐ ┌──────┐
  │PG +    │ │Redis │  PostGIS for cold storage + geofences
  │PostGIS │ │      │  Redis for hot cache + pub/sub
  └────────┘ └──┬───┘
                │ pub/sub: "location-events"
                ▼
         ┌─────────────┐
         │ WebSocket   │  STOMP over SockJS
         │ Gateway     │  Filters by org_id
         └──────┬──────┘
                │ wss://
                ▼
         ┌─────────────┐
         │ Next.js     │  Mapbox GL JS
         │ Dashboard   │  React Native (Phase 5)
         └─────────────┘
```

### 3.2 Critical Data Flow Rules

1. **Every location packet that passes CRC** is persisted to `locations` table. No filtering at ingestion.
2. **Every location** writes to Redis hot cache `device:last:{imei}` with 24-hour TTL.
3. **Every location** publishes to Redis channel `location-events` for WebSocket fanout.
4. **Side effects** (geofence checks, alarm dispatch, trip detection) hang off the same event — never block the ingestion path.
5. **WebSocket fanout filters by org_id** at the gateway. Never broadcast to all clients and filter on the browser.
6. **TCP ACKs are synchronous and immediate** — GT06 devices disconnect after 5 seconds without an ACK, causing reconnect storms.
7. **`devices.last_seen_at` is the server's receive time, never the packet's own clock** (fixed 2026-10-01). `locations.ts` keeps the tracker's time. A tracker without a GPS fix, or one replaying buffered points, stamps packets with an old time; writing that into `last_seen_at` made `DeviceStatusJob` (OFFLINE after 5 min) flip a connected, newly added tracker to OFFLINE within a minute of every location packet. Test: `LocationServiceTest.lastSeenIsServerReceiveTimeNotThePacketClock`.
8. **Every CRC-valid packet from a logged-in tracker refreshes `last_seen_at`, including types we do not store** (2026-10-01, `Gt06Handler.noteUnstored`), and those are logged at INFO with their payload (`acknowledged but not stored`). Before that, the first family tracker (IMEI ...079370) sent only `0x36` heartbeats, which were ACKed and ignored, so it showed OFFLINE five minutes after every login. Test: `Gt06HandlerPresenceTest` (uses the frame captured on production).
9. **Indoor positions come from Wi-Fi / cell scans, not GPS** (2026-10-01). A personal tracker without a fix sends `0xA1`/`0xA2` scans; `NetworkLocationService` resolves them through `CellLocationService.locate` (Google Geolocation API via `EYEON_GOOGLE_GEOLOCATION_API_KEY`, a server key; UnwiredLabs as fallback) and stores a normal `locations` row with `source` = `WIFI` or `LBS` and `accuracy_m` (V22; `source` NULL = GPS). A Wi-Fi estimate of 200 m or better is stored with `valid = true`, so it moves the marker and is checked against places like a fix; coarser ones stay `valid = false`. Requests cost money: while at least half of the access points match the last resolved position the previous answer is reused, otherwise at most one request per tracker per `eyeon.geolocation.min-interval-seconds` (60). **Not while travelling (2026-10-04):** if the last GPS fix was at 15 km/h or more within 15 minutes, or the answer would need more than 35 m/s from the last fix, the position is stored `valid = false` and the reuse is skipped - in a metro car or bus the access points travel along, and on 2026-10-03 this froze the map at Secretariat for 7 minutes while the train went to Farmgate. **Without a key nothing is stored and the tracker has no marker indoors** (one WARN at first use). Device OFFLINE threshold is 10 minutes because these trackers heartbeat every 7. **A confident answer that cannot be true is held back (2026-12-23, branch `fix/wifi-position-outlier`):** on 2026-12-21 15:10-15:21 Dhaka the watch 5168157771, lying still at a place, was put 2.07 km away three times ("accuracy 26-40 m") from scans made of the same routers as the correct answers in between; the marker jumped and four false left / arrived alerts went out. `NetworkLocationService` now remembers the last accepted Wi-Fi place and the access points heard there (`Anchor`, in memory); an answer more than 500 m from it is stored `valid = false` when most of the scan's access points (at least two) are that place's, or when it would need more than 35 m/s from the last accepted Wi-Fi position. A held answer is never reused (the next scan asks again). A speed-only doubt is settled by the next answer; while the scans still match the old place, a move is believed only after 5 minutes of answers away from it (access points can travel along: a bus, a phone hotspot). A GPS fix more than 150 m from the place forgets it. Cost: a real move that an answer contradicts shows one report (or up to 5 minutes) late. Deployed 2026-12-23 (backend only, no migration; previous image `eyeon-backend:prev-20261223`); the watch was offline at the time, so no live position has passed through the rule yet, and it was not replayed over production history. Tests: `NetworkLocationServiceTest`, `CellLocationServiceScanTest`, `PacketDecoderTest` (captured packets).
10. **A still tracker's GPS wobble is held on one spot (2026-10-21, `ParkedJitterFilter`).** Two 2G GT06 personal trackers (IMEI 3574451007xxxx, `0x12` V1.8 locations every 10 s, `0x13` heartbeats) scattered 10-40 m per fix while parked with speed 0, so the marker kept moving. The raw fix is still stored in `locations`; only the shown position (`devices.last_location`, Redis, live feed, geofence evaluation) stays put while a fix under 6 km/h lands within 30 m of it. **Reworked 2026-10-24:** the shown spot is the median of the last 30 still fixes within 30 m (moved only when the median shifts 10 m+), and a slow fix outside 30 m moves the marker only when the next fix agrees with it. Before, the first fix outside 30 m became the spot and the better fixes after it were held there, so after the GPS came back (the first fixes are median 23 m, up to 105 m off, for about a minute) the marker froze on the wrong side of the road. Replayed on three days of both trackers: median error 14 m to 8 m. **2026-10-26:** both still showed as moving on a table. When the satellites change the tracker reports a few km/h, sometimes 6-15, for a fix or two; one fix at 6 km/h moved the marker, and the held position kept the raw speed, so the list and the app (which called 3 km/h moving; now > 5 like the web) said moving. The PL601 indoors (4-8 satellites) drifted 20-80 m at 0-9 km/h, once 300 m for two minutes at speed 0, while its Wi-Fi positions stayed within 5 m. Now: a fast fix moves the marker only when the fix before it was fast too **and** they are 10 m+ apart (the PL601 repeats one stale fix at "9 km/h"), or it lands more than 60 m away; a Wi-Fi position of 50 m or better is shown and anchors the spot for 10 minutes, during which **no** GPS fix within 120 m of it moves the marker, whatever its speed (indoor drift also comes at believable speeds: 90 m out and back at 6-13 km/h at 13:05 that day), and a spike that got the marker away is undone - leaving shows once 120 m out, about 20 s in a vehicle; a slow jump of over 100 m that would have needed more than 3 m/s must persist 3 minutes; while held the speed shown is 0 (`ParkedJitterFilter.Result.held`), the raw fix and speed stay in `locations`. Replayed over 4 days of all three trackers: PL601 still-hour error median 22 m to 5 m (worst 299 m to 82 m), no added lag while moving. **These trackers go fully silent without a fix:** after about a minute of no-fix packets they send nothing, not even a heartbeat, until they reconnect with a new login 5-20 minutes (or hours) later, so OFFLINE is true; it is a tracker setting, not the server. State is in memory. `GET /devices/{imei}/locations/last` now returns the last fix's coordinates like the bulk endpoint, and the mobile app keeps the last position when a packet has no fix (it used to jump to the no-fix packet's position, ~100 m off on these trackers, or hide the person). Their `0x13` heartbeat carries only the 0-6 voltage level; it is stored as a coarse `battery_percent` (0/5/10/25/50/75/100, `PacketDecoder.batteryPercentOfLevel`). **2026-10-28:** still trackers kept jumping and showing as moving because `GET /devices/locations/last` and `/devices/{imei}/locations/last` returned the raw last fix and its raw speed from `locations`, while the live feed sent the held spot at speed 0; the mobile app polls both every 10 s and the web calls the bulk one on load/focus, so the marker flipped between the two. Both now plot `devices.last_location` / `last_speed` (`LocationView.withShown`, `LocationViewShownTest`). Any new endpoint that returns a *current* position must do the same. **2026-11-06 ("walking, the map does not update"):** a walker reports speed 0, so the marker moved in 30-40 m jumps every 30-40 s and left a Wi-Fi spot only 120 m out (~90 s on foot). `ParkedJitterFilter.isWalk` now recognises a walk from the fixes (3 steps of 4 m+ in a row, each farther from the start, nearly straight, every step within 45 degrees of the run's direction, 30 m+ net; near a fresh Wi-Fi anchor 5 steps and over 60 m from it) and then follows every fix. Simulated side by side with the old rules (details in the class comment): shown spot behind a walker median 16 m to 6 m, p90 37 m to 12 m; leaving a Wi-Fi spot on foot shown after ~60 s instead of ~110 s; a still tracker next to its Wi-Fi spot unchanged. A first version without the heading check let indoor drift look like a walk (median 82 m off in a still hour) - keep that check. Not replayed over production history; A recognised walk also sets the shown speed to the measured walking speed (`Result.walkKmh`, 4-5 km/h; the tracker sends 0), and the web and app "moving" threshold went from > 5 to > 2 km/h (`SPEED_NOISE_THRESHOLD`), so a walker reads as moving; held positions are sent at 0, so still wobble cannot cross it. **Direction arrow (2026-11-06, "direction is reverse"):** a recognised walk also replaces the tracker's course with the walk's own direction (`Result.walkCourse`, start of the run to the latest fix), because at walking pace the trackers send a stale course; the raw course stays in `locations`. The web marker now prefers the measured step direction over the GPS course, as the app already did. `scripts/smoke_walking.py` is the live end-to-end check (throw-away tracker walks at speed 0 every 10 s, a throw-away parent listens on the live feed, prints metres behind and seconds of delay per fix). The `[3G*id*len*...]` watch protocol document supplied with them (`4G GPRS Protocol V1.9`) is not what they speak and is not implemented. **2026-11-13 (`SILENCE_S`):** the rules that wait for the next fix assume one arrives within seconds; the HongMi watch reports only when it moves, often once, and after being carried 3.5 km its single GPS fix was held as a stray, so the marker stayed at the old place. The first position after 30 minutes without any is now shown as it is (like the first fix after a restart); the usual rules apply from the next fix on. Tests: `ParkedJitterFilterTest.theOnlyFixAfterALongSilenceIsShown`, `reappearingFarAwayAfterAShortGapMovesOnceTheNextFixAgrees`. **2026-12-24 ("stopped, but showing as moving", branch `fix/wifi-wobble-still-watch`):** watch 1378748302, not carried anywhere, was located from Wi-Fi about every 50 s and the answers landed 40-60 m apart while each claimed 12-30 m (19:45-20:24 Dhaka: 39 m east, 55 m west, 61 m north, 51 m west, 48 m east); every accurate Wi-Fi answer more than 30 m from the shown spot became the shown spot at once, so the marker went back and forth. Now, once 3 accurate Wi-Fi positions have agreed with the shown spot (`WIFI_SETTLED`), a Wi-Fi position up to 80 m from it (`WIFI_WOBBLE_M`) is held (speed 0); the marker moves there only when 5 accurate ones in a row (`WIFI_MOVE_COUNT`) land away from the spot and within 30 m of their own median. Beyond 80 m it moves at once, as does everything until the new spot is settled, so someone walking away on Wi-Fi alone is held for one report (about 50 s) and then followed. Cost: a real move of 30-80 m that stays on Wi-Fi shows about four minutes late. Replayed over that hour's 68 logged answers: 11 steps over 30 m between answers, at most 3 marker moves, none in the reported minutes (`aStillWatchLocatedByWifiIsNotMovedByEveryAnswer`). Deployed 2026-12-24 (backend only, no migration; previous image `eyeon-backend:prev-20261224`, previous jar `/root/eyeon-jar-prev-20261224.jar`); the watch reconnected 10 s after the start. Not yet watched on the map over a still period after the deploy. **2026-12-25 ("stayed in the same place since 15:30 but showing jumping", the same watch, branch `fix/coarse-wifi-still-watch`):** it was watched, and it still jumped. For the same five access points the geolocation service sometimes answers with one fixed point 91 m away and "accuracy 195 m" (runs of 1-4 answers, 10 runs between 15:59 and 19:52 Dhaka) instead of the usual 12-20 m. A coarse answer is outside the 2026-12-24 rule (over 80 m), so the first was held as a stray and the second agreed with it and moved the marker; the next accurate answer moved it back: 16 marker moves of 91 m that afternoon (replayed), no false place alerts. Now a Wi-Fi position coarser than 50 m whose accuracy circle contains an accurate one from the last 10 minutes is held while the marker is on that accurate one (`coarseWifiAnswersAroundAStillWatchDoNotMoveIt`; replayed over the day from 15:30: 16 moves before, none after). Cost: someone who leaves and is then located only coarsely stays at the old place until an accurate answer or a GPS fix arrives, the coarse answers land beyond their own accuracy, or 10 minutes pass. **The day route line had the same problem and was the star in the client's screenshot:** `GET /devices/:imei/route` draws every stored valid position, so each coarse answer and each weak indoor GPS fix (4-5 satellites, 30-116 m off, nine between 19:31 and 19:50, correctly never shown as the marker) drew a dashed line out and back. `RouteService` now skips a coarse estimate whose circle contains the last point drawn (`RoutePlanner.coarseAround`), and `RoutePlanner` drops a single position whose neighbours lie within 30 m of each other when the next one follows within 4 minutes, never between GPS fixes of one track. That afternoon: 2.9 km of line around a still watch before, none after; the morning's real line is unchanged. Cost: someone located by Wi-Fi who goes out and comes back the same way within four minutes loses the far end of that line (one or two reports). Stored positions are untouched; Stays and alerts do not use the route line. Full backend test suite passes. Deployed 2026-12-25 21:13 Dhaka (backend only, no migration, schema stays at 39; previous image `eyeon-backend:prev-20261225`, previous jar `/root/eyeon-jar-prev-20261225.jar`, previous sources `/root/eyeon-src-prev-20261225.tgz`); the watch reconnected within three minutes. A coarse answer has not come in since the deploy, so the rule has not yet been seen at work on live data, and the route line has not been looked at in the app. **Follow-up the same evening (branch `fix/route-spike-track-end`):** the client's next screenshot (22:18) showed the star gone but one solid 45 m line with a dashed line back: two weak GPS fixes 100 s apart (19:31:31 and 19:33:11) counted as a GPS track, which protected the second from the spike rule. Only fixes with a tracked step on both sides are protected now (`two_stray_gps_fixes_in_a_row_at_a_still_spot_are_not_a_track`). Deployed 22:23 Dhaka (previous image `eyeon-backend:prev-20261225b`, previous jar `/root/eyeon-jar-prev-20261225b.jar`); not yet confirmed in the app.
11. **Smart watches share the tracker port (2026-11-10, branch `feature/watch-on-5024`).** The "3G"-protocol watches (`[3G*id*len*LK,...]`, HongMi samples) ship from the factory set to `eyeon.motolinkgps.com:5024`. `netty/ProtocolSniffer` reads the first byte of every connection: `0x78`/`0x79` (GT06) leaves the pipeline untouched, so trackers see no change and no delay; `[` replaces `Gt06FrameDecoder` + `Gt06Handler` with `netty/WatchRelay`, which passes the connection byte for byte to the standalone watch server (`watch-server/`, systemd `eyeon-watch` on the host, port 8899) at `eyeon.netty.watch-forward` (`EYEON_WATCH_FORWARD`, compose default `host.docker.internal:8899`; blank = off, and watch bytes are then discarded by the GT06 decoder as before). The relay sends a PROXY protocol v1 line first so the watch server records the watch's real address; the watch server only believes it from private/loopback peers. Pipeline built in one place, `netty/TrackerPipeline`. Test: `TrackerPortWatchRelayTest` (real sockets). **Watches are EyeOn devices since 2026-11-13 (`netty/WatchIngest`, branch `feature/watch-on-map`):** the relay stays as it is (the watch server still answers the watch and keeps its own SQLite copy), and the backend reads a copy of what the watch sends (`protocol/WatchFrame`, `protocol/WatchReport`) into the tracker path: the first frame resolves the 10-digit watch id to a device (`DeviceRepository.findByWatchId`: a device stored under that id, or under a 15-digit IMEI whose digits 5-14 are that id - the full IMEI wins) and auto-registers an unknown watch under the 10-digit id, because the watch sends its full IMEI only in the power-on burst (`RYIMEI`, `ICCID`), not on every connection; `LK` (every 5 min, measured) = presence + battery; `UD*` with a fix = `LocationService.saveAndBroadcast`; `UD*` without a fix (indoors: the coordinates are the last fix repeated) = its cells + Wi-Fi go to `NetworkLocationService.onScan` like a tracker's 0xA2 scan; `AL*` additionally raises SOS (status bit 16) / LOW_BATTERY (bit 17, seen on production as `00020001`). Report times are the watch's clock in UTC; one ahead of now is stored at receive time. Frames of one connection are handled in order on the ingest executor. Nothing is written to the watch from the backend except the language / time-zone command of rule 12 (other commands still go through `watch-server/send_command.py`). **The watch does not report on a timer (2026-11-16):** production showed positions only at power-on (26 s after the connect), on an alarm and after a manual `CR` - 2-4 a day, none while it was carried 4 km; the vendor document says `UPLOAD` applies "in vibration state" only. The watch server therefore sends `CR` (locate and report for 3 minutes: every 10 s per the vendor document, every 45-66 s measured on production without a GPS fix - the pace is the watch's). **Moving / still (owner's request, same day: about every 30 s while moving, every 10-20 min when not):** `watch-server/motion.py` decides from the reports - both with a GPS fix: 100 m from the anchor or 5 km/h; otherwise a serving cell the anchor never heard with at most one access point shared (a first version that went by Wi-Fi alone was wrong both ways on the first real ride, 15:14-15:22 that day: a hotspot travelled along the whole way, and at rest in a dense block two scans can share nothing; replayed over that ride the cell rule gives moving until arrival and still 4 minutes later); otherwise no access point shared twice in a row; three reports in a row each from a cell the anchor never heard are a move whatever the Wi-Fi says (2026-11-17 11:02: judged still in the middle of a train ride, whose own access points were heard all the way - the backend's Wi-Fi positions repeat for the same reason there); and 10 steps on the counter. Moving (also after a restart, until five reports over four minutes show no movement) = `CR` again every 100 s from the command pump (165 s until 2026-11-17: the watch reports about 6, 54 and 102 s after a `CR` and then goes quiet, which left gaps of 70-115 s; the owner asked for one position a minute while moving), and on a heartbeat when a `CR` brought no report within 60 s; still = one `CR` per `WATCH_STILL_EVERY` (0 = never asked), whose reports are what notices that the watch left. That interval was 600 s and tied to the heartbeat until 2026-11-17, when the owner reported that a watch at rest for 6 minutes then updated nothing for 10 minutes even after it started moving; it was then 180 s, and since 2026-11-21 (owner: a stop of a minute or two must not delay updates once it moves again) 100 s - the same as moving, so the still/moving decision no longer changes how often the watch is asked; sent from the command pump (300 s and above still wait for a heartbeat). Measured battery on the one watch: about 6.5-7 % an hour at rest with 10-minute checks, 7.5-8 % kept locating - the saving of long still intervals was small. Under 15 % battery a watch is asked every 5 minutes instead of every 100 s, and not at all under 5 % (`LOW_BATTERY`, `LOW_BATTERY_ASK_EVERY`, `LOCATE_MIN_BATTERY` in `watch-server/server.py`; until 2026-11-26 it was never asked below 15 %, and a moving child at 13 % showed one position in half an hour). State is in memory. 30 s while moving is not reached without a fix (45-66 s); with a fix it is not measured yet, nor is the battery cost. On the mobile network the watch also opens a new connection every ~340 s while the old one is only closed by the 600 s idle timeout (cause not established: carrier NAT or the watch sleeping), which is why the request is tied to a heartbeat. Off switch: `eyeon.netty.watch-ingest` / `EYEON_WATCH_INGEST=false` = relay only. Tests: `WatchFrameTest`, `WatchReportTest`, `WatchIngestTest` (payloads captured from the HongMi sample, id 1378748302).
14. **A watch's SOS numbers are set from the app (2026-11-23, owner: "like the previous device").** `SOS,<n1>,<n2>,<n3>` (maker's guide 2.3.4), answered with `SOS`: when the SOS button is held the watch calls the numbers in order (twice round if nobody answers) and texts all three, from its own SIM (needs credit). That is separate from EyeOn's own SOS alarm, push and server SMS (§7.7), which are unchanged. `WatchSosService` / `watch_sos_numbers` (V37) work like rule 12: stored, sent at once through `WatchCommands` when connected, else PENDING and retried by a 30 s sweep, PENDING again after the power-on burst (`WatchIngest`). Unused places are sent empty (`SOS,0171...,,`; `SOS,,,` clears) - **not yet tried on the watch whether it accepts empty places**; the guide's example fills them with zeros. Numbers: separators dropped, `+?` and 3-15 digits, at most 3, no duplicates, else 400. The watch cannot be asked which numbers it holds, so the app shows what was last acknowledged. `GET` / `PUT /devices/{imei}/watch-sos` `{ numbers: [] }` → `{ online, numbers, status, syncedAt }`; anyone who can see the person; audited as `WATCH_SOS_SET` (count only). Mobile: `app/watch-sos.tsx`, Controls tab, watches only. Web (2026-11-26): `components/device/WatchSettingsPanel.tsx`, opened for a `protocol === "WATCH"` device by the map's Command and Tracker settings actions instead of the GT06 panels, which said "not connected" for a watch and could not send it a number. The privacy page and the Play Data safety answers mention the numbers. Tests: `WatchSosServiceTest`. Not on the web; not yet run against PostgreSQL, on a phone or on the watch.
13. **A watch is set to Bangladesh time on its own (2026-11-21, owner).** `WatchTimeService.onWatchConnected` (called by `WatchIngest` when a connection identifies) stores English / UTC+6 for a watch that was never set, and `onWatchPowerOn` (the power-on burst: `CONFIG`, `RYIMEI`) marks the stored values PENDING again, so a watch that restarted after a flat battery or a reset gets them back; the 30 s sweep sends `LZ`. Both `LZ,<language>,<zone>` and `ZONE,<zone>` are sent (the second is the time-zone command of the maker's integration guide of 2026-03-17, section 2.3.3, in `~/Downloads/Quick Guide for developer who knows TCP V2.0_20260317-1.pdf`, password-protected; the production watch answered `ZONE,6` on 2026-11-21), and the setting is SYNCED once the watch has answered both. The watch takes date and time from the mobile network itself; neither document has a command for the clock or for a 12 / 24 hour display (the power-on `CONFIG` carries `HH:1`, meaning not documented; asked of the maker). **Probed 2026-11-26 on the production watch (firmware `C405_HL_DH13S_200X320_V1.0_2025.02.28`, model g36f):** 27 guessed names (`TIMEFORMAT`, `HOURFORMAT`, `TIME12`, `HOUR12`, `12HOUR`, `24HOUR`, `TIMEMODE`, `TIMESTYLE`, `HH` and the like) got no echo, while `VERNO` and `CR` were answered, so this firmware has no such command under those names; do not repeat the guessing, wait for the maker. Also that day: placeholder access points (`00:00:00:00:00:00`, `ff:ff:ff:ff:ff:ff`, group addresses) are dropped before geolocation (`NetworkScan.usableMac`) - Google refused the whole scan for one of them, 14 times in three days, leaving gaps of several minutes - and a watch's scans may be resolved every 40 s instead of 60 (`NetworkLocationService.WATCH_MIN_INTERVAL_SECONDS`), because it reports about every 50 s and every other report was dropped.
12. **A watch's language and time zone are set from the app (2026-11-17, owner's request "set date, time and zone").** The watch protocol has one command for both, `LZ,<language>,<zone>` (whole hours from UTC; languages 0 English, 1 Chinese, 3 Portuguese, 4 Spanish, 5 German, 7 Turkish, 8 Vietnamese, 9 Russian, 10 French - no Bengali), answered with `LZ`; **there is no command for the date or the clock**, which the watch takes from the network. The production watch answered `LZ,0,6` within a second. This is the one thing the backend writes to a watch: `netty/WatchCommands` keeps, per device, the relayed connection its watch last identified on, writes `[3G*id*LEN*content]` into it and completes a future when `WatchIngest` sees the command name echoed (the watch server sees the echo too and only logs it). `WatchTimeService` stores the choice in `watch_settings` (V35), sends it at once when the watch is connected, waits 8 s, and otherwise leaves it PENDING for a 30 s sweep - a watch on a mobile network often has a dead connection until its next heartbeat. `GET` / `PUT /devices/{imei}/watch-time` `{ language, zoneHours }` → `{ online, language, zoneHours, status: PENDING|SYNCED|null, syncedAt }`; 400 for a tracker that is not a watch; audited as `WATCH_TIME_SET`. **A device that speaks the watch protocol is now marked `devices.protocol = 'WATCH'`** (`DeviceService.markWatch`, on every connection); nothing else reads `protocol`. Mobile: `app/watch-time.tsx`, opened from the Controls tab only when `device.protocol === "WATCH"` - a -/+ stepper for the zone (starts at the phone's own zone) with the time in that zone, language chips, and On the watch / Waiting for the watch. Not on the web yet. Tests: `WatchCommandsTest`, `WatchTimeServiceTest`, `WatchIngestTest.aDeviceThatSpeaksTheWatchProtocolIsMarkedAsAWatch`. The migration has not been run against PostgreSQL, the screen has not been run on a phone, and whether the watch face then shows the right time has to be read off the watch.

### 3.3 Network Topology

- Netty TCP server: port `5024` (TCP, public, no TLS — GT06 doesn't support TLS)
- REST API: port `8081` (HTTPS via Nginx in prod)
- WebSocket: port `8081` (same backend, different path `/ws`)
- Frontend: port `3001` (dev), behind CloudFront in prod
- PostgreSQL: container port `5432`, published on host `5433` (private subnet only)
- Redis: container port `6379`, published on host `6380` (private subnet only)

**Every port is deliberately +1 from PingPath/MotoLink** (which uses 5023 / 8080 / 3000 / 5432 / 6379) so both stacks can run on the same machine at once. The session cookie is `eyeon_session` rather than `pp_session` for the same reason: browser cookies are shared across ports on the same host, so two stacks on `localhost` would otherwise clobber each other's login. Docker container names are `eyeon-*` and the compose project name comes from the `eyeon/` directory, so volumes are namespaced too.

---

## 4. Project Structure

```
eyeon/
├── CLAUDE.md                           # This file
├── README.md                           # Quick start
├── docker-compose.yml                  # Local dev orchestration
├── docker-compose.prod.yml             # Production override
├── .env.example
├── .github/workflows/
│   ├── backend.yml                     # CI for backend
│   └── frontend.yml                    # CI for frontend
│
├── backend/
│   ├── Dockerfile
│   ├── pom.xml
│   ├── src/main/java/com/webinnovation/eyeon/
│   │   ├── EyeOnApplication.java
│   │   │
│   │   ├── config/
│   │   │   ├── RedisConfig.java        # Pub/sub listener, RedisTemplate
│   │   │   ├── SecurityConfig.java     # JWT filter, endpoint rules
│   │   │   ├── WebSocketConfig.java    # STOMP broker registration
│   │   │   ├── NettyServerConfig.java  # Bootstrap, channel pipeline
│   │   │   ├── JacksonConfig.java      # Date/time module, snake_case
│   │   │   └── AsyncConfig.java        # Virtual thread executor
│   │   │
│   │   ├── netty/
│   │   │   ├── NettyServer.java        # Lifecycle: start, stop
│   │   │   ├── Gt06FrameDecoder.java   # Splits TCP stream into frames
│   │   │   ├── Gt06Handler.java        # Dispatches to protocol handlers
│   │   │   └── ChecksumUtil.java       # CRC-ITU implementation
│   │   │
│   │   ├── protocol/
│   │   │   ├── PacketType.java         # Enum: LOGIN, LOCATION_*, HEARTBEAT, ALARM, RFID, COMMAND_REPLY
│   │   │   ├── LoginPacket.java        # 0x01
│   │   │   ├── LocationPacket.java     # 0x12, 0x22, 0x32, 0xA0 (variant in field)
│   │   │   ├── HeartbeatPacket.java    # 0x13
│   │   │   ├── AlarmPacket.java        # 0x16
│   │   │   ├── RfidPacket.java         # 0x17
│   │   │   ├── CommandReplyPacket.java # 0x15
│   │   │   ├── PacketDecoder.java      # Routes by protocol number
│   │   │   ├── PacketEncoder.java      # Builds 0x80 server commands
│   │   │   └── AlarmType.java          # Enum mapping 0x01 SOS, 0xF2 Collision, etc
│   │   │
│   │   ├── domain/                     # POJOs / records, no JPA entities
│   │   │   ├── Organization.java
│   │   │   ├── User.java
│   │   │   ├── Device.java
│   │   │   ├── Location.java
│   │   │   ├── Alarm.java
│   │   │   ├── Geofence.java
│   │   │   ├── Trip.java
│   │   │   ├── Subscription.java
│   │   │   └── enums/
│   │   │       ├── DeviceStatus.java   # ONLINE, OFFLINE, NEVER_CONNECTED
│   │   │       ├── UserRole.java       # SUPER_ADMIN, ORG_ADMIN, ORG_USER
│   │   │       └── PlanTier.java       # BASIC, PRO, ENTERPRISE
│   │   │
│   │   ├── repository/                 # JdbcTemplate-based DAOs
│   │   │   ├── DeviceRepository.java
│   │   │   ├── LocationRepository.java
│   │   │   ├── AlarmRepository.java
│   │   │   ├── GeofenceRepository.java
│   │   │   ├── TripRepository.java
│   │   │   ├── OrganizationRepository.java
│   │   │   ├── UserRepository.java
│   │   │   └── SubscriptionRepository.java
│   │   │
│   │   ├── service/
│   │   │   ├── LocationService.java    # save + publish (HOT PATH)
│   │   │   ├── DeviceService.java      # provision, status, ownership lookup
│   │   │   ├── AlarmService.java       # dispatch SMS/push
│   │   │   ├── GeofenceService.java    # ST_Contains evaluation
│   │   │   ├── TripService.java        # ACC on/off → trip records
│   │   │   ├── AuthService.java        # login, JWT issue, refresh
│   │   │   ├── OrgService.java         # CRUD orgs, user invites
│   │   │   ├── ReportService.java      # daily / monthly PDF + Excel
│   │   │   ├── BillingService.java     # bKash subscription
│   │   │   ├── SmsService.java         # SSL Wireless integration
│   │   │   ├── PushService.java        # Expo Push Service (relays FCM/APNs)
│   │   │   ├── DeviceProvisioningService.java  # SMS-based GT06 config
│   │   │   └── DeviceCommandService.java       # 0x80 packet builder + dispatcher
│   │   │
│   │   ├── api/                        # REST controllers
│   │   │   ├── AuthController.java
│   │   │   ├── DeviceController.java
│   │   │   ├── LocationController.java
│   │   │   ├── GeofenceController.java
│   │   │   ├── TripController.java
│   │   │   ├── AlarmController.java
│   │   │   ├── ReportController.java
│   │   │   ├── OrgController.java
│   │   │   ├── BillingController.java
│   │   │   └── HealthController.java
│   │   │
│   │   ├── dto/                        # Request/response records
│   │   │   ├── auth/
│   │   │   ├── device/
│   │   │   ├── location/
│   │   │   ├── geofence/
│   │   │   ├── trip/
│   │   │   ├── alarm/
│   │   │   └── common/
│   │   │
│   │   ├── ws/
│   │   │   ├── LocationFanout.java     # Redis sub → STOMP topic
│   │   │   └── AlarmFanout.java        # Same for alarms
│   │   │
│   │   ├── security/
│   │   │   ├── JwtFilter.java
│   │   │   ├── JwtService.java
│   │   │   ├── TenantContext.java      # ThreadLocal org_id
│   │   │   └── TenantInterceptor.java  # Sets context per request
│   │   │
│   │   ├── job/
│   │   │   ├── DeviceStatusJob.java    # Mark offline if no heartbeat 10min
│   │   │   ├── ReportGenerationJob.java
│   │   │   ├── SubscriptionRenewalJob.java
│   │   │   └── DataRetentionJob.java   # Archive locations > 90 days
│   │   │
│   │   ├── exception/
│   │   │   ├── GlobalExceptionHandler.java
│   │   │   ├── DomainException.java
│   │   │   ├── NotFoundException.java
│   │   │   └── ForbiddenException.java
│   │   │
│   │   └── util/
│   │       ├── HexUtil.java
│   │       ├── DateTimeUtil.java
│   │       └── BangladeshLocale.java
│   │
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   ├── application-dev.yml
│   │   ├── application-prod.yml
│   │   ├── logback-spring.xml
│   │   └── db/migration/
│   │       ├── V1__initial_schema.sql
│   │       ├── V2__seed_data.sql
│   │       ├── V3__add_geofence_tables.sql
│   │       ├── V4__add_trips.sql
│   │       └── V5__add_subscriptions.sql
│   │
│   └── src/test/java/com/webinnovation/eyeon/
│       ├── netty/
│       │   ├── Gt06FrameDecoderTest.java
│       │   └── Gt06HandlerTest.java
│       ├── protocol/
│       │   └── PacketDecoderTest.java
│       └── service/
│           ├── LocationServiceTest.java
│           └── GeofenceServiceTest.java
│
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── next.config.js
│   ├── tsconfig.json
│   ├── tailwind.config.ts
│   ├── postcss.config.js
│   ├── .env.local.example
│   │
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx                # Landing → redirect to /login or /dashboard
│   │   │   ├── globals.css
│   │   │   │
│   │   │   ├── login/
│   │   │   │   └── page.tsx
│   │   │   │
│   │   │   ├── dashboard/
│   │   │   │   ├── layout.tsx          # App shell with sidebar
│   │   │   │   ├── page.tsx            # Live fleet map (default view)
│   │   │   │   ├── devices/
│   │   │   │   │   ├── page.tsx        # Device list
│   │   │   │   │   └── [id]/page.tsx   # Device detail + trip history
│   │   │   │   ├── geofences/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── trips/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── alarms/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── reports/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── settings/
│   │   │   │   │   ├── page.tsx        # Org settings
│   │   │   │   │   ├── users/page.tsx  # Team management
│   │   │   │   │   └── billing/page.tsx # bKash subscription
│   │   │   │   └── admin/              # Super admin only
│   │   │   │       ├── orgs/page.tsx
│   │   │   │       └── devices/page.tsx
│   │   │   │
│   │   │   └── api/                    # Next.js API routes (proxy to backend)
│   │   │       └── proxy/[...path]/route.ts
│   │   │
│   │   ├── components/
│   │   │   ├── ui/                     # Atoms: Button, Input, Card, etc.
│   │   │   ├── map/
│   │   │   │   ├── FleetMap.tsx        # Live map with markers
│   │   │   │   ├── VehicleMarker.tsx
│   │   │   │   ├── TripPlayback.tsx    # Replay historical trips
│   │   │   │   └── GeofenceEditor.tsx
│   │   │   ├── device/
│   │   │   │   ├── DeviceList.tsx
│   │   │   │   ├── DeviceCard.tsx
│   │   │   │   ├── DeviceProvisioning.tsx
│   │   │   │   └── DeviceCommandPanel.tsx  # Cut fuel, query, etc.
│   │   │   ├── alarm/
│   │   │   │   ├── AlarmList.tsx
│   │   │   │   └── AlarmBanner.tsx
│   │   │   └── shell/
│   │   │       ├── Sidebar.tsx
│   │   │       ├── Topbar.tsx
│   │   │       └── LanguageToggle.tsx  # Bengali / English
│   │   │
│   │   ├── lib/
│   │   │   ├── api.ts                  # Axios instance, interceptors
│   │   │   ├── ws.ts                   # STOMP client
│   │   │   ├── auth.ts                 # JWT storage, refresh
│   │   │   ├── i18n.ts                 # Bengali / English strings
│   │   │   ├── format.ts               # Numbers, dates in BD locale
│   │   │   └── mapbox.ts               # Token, default style, helpers
│   │   │
│   │   ├── hooks/
│   │   │   ├── useAuth.ts
│   │   │   ├── useDevices.ts
│   │   │   ├── useLiveLocations.ts
│   │   │   └── useGeofences.ts
│   │   │
│   │   ├── types/
│   │   │   ├── api.ts                  # API response types
│   │   │   └── domain.ts               # Domain types matching backend
│   │   │
│   │   └── styles/
│   │       └── (additional Tailwind layers if needed)
│   │
│   └── public/
│       ├── logo.svg
│       └── favicon.ico
│
├── mobile/                             # Phase 5 — React Native end-user app
│   └── (built later)
│
├── infra/
│   ├── nginx/
│   │   └── nginx.conf
│   ├── terraform/                      # AWS infrastructure as code
│   │   ├── main.tf
│   │   ├── ec2.tf
│   │   ├── rds.tf
│   │   ├── elasticache.tf
│   │   └── networking.tf
│   └── ansible/                        # Server config (alternative)
│       └── playbook.yml
│
├── scripts/
│   ├── seed_dev_data.sql
│   ├── simulate_device.py              # Python GT06 device simulator for testing
│   └── load_test.py                    # 1000 simulated devices
│
└── docs/
    ├── ARCHITECTURE.md
    ├── GT06_PROTOCOL.md                # Annotated from Concox doc
    ├── API.md                           # Full REST API reference
    ├── DEPLOYMENT.md
    ├── BANGLADESH_INTEGRATIONS.md      # bKash, SSL Wireless, APNs
    └── DEVICE_PROVISIONING.md          # Workshop technician guide (Bengali + English)
```

---

## 5. Database Schema

All tables use UUID primary keys (`gen_random_uuid()`), `created_at` and `updated_at` timestamps, and explicit `org_id` for multi-tenant filtering.

### 5.1 Core Tables

```sql
-- ============================================================
-- V1__initial_schema.sql
-- ============================================================
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----- Organizations (tenants) -----
CREATE TABLE organizations (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(255) NOT NULL,
    slug          VARCHAR(100) UNIQUE NOT NULL,
    plan_tier     VARCHAR(50) NOT NULL DEFAULT 'BASIC',
    status        VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',  -- ACTIVE, SUSPENDED, CANCELLED
    contact_email VARCHAR(255),
    contact_phone VARCHAR(50),
    address       TEXT,
    locale        VARCHAR(10) DEFAULT 'bn-BD',
    timezone      VARCHAR(50) DEFAULT 'Asia/Dhaka',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----- Users -----
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id        UUID REFERENCES organizations(id) ON DELETE CASCADE,
    email         VARCHAR(255) UNIQUE NOT NULL,
    phone         VARCHAR(50),
    password_hash VARCHAR(255) NOT NULL,
    full_name     VARCHAR(255),
    role          VARCHAR(50) NOT NULL DEFAULT 'ORG_USER', -- SUPER_ADMIN, ORG_ADMIN, ORG_USER
    is_active     BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_org ON users(org_id);

-- ----- Devices -----
CREATE TABLE devices (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    imei            VARCHAR(20) UNIQUE NOT NULL,
    name            VARCHAR(255),
    sim_msisdn      VARCHAR(20),                 -- SIM phone number
    sim_iccid       VARCHAR(30),                 -- SIM ICCID
    vehicle_plate   VARCHAR(50),
    vehicle_type    VARCHAR(50),                 -- MOTORBIKE, CAR, TRUCK, CNG, BUS
    protocol        VARCHAR(20) NOT NULL DEFAULT 'GT06',
    protocol_variant VARCHAR(10),                -- V1.8, V3, V4, 4G
    model           VARCHAR(100),                -- Concox GT06N etc.
    status          VARCHAR(50) NOT NULL DEFAULT 'NEVER_CONNECTED',  -- ONLINE, OFFLINE, NEVER_CONNECTED
    last_seen_at    TIMESTAMPTZ,
    last_location   GEOGRAPHY(POINT, 4326),
    last_speed      INTEGER,
    last_course     INTEGER,
    last_voltage_mv INTEGER,
    icon_color      VARCHAR(20) DEFAULT '#E8900A',
    metadata        JSONB DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_devices_org ON devices(org_id);
CREATE INDEX idx_devices_imei ON devices(imei);
CREATE INDEX idx_devices_status ON devices(org_id, status);

-- ----- Locations (time-series) -----
CREATE TABLE locations (
    id            BIGSERIAL PRIMARY KEY,
    device_imei   VARCHAR(20) NOT NULL,
    org_id        UUID NOT NULL,                  -- denormalized for query speed
    ts            TIMESTAMPTZ NOT NULL,
    received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    geom          GEOGRAPHY(POINT, 4326) NOT NULL,
    latitude      DOUBLE PRECISION NOT NULL,
    longitude     DOUBLE PRECISION NOT NULL,
    speed         INTEGER NOT NULL DEFAULT 0,     -- km/h
    course        INTEGER NOT NULL DEFAULT 0,     -- 0-360 degrees
    altitude      INTEGER,
    satellites    INTEGER,
    valid         BOOLEAN NOT NULL DEFAULT true,  -- GPS fix valid
    acc_on        BOOLEAN,                        -- Ignition on/off
    voltage_mv    INTEGER,                         -- External voltage in millivolts
    mileage_m     BIGINT,                          -- Cumulative meters
    raw_payload   BYTEA                            -- Optional: store raw frame for debugging
);

CREATE INDEX idx_locations_device_ts ON locations(device_imei, ts DESC);
CREATE INDEX idx_locations_org_ts ON locations(org_id, ts DESC);
CREATE INDEX idx_locations_geom ON locations USING GIST(geom);

-- Partition by month for retention/performance (optional Phase 2)
-- ALTER TABLE locations ... PARTITION BY RANGE (ts);

-- ----- Alarms -----
CREATE TABLE alarms (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id        UUID NOT NULL,
    device_imei   VARCHAR(20) NOT NULL,
    type          VARCHAR(50) NOT NULL,           -- SOS, POWER_CUT, SHOCK, OVERSPEED, GEOFENCE_ENTER, GEOFENCE_EXIT, COLLISION, ACC_ON, ACC_OFF
    severity      VARCHAR(20) NOT NULL,           -- INFO, WARNING, CRITICAL
    ts            TIMESTAMPTZ NOT NULL,
    geom          GEOGRAPHY(POINT, 4326),
    latitude      DOUBLE PRECISION,
    longitude     DOUBLE PRECISION,
    acknowledged  BOOLEAN NOT NULL DEFAULT false,
    acknowledged_by UUID REFERENCES users(id),
    acknowledged_at TIMESTAMPTZ,
    metadata      JSONB DEFAULT '{}'::jsonb,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_alarms_org_ts ON alarms(org_id, ts DESC);
CREATE INDEX idx_alarms_device ON alarms(device_imei, ts DESC);
CREATE INDEX idx_alarms_unack ON alarms(org_id, acknowledged, ts DESC) WHERE acknowledged = false;

-- ----- Geofences -----
CREATE TABLE geofences (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id        UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name          VARCHAR(255) NOT NULL,
    type          VARCHAR(20) NOT NULL,           -- CIRCLE, POLYGON
    geom          GEOGRAPHY NOT NULL,             -- Polygon for both (circle = polygon approximation)
    radius_m      INTEGER,                         -- Only for CIRCLE type
    center        GEOGRAPHY(POINT, 4326),         -- Only for CIRCLE type
    color         VARCHAR(20) DEFAULT '#0F2742',
    notify_on     VARCHAR(20) NOT NULL DEFAULT 'BOTH',  -- ENTER, EXIT, BOTH
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_geofences_org ON geofences(org_id) WHERE is_active = true;
CREATE INDEX idx_geofences_geom ON geofences USING GIST(geom) WHERE is_active = true;

-- Many-to-many: which devices are watched by which geofences
CREATE TABLE geofence_devices (
    geofence_id   UUID NOT NULL REFERENCES geofences(id) ON DELETE CASCADE,
    device_imei   VARCHAR(20) NOT NULL,
    PRIMARY KEY (geofence_id, device_imei)
);

-- Track current state to fire enter/exit transitions (no double-firing)
CREATE TABLE geofence_states (
    geofence_id   UUID NOT NULL REFERENCES geofences(id) ON DELETE CASCADE,
    device_imei   VARCHAR(20) NOT NULL,
    is_inside     BOOLEAN NOT NULL,
    last_change_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (geofence_id, device_imei)
);

-- ----- Trips -----
CREATE TABLE trips (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id        UUID NOT NULL,
    device_imei   VARCHAR(20) NOT NULL,
    started_at    TIMESTAMPTZ NOT NULL,
    ended_at      TIMESTAMPTZ,
    start_geom    GEOGRAPHY(POINT, 4326),
    end_geom      GEOGRAPHY(POINT, 4326),
    distance_m    INTEGER NOT NULL DEFAULT 0,
    duration_s    INTEGER,
    max_speed     INTEGER NOT NULL DEFAULT 0,
    avg_speed     INTEGER NOT NULL DEFAULT 0,
    idle_time_s   INTEGER NOT NULL DEFAULT 0,
    status        VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS', -- IN_PROGRESS, COMPLETED
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_trips_org_started ON trips(org_id, started_at DESC);
CREATE INDEX idx_trips_device_started ON trips(device_imei, started_at DESC);
CREATE INDEX idx_trips_in_progress ON trips(device_imei) WHERE status = 'IN_PROGRESS';

-- ----- Subscriptions / Billing -----
CREATE TABLE subscriptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    device_imei     VARCHAR(20) NOT NULL,
    plan_tier       VARCHAR(50) NOT NULL,
    monthly_price_bdt INTEGER NOT NULL,
    started_at      DATE NOT NULL,
    next_due_at     DATE NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, GRACE, SUSPENDED, CANCELLED
    auto_renew      BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id),
    org_id          UUID NOT NULL,
    amount_bdt      INTEGER NOT NULL,
    method          VARCHAR(20) NOT NULL,        -- BKASH, NAGAD, BANK, CASH
    bkash_trx_id    VARCHAR(100),                 -- bKash transaction ID
    nagad_ref       VARCHAR(100),
    status          VARCHAR(20) NOT NULL,        -- PENDING, SUCCESS, FAILED, REFUNDED
    paid_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----- Audit log -----
CREATE TABLE audit_log (
    id            BIGSERIAL PRIMARY KEY,
    org_id        UUID,
    user_id       UUID,
    action        VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id   VARCHAR(100),
    metadata      JSONB,
    ip_address    INET,
    user_agent    TEXT,
    ts            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_org_ts ON audit_log(org_id, ts DESC);
```

### 5.2 Schema Conventions

- **Always include `org_id`** on tenant-scoped tables, even when joinable through another table. Denormalization buys query speed.
- **All timestamps are `TIMESTAMPTZ`** stored in UTC. Display layer converts to `Asia/Dhaka`.
- **Geographic coordinates** use SRID 4326 (WGS84) — the GPS standard.
- **Use `geography` not `geometry`** for storage — automatic distance in meters, no projection issues.
- **Speed in km/h, distance in meters, voltage in millivolts** — integer fields, no floats for these.

---

## 6. GT06 Protocol Implementation

### 6.1 Frame Structure

The protocol has **two frame variants** that share semantics but differ in the length field:

| Variant | Start bytes | Length field | Usage |
|---|---|---|---|
| Standard | `0x78 0x78` | 1 byte | Login, location, heartbeat, alarm, RFID, server commands |
| Extended | `0x79 0x79` | 2 bytes | ICCID upload, voltage data, photos (some variants) |

All frames end with `0x0D 0x0A`.

```
[Start:2] [Length:1or2] [ProtocolNumber:1] [Content:N] [Serial:2] [CRC-ITU:2] [Stop:2]
```

### 6.2 Protocol Numbers — Complete List

| Hex | Type | Direction | Variant Notes |
|---|---|---|---|
| `0x01` | Login | Device → Server | First packet after TCP connect |
| `0x12` | Location V1.8 | Device → Server | Lat/lng = (deg×60 + min) × 30000 |
| `0x22` | Location V3 | Device → Server | Lat/lng = raw / 1800000.0; includes ACC, mileage |
| `0x32` | Location V4 | Device → Server | V3 + 4-byte cell ID, voltage, ACC time |
| `0xA0` | Location 4G | Device → Server | 4-byte LAC, 8-byte cell ID, 1-or-2 byte MNC |
| `0x13` | Heartbeat / Status | Device → Server | Sent every ~3 minutes |
| `0xA1` / `0xA2` | Network scan, 4G (Jimi) | Device → Server | Sent every ~10 s **instead of** a location packet while the tracker has no GPS fix: 7 cell slots, and for `0xA2` the Wi-Fi access points in range. Resolved to coordinates by `NetworkLocationService` (see §3.2 rule 9) |
| `0x28` / `0x2C` | Network scan, 2G/3G (Jimi) | Device → Server | The same tracker on a 2G/3G cell: 2-byte LAC and 3-byte cell id per slot (`0x2C` adds Wi-Fi). Same resolver (since 2026-10-02) |
| `0xA9` | Alarm without a GPS fix (Jimi) | Device → Server | `[date][mcc][mnc][?][cell count] cells [TA][wifi count] access points [alarm code][language]`. Indoors this is how a PL601 reports **SOS (`0x01`) and low battery (`0x19`)**; unknown codes are logged at WARN and not raised. Decoded since 2026-10-02 (`PacketDecoder.decodeScanAlarm`) |
| `0xA3` | Alarm with GPS, 4G (Jimi) | Device → Server | `[date][gps][lat][lng][speed][course/status][lbs length][mcc][mnc][lac:4][cell:8][info][voltage][gsm][alarm][language]`. **The PL601 sends SOS this way when it has a fix.** Until 2026-10-04 it fell into the unhandled branch: SOS presses on 2026-10-03 at 11:21 and 20:29–20:30 Dhaka were acknowledged and dropped, no alarm raised. Now stored as a location and raised through `Gt06Handler.jimiAlarmType` |
| `0xA5` | Alarm with only the serving cell, 4G (Jimi) | Device → Server | `[mcc][mnc][lac:4][cell:8][info][voltage][gsm][alarm][language]`, no date: raised at the last known position |
| — | Alarm codes `0x0A` / `0x0B` (in `0xA3`/`0xA5`/`0xA9`) | | Not alarms: "entered / left GPS blind area" (indoors, metro). Logged, and fed to `NetworkLocationService.gpsLost/gpsBack` |
| `0x21` | Command reply (Jimi) | Device → Server | `[server flag:4][encoding:1][text]`; the PL601 answers `0x80` commands with this, not `0x15` |
| `0x36` | Heartbeat, extended (Jimi) | Device → Server | Battery-powered personal trackers: the `0x13` status block followed by `[type:2][len:1][data]` modules (e.g. `0x0018` = battery voltage x0.01 V). Handled since 2026-10-01. Modules parsed since 2026-10-02: `0x006A` battery percent → `devices.battery_percent` (V24, `DeviceView.batteryPercent`), `0x0018` battery voltage → `last_voltage_mv`; both checked against the tracker's own `BMT#` answer. The web shows the percentage as a chip in the list row and in the popup (red <= 15, amber <= 30); the mobile app in the people list and statistics tab. It is deliberately **not** drawn on the map marker (tried and removed the same day at the owner's request). A GPS packet from such a tracker carries 0 in the vehicle-voltage field, which is ignored rather than stored as the device's voltage |
| `0x16` | Alarm | Device → Server | Location + status + alarm code |
| `0x17` | RFID swipe | Device → Server | Driver identification |
| `0x15` | Command reply | Device → Server | Response to 0x80 server command |
| `0x80` | Server command | Server → Device | DYD, HFYD, DWXX, SETUP, etc. |
| `0x1A` | Address query | Device → Server | Phone-initiated |

### 6.3 Coordinate Encoding — CRITICAL

This is the #1 source of bugs. **Different protocol variants use different formulas.**

**V1.8 (0x12):**
```
raw = readUInt32(buf)
decimal = raw / 30000.0      // result is in minutes
degrees = floor(decimal / 60) + (decimal % 60) / 60.0
```

**V3 / V4 / 4G (0x22, 0x32, 0xA0):**
```
raw = readUInt32(buf)
degrees = raw / 1800000.0    // direct division
```

**Sign:** Course-status field, byte 1 — the hemisphere bits are **asymmetric** (per the Concox doc and Traccar's `Gt06ProtocolDecoder`; corrected 2026-07-08, commit `ef669db` fixed the code but not this doc):
- **Latitude, bit 10 (0x0400): 0 = South, 1 = North** — a Dhaka device sends 1
- **Longitude, bit 11 (0x0800): 0 = East, 1 = West** — a Dhaka device sends 0

Getting this symmetric ("bit set = N/E") puts every Bangladesh vehicle at (23.78, −90.42) — the Gulf of Mexico.

### 6.4 Login Handler (0x01) — Detailed

```java
@Component
@RequiredArgsConstructor
@Slf4j
public class LoginHandler {

    private final DeviceService deviceService;
    private final PacketEncoder encoder;

    public void handle(ChannelHandlerContext ctx, ByteBuf frame, int serial) {
        // Frame is positioned right after protocol number byte
        // Next 8 bytes are the BCD-encoded IMEI (15 digits packed into 8 bytes with leading 0 nibble)
        byte[] imeiBytes = new byte[8];
        frame.readBytes(imeiBytes);
        String imei = decodeBcdImei(imeiBytes);

        log.info("Login from IMEI={} channel={}", imei, ctx.channel().id());

        // Always ACK first — even if device is unknown
        ByteBuf ack = encoder.buildLoginAck(serial);
        ctx.writeAndFlush(ack);

        // Look up org
        Optional<Device> deviceOpt = deviceService.findByImei(imei);
        if (deviceOpt.isEmpty()) {
            log.warn("Unregistered IMEI {} — keeping connection but flagging", imei);
            ctx.channel().attr(IMEI_KEY).set(imei);
            ctx.channel().attr(REGISTERED_KEY).set(false);
            // DO NOT disconnect — burns customer GPRS in reconnect loop
            return;
        }

        Device device = deviceOpt.get();
        ctx.channel().attr(IMEI_KEY).set(imei);
        ctx.channel().attr(ORG_ID_KEY).set(device.getOrgId());
        ctx.channel().attr(REGISTERED_KEY).set(true);

        deviceService.markOnline(imei);
    }

    private String decodeBcdImei(byte[] bcd) {
        StringBuilder sb = new StringBuilder(15);
        for (byte b : bcd) {
            sb.append((b >> 4) & 0x0F);
            sb.append(b & 0x0F);
        }
        return sb.length() > 15 ? sb.substring(sb.length() - 15) : sb.toString();
    }
}
```

### 6.5 Location Handler — Variant-Aware

```java
public LocationData decode(ByteBuf buf, int protocolNumber) {
    LocationData loc = new LocationData();
    loc.setTimestamp(decodeDateTime(buf));   // 6 bytes UTC

    int gpsByte = buf.readUnsignedByte();
    loc.setGpsInfoLength((gpsByte >> 4) & 0x0F);
    loc.setSatellites(gpsByte & 0x0F);

    long latRaw = buf.readUnsignedInt();
    long lonRaw = buf.readUnsignedInt();
    loc.setSpeed(buf.readUnsignedByte());

    int courseStatus = buf.readUnsignedShort();
    loc.setCourse(courseStatus & 0x03FF);
    loc.setValid((courseStatus & 0x1000) != 0);
    // Asymmetric hemisphere bits (see §6.3): lat bit CLEAR = south, lng bit SET = west
    boolean south = (courseStatus & 0x0400) == 0;
    boolean west  = (courseStatus & 0x0800) != 0;

    double lat, lon;
    if (protocolNumber == 0x12) {
        // V1.8: degrees-minutes encoding
        lat = (latRaw / 30000.0) / 60.0;
        lon = (lonRaw / 30000.0) / 60.0;
    } else {
        // V3, V4, 4G: direct division
        lat = latRaw / 1800000.0;
        lon = lonRaw / 1800000.0;
    }
    if (south) lat = -lat;
    if (west)  lon = -lon;
    loc.setLatitude(lat);
    loc.setLongitude(lon);

    // LBS (cell tower) data — variant differences for 4G
    if (protocolNumber == 0xA0) {
        // 4G: 2-byte MCC (high bit signals MNC length), 1-or-2 byte MNC, 4-byte LAC, 8-byte cell ID
        int mcc = buf.readUnsignedShort();
        boolean mncLong = (mcc & 0x8000) != 0;
        loc.setMcc(mcc & 0x7FFF);
        loc.setMnc(mncLong ? buf.readUnsignedShort() : buf.readUnsignedByte());
        loc.setLac((int) buf.readUnsignedInt());
        loc.setCellId(buf.readLong());
    } else {
        loc.setMcc(buf.readUnsignedShort());
        loc.setMnc(buf.readUnsignedByte());
        loc.setLac(buf.readUnsignedShort());
        loc.setCellId(read24BitInt(buf));
    }

    // V3/V4/4G additional fields
    if (protocolNumber == 0x22 || protocolNumber == 0x32 || protocolNumber == 0xA0) {
        loc.setAccOn(buf.readUnsignedByte() == 1);
        loc.setUploadMode(buf.readUnsignedByte());
        loc.setRealtimeFlag(buf.readUnsignedByte());
        loc.setMileageMeters(buf.readUnsignedInt() * 1000L);  // km → m
    }

    if (protocolNumber == 0x32 || protocolNumber == 0xA0) {
        loc.setVoltageMv(buf.readUnsignedShort() * 10);  // 0.01V → mV
    }
    if (protocolNumber == 0x32) {
        loc.setAccOnTimeSeconds(buf.readUnsignedInt());
        buf.skipBytes(2);  // reserved
    }

    return loc;
}
```

### 6.6 CRC-ITU (X.25 CRC-16)

**This is NOT standard CRC-16 — and it is the REFLECTED (X.25) variant.** An earlier
revision of this section showed the MSB-first non-reflected table; that variant
produces different values and real Concox devices reject it (corrected 2026-07-12
after `scripts/simulate_device.py` shipped with the non-reflected version and every
simulator frame was dropped with "CRC mismatch"). The shipped
`netty/ChecksumUtil.java` is the reference:

```java
public final class ChecksumUtil {
    private static final int[] TABLE = new int[256];
    static {
        // Reflected polynomial 0x8408 (0x1021 bit-reversed), init 0xFFFF, XOR-out 0xFFFF
        for (int i = 0; i < 256; i++) {
            int crc = i;
            for (int j = 0; j < 8; j++) {
                crc = (crc & 1) != 0 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
            }
            TABLE[i] = crc;
        }
    }

    public static int crcItu(ByteBuf buf, int offset, int length) {
        int crc = 0xFFFF;
        for (int i = 0; i < length; i++) {
            crc = (crc >>> 8) ^ TABLE[(crc ^ buf.getByte(offset + i)) & 0xFF];
        }
        return crc ^ 0xFFFF;
    }
}
```

CRC is computed over: `[Length] [ProtocolNumber] [Content] [Serial]` — i.e. everything between the start bits and the CRC field itself.

### 6.7 Server Command Packets (0x80)

Used to send commands like cut fuel (`DYD`), restore fuel (`HFYD`), query address (`DWXX`).

```
[0x78 0x78] [Length] [0x80] [CmdLen:1] [ServerFlag:4] [CmdContent:M ASCII] [Serial:2] [CRC:2] [0x0D 0x0A]
```

**Important:** Command content is ASCII (e.g., `"DYD,000000#"`), CmdLen = 4 (server flag) + length of ASCII string. `Length` counts everything from the protocol number through the CRC. EyeOn appends a 2-byte language (`0x0002`) after the command text, which is not counted in CmdLen.

**Commands were broken until 2026-10-02:** `PacketEncoder.buildServerCommand` wrote Length three short and CmdLen two long, and the `0x15` reply parser had the flag and length swapped, so no tracker could ever answer. Verified on the production PL601 after the fix: `STATUS#` is answered in about a second. A tracker only receives a command while its TCP connection is alive; `GET /devices/:imei/commands/online` reports the server's view, which can be stale for a few minutes after a network drop.

**Jimi PL601 commands** (manual: PL601 Command List V1.4; the family tracker in production): `LT,ON,<interval>,<duration>,1,1,1#` real-time tracking, `FD,ON,<sec>#` buzzer + lights, `BMT#` battery (`Percent:5`), `STATUS#`, `MODE#`, `HBT#`, `VERSION#`. `POSITION#` did not answer within 15 s indoors. Its factory mode is `MODE,4` (step-based): a report per 100 steps (about one a minute while walking), every 300 s while riding, little when still - irregular updates are the tracker's setting, not the server. The production tracker was switched on 2026-10-02 to `MODE,2,10,300,1,1,1,1#` (10 s while moving, 300 s when still) at the owner's request; revert with `MODE,4,100,300,10,300,1,1,1,1#`.

### 6.8 Alarm Codes (from Concox doc, latter byte of Alarm/Language field)

```java
public enum AlarmType {
    NORMAL(0x00),
    SOS(0x01),
    POWER_CUT(0x02),
    SHOCK(0x03),
    OVERSPEED(0x06),
    GEOFENCE_OUT(0x09),
    EXTERNAL_LOW_VOLTAGE(0x0E),
    REMOVE(0x13),
    DOOR(0x14),
    BATTERY_LOW(0x19),
    URGENT_ACCELERATION(0xF0),
    URGENT_DECELERATION(0xF1),
    COLLISION(0xF2),
    ACC_ON(0xFE),
    ACC_OFF(0xFF);

    public final int code;
    AlarmType(int code) { this.code = code; }
}
```

---

## 7. Backend Service Contracts

### 7.1 LocationService (HOT PATH)

```java
public interface LocationService {
    /** Persist + cache + publish. Called from Netty handler thread — must be fast. */
    void saveAndBroadcast(LocationData loc);

    /** Most recent N locations for a device. */
    List<Location> getHistory(String imei, Instant from, Instant to, int limit);

    /** Last-known position from Redis hot cache. */
    Optional<Location> getLastKnown(String imei);

    /** All last-known positions for an org (for dashboard initial load). */
    List<Location> getAllLastKnown(UUID orgId);

    /** Locations within a bounding box — for map viewport queries. */
    List<Location> getInBoundingBox(UUID orgId, double minLat, double minLng,
                                    double maxLat, double maxLng, Instant since);
}
```

### 7.2 GeofenceService

```java
public interface GeofenceService {
    Geofence create(UUID orgId, GeofenceCreateRequest req);
    Geofence update(UUID orgId, UUID id, GeofenceUpdateRequest req);
    void delete(UUID orgId, UUID id);
    List<Geofence> listForOrg(UUID orgId);
    void assignToDevice(UUID orgId, UUID geofenceId, String imei);
    void unassignFromDevice(UUID orgId, UUID geofenceId, String imei);

    /** Called from LocationService after every save. Fires alarms on transitions. */
    void evaluate(LocationData loc);
}
```

`evaluate` queries for all geofences assigned to the device, runs `ST_Contains(geom, point)` for each, compares against the previous state in `geofence_states`, and fires `GEOFENCE_ENTER` / `GEOFENCE_EXIT` alarms only on transitions.

### 7.3 TripService

```java
public interface TripService {
    /** Called from LocationService after every save. Detects start/end. */
    void onLocation(Location loc, Device device);

    List<Trip> listForDevice(String imei, Instant from, Instant to);
    Trip getById(UUID orgId, UUID tripId);
    List<Location> getTripPoints(UUID orgId, UUID tripId);
}
```

**Trip detection rules:**
- **Start:** ACC transitions from off to on, OR speed > 5 km/h after 5+ minutes stationary
- **End:** ACC transitions from on to off AND speed = 0 for 3+ minutes, OR no movement for 10+ minutes
- **Distance:** sum of `ST_Distance` between consecutive points
- **Idle time:** time spent with speed=0 and ACC=on within the trip

### 7.4 DeviceProvisioningService

```java
public interface DeviceProvisioningService {
    /**
     * Sends GT06 SMS configuration to a SIM number.
     * Pushes commands one-by-one with 8-second delays via SMS gateway.
     */
    ProvisioningResult provision(String imei, String simMsisdn, ProvisioningConfig config);

    /** Wait for the device to call back with its first login packet. */
    boolean awaitFirstConnection(String imei, Duration timeout);
}

@Value
public class ProvisioningConfig {
    String adminPhone;       // SOS,A
    String apn;              // gpinternet, internet, blweb
    String serverHost;       // track.yourdomain.com
    int serverPort;          // 5024
    int gmtOffsetHours;      // 6 for Bangladesh
    int reportIntervalAccOn; // seconds, e.g. 30
    int reportIntervalAccOff; // seconds, e.g. 300
    String devicePassword;   // default 123456
}
```

The service generates these SMS commands in order:
```
SOS,A,{adminPhone}#
APN,{apn}#
SERVER,1,{serverHost},{serverPort},0#
GMT,E,{gmtOffsetHours},0#
TIMER,{accOn},{accOff}#
GPRS,ON#
RESET#
```

### 7.5 DeviceCommandService

Sends 0x80 packets to connected devices.

```java
public interface DeviceCommandService {
    CompletableFuture<String> cutFuel(String imei);             // DYD,{password}#
    CompletableFuture<String> restoreFuel(String imei);         // HFYD,{password}#
    CompletableFuture<String> queryAddress(String imei);        // DWXX,{password}#
    CompletableFuture<String> setOverspeedThreshold(String imei, int kmh);
    CompletableFuture<String> setCollisionAlarm(String imei, boolean enabled, int sensitivity);
    CompletableFuture<String> reboot(String imei);

    /** Generic raw command escape hatch. */
    CompletableFuture<String> sendRaw(String imei, String command, Duration timeout);
}
```

Uses an in-memory map of `imei → Channel` (populated by login handler) to find the open TCP connection. Tracks pending commands by serial number; resolves the future when the matching 0x15 reply arrives.

### 7.6 AlarmService

```java
public interface AlarmService {
    /** Triggered by AlarmPacket from device or by GeofenceService/TripService. */
    Alarm raise(UUID orgId, String imei, AlarmType type, double lat, double lng,
                Map<String, Object> metadata);

    void acknowledge(UUID orgId, UUID alarmId, UUID userId);
    List<Alarm> listForOrg(UUID orgId, AlarmFilter filter);

    /** Async: dispatch SMS + push + email per org notification settings. */
    void dispatch(Alarm alarm);
}
```

### 7.7 SmsService (SSL Wireless)

```java
public interface SmsService {
    /** Send transactional SMS. Returns provider message ID. */
    String send(String msisdn, String text);

    /** Bulk send (provisioning device commands). */
    Map<String, String> sendBulk(Map<String, String> recipientToText);
}
```

Implementation hits SSL Wireless API (`https://smsplus.sslwireless.com/api/v3/send-sms`).

**Critical-alarm SMS (implemented 2026-09-21; before that `AlarmService.raise` passed a `null` recipient, so no SOS text ever reached anyone).** Every CRITICAL alarm (SOS, REMOVE, POWER_CUT, COLLISION) calls `AlarmSmsService.sendCriticalAlarmSms` (`@Async`), which:
- texts every active user of the org **who has a phone number** and can see that tracker: users assigned to it in `user_devices` (the parents), plus ORG_ADMIN / SUPER_ADMIN / `see_all_devices` - the same visibility rule as push (`UserRepository.listAlarmSmsRecipients`);
- sends one message per distinct number, max `eyeon.sms.alarm-max-recipients` (10);
- texts at most once per tracker per alarm type per `eyeon.sms.alarm-cooldown-seconds` (120, Redis key `sms:alarm:{imei}:{type}`), because a held-down button repeats the packet; the alarm itself is still recorded every time. If Redis is down it sends anyway;
- writes the text with `NotificationComposer.composeSms` in the org's locale: `EyeOn SOS! রাফি-এর জরুরি সাহায্য দরকার। সময় সকাল ৮:০২। ম্যাপ: https://maps.google.com/?q=…`. Bengali is Unicode SMS (70 chars/segment), so this is 2 billed segments per parent;
- logs a WARN when **nobody** with a phone can see the tracker - the case that used to fail silently.

It only delivers when `SSL_SMS_API_TOKEN` is set; without it every message is logged as `[SMS-STUB]` and the dispatch line says `STUB MODE`. Parents must have a phone number on their user (Settings → Users) and be assigned to the child. Verified end to end on production with `scripts/smoke_trusted_places.py` (simulator `--sos` sends a real `0x16` packet with code `0x01`); that test skips its SMS checks when a real token is configured so it never texts a made-up number.

---

## 8. REST API Specification

**Base URL:** `https://api.eyeongps.com/api/v1`
**Auth:** `Authorization: Bearer {jwt}` on all endpoints except `/auth/*`

### 8.1 Auth

```
POST /auth/login              { email, password } → { accessToken, refreshToken, user, org }
POST /auth/refresh            { refreshToken } → { accessToken }
POST /auth/logout             {} → 204
POST /auth/change-password    { currentPassword, newPassword } → { accessToken, refreshToken }  (revokes all other sessions)
POST /auth/forgot-password    { email } → 204 always; texts a 6-digit code (15 min, 5 attempts, 3 codes/15 min) to users.phone via SSL Wireless (log stub when SSL_SMS_API_TOKEN is blank)
POST /auth/reset-password     { email, code, newPassword } → 204   (V16 password_reset_codes, hashed; implemented 2026-09-16)
GET  /auth/me                 → { user, org }
```

**Sign in with the mobile number (2026-12-26, branch `feature/login-with-mobile`, owner: "parents use their number, not an email").** The `email` field of `/auth/login`, `/auth/forgot-password` and `/auth/reset-password` takes the email **or the mobile number on the account** (`users.phone`); the field name is unchanged, so installed apps keep working. Anything without an "@" is a number (`service/LoginId`, pure): it is matched by its last 10 digits, so `01712-345678`, `8801712345678` and `+880 1712 345678` are one number however it was stored (`UserRepository.findByPhoneKey`, no migration). **Phone numbers are not unique:** on sign-in the password decides between accounts that share a number, and when number and password fit more than one account nobody is signed in; a reset code is sent only when exactly one active account has the number (the others use their email). The failed-attempt limit counts per number (`tel:<10 digits>`). Web login and forgot pages and the app's login screen say "Email or mobile number". **An account needs a phone number before its owner can use this** (Settings → Users; on production that day 1 of 8 active users had one), and app 1.0.5 and older refuse anything without an "@" on the phone itself, so the app needs the new build. Tests: `LoginIdTest`, `AuthServiceSessionTest`; the SQL expression was run once against the production database (read only). Not tried in a browser or on a phone.

**A user no longer needs an email (V40, 2026-12-26, owner: "email will not be required").** `users.email` is nullable; a user must have an email or a mobile number (`users_email_or_phone` check, and `EMAIL_OR_PHONE_REQUIRED` on `POST /orgs/me/users`). The web and app "Add user" forms say "Email (optional)" and "Mobile number". A new or changed number must look like one (`LoginId.validPhone`, `INVALID_PHONE`) and must not be on another account in any organization (`PHONE_TAKEN`, compared by the last 10 digits; application check only, no database index, and numbers saved before this are not re-checked); the number of a user without an email cannot be removed (`PHONE_REQUIRED`). **Every API answer still fills `email`:** for a user without one it carries the mobile number (`User.loginName()`: `UserSummary`, `UserView`, the device-assignment list, audit entries), because the website and every installed app were written when an email always existed (the app's user list sorts by it and would crash on a missing one). So a client tells such a user by an `email` without an "@"; the edit forms hide the email field for them. An email cannot be added to an existing user from the forms (there never was an email edit). Tests: `OrgControllerMobileUserTest`, `LoginIdTest`. **Deployed 2026-12-26 01:15 Dhaka together with the three-step route dialog (branch `release/20261226`; backend and frontend rebuilt, V40 applied in 21 ms, schema now at 40).** Before it: database dump `/root/eyeon-db-pre-V40-20261226.dump`, images `eyeon-backend:prev-20261226` and `eyeon-frontend:prev-20261226`, jar `/root/eyeon-jar-prev-20261226.jar`, sources `/root/eyeon-src-prev-20261226.tgz`. The frontend build (full typecheck and lint) passed. Checked on the live site without signing in: `/login` and `/login/forgot` answer 200 and the sign-in box is a text field; `POST /auth/login` with a mobile number is taken as a sign-in attempt (`INVALID_CREDENTIALS` for a wrong one, where an email used to be demanded). **Not done:** nobody has signed in with a number, created a mobile-only user or opened the new route dialog yet - no test account's password is known to the developer session.

### 8.2 Organizations & Users

```
GET    /orgs/me               → { id, name, plan, ... }
PATCH  /orgs/me               { name, contact_email, ... } → { ... }

GET    /orgs/me/users         → User[]
POST   /orgs/me/users         { email, role, full_name } → User  (sends invite email)
PATCH  /orgs/me/users/:id     { role, is_active } → User
DELETE /orgs/me/users/:id     → 204
```

### 8.3 Devices

```
GET    /devices               ?status=ONLINE&q=plate → Device[]
POST   /devices               { imei, name, sim_msisdn, vehicle_plate, vehicle_type } → Device
GET    /devices/:imei         → Device
PATCH  /devices/:imei         { name, vehicle_plate, ... } → Device
DELETE /devices/:imei         → 204

POST   /devices/:imei/provision   { adminPhone, apn } → ProvisioningResult
POST   /devices/:imei/commands/cut-fuel       → { reply: "DYD=Success!" }
POST   /devices/:imei/commands/restore-fuel   → { reply: "HFYD=Success!" }
POST   /devices/:imei/commands/query-address  → { reply: "DWXX=Lat:..." }
POST   /devices/:imei/commands/raw            { command: "SPDADD,ON,10,2#" } → { reply }
POST   /devices/:imei/commands/live           { seconds? = 300, 30-1800 } → { reply }   10 s updates for that long (PL601 `LT`)
POST   /devices/:imei/commands/locate         → { reply }   30 s burst of live tracking: about three fresh positions
POST   /devices/:imei/commands/find           { seconds? = 20, 5-60 } → { reply }       buzzer + lights (PL601 `FD`)

PUT    /devices/:imei/photo     body = JPEG/PNG bytes (max 2 MB) → { photoUpdatedAt }
GET    /devices/:imei/photo     → image/jpeg (256x256), Cache-Control: private; use ?v={photoUpdatedAt}
DELETE /devices/:imei/photo     → 204
```

**Tracker settings (V27, 2026-10-02).** The PL601 is configured with text commands; the app exposes the ones a carer needs and nothing that can take a tracker off the network.

```
GET  /devices/:imei/settings          → { imei, online, reading, settings: [{ key, wanted, applied, status, trackerReply, syncedAt }] }
POST /devices/:imei/settings/read     → 202 { started }   asks the tracker for every setting in the background (409 when not connected); poll the GET
PUT  /devices/:imei/settings/:key     body = the value → the item after at most 11 s (status SYNCED, PENDING or FAILED)
GET  /devices/rest                    → [{ imei, from, to }]   trackers whose night rest is on, for "Resting until 07:00"
```

- **One definition per setting** in the pure `service/TrackerSetting` enum: the query command, a parser for the tracker's *real* answer (`docs/PL601_SETTINGS.md`, captured from production - they differ from the manual), validation, and the write commands. Keys and values: `SOS_NUMBERS {numbers[0-4]}`, `SOS_ALARM {enabled, method}`, `CALL_PERMISSION {who: 0 nobody | 2 SOS numbers | 3 anyone}`, `ANSWER_MODE {auto}`, `CALL_VOLUME` / `RING_VOLUME {level 1-7}`, `REPORTING {mode 2: moving, still | mode 4: steps, riding | mode 1: interval}`, `HEARTBEAT {minutes 1-8}`, `NIGHT_REST {enabled, from, to}`, `QUIET_HOURS {enabled, from, to}`, `LOW_BATTERY_ALARM {enabled, method}`, `FALL_ALARM {enabled, method, immobileSeconds}`, `POWER_OFF_LOCK {enabled}`, `AUTO_POWER_ON {enabled}`. `method`: 0 data only, 1 SMS + data, 2 data + SMS + call, 3 data + call (to the SOS numbers; needs SIM balance).
- **Write, then read back.** `TrackerSettingsService.push` sends the commands, then the query, and stores what the tracker reports as `applied` (`tracker_settings`, JSONB `wanted` / `applied`). SYNCED only when the report satisfies what was wanted; otherwise FAILED with the answers. The "setting OK" reply is never trusted. A tracker that is not connected leaves the change PENDING and the minute sweep delivers it when the tracker connects - for a resting tracker, when it wakes. Commands to one tracker are serialized. A connected battery tracker whose settings were never read is read once in the background.
- **Never offered:** `SERVER`, `APN`, `FACTORY`, `SHUTDOWN`, the data/positioning switches of `MODE` (always written as on), and the listening functions (`MONITOR`, `JC,1`, `LY`, `CXLY`). `HEARTBEAT` stops at 8 minutes because `DeviceStatusJob` calls a tracker offline after 10.
- **Night rest (`FLY`) is ON from the factory: the production tracker reported `FLY:ON,00:00-07:00,2`, i.e. switched off from midnight to 07:00 - no position and no SOS in those hours.** Nobody had set that. The server now knows the window (`TrackerSettingsRepository.restWindows`, from `applied`): an offline tracker inside it shows "Resting until 07:00" in the list and popup (`lib/nightRest.ts`, `useNightRest`), `OFFLINE_TIMEOUT` rules skip it and count from the end of the rest afterwards (`AlarmRuleService`), and an expected-time deadline inside it is not checked (`ExpectedTimeService`). Rest and quiet hours are in the tracker's own clock, `GMT:E,6,0` on the production tracker; the window math uses `organizations.timezone` and assumes the two agree.
- **Factory state worth knowing:** no SOS numbers and `SOSALM` method 0, so pressing SOS reaches the app only - the tracker calls or texts nobody until numbers and a method are set; `PWRLIMIT` off, so five short presses of SOS switch it off.
- Web: **Tracker settings** panel (`components/device/TrackerSettingsPanel.tsx`), opened from a person's row menu or from the command sheet; one card per setting with its own Save and a status chip (On the tracker / Waiting for the tracker / Tracker did not accept).
- Tests: `TrackerSettingTest` (real answers as fixtures), `TrackerSettingsServiceTest`, `NightRestTest`, `AlarmRuleStateTest`, `ExpectedTimeServiceTest`.

**Photo of the person (V23, 2026-10-02).** A carer can upload a picture that replaces the drawn portrait on the marker, in lists and in the edit form. The server always decodes and re-encodes the upload (`DevicePhotoService`: centre-crop, 256x256 JPEG) so the size is bounded, the bytes are really an image and all metadata is dropped - a phone photo of a child carries the GPS position where it was taken. Stored in `device_photos` (bytea; there is no object storage); `devices.photo_updated_at` is exposed as `DeviceView.photoUpdatedAt` and versions the URL. Read and write both call `requireVisible`, and share links never expose it. Web: `personPhotoUrl()` + the optional `photoUrl` argument of `buildPersonSvg` / `buildPersonAvatar` (an `<img>` between the portrait and the ring; if it fails to load the portrait shows). **Mobile (2026-10-02):** an `<Image>` or the WebView map cannot send the bearer token, so `mobile/src/photos.ts` fetches each photo once per version with the app's token and hands it around as a `data:` URI (`useDevicePhotos`); `WebMap` takes `photos` (imei → data URI) via `MLMap.setPhotos` and the people list shows it on each card. Battery: the list card has a battery pill and the statistics tab a Battery metric (nothing on the map marker). Checked by running the WebView page's own code in headless Chrome and by typecheck; **not yet run on a phone** - it needs a new app build.

### 8.4 Locations

```
GET /devices/:imei/locations/last           → Location
GET /devices/:imei/locations                ?from=ISO&to=ISO&limit=1000 → Location[]
GET /devices/locations/last                 → Location[]  (all devices, last-known)
GET /locations/in-bbox                      ?minLat&minLng&maxLat&maxLng&since=ISO → Location[]
```

### 8.5 Geofences

```
GET    /geofences                       ?kind=TRUSTED_PLACE|BOUNDARY → Geofence[]
POST   /geofences                       { name, type: "CIRCLE", center: {lat, lng}, radius_m, notify_on } → Geofence
POST   /geofences                       { name, type: "POLYGON", points: [{lat, lng}], notify_on } → Geofence
PATCH  /geofences/:id                   { name, notifyOn, color, kind, placeType, address, center, radiusM, polygon, exitBufferM, minDwellS } → Geofence
                                        (all optional; implemented 2026-09-21. Sending geometry or exitBufferM deletes that zone's geofence_states rows so the next sample re-seeds silently.)
DELETE /geofences/:id                   → 204
POST   /geofences/:id/devices/:imei     → 204  (assign)
DELETE /geofences/:id/devices/:imei     → 204  (unassign)
```

**Trusted places (V19, 2026-09-21).** `POST /geofences` also accepts `kind` (`TRUSTED_PLACE` | `BOUNDARY`, default `BOUNDARY`), `placeType` (`HOME SCHOOL COACHING MOSQUE HOSPITAL RELATIVE OTHER`) and `address`; `notifyOn` gained `NONE`. A trusted place must be a `CIRCLE` of 80-5000 m. Trusted places raise **`PLACE_ARRIVED` / `PLACE_LEFT`** (severity INFO, but pushed - an exception to "INFO is never pushed" in `AlarmService.raise`). Boundaries raise **`GEOFENCE_EXIT` as WARNING and, since 2026-10-02, `GEOFENCE_ENTER` as INFO** (coming back is good news): it is still pushed, on the calm `arrivals` channel. **Sound:** these four types and `LOW_BATTERY` are in `NotificationDefaults.SOUND`, and `lib/alarmSound.ts` plays a distinct synthesized tone per severity (INFO soft rising chime, WARNING two falling notes twice, CRITICAL harsh triple beep). Browsers only allow sound after the first click or key press on the page. Phone push notifications use the phone's default notification sound. Alarm metadata carries `geofenceId`, `geofenceName`, `geofenceKind`, `placeType`.

**Drift guards (`service/GeofenceTransition`, pure + unit-tested).** A crossing is first stored as a candidate in `geofence_states.pending_inside/pending_since` and commits only when a later sample agrees at least `min_dwell_s` (default 60) after it was first seen; leaving also requires being more than `exit_buffer_m` (default 30) beyond the edge (`ST_DWithin`). The alarm is stamped with the crossing time, not the confirmation time. Cost: alerts arrive `min_dwell_s` + one reporting interval late.

**Notification wording (`service/NotificationComposer`, pure + unit-tested).** Push title/body are composed per language - Bengali or English - from `push_tokens.locale` (V19; the language that phone's app is set to, sent by the mobile app on `POST /users/me/push-tokens { token, platform, locale }` and re-sent when the language changes), falling back to `organizations.locale`. There is **no `users.locale` column**, contrary to §12.3. Bengali templates are deliberately verb-free ("রাফি এখন School-এ") because verb endings change with respect and the backend does not know whether the wearer is a child or a grandparent. Place events use Android channel `arrivals` (normal importance); everything else uses `alarms`. Critical-alarm SMS is described in §7.7.

**Expected times (V25, 2026-10-02).** A trusted place can carry up to 10 schedules: "be here by 08:15" (`ARRIVE_BY`) or "have left by 21:00" (`LEAVE_BY`), each with ISO weekdays (1 = Monday ... 7 = Sunday; the web dialog defaults to Sunday-Thursday). They apply to everyone the place is assigned to and belong to the place's owner.

```
GET    /geofences/:id/schedules               → [{ id, kind, time: "HH:mm", weekdays: [7,1,2,3,4], graceMinutes, active }]
POST   /geofences/:id/schedules               { kind, time, weekdays, graceMinutes? = 10 } → 201 schedule   (trusted places only, owner only)
DELETE /geofences/:id/schedules/:scheduleId   → 204
```

`ExpectedTimeService.sweep()` runs every minute; the timing rules are in the pure `ExpectedTimeCheck.decide`. **Grace and both-way messages (V29, 2026-10-07, owner's request):** each schedule has `graceMinutes` (0-120; the API default and the dialogs' default is 10, schedules from before V29 have 0), and the place's owner is told **either way**. Web dialog and mobile `place-times` take an arrival time, a leaving time and a grace in one form and store them as two schedules. Timeline for T = the time, G = grace, in `organizations.timezone`:
- from T, already where expected (`geofence_states.is_inside`) → INFO **`ARRIVED_ON_TIME`** / **`LEFT_ON_TIME`** at once, stamped with the crossing time (`last_change_at`) when that was today;
- from T, not yet → the tracker is **probed** once (asked to report for 2 minutes, `liveTracking`) and watched every minute; getting there before T + G is still on time;
- at T + G (never earlier than T + 4 min, `MIN_PROBE`, so the probe can answer), still not → WARNING **`NOT_ARRIVED`** / **`NOT_LEFT`**, stamped T + G;
- after that alert, for 3 h → INFO **`ARRIVED_LATE`** / **`LEFT_LATE`** when they do get there.
A leaving time is only judged for someone who was at the place that day (otherwise nothing is sent). All six carry `geofenceOwnerId` (owner only, like the other place alarms), `geofenceName`, `scheduleId`, `expectedTime`, `graceMinutes`, `actualAt`; the four INFO ones are pushed on the calm `arrivals` channel (`AlarmService.isPlaceEvent`). Each step at most once per schedule, person and day (`daily_checks` statuses `PROBED`, `OK_SENT`, `ALERTED`, `LATE`, `SKIPPED`; `OK` from before V29 counts as done); a check first looked at more than 40 minutes after T + G (server was down) is skipped. "Never seen at the place" counts as not arrived.

**Usual routes (V30, 2026-10-21, owner's request).** A trusted place can have a drawn way **to** it and a way **back from** it, each optional, in `place_routes` (one per place and direction; `waypoints` = what the parent tapped, `path` = the road line, both JSONB `[{lat,lng}]`; `width_m` 50-500, default 100; `mode` WALK | VEHICLE).

```
GET    /geofences/:id/routes                → [{ id, direction: TO|FROM, mode, waypoints, path, widthM, lengthM, active }]
PUT    /geofences/:id/routes/:direction     { mode, waypoints, path, widthM } → route   (trusted places only, owner only; replaces)
DELETE /geofences/:id/routes/:direction     → 204
POST   /geofences/routes/snap               { points: [{lat,lng}] (2-25), mode } → { path, lengthM, roads }
POST   /geofences/routes/corridor           { path: [{lat,lng}] (2-5000), widthM: 50-500 } → { polygon }   the area along a road, nothing stored
```

Snapping uses OSRM's route service (`RoadMatcher.route`, `eyeon.roads.route-url`, default the public routing.openstreetmap.de, foot for WALK, car for VEHICLE, rate-limited with the matcher); without an answer the line stays straight between the points and `roads` is false. **When it is watched** (pure `RouteWatch.watchUntil`; a route needs an expected time of the matching kind on that day - `ARRIVE_BY` for TO, `LEAVE_BY` for FROM): TO from 60 min before the arrival time until 60 min after time + grace, while the person is not at the place; FROM for 90 min after they left the place, if they left between 2 h before and 3 h after time + grace. `PlaceRouteService.sweep` (every minute) keeps the trips in memory and `LocationService` calls `onFix` for every valid fix (Wi-Fi/cell positions coarser than 50 m are ignored). **The rule** (`RouteWatch.onFix`): nothing is judged until the person has been on the line once (someone elsewhere at that hour is not "off route"); then more than the width away for 2 minutes raises **`ROUTE_DEVIATION`** (WARNING) once, returning within the width raises **`BACK_ON_ROUTE`** (INFO, pushed on the calm channel), at most 3 alerts per trip, and coming within 150 m (or the width) of the far end finishes the trip. Both carry `geofenceOwnerId` (owner only, like other place alarms), `geofenceName`, `routeId`, `direction`, `widthM`, `distanceM`. A restart forgets running trips and restarts them without alerting. Web: **Usual route** button per place (`components/geofence/RoutesDialog.tsx`): the place is fixed as the end of TO / start of FROM, the parent taps the other end and turns, the other direction shows dashed, and once one direction is saved the other tab offers "Same road as the way there / back (reversed)", which copies its waypoints and road line reversed without calling the road service. Mobile: `app/place-route.tsx` (branch icon in Places), same behaviour; `WebMap` gained `ghostRoute` and `pins`. Tests: `RouteWatchTest`, `PlaceRouteServiceTest`. Not yet tried with a real trip.

**Named routes (V38, 2026-11-28, owner: "set any route - to school, back, to coaching - and choose the alert type").** The usual route above, extended; the paragraph above describes a route from before V38, which still works that way.
- **Several routes per place and direction** (max 10 per place; the unique (geofence_id, direction) is gone), each with a `name` ("Home to School"), an optional `other_geofence_id` (the trusted place a TO route starts at / a FROM route ends at; must be the owner's own), **its own days and hours** (`weekdays` ISO 1-7, `time_from`, `time_to`, organization timezone; all three or none) and a **`severity`** (INFO / WARNING / CRITICAL, default WARNING).
- **When it is watched** (`RouteWatch.watchWindow`): TO on those days inside the hours while the person is not at the place; FROM for 90 minutes after they left the place, when they left inside the hours. No expected time is needed any more. A route with `weekdays` NULL (from before V38) keeps following the place's `ARRIVE_BY` / `LEAVE_BY` time; saving it in the new dialogs gives it hours (prefilled around that time).
- **`ROUTE_NOT_TAKEN`** (new alarm type): when it is known when the trip began - the person left the route's place (FROM) or its start place (TO with `other_geofence_id`, left at most 30 min before the hours) - and 3 minutes later they have never been within the width of the line and are more than 300 m (or the width) from its first point, the second such fix raises it once; coming onto the line afterwards raises `BACK_ON_ROUTE`. Without a known start nothing is judged, as before.
- **Severity** applies to `ROUTE_DEVIATION` and `ROUTE_NOT_TAKEN`; `BACK_ON_ROUTE` stays INFO. INFO route alerts are still pushed (calm `arrivals` channel), and **a CRITICAL route alert does not send the critical-alarm SMS** (`AlarmService.isRouteAlert`) - the level is how loud, not a call for a text (my decision; the owner was asked and did not answer, so confirm). On the web CRITICAL repeats its tone until acknowledged; on a phone it uses the same `alarms` channel as WARNING.
- A Wi-Fi / tower position is now ignored only when coarser than max(50 m, the route's width) (was a flat 50 m, which dropped most of a watch's positions).
- **Use a past trip:** `POST /geofences/:id/routes/from-history { imei, date: "YYYY-MM-DD", direction }` → `[{ from, to, lengthM, waypoints, path }]`: the trips between two stays (`StayDetector`) that ended (TO) or began (FROM) at the place that day (`RouteFromHistory`, pure: line simplified to 12 m, at least 200 m long, up to 25 waypoints so it can be edited). The line is what the person travelled, not re-snapped.
- **API:** `GET /geofences/:id/routes` (now with `name, otherGeofenceId, weekdays, timeFrom, timeTo, severity`), `POST /geofences/:id/routes` → 201, `PUT` / `DELETE /geofences/:id/routes/:routeId`. **`PUT` / `DELETE .../routes/TO|FROM` still work for apps up to 1.0.3**: they replace the line of (or delete) the first route in that direction and keep its name, days and level. Alarm metadata gained `routeName`, `otherPlaceName`; the push text names the route by its name.
- **Web** `RoutesDialog` and **app** `app/place-route.tsx`: direction tabs, a chip per route plus "Add a route", name, start / destination place, day chips, two clock pickers, level, "Use a past trip" (person + day → trips → Use), then the map tools as before. The alarm map (web `AlarmMapModal`, app `AlarmMapSheet`) draws the route for a route alert.
- Tests: `RouteWatchTest`, `PlaceRouteServiceTest`, `RouteFromHistoryTest`, `NotificationComposerTest`. **Not done:** V38 and the new SQL have not been run against PostgreSQL (no database on the dev machine), nothing was opened in a browser or on a phone, and no real trip has been watched - the same holds for the original route feature. The second batch is described below.

**Route screens in three steps (2026-12-26, branch `feature/route-wizard`, owner: "hard to draw").** No server change. Web `RoutesDialog` and app `app/place-route.tsx` were one long form in which the parent tapped the far end and every turn. Now: **1 Where** - pick the other trusted place and the road between the two is drawn at once (`pickOther` puts that place's centre as the far end and the existing `/routes/snap` call does the rest), or use a trip the person already made, which is looked up by itself for the last 7 days, newest first (up to 7 `from-history` calls when a new route is opened); **2 Road** - a tap adds a point the road should pass through (on a way back it is inserted before the chosen end), Undo, Start again, walk / vehicle; **3 When** - name, days, hours, and for a new route a tick "Also watch the way back (same road)", which saves a second route the other way with the same line reversed, the same days and that direction's usual hours (from the place's expected time, else 12:00-15:00 / 07:00-09:00). Alert level, stopped-on-the-way, extra roads and width are under "More options" with the defaults they had. The map takes no taps on step 3. Tapping the whole road by hand still works when the other end is "Not a saved place". A saved route opens on step 2. **The web dialog passed the frontend build's typecheck and lint and is live since 2026-12-26 01:15 Dhaka; it has not been opened in a signed-in browser. The app screen was only syntax-checked and partly typechecked without the packages (the dev machine's disk is full) and needs a new build.** The automatic road comes from OpenStreetMap routing, which misses some lanes: the past trip is the better source when there is one. Still true: no real trip has ever been watched by the route feature.

**Routes, second batch (V39, 2026-11-28).** Three additions to the named routes above.
- **Stopped on the way (`ROUTE_STOPPED`, `place_routes.stop_minutes`, 5-60, NULL = off; the dialogs offer Off / 5 / 10 / 15 / 20 / 30 and start a new route at 10).** Once the person has been more than 300 m (or the width) from where the line starts, and is on the line or known to have left the start place, staying within 80 m of one spot for that long raises it once per stop, at the route's severity. Silence alone is not a stop (a tracker in a tunnel says nothing either): a second position at the same spot, at least 3 minutes after the first (half the stop time for a 5-minute stop), must confirm it. A still tracker reports rarely, so the minute sweep raises it as well as a position (`RouteWatch.notePosition` / `stopped`, `PlaceRouteService.checkStopped`). Reaching the end finishes the trip, so waiting at the destination is not a stop; waiting at the start is not either. It shares the 3-alerts-per-trip cap. Metadata `stopMinutes`.
- **Alternative roads (`place_routes.alt_paths`, JSONB `[{waypoints, path}]`, at most 3).** Being within the width of the main line or of any alternative is being on the route; the route's start and end are the nearest of any line's (`Watchable.lines`, `RouteWatch.distanceToLines`). The dialogs have a "Roads" row: Main road, Other road 1-3, "Another road"; the road being edited is drawn solid and the others dotted; an extra road left empty is not saved. API: `stopMinutes` and `alternatives` on `RouteView` / `RouteSave`; the old per-direction call keeps both.
- **Live positions after an alert.** `ROUTE_DEVIATION`, `ROUTE_NOT_TAKEN` and `ROUTE_STOPPED` ask a connected GT06 tracker for 10-second reports for 10 minutes (`DeviceCommandService.liveTracking`, the PL601's `LT`), so the map the parent opens is fresh. A watch cannot be asked for more than its own server already asks (about once a minute); a tracker that is not connected is not asked.
- Tests: `PlaceRouteServiceTest` (stop told once by the sweep, not at home, not without the rule; alternative road; live request once), `NotificationComposerTest`. **Not run** against PostgreSQL, in a browser or on a phone, and no real trip yet.

**Battery reminders (V25, 2026-10-02).** `BatteryReminderService` sweeps every 5 minutes over trackers that report a battery percentage and were heard from in the last 6 hours, and raises **`CHARGE_REMINDER`** at most once per slot per day (`daily_checks` keys `battery:evening` / `battery:morning`): in the evening (`eyeon.battery.evening-time` 21:00, at or below `evening-threshold` 40 %) as INFO "Charge Rafi's tracker tonight" on the calm `arrivals` channel, and in the morning (07:00, at or below 30 %) as WARNING "Rafi's tracker may not last the day". Both are pushed (`AlarmService.isPlaceEvent` lets this INFO through). A tracker that answers `BMT#` with "charger in" is skipped. These go to everyone who can see the tracker, not only to a place owner. The tracker's own `LOW_BATTERY` alarm is unchanged. Night rest is a tracker setting, see "Tracker settings" in §8.3.

### 8.6 Activity (replaces Trips)

```
GET /devices/:imei/activity          ?from=ISO&to=ISO → { distanceM, movingS, stillS, maxSpeed, points, firstTs, lastTs }   (default: last 24 h)
GET /devices/:imei/activity/daily    ?from=ISO&to=ISO → [{ date: "YYYY-MM-DD" (Asia/Dhaka), distanceM, movingS, points }]   (max 93 days)
```

**Stays (2026-10-02).** "Where did they stay, and for how long":

```
GET /devices/:imei/stays    ?from=ISO&to=ISO&names=true&lang=bn|en
    → { stays: [{ from, to, seconds, latitude, longitude, name, placeId, placeType, openStart, ongoing }], namesPending }   (default last 24 h, max 31 days)
```

Computed on request from `locations` (nothing stored) by the pure `service/StayDetector`, whose rules come from how the PL601 really reports: a stay is a run of valid points within 150 m of where the run began (the centre is fixed after 5 points, so a slow walk is not a stay) lasting at least 5 minutes; **silence does not end a stay** (a tracker lying still goes quiet - 6 h and 9 h gaps overnight are normal) unless it lasts over 24 h; one or two stray points are ignored; neighbouring stays within 150 m and 15 minutes are merged, as are two within 300 m that follow each other inside 5 minutes (a flat's Wi-Fi position and the GPS fix at its gate). `StayService` borrows the last position before the period and the first after it, so a day's report starts at midnight rather than at the first packet of the morning (`openStart`), and marks the last stay `ongoing` (ending "now") only while the tracker is ONLINE. Time inside a silence is assumed spent there; that is an inference, not a measurement.

A stay is named after the caller's **own** trusted place when it lies inside one (radius + 30 m; places are per user, so two parents can see different names), otherwise after the street / area from `PlaceNameService`: OpenStreetMap Nominatim, cached for good in `place_names` (V26, one row per ~110 m cell and language, shared by all organizations - it holds only map names), looked up by one background worker at most once per 1.2 s and never inside a request. Until a name arrives `name` is null and `namesPending` is true; the web page re-asks every 4 s (max 6 times). `eyeon.geocoding.reverse-url` blank turns lookups off. `names=false` skips naming.

Web: **Statistics → Stays** (`/dashboard/stays`, visible to parents as well as admins): pick a person (or "All people" up to 12) and Today / Yesterday / Last 7 days / a date; "By time" lists each stay as place · 2:40 PM – 2:45 PM · 5 min, "By place" groups them with the number of visits and the total. Since 2026-12-24 (owner) "By time" shows the latest stay first within each day, on web and app (days were already newest first); web deployed that day (previous image `eyeon-frontend:prev-20261224`), the app needs a new build; not looked at in a signed-in browser. The map popup shows "Here for 2 h 15 min · since 14:40" from the same endpoint (`names=false`, last 72 h, cached one minute per person). Not on mobile yet.

The `/trips` endpoints below still exist in the backend but nothing in EyeOn calls them and no trips are created while `eyeon.trips.enabled=false`.


```
GET /trips                          ?from=ISO&to=ISO&device=imei → Trip[]
GET /trips/:id                      → Trip
GET /trips/:id/points               → Location[]  (for replay)
```

### 8.7 Alarms

```
GET   /alarms                       ?type=&severity=&unack=true&from=&to= → Alarm[]
PATCH /alarms/:id/acknowledge       → Alarm
```

### 8.8 Reports

```
GET /reports/daily        ?date=YYYY-MM-DD&format=pdf|xlsx     → file
GET /reports/monthly      ?month=YYYY-MM&format=pdf|xlsx       → file
GET /reports/trip-summary ?device=imei&from=ISO&to=ISO         → file
```

### 8.9 Billing

```
GET  /billing/subscriptions               → Subscription[]
POST /billing/checkout/bkash              { subscription_id } → { redirect_url }
POST /billing/webhooks/bkash              (called by bKash on payment completion)
GET  /billing/invoices                    → Invoice[]
```

**Days left (fixed 2026-12-26, branch `fix/subscription-days-left`).** `SubscriptionView.daysUntilDue` was the days part of a `Period`, so a trial due 31 Jan 2027 read "6 days left" and "expiring soon" on 26 Dec (1 month 6 days from the server's UTC date). It is now whole calendar days from today in Asia/Dhaka (`ChronoUnit.DAYS.between`); `isExpiringSoon` (0-7 days) follows from it. Test: `SubscriptionViewDaysTest` (not run: the dev machine has no JDK 21). **One "today" for subscriptions (branch `fix/subscription-dates-dhaka`, same day):** `SubscriptionService` (blocked / grace / suspended, extending an overdue subscription) and `SubscriptionRepository` (trial and admin-created start and due dates, due-soon, expired, statistics) took today from the JVM's zone, UTC in the container, so between midnight and 6 AM Dhaka they were a day behind. All subscription code now uses `util/BillingDay.today()` (Asia/Dhaka); do not call `LocalDate.now()` there. Effect: a subscription is blocked from midnight Dhaka after its due date, not 6 AM. Test: `SubscriptionServiceDatesTest` (not run by Maven; the four files were compiled with Java 21 against the live jar's classes in a scratch folder on the server and the same assertions passed there). **Deployed 2026-12-26 18:16 Dhaka** the same way as the day count: the four files compiled on the server and their 14 class files put into the live jar (13 replaced, `BillingDay` added; all other entries unchanged by CRC), backend only, no migration. Previous image `eyeon-backend:prev-20261226c`, previous jar `/root/eyeon-jar-prev-20261226c.jar`, previous sources `/root/eyeon-src-prev-20261226c.tgz`. Started clean, a watch reconnected 30 s later; no subscription screen or admin list has been looked at since, and the midnight-to-6 AM behaviour has not been observed live. **Deployed 2026-12-26 18:00 Dhaka, backend only, no migration (schema stays at 40), and not by the usual Maven build** (no JDK 21 and a full disk on the dev machine): `SubscriptionDtos.java` was compiled on the server in a throw-away `eclipse-temurin:21-jdk-jammy` container against the live jar's own classes and libraries, and its 7 class files were replaced in the jar (every other entry unchanged by CRC, libraries still stored). A check against the patched classes gave 36 days / not expiring soon for the reported case. Previous image `eyeon-backend:prev-20261226b`, previous jar `/root/eyeon-jar-prev-20261226b.jar`. The backend started clean and a watch reconnected 10 s later; the figure has not been looked at in the app or on the web after the deploy. The next full build from a branch containing this commit replaces the patched jar.

**Charge per user and where to pay (V41, 2026-12-26, branch `feature/subscription-charge-payment-instructions`, owner).** `users.subscription_charge_bdt` (default 500, 0-100000) is the monthly charge per tracker for that user. **Only a SUPER_ADMIN sets it**: a "Monthly charge (BDT)" field in the Add / Edit user forms (web `UsersTab`, app `settings/user-edit`), shown to super admins only and prefilled with 500; `POST` / `PATCH /orgs/me/users` take `subscriptionChargeBdt` and answer 403 when anyone else sends it (`OrgController.requireMaySetCharge`), 400 `INVALID_CHARGE` out of range; `UserView.subscriptionChargeBdt` shows it. It lives outside the `User` record (`UserRepository.chargeOf / chargesByOrg / updateCharge`). `GET /billing/payment-info` → `{ monthlyChargeBdt, payNumber, methods }` for the caller; the number is `eyeon.billing.pay-number` (`EYEON_PAY_NUMBER`, default **01710080662**, bKash and Nagad), so it changes with an `.env` edit and a backend restart, no app build. The Subscription screens (web `PaymentMethods`, app `PaymentMethods`, also on the app's Home) now say: send ৳{charge} for each tracker every month to that number before the expiry date (the earliest due date; red "ended on" wording once it has passed), the total when there are several trackers, then "I paid with bKash / Nagad", which opens WhatsApp to EyeOn with the amount, the IMEIs and an empty `TrxID:` line. Still no gateway: a person checks the payment and a super admin extends the subscription. `subscriptions.monthly_price_bdt` is unchanged and unrelated (0 on trials), so the app Home's "Monthly total" still comes from it. The total is charge x the subscriptions the caller sees, which for a school admin is every child. Whether the number is a personal (Send Money) or merchant (Payment) account is not stated in the app. Tests added to `OrgControllerRoleTest`. **Deployed 2026-12-26 21:50 Dhaka (backend and website; V41 applied in 24 ms, schema now at 41, all 8 users at 500).** The dev machine has no JDK, so the jar was built **on the server**: `backend/pom.xml` and `src` copied to a scratch folder and `mvn -B package` run in a throw-away `maven:3.9-eclipse-temurin-21` container (2 GB, 2 CPUs, niced; Maven cache kept in `/root/eyeon-m2`), about 3 minutes, all 434 tests passing; this full jar replaces the hand-patched one of earlier that day. The website image was built there as usual (typecheck and lint passed). The changed files were uploaded with `git archive`, which on this Windows machine writes CRLF line endings, so those server files differ from `main` by line endings only. Before it: database dump `/root/eyeon-db-pre-V41-20261226.dump`, images `eyeon-backend:prev-20261226d` and `eyeon-frontend:prev-20261226d`, jar `/root/eyeon-jar-prev-20261226d.jar`, sources `/root/eyeon-src-prev-20261226d.tgz`. Checked without signing in: backend healthy with no ERROR lines, `/`, `/login` and `/app` answer 200, `/billing/payment-info` answers 401. **Not done:** nobody has signed in to look at the charge field or the payment instruction, no user has been created with a charge on the live site, and the app screens are only in the source (the app needs a new build).

### 8.10 Standard Response Format

`IllegalArgumentException` → 400 `VALIDATION`, unreadable body → 400 `MALFORMED_REQUEST`, wrong HTTP method → 405 (added 2026-09-21; before that all three surfaced as a 500 "An unexpected error occurred"). The prod JSON log line carries the root-cause stack trace in an `ex` field (`ProdLogPatternTest`).

**Success:**
```json
{ "data": { ... } }   // or { "data": [ ... ], "page": { "total": 123, "limit": 50, "offset": 0 } }
```

**Error:**
```json
{ "error": { "code": "DEVICE_NOT_FOUND", "message": "...", "details": { ... } } }
```

HTTP status codes: 200 OK, 201 Created, 204 No Content, 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 409 Conflict, 422 Unprocessable, 500 Internal.

### 8.11 Sponsor ads (V32, 2026-11-03)

The Home screen of the app has a slider of sponsor banners, set by a **SUPER_ADMIN** on the web (Super Admin → Sponsor ads). Ads are **platform-wide**: every organization sees the same ones.

```
GET    /admin/sponsor-ads              → [{ id, title, linkUrl, sortOrder, active, imageUpdatedAt, imageUrl, createdAt, updatedAt }]   SUPER_ADMIN
POST   /admin/sponsor-ads              { title?, linkUrl?, sortOrder?, active? } → 201 ad                                              SUPER_ADMIN
PATCH  /admin/sponsor-ads/:id          { title?, linkUrl?, sortOrder?, active? } → ad   (missing = keep, blank title/link = clear)   SUPER_ADMIN
PUT    /admin/sponsor-ads/:id/image    body = JPEG/PNG bytes (max 3 MB) → { imageUpdatedAt }                                          SUPER_ADMIN
DELETE /admin/sponsor-ads/:id          → 204                                                                                          SUPER_ADMIN
GET    /public/sponsor-ads             → [{ id, title, linkUrl, imageUrl }]   no login; active ads with an image, by sortOrder
GET    /public/sponsor-ads/:id/image   → image/jpeg 1200x600, cached 30 days (the URL carries ?v=); switched-off ads are 404
```

- `sponsor_ads` table (bytea image like `device_photos`; there is no object storage). Every upload is decoded and re-encoded, centre-cropped to 1200x600 (`DevicePhotoService.coverJpeg`, shared with person photos), so metadata never survives and the slider has one shape. The web crops to the same shape before upload, so its preview is what the app shows.
- **Links:** only absolute `http`/`https` URLs with a host are stored (`SponsorAdService.cleanLink`); `javascript:`, `intent:`, `file:`, `tel:`, `data:` and bare domains are refused with 400, and the app checks again before `Linking.openURL`. An ad without a link is shown but tapping does nothing.
- Ads are public on purpose: an RN `<Image>` cannot send the bearer token, and an ad is not private. `imageUrl` is relative to the API base (`/public/sponsor-ads/{id}/image?v=...`).
- App: `components/home/SponsorSlider.tsx` - swipe or 5 s auto-advance (paused while touched or in the background), dots, a small open-link badge, "Sponsored" tag; reloaded with Home (focus, return to the app, pull to refresh). With no ad shown, the "Sponsor ads will be here" placeholder keeps the space. Managing ads is web only.
- Audited as `SPONSOR_AD_CREATE / UPDATE / IMAGE / DELETE`. Tests: `SponsorAdServiceTest` (links, SUPER_ADMIN only, 1200x600 output, switched-off ads never served). The migration has not been run against PostgreSQL before the first deploy.

---

## 9. WebSocket Specification

**Endpoint:** `wss://api.eyeongps.com/ws` (STOMP over SockJS fallback)
**Auth:** JWT in `Authorization` header during STOMP CONNECT frame.

### 9.0 Per-user delivery (since 2026-09-21) - read this first

**Live data is delivered per user, never per organization.** Clients subscribe to:

```
/user/queue/locations/batch   LocationView[] every ~10 s - only the children this user may see
/user/queue/alarms            AlarmView - child visible to this user; a geofence/place alarm only to its owner
/user/queue/locations         (single-location producer is currently unused)
```

`ws/LiveAudience` resolves, per organization, which user may see which child (admins and `see_all_devices` = everyone, others = their `user_devices` rows). It is cached for 30 s and invalidated by every user / assignment change in `OrgController`; `BatchLocationFanout` and `AlarmFanout` send each user a filtered copy with `convertAndSendToUser`. `StompAuthChannelInterceptor` **refuses** any `/topic/org/...` subscription. The topics below are historical: they sent every child's live position to every parent in a school (§9.3's org check did not stop that), and the mobile app listened on `/topic/org/{orgId}/locations`, which nothing published, so it never updated live. Covered by `LiveFanoutPrivacyTest` and, end to end, `scripts/smoke_privacy.py`.

### 9.1 Server → Client Topics (historical - closed)

```
/topic/org/{orgId}/locations     LocationEvent on every device location
/topic/org/{orgId}/alarms        AlarmEvent on every new alarm
/topic/org/{orgId}/devices/status DeviceStatusEvent on online/offline transitions
```

### 9.2 LocationEvent JSON

```json
{
  "imei": "864290061234567",
  "ts": "2026-05-07T10:23:45Z",
  "lat": 23.8103,
  "lng": 90.4125,
  "speed": 32,
  "course": 145,
  "valid": true,
  "accOn": true,
  "voltageMv": 12340
}
```

### 9.3 Subscription Authorization

Server-side `ChannelInterceptor` on STOMP SUBSCRIBE: parse the topic, extract `orgId`, compare against the authenticated user's `orgId`. Reject with `MessageDeliveryException` if mismatch.

---

## 10. Frontend — Page-by-Page Spec

### 10.1 Design Direction

**Aesthetic (changed 2026-09-21): warm, calm, family safety.** Light theme. Deep teal + warm yellow taken from the product poster; rounded corners; rounded, friendly type; large controls. Carers of elderly relatives are a core audience, so **every text/background pair must be >= 4.5:1 (WCAG AA)** and nothing renders below 12px. The earlier "mission-control dark theme" and the ADL Moto Viewer blue (`#0421bc`) are retired; the ADL *layout* of the monitor screen (§10.3) is kept.

**Color tokens** (source of truth: `frontend/tailwind.config.ts`; mobile mirror: `mobile/src/theme.ts`):
```js
colors: {
  brand:   { 50: '#E8F5F2', 500: '#0F6B5C' /* primary teal, 6.4:1 on white */, 600: '#0C5A4D', 900: '#052822' },
  sun:     { 100: '#FFEEC2', 400: '#FFC857' /* accent; pair with ink-900, never white */, 600: '#D9971F' },
  surface: { 0: '#ffffff', 100: '#EEF4F2' /* page bg */, 300: '#D2DEDA' /* border */ },
  ink:     { 400: '#637370' /* lightest text allowed */, 500: '#52625F', 700: '#2B3B38', 900: '#0B2E28' },
  alarm:   { red: '#D92D20', amber: '#B45309', green: '#15803D' },   // dark enough to use as text
  status:  { moving: '#16A34A', stopped: '#2563EB', idle: '#D97706', offline: '#6B7A77' },
}
```

**Typography** (self-hosted via `@fontsource`, loaded in `app/layout.tsx`):
- Body: `Nunito` 16px (17px for `lang="bn"`)
- Headings / `font-display`: `Baloo Da 2` - covers Latin and Bengali, matches the poster
- Bengali body: `Hind Siliguri`, **except the Bengali digits (U+09E6-09EF), which come from Baloo Da 2** through the `EyeOn Bengali Digits` face in `globals.css` (2026-10-02). Hind Siliguri draws the digit one as a small low hook, so "১১ মিনিট" read like "৷৷ মিনিট" at text sizes. The face is in front of Hind Siliguri in every stack via `--font-hind-siliguri` and the Tailwind `sans` / `bengali` families; do not list Hind Siliguri in a new stack without it.
- Monospace data (IMEI, coords): `JetBrains Mono`
- Mobile still uses the system font (no `expo-font` yet); sizes and colours match.

**Controls:** buttons and inputs are 40px tall with a 10px radius (44px under `@media (pointer: coarse)`; 52px `PrimaryButton` on mobile), chips and status pills are fully rounded, panels 12px, modals 16px. Keyboard focus is a 3px teal ring and must never be removed. Brand mark: `components/brand/EyeOnLogo.tsx` (eye with a location-pin pupil).

### 10.2 `/login`

- Centered card on dark background with subtle map tile texture overlay
- Brand logo top
- Email + password fields, "remember me" toggle
- "Forgot password?" link
- Bengali / English toggle in top-right corner

### 10.3 `/dashboard` (default landing)

Reworked 2026-09-15 to match (and tidy up) the ADL Moto Viewer live-monitoring screen, our main competitor reference (`docs/COMPETITIVE_ANALYSIS.md`). Light theme, Leaflet with Google/OSM base layer.

- Full-bleed map; the 52px icon rail is the only fixed chrome on Monitor (the secondary nav panel only appears for sections with sub-pages)
- **Floating vehicle panel** (340px card over the map, collapsible via edge handle): search → `All / Online / Offline / Inactive` tabs with counts → sort (`Speed / Name / Last update / Status`) + "Show all on map" → **group accordion** (Ungrouped first, then the user's own groups — groups and alarm rules are per user since V18 (`device_groups.owner_user_id`, `device_group_members`, `alarm_rules.owner_user_id`); collapse state in localStorage). Row = visibility checkbox, small vehicle icon, name, status text (`58 km/h` moving · `Idle 4 h 55 min` · stop duration for parked · `Offline 1 d 14 h` · `Expired` · `No Data`), online dot, `⋮` menu. **Unticking a row hides that vehicle from the map** (ADL behaviour).
- **Popup card** opens on row click / marker click / top-bar search (`FleetMap.createPopupContent`): name + edit pencil, IMEI, `speed (heading, state)` line, 2-column grid (GPS time, positioning, power, battery, mileage, satellites; Driver and Ignition were removed 2026-10-02), a "Here for 2 h 15 min" line while the person is staying put (§8.6 Stays), coordinates, reverse-geocoded address, and an action bar: Playback · Live · Navigate (Google Maps directions) · Geofence · Street view · Command · Share · Details. Buttons dispatch a `vehicleAction` window event handled by `dashboard/page.tsx`; auto-pan runs only on open, not on the periodic content refresh.
- Plate labels are hidden below zoom 13 except for the selected vehicle (`LABEL_MIN_ZOOM`); markers cluster below zoom 16.
- Top bar: global vehicle search (name / plate / IMEI / SIM → focuses the vehicle, or deep-links `/dashboard?focus={imei}` from other pages), brand + Live pill, notifications, language, user menu. No fake refresh counter — the real countdown sits bottom-right beside the freshness indicator.
- KPI strip floats top-centre of the map area (z ≥ 1000, above Leaflet panes).
- Real-time updates via WebSocket batches. **Markers glide (2026-10-03):** a position change is animated frame by frame in the map's rAF loop (`moveMarker` / `glidePosition` / `drawAt` in `FleetMap.tsx`), over about the time the tracker took between its two reports (0.8-12 s), for steps up to 3 km while the marker is on screen; larger steps and clustered markers jump. Glides are landed before a zoom. **No re-created markers (2026-10-05):** markercluster removes and re-adds a marker on every `setLatLng`, which destroyed its element (the photo reloaded: a blink, first drawn at the old stored position: a jump). At zoom 16+ (clustering off) the end of a glide moves the marker in place (`placeSilently`, sets `_latlng` + `update()`); the cluster index is brought up to date by `syncSilent` before a zoom, a jump-move or removal. The heading arrow (`.pp-ptr`) is turned and shown/hidden on the existing element (`setPointer`); course and moving are no longer part of the icon key, so the icon is only rebuilt when colour, selection, photo or warnings change. **Follow (2026-10-03):** with the Follow toggle on (default), the map follows the selected person, or - when nobody is selected - the one person who is moving: it zooms to `FOLLOW_ZOOM` (19) once when the followed person changes and afterwards pans only when they leave the middle 60 % of the view. Map `maxZoom` is `MAX_ZOOM` = 20 (`lib/leaflet.ts`; OSM/Esri tiles are native to 19 and upscaled for the last step, Google draws to 21), raised from 18 at the owner's request. The earlier CSS `transition: transform` never worked with clustering: `leaflet.markercluster` removes and re-adds a marker on every `setLatLng`, so the element was recreated and jumped.
- **Day route line (2026-10-02, reworked 2026-10-04):** selecting a person draws today's route from `GET /devices/:imei/route?from&to` (`RouteService`, max 2 days): pieces from the pure `RoutePlanner` - `TRACK` = consecutive GPS fixes at most 120 s apart (solid), `ESTIMATE` = a step to or from a Wi-Fi estimate or across a longer silence (dashed grey) - with indoor jitter under 15 m dropped and tracks cut at 80 points. Moving `TRACK` pieces (median speed >= 4 km/h) are **snapped to the road** by `RoadMatcher`: OSRM map matching, profile by median speed (foot < 7, bike < 20, car), radius 30 m, rejected when confidence < 0.2 or the matched line is more than 1.6x the raw length (a metro track above no road). Default service is the public FOSSGIS OSRM at routing.openstreetmap.de (light use only; at most 10 points per call - the public servers answer `TooBig` above that, so a piece is sent as 10 evenly spaced samples; calls take several seconds from our VPS, so a request never waits: unmatched pieces are returned raw with `snapPending` and queued for one background worker, calls spaced 1.1 s, results cached for good in `route_matches`, V28; the page asks again in 5 s). For real volume self-host OSRM with the Bangladesh extract (needs ~4 GB RAM - the shared VPS has 3 GB) and set `eyeon.roads.match-url`; blank turns snapping off. The web draws the line light teal at the start of the day to deep teal now (`routeColor`), white casing, direction arrows in the line's colour, a flag at the day's start, a pill per stay of 5+ minutes from `/stays` (filled teal with a house for your own places; tooltip with name and times), and a legend bottom-left. Live positions after the last piece extend it. Direction arrows sit every 90 px of screen along the line (re-laid out on zoom), coloured like the line, grey on dashed parts. The moving marker's heading arrow is a bold arrowhead outside the ring (`buildPersonSvg`); since a person walks at 2-6 km/h - under the 5 km/h speed-noise threshold - and GPS course is unreliable at that pace, the arrow shows whenever the GPS position moved 8 m or more since the last one (held 25 s) and points along that step; at vehicle speed it uses GPS course.
- **Command sheet:** Locate now / Follow live for 5 minutes / Ring the tracker (asks first) plus a raw command box; see §6.7.
- **Alarm notifications (2026-09-16, V15):** every alarm that arrives live pops up as a toast on any dashboard page (`components/alarm/AlarmToast.tsx`, mounted in `DashboardShell`), optionally with a synthesized tone (`lib/alarmSound.ts`; CRITICAL repeats until acknowledged). Which types pop up / sound / push to the phone is per user: `user_notification_settings` (V15), `GET/PUT /users/me/notification-settings`, edited under Settings → Notifications (matrix + "Test sound" + "Preview popup"). `PushService` filters Expo pushes by each user's `push_types`. The alarm center (`/dashboard/alarms`) filters by type/severity/vehicle/date/unacked (`GET /alarms?type&severity&imei&from&to&unacked`), opens a map modal per alarm and exports Excel. Live STOMP alarm payloads use `imei`, not `deviceImei`; `useAlarms` normalises them. **ADL parity (V17):** `/dashboard/alarms` has *Alarm overview* (device × type counts, `GET /alarms/overview`, `/exports/alarm-overview.xlsx`) and *Alarm details* tabs; acknowledging opens a *Process* dialog (`POST /alarms/{id}/acknowledge {result: HANDLED|FALSE_ALARM|NO_ACTION, notes}`). Rules gained `PARKING_TIMEOUT` / `OFFLINE_TIMEOUT` / `IDLE_TIMEOUT` (threshold = minutes) evaluated by `AlarmRuleService.sweepStateRules()` every minute, raising `PARKING_TIMEOUT` / `OFFLINE_TIMEOUT` / `ENGINE_IDLE`. ADL's screens are documented in `docs/ADL_ALARM_SYSTEM.md`.
- Initial load: REST `/devices/locations/last`, then subscribe WS; the map fits the whole fleet once per map instance (flag reset on unmount so StrictMode/remount refits).

### 10.4 `/dashboard/devices`

- Table view: IMEI, name, vehicle plate, status, last seen, signal, speed, voltage
- Row actions: View on map, Edit, Provision, Send command, Suspend
- Top: "Add device" button → modal with form
- Filters: status, vehicle type, online/offline
- Bulk select for assigning to geofences

### 10.5 `/dashboard/devices/[id]`

- Three-panel layout: Map (left, 60%), Tabs (right, 40%)
- Tabs: Live, Trips, Alarms, Settings, Provision, Commands
- **Trips tab:** Date range picker, trip list, click trip to play back on map (animated polyline + moving marker, speed control)

### 10.6 `/dashboard/geofences`

- Map with all geofences drawn as polygons / circles
- Sidebar: list of geofences with toggles
- Top button: "Draw new" → enters drawing mode (click points for polygon, drag for circle)
- **Address search in the editor (2026-10-03):** a search box over the editor map (`lib/geocode.ts`, Nominatim, **Bangladesh only** (`countrycodes=bd`, owner's decision), biased to the current view, results appear as you type after a 500 ms pause and 3 characters; shared with the live map's search). Picking a hit moves the map; for a circle it also drops the pin there and stores the hit's label as the zone's `address`, cleared again when the pin is moved by hand.
- **From the map popup (2026-10-03):** the popup's "Add as place" action asks *trusted place or boundary* and opens the editor at the person's current position (`/dashboard/geofences?new=KIND&lat&lng&device`; `GeofenceEditor` prop `start`); the created zone is assigned to that person.
- Each geofence has notification settings, assigned devices

### 10.7 `/dashboard/alarms`

- Filterable list: severity, type, date range, acknowledged
- Critical alarms (SOS, Collision) highlighted with pulsing red border
- Click alarm → opens map at location with timestamp
- "Acknowledge" button writes back to API

### 10.8 `/dashboard/reports`

- Pre-built reports: Daily fleet activity, Monthly trip summary, Geofence violations, Speed violations
- Date range, vehicle filter, format dropdown (PDF / Excel)
- Generated reports list below with download links

### 10.9 `/dashboard/settings/billing`

- Subscription cards: one per device with plan tier, next due date, status
- Bulk "Renew all" → bKash checkout
- Invoice history table

---

## 11. Multi-Tenancy

### 11.1 Implementation

- **Every database table** for tenant data has `org_id UUID NOT NULL`
- **Every repository method** that returns tenant data takes `orgId` as the first parameter
- **JWT contains `orgId`** in claims
- **`TenantContext`** is a `ThreadLocal<UUID>` set by `JwtFilter` on every request; cleared in `finally`
- **`@PreAuthorize("@orgGuard.matches(#orgId)")`** on controller methods that take an explicit org ID

### 11.2a Per-user privacy inside an organization (since 2026-09-21)

A school is one organization with many families, so org-level isolation is not enough. **A parent (ORG_USER without `see_all_devices`) may only ever read data about children assigned to them in `user_devices`.**
- **Every endpoint that takes an IMEI calls `DeviceAccessService.requireVisible(imei)`** (org + per-user, 404 either way). Until 2026-09-21 locations, activity, commands, share links, per-device reports/exports and `/devices/locations/last` checked only the organization, so any parent could read any child's history by IMEI.
- Organization-wide reports/exports/trips call `requireSeesAll()` (403 for parents); the Reports menu is `adminOnly`. Alarm exports and the dashboard KPIs are filtered to what the caller may see instead.
- **Geofences and trusted places are per user** (V21 `geofences.owner_user_id`, like groups/rules in V18): only the owner lists, edits, deletes or assigns them - not even an ORG_ADMIN sees another user's - and a place can only be attached to children the owner can see. Their alarms carry `metadata.geofenceOwnerId`; `AlarmRepository.OWNER_FILTER` / `visibleTo`, push (`PushTokenRepository ... onlyUserId`) and `AlarmFanout` deliver them to the owner alone, so a school admin is not told that a child reached a parent's private Home. If the owner loses access to the child, the place stops alerting. Two parents of the same child each keep their own places.
- `DeviceAccessService.visibleImeis(UUID)` (used by background code) returned an **empty set for admins** until 2026-09-21 (`Optional.map` of a null result), which silently disabled admins' "all children" alarm rules; see `DeviceAccessServiceTest`.
- `GET /billing/subscriptions` and `/billing/subscriptions/{id}` returned every subscription of the organization to any user (other children's IMEIs, prices, expiry) until 2026-11-04; now filtered by `DeviceAccessService.canSee` (`BillingControllerPrivacyTest`).
- Live test: `scripts/smoke_privacy.py` (two parents, one child each: 11 REST routes, place ownership, the WebSocket feed, alarm lists).
- Tracker delete: `scripts/smoke_admin_delete.py` (simulated tracker, ORG_ADMIN refused, SUPER_ADMIN deletes, no rows left; passed on production 2026-10-13).

### 11.2 Cross-Tenant Protection

- Devices are looked up by `imei` AND `orgId` together — never just `imei` from a user-context query
- Background jobs that operate on data without a request context use system-level access tokens with explicit `orgId` parameter
- Audit log captures every cross-org or admin-level access

### 11.2b Review of 2026-11-17 (backend, web, app)

A read-through of all three code bases (no browser or phone was available) found, and this branch fixed:
- **Privacy / abuse (backend):** `/scheduled-commands` and `/drivers` had no checks at all (a parent could schedule a raw command for any tracker in the school) - now admin-only (`TenantContext.requireAdmin()`); `GET /orgs/me/users` admin-only; alarm rules only accept people the caller can see, cooldown at least 30 s; a disabled user can no longer refresh, and disabling a user or an admin-set password revokes their refresh tokens (an access token already issued still lives up to its hour: `JwtFilter` does not ask the database); clients may not SEND over STOMP; login is limited to 5 failures per email and 20 per address per 15 minutes (`AuthThrottle`, Redis, fails open; the address is `X-Real-IP`, never the first `X-Forwarded-For` entry), `ACCOUNT_INACTIVE` only after a correct password, reset codes lock for 15 minutes after 5 wrong tries, 5 reset texts per phone per day; photo and sponsor-ad uploads are checked by Content-Length and by pixel count (40 MP) before decoding; a tracker connection ignores a LOGIN with a second IMEI; only `/actuator/health` is public; a share link dies with its creator's access; 93-day cap on `/alarms/overview`, `/exports/alarms.xlsx` and the CSV reports; an identical expected-time schedule is refused with 409 `DUPLICATE_SCHEDULE`. Deliberately unchanged: parents can still send raw commands to their own child's tracker, and auto-registration of unknown trackers is not capped.
- **Web:** the session is renewed (`lib/sessionRefresh.ts`, used by the proxy route and `ws-token`; before, nothing called `/auth/refresh` and everyone was sent to /login every hour); the live socket re-subscribes after every reconnect with a fresh token; "Manage people" cannot save before its list has loaded; the assign checkbox works; a place with both alerts off needs an explicit tick, and the list shows "Alerts off" / "Nobody assigned"; an unacknowledged SOS toast is never pushed out by lesser ones; alarms name their place; confirmations and error messages where there were none; day boundaries in Asia/Dhaka; an unread tracker setting shows "not read yet" instead of a made-up default; the strings listed in the review are translated.
- **App:** sign out asks first; failed commands show their reason (`extractError` handles the `{ ok:false, error:"..." }` shape); a watch only offers what it can do; push registration retries and a denied permission is shown in Settings; the person screen refreshes; a tracker silent for 3 minutes no longer reads as moving; "last seen" is the last contact; still is blue; Alerts reload on resume; the same alerts-off warning; only the server's own refusal ends a session and a lost profile is rebuilt; map load watchdog, connection-lost pill.
None of it has been run in a browser or on a phone.

### 11.3 Super Admin

- **Who may make a Super Admin (2026-11-04):** only a SUPER_ADMIN can give the role (create or change a user, `OrgController.requireMayGrant`), and only a SUPER_ADMIN can change, reset the password of, or disable an existing SUPER_ADMIN account (`requireMayManage`); nobody can change their own role. Until then any ORG_ADMIN could promote anyone, themselves included, to SUPER_ADMIN. The role list in Settings -> Users (web `UsersTab`, mobile `settings/user-edit`) offers "Super admin" only to a signed-in SUPER_ADMIN and is locked on your own account. Tests: `OrgControllerRoleTest`. `shawon@eyeon.com` was promoted on production the same day at the owner's request (directly in the database, audited).

- `role = SUPER_ADMIN` users can switch into any org via `X-Org-Id` header
- All super-admin actions logged to `audit_log` with `action = SUPER_ADMIN_ACCESS`
- Separate `/admin` UI section, hidden from regular users
- **Deleting a tracker (2026-10-13):** `DELETE /admin/devices/{imei}` → 204, SUPER_ADMIN only, any organization (web: Super Admin → Devices → Delete; mobile: the admin screen). `DeviceDeletionService` removes the `devices` row and every row keyed by its IMEI (`DeviceRepository.PER_DEVICE_TABLES`: locations, alarms, trips, places/boundary assignments and states, user assignments, groups, rules, share links, photo, daily checks, route cache, tracker settings) in one transaction; subscriptions with payments are kept as CANCELLED, the rest deleted. Then it closes the tracker's TCP connection, drops `device:last:{imei}` and invalidates `LiveAudience`; audited as `ADMIN_DEVICE_DELETE`. **A tracker that is still switched on reconnects and is auto-registered again** in the default organization as "New tracker …" with no history. The UI asks for the last 4 IMEI digits first. Tests: `DeviceDeletionServiceTest` (mocks) and the live `scripts/smoke_admin_delete.py` (passed on production 2026-10-13).

---

## 12. Bangladesh Integrations

### 12.1 bKash Payment Gateway

**Sandbox:** `https://tokenized.sandbox.bka.sh/v1.2.0-beta`
**Production:** `https://tokenized.pay.bka.sh/v1.2.0-beta`

**Flow:**
1. User clicks "Renew" → backend calls bKash `/tokenized/checkout/create` with `amount`, `merchantInvoiceNumber`, `payerReference`
2. Backend returns `bkashURL` to frontend
3. Frontend redirects user to bKash hosted checkout
4. User completes payment on bKash; bKash redirects back to `callbackURL`
5. Backend `/billing/webhooks/bkash` validates the payment via `/tokenized/checkout/execute`
6. On success, mark subscription paid + extend `next_due_at`

**Required env:**
```
BKASH_APP_KEY=
BKASH_APP_SECRET=
BKASH_USERNAME=
BKASH_PASSWORD=
BKASH_BASE_URL=https://tokenized.sandbox.bka.sh/v1.2.0-beta
BKASH_CALLBACK_URL=https://api.eyeongps.com/api/v1/billing/webhooks/bkash
```

**Library:** No official Java SDK. Use Spring `RestClient` with manual API calls.

### 12.2 SSL Wireless SMS

**Endpoint:** `https://smsplus.sslwireless.com/api/v3/send-sms`
**Method:** POST JSON

```json
{
  "api_token": "...",
  "sid": "EYEON",
  "msisdn": "8801XXXXXXXXX",
  "sms": "Your alarm: SOS triggered at 23.81, 90.41",
  "csms_id": "uuid-per-message"
}
```

**Required env:**
```
SSL_SMS_API_TOKEN=
SSL_SMS_SENDER_ID=EYEON
```

**Templates** for all transactional SMS in `bn-BD` and `en-US`, stored in `/sms-templates/` on disk or DB.

### 12.3 Bengali Language

- All UI strings in `lib/i18n.ts` with keys in English, values in both `en` and `bn`
- Language preference stored in `users.locale`, falls back to `organizations.locale`
- Numbers: format with `Intl.NumberFormat('bn-BD')` for Bengali numerals
- Dates: format with `Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka' })`
- All SMS templates have Bengali variants
- Currency: BDT shown as `৳` symbol; format `৳ ৩৪০` for Bengali, `BDT 340` for English

### 12.4 Time Zone

- **Storage:** UTC always. `TIMESTAMPTZ` columns. Java code uses `Instant`, never `LocalDateTime`.
- **Display:** Convert at the React layer to `Asia/Dhaka` using user's locale
- **Reports:** Generated in `Asia/Dhaka` for human readability

---

## 13. Background Jobs

Implemented as `@Scheduled` Spring methods or Quartz, depending on persistence needs.

```java
@Scheduled(fixedRate = 60_000)   // every minute
public void markStaleDevicesOffline() { ... }
// Mark device OFFLINE if no heartbeat or location in last 10 minutes

@Scheduled(cron = "0 5 0 * * *", zone = "Asia/Dhaka")  // 00:05 daily
public void generateDailyReports() { ... }

@Scheduled(cron = "0 0 9 * * *", zone = "Asia/Dhaka")  // 09:00 daily
public void sendSubscriptionRenewalReminders() { ... }
// Reminder 7 days before due, 3 days before, on due date

@Scheduled(cron = "0 0 2 * * SUN", zone = "Asia/Dhaka")  // Sun 02:00
public void archiveOldLocations() { ... }
// Move locations > 90 days old to archive table or S3

@Scheduled(fixedRate = 30_000)  // every 30s
public void checkPendingDeviceCommands() { ... }
// Time out commands that haven't received a 0x15 reply
```

---

## 14. Authentication & Security

### 14.1 JWT Structure

```json
{
  "sub": "user-uuid",
  "org": "org-uuid",
  "role": "ORG_ADMIN",
  "iat": 1700000000,
  "exp": 1700003600
}
```

- Access token: 1 hour expiry
- Refresh token: 30 days, stored hashed in DB, rotates on each use
- **Staying signed in (2026-11-01, client feedback "the app does not stay logged in"):** the mobile app signs out only when `/auth/refresh` definitively refuses the token (4xx other than 408/429); a network error, timeout or 5xx keeps the session and is retried (3 attempts, `mobile/src/api/client.ts`). Before, any failed refresh - typically a weak connection when the hourly access token ran out - signed the user out. Server side, a token revoked *by rotation* is accepted again for `AuthService.ROTATION_GRACE` (2 min, V31 `refresh_tokens.rotated_at`), so a refresh whose reply never reached the phone does not end the session; a password change/reset clears `rotated_at` and ends the grace at once. Test: `RefreshRotationGraceTest`.
- Algorithm: HS256 with strong secret (32+ random bytes, env var)

### 14.2 Password Hashing

- Self-service: Settings → Account (change) and `/login/forgot` (SMS code reset). The Next.js BFF rotates the session cookie on change (`api/auth/change-password`); users without a phone must ask an ORG_ADMIN, who can set passwords via `PATCH /orgs/me/users/:id`.
- BCrypt with strength 12
- Forbid passwords < 8 chars, no complexity requirements (length is the meaningful factor)
- Track `password_changed_at` for forced rotation policies

### 14.3 Rate Limiting

- Login: 5 attempts per 15 minutes per IP
- API: 100 req/sec per user
- Provisioning SMS: 10 per hour per org (cost protection)

### 14.4 CORS

- Production: only `https://app.eyeongps.com`
- Dev: `http://localhost:3001`

### 14.5 Secrets Management

Environment variables only. Never commit. Use AWS Parameter Store or Secrets Manager in production.

---

## 15. Build & Deployment

### 15.1 Local Development (`docker-compose.yml`)

Services:
- `postgres` (postgres:16-alpine + postgis 3.4)
- `redis` (redis:7-alpine)
- `backend` (built from `./backend`)
- `frontend` (built from `./frontend`)

```bash
cp .env.example .env
docker compose up --build
# Backend: http://localhost:8081
# Frontend: http://localhost:3001
# Netty TCP: localhost:5024 (point your device simulator here)
```

### 15.2 Production — AWS Mumbai

**Recommended layout:**

| Service | AWS resource | Sizing (start) |
|---|---|---|
| Backend | ECS Fargate (2 tasks for HA) or single t3.medium EC2 | 2 vCPU, 4 GB |
| TCP Server | Same backend instance, port 5024 in NLB | — |
| PostgreSQL | RDS db.t3.medium, multi-AZ | 100 GB gp3 |
| Redis | ElastiCache cache.t3.micro | — |
| Frontend | CloudFront + S3 | — |
| Domain | Route 53 | — |
| TLS | ACM certificate | — |
| Logs | CloudWatch + retention 30 days | — |

**Estimated cost (Mumbai region, 100–500 vehicles):** $80–120/month.

### 15.3 CI/CD

GitHub Actions:
- On PR: run tests, build, lint
- On merge to `main`: build Docker images, push to ECR, deploy via ECS task update

---

## 16. Development Plan & Roadmap

### 16.1 Timeline Overview

```
2026 Q3-Q4 LAUNCH PLAN                    2027 ADVANCED ROADMAP
─────────────────────────────────────     ─────────────────────────────────────
│ Week │ 1-2 │ 3-4 │ 5-6 │ 7-8 │ 9-10 │ 11-12 │     │ M4 │ M5 │ M6-7 │ M8-9 │ M10-11 │ M12+ │
├──────┼─────┼─────┼─────┼─────┼──────┼───────┤     ├────┼────┼──────┼──────┼────────┼──────┤
│Phase │  1  │  2  │  3  │  4  │   5  │   6   │     │  7 │  8 │   9  │ 10-11│   12-13│  14  │
│      │Found│Dash │ Ops │ BD  │Mobile│ Prod  │     │Fleet│Fuel│  AI  │Track/│  IoT/  │ EV/  │
│      │ation│board│     │Polish│ App │Harden │     │ 2.0 │Mnt │      │Logis │Enterpr │Future│
└──────┴─────┴─────┴─────┴─────┴──────┴───────┘     └────┴────┴──────┴──────┴────────┴──────┘
        ▲                         ▲                       ▲                            ▲
        │                         │                       │                            │
   MVP Backend              First Customer           Enterprise              Market Leader
```

### 16.2 Resource Requirements

| Role | Phase 1-6 (Launch) | Phase 7-14 (Scale) | Notes |
|------|-------------------|-------------------|-------|
| **Backend Developer** | 1 FTE | 2 FTE | Java/Spring, Netty, PostgreSQL |
| **Frontend Developer** | 1 FTE | 1-2 FTE | Next.js, React Native |
| **DevOps/Infra** | 0.5 FTE | 1 FTE | AWS, Docker, CI/CD |
| **QA Engineer** | 0.5 FTE | 1 FTE | Manual + automated testing |
| **ML Engineer** | — | 1 FTE (Phase 9+) | Python, TensorFlow/PyTorch |
| **Product Manager** | 0.5 FTE | 1 FTE | Requirements, customer feedback |
| **Designer** | 0.25 FTE | 0.5 FTE | UI/UX, Bengali localization |

**Infrastructure Costs (Monthly Estimates):**
| Phase | AWS Mumbai | Notes |
|-------|-----------|-------|
| 1-4 (Dev) | $50-80 | VPS, dev database |
| 5-6 (Staging) | $100-150 | RDS, ElastiCache, ECS |
| Production (100 vehicles) | $120-180 | Full stack |
| Production (1000 vehicles) | $300-500 | Scaled instances |
| Production (10K vehicles) | $800-1200 | Multi-AZ, RabbitMQ |

### 16.3 Sprint Structure

Each phase follows a 2-week sprint cycle:

```
Week 1                              Week 2
┌─────────────────────────────────┐ ┌─────────────────────────────────┐
│ Day 1-2: Planning & Design      │ │ Day 8-9: Integration & Polish   │
│ Day 3-5: Core Implementation    │ │ Day 10: Testing & Bug Fixes     │
│ Day 6-7: Component Development  │ │ Day 11-12: Documentation        │
│                                 │ │ Day 13-14: Demo & Review        │
└─────────────────────────────────┘ └─────────────────────────────────┘
```

**Sprint Ceremonies:**
- **Sprint Planning** (Day 1, 2hr): Define sprint goals, break down tasks
- **Daily Standup** (15min): Progress, blockers, plans
- **Code Review**: All PRs require review before merge
- **Sprint Demo** (Day 14, 1hr): Demonstrate completed features
- **Retrospective** (Day 14, 30min): What worked, what didn't, improvements

### 16.4 Key Milestones

| Milestone | Target Date | Success Criteria |
|-----------|-------------|------------------|
| **M1: Backend MVP** | Week 2 | GT06 device connects, location stored, REST API working |
| **M2: Live Dashboard** | Week 4 | Real-time map with WebSocket updates, login works |
| **M3: Operations Ready** | Week 6 | Geofencing, trips, alarms, basic reports functional |
| **M4: Bangladesh Launch** | Week 8 | bKash billing, Bengali UI, SMS alerts live |
| **M5: Mobile App Beta** | Week 10 | APK installable, push notifications working |
| **M6: Production Launch** | Week 12 | First paying customer live with monitoring |
| **M7: Enterprise Features** | Month 4 | Fleet groups, KPIs, driver management |
| **M8: AI Integration** | Month 7 | Predictive maintenance, driver scores |
| **M9: Full Platform** | Month 12 | All Phase 14 features, market leader position |

### 16.5 Phase Dependencies

```
Phase 1 (Foundation)
    │
    ├──► Phase 2 (Dashboard) ──► Phase 3 (Operations)
    │                                   │
    │                                   ▼
    │                            Phase 4 (BD Polish)
    │                                   │
    │                                   ├──► Phase 5 (Mobile)
    │                                   │
    │                                   ▼
    │                            Phase 6 (Production)
    │                                   │
    ▼                                   ▼
Phase 7 (Fleet 2.0) ◄─────────────── LAUNCH
    │
    ├──► Phase 8 (Fuel/Maintenance)
    │           │
    │           ▼
    │    Phase 9 (AI) ◄── Requires 3+ months of data
    │
    ├──► Phase 10 (Maps) ── Can run parallel
    │
    ├──► Phase 11 (Logistics) ── Requires Phase 7
    │
    └──► Phase 12 (IoT) ── Hardware partnerships needed
            │
            ▼
      Phase 13 (Enterprise)
            │
            ▼
      Phase 14 (EV/Future)
```

### 16.6 Risk Assessment & Mitigation

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| **GT06 protocol bugs** | High | High | Extensive unit tests, real device testing, Traccar reference |
| **bKash integration delays** | Medium | High | Start sandbox early, have Nagad backup, support manual payment |
| **Device provisioning failures** | Medium | Medium | Clear SMS templates, fallback to manual config, video guides |
| **VPS performance issues** | Low | High | Load testing, auto-scaling readiness, monitoring alerts |
| **Bengali font rendering** | Low | Medium | Test on multiple Android devices, fallback fonts |
| **Competitor response** | Medium | Medium | Focus on differentiation (Bengali UX, bKash, owned stack) |
| **Hardware supply chain** | Medium | High | Multiple supplier relationships, stock buffer |
| **Team scaling challenges** | Medium | Medium | Documentation-first culture, onboarding guides |

### 16.7 Definition of Done (DoD)

A feature is considered **DONE** when:

- [ ] Code implemented and follows project conventions
- [ ] Unit tests written with >80% coverage for new code
- [ ] Integration tests pass
- [ ] Code reviewed and approved
- [ ] Documentation updated (API docs, CLAUDE.md if needed)
- [ ] Bengali translations added (if user-facing)
- [ ] Manual testing completed on target devices
- [ ] No critical/high severity bugs
- [ ] Deployed to staging and verified
- [ ] Product owner accepted

### 16.8 Communication Plan

| Channel | Purpose | Frequency |
|---------|---------|-----------|
| **GitHub Issues** | Task tracking, bugs | Continuous |
| **GitHub PRs** | Code review, discussion | Per change |
| **Slack/Discord** | Quick questions, updates | Daily |
| **Weekly Sync** | Progress review, blockers | Weekly (1hr) |
| **Sprint Demo** | Feature showcase | Bi-weekly |
| **Monthly Review** | Roadmap assessment | Monthly |

---

### Family-safety track (current priority)

Steps F0-F7 in [`docs/FAMILY_SAFETY_PLAN.md`](docs/FAMILY_SAFETY_PLAN.md): F0 visual restyle (done 2026-09-21) · F1 SOS SMS recipients (done 2026-09-21, see §7.7) · F2 trusted places: `V19`, `PATCH /geofences/:id`, drift guards (done 2026-09-21) · F3 bilingual push composer + `arrivals` channel (done for push; SMS wording not done) · F4 Places UI: mobile `app/places.tsx` + `app/place-new.tsx`, web Places/Boundaries tabs with edit mode (done) · F5 person avatars + vocabulary sweep · F6 day timeline / who-is-where-now · F7 marketing rewrite. F2-F4 are covered by unit tests and typecheck/build only: **the V19 migration and the new SQL have not been run against PostgreSQL, and nothing has been tried on a device or a real tracker.** See §8.5.

**Web first, then the mobile pass (owner's decision, 2026-10-02; mobile pass started 2026-10-03).** New features are built and finished in the web app; the mobile app follows once a batch of web work is ready ("after web done start mobile app development with same features"). On 2026-10-03 the app received: Tracker settings (`app/tracker-settings.tsx`, opened from a person's Controls tab), Stays (`app/stays.tsx`, More menu and a "Here for ..." line in Statistics), expected times per trusted place (`app/place-times.tsx`, alarm-clock button in Places), Locate now / Follow live / Ring the tracker and photo upload (`expo-image-picker`) in Controls, today's route line and an "Add as place" chooser on the person's Track tab (opens `place-new` / `geofence-new` at their position, watching them), an address search box over both editors (`components/AddressSearch.tsx`, Bangladesh only, as you type), "Resting until 07:00" in the people list, and gliding markers in `WebMap` (2026-10-05: the heading arrow follows actual movement - shown when the position moved 8 m or more, held 25 s - and is turned/hidden in place; `moving` is no longer part of the marker's rebuild key, so a new heading no longer reloads the photo). **Mobile live updates (2026-10-07):** the STOMP CONNECT frame now gets a fresh token before every (re)connect (`freshAccessToken` in `api/client.ts`, refreshed when it expires within a minute) - before, the token from the first connect was reused, so every reconnect after an hour was refused and the map only moved with the 10 s REST poll (the person screen, which had no poll, froze); coming back to the foreground forces a reconnect; `useDeviceLive` polls the last position every 10 s as a fallback; the WebView marker glide is capped at 2.5 s (the web keeps gliding over the reporting interval). The app icon, adaptive icon, notification icon and splash come from the brand mark (`mobile/assets/`; before 2026-10-07 none was configured). **None of it has been run on a phone**: typecheck, lint and a headless-Chrome run of the WebView page only, and `expo-image-picker` is a new native module, so a new build (EAS) is needed. Keep this list current when a web feature ships before its mobile pass. **Client feedback pass 2 (2026-11-01, app 0.3.8):** session fix above (§14.1); maps open one zoom level closer (fit-all up to 18 for one person, tapped person and Track tab 18, map `maxZoom` 20 with OSM/Esri upscaled past 19); tapping a person on the map, and the Track tab, show `src/components/PersonDetails.tsx` - state, battery, "Here for ... since", reverse-geocoded address (Nominatim, cached per ~110 m), last report time, Navigate - like the web popup; Home had **At places today** for the selected person (removed 2026-11-02) (`src/placeVisits.ts` pairs today's `PLACE_ARRIVED`/`PLACE_LEFT`/`GEOFENCE_ENTER`/`GEOFENCE_EXIT` alarms into arrived / left / how long, "still there" while inside). Only notified crossings are recorded (`GeofenceService`, `notifyOn`): a zone set to EXIT only shows just the leaving time, ENTER only just the arrival, NONE nothing. Not yet run on a phone (no typecheck either: the dev machine's disk was full). **Client feedback pass 3 (2026-11-02, app 0.3.9):** (1) *"after minimizing, nothing shows on the map"*: `WebMap` now remembers the latest command of each kind and replays all of them whenever the page reports `ready` (data first, view commands last), rebuilds the WebView when Android kills its renderer (`onRenderProcessGone`) or iOS its content process, and on return to the foreground pings the page (`MLMap.ping`, 3 s) and rebuilds it when it does not answer; before, a reloaded page stayed empty because the queue was flushed only once. The STOMP client is now created once and left to reconnect (a failed first connect used to make every later subscriber start another socket). (2) *"location is often incorrect"*: the Track tab draws the server's cleaned route (`useDayRoute` → `GET /devices/:imei/route`: jitter dropped, moving parts road-snapped, Wi-Fi/silences dashed, live tail) instead of every raw fix since midnight, which drew a star of spikes around a still tracker; history playback skips steps under 15 m. (3) *"places and geofences like the web"*: boundaries can be edited (`geofence-new?id=`), drawn as a **polygon** (tap the corners; undo / start again), given a colour, any radius (-/+ stepper), alerts incl. none, and keep a searched address; trusted places keep a searched address and take any size 80 m - 5 km; the Places and Boundaries lists show all zones on a map (tap one to edit); the map tab's person card has "Add place / boundary". (4) *"zoom more"*: one more level everywhere (one person 19, spread fits up to 19, tapped person and Track 19, editors 17-18, alarm map 18). Only syntax-checked (TypeScript transpile of every changed file, and the WebView page script parsed): the dev machine's disk is full, so no `npm install`, typecheck or lint, and nothing run on a phone. **Home simplified (2026-11-02, owner's request):** the mobile Home no longer shows the status counts (moving / paused / still / offline / not connected / subscription ended), the alarms-today / unacknowledged / distance-today cards or the one-person day stats; it lists the trusted places (tap to edit; each with a clock row showing its expected arrival / leaving times, tap to set them in `place-times`), the geofences (tap to edit) and add buttons for both; nothing else. "At places today" (added in 0.3.8) was removed from Home too, with `src/placeVisits.ts` and `useTodayPlaceVisits`; arrivals and departures are still in the alarm list and Stays. `useKpis` was removed; app 0.3.10, "At places today" removed in 0.3.11. **People tab (0.3.12):** shown in the bottom bar only when the user can see 2 or more people (`usePeopleCount`, checked on start, every 5 min and on return to the foreground; hidden until known); the screen stays a route and More always has a People row at the top, for editing a person, groups and adding a tracker. Typechecked and linted; not run on a phone. **Speed after resuming (2026-11-03):** a moving person showed as still with no speed after the app came back from the background. While travelling the tracker sends Wi-Fi scans between fixes, stored `valid = false`; the first read on resume is the REST snapshot, whose newest packet is often such a scan, and the app read any packet without a fix as speed 0. Now `format.speedOf` keeps the speed of a fix from the last 90 s (`lastValidTs`, set by the server on REST rows and by `mergeLive` on live ones, which now also keeps the previous speed) and is used by the map, the person card, the people list, Track and Statistics. **Home layout (2026-11-03):** a header card (the brand "EyeOn" since 2026-11-04 - the organization's name such as "EyeOn Demo School" is no longer shown there - and the user), four tiles in the style of the old status cards (Trusted places and Geofences with counts, Arrival / leaving times with the number of places that have them, Stays), then the places, each with its times as chips, and the geofences, in grouped lists. **Sponsor slot (2026-11-03, owner):** the two lists were replaced by a space reserved for a sponsor-ads slider (`SponsorBanner` in `app/(tabs)/index.tsx`); for now a placeholder card reading "Sponsor ads will be here" with a "Sponsored" tag and slider dots. Places and geofences are reached through their tiles. **Subscription on Home (2026-11-04):** below the slider, `components/home/SubscriptionSummary.tsx`: an overall line (all active / N expiring / N expired / N without a plan, green-amber-red), counts (Active, Expiring, Expired, No plan), next renewal (date, person, days left) and the monthly total of the active ones, then one row per person with plan, status and a bar of the days left out of 30, and "View details" to Settings -> Subscription. Read-only (no in-app payment); hidden when the user has no trackers. A failed refresh keeps what is on screen and retries after 3 s (it showed a bare "Error" when a request failed right after resuming); the real message is shown only when nothing loaded. Text arrows ("→") were replaced by icons because the app font drew them as "ʼn". App 0.3.13. **Push stopped after a token rotated (2026-11-03, app 0.3.14):** clients reported no notifications while signed in with the app minimized. The app sent its push token only at start and on a language change; when Firebase rotated a phone's token, Expo answered DeviceNotRegistered, `PushService` rightly deleted the token (4 that morning), and a phone that was never restarted stayed without one. Now `usePushNotifications` also re-registers on return to the foreground (at most every 5 min, without re-asking for permission) and on `addPushTokenListener`; the server upserts, so this is harmless. `PushService` now logs each alarm's recipients ("sending to N phone(s)" / "no registered phone to notify") and how many pushes Expo accepted, so a missed notification can be traced. A phone only re-registers once the new app is installed and opened. **No OSM-to-Google jump (2026-11-04):** the WebView map used to draw OpenStreetMap at once and swap to Google a few seconds later, which the owner found unprofessional. With a Google key it now shows a plain background and a small spinner until Google has loaded and shows Google first; only when Google has not loaded within 8 s (`GOOGLE_WAIT_MS`) does it open on OpenStreetMap, and it does not switch afterwards. Without a key it opens on OpenStreetMap as before. The spinner fades out on the base layer's first `load` (or after 2.5 s). **Client feedback pass 4 (2026-11-05, app 0.3.20):** (1) *"the app is ~30 s behind the web"*: the app's STOMP client never worked - React Native's WebSocket cuts text frames at the NULL that ends every STOMP frame, so CONNECT never completed and nothing was parsed; the app only moved with the 10 s REST poll. `ws/stomp.ts` now sets `forceBinaryWSFrames` and `appendMissingNULLonIncoming` (stompjs's documented RN workaround), and the REST fallback polls every 5 s while the socket is down (`isWsConnected`). (2) *"auto logout, login required"*: V31's 2-minute grace did not cover an app put away or killed right after a refresh and reopened hours later with the old token. V34 `refresh_tokens.replaced_by`: an exchanged token is accepted for as long as its replacement was never used (`AuthService.mayResume` + `RefreshTokenRepository.isUnused`); the unused replacement is retired. The app saves the refresh token before the access token and awaits it before using a new pair, retries SecureStore reads, and rebuilds a lost profile from `/auth/me` instead of signing out. (3) *"notifications not coming"*: `user_notification_settings` stores switched-on types, so anyone who had saved Settings -> Notifications never got pushes for types added later (place arrived/left, on time/late, route, charge reminder). V33 `known_types`: a type not offered when the row was saved counts as on (`NotificationSettingsRepository.withUnseen`, `PushTokenRepository`); existing rows get the post-fork types switched on once. (4) Sponsor ads: no "Sponsored" tag in the app; web **Upload images** takes any number of files, one ad each; the slider shows a "3 / 12" counter past 8 ads. (5) More -> **Support / Contact us** (`app/support.tsx`): the website's call / WhatsApp number and contact page. Not run on a phone; the WS fix in particular needs a new build to confirm. **Client feedback pass 5 (2026-11-06, app 0.3.21):** (1) the map tab's bottom controls (Refresh / Fit all / Locate me / zoom) are icon-over-label buttons in two groups, because the Bengali "আমার অবস্থান" was cut off the right edge; (2) a tapped person, the Track tab and a running playback are **followed** (`WebMap` `follow` prop -> `MLMap.follow`: pan only, once the point leaves the middle 60 % of the view, the zoom is kept) - before, the map centred once and a moving person walked out of view, which read as "the map does not update"; (3) the person card has **Playback**, which opens the person screen on its History tab, now labelled Playback (`/device/[imei]?tab=history`); the player has a draggable seek bar, current time and speed, 1/2/4/8x, icon buttons, and no longer re-fits the whole route on every pause; (4) the Track tab shows the web popup's full grid (`PersonDetails full`: speed, heading, position time, GPS / Wi-Fi / tower with accuracy, battery, voltage, satellites, signal, total distance, tracker connected, SIM, IMEI, coordinates). The mobile `LocationView` type gained `mileageM` / `source` / `accuracyM`; the web read `mileageMeters`, which the server never sends (`LocationDtos.LocationView.mileageM`), so its popup distance was always "—"; fixed the same day (`types/domain.ts`, `FleetMap.createPopupContent`). Typecheck and lint only; not run on a phone. **Map "not updating" on the metro (2026-11-06, app 0.3.23):** production data for Robi SIM (PL601 ...079370) 20:38-20:47 Dhaka: on MRT Line 6 at 40-72 km/h, GPS fixes every 10 s reaching the server within ~1 s and the marker matching them, but GPS lost for ~90 s at a time in stations (the tracker repeats its last fix with valid=false and 0 satellites; LBS positions 1.5 km off, correctly not shown). Two app causes: the map tab followed only a tapped person, so a fast mover left the screen at zoom 19 and the map looked frozen - it now also follows the one moving person when nobody is tapped (web parity); and "last seen just now" made an old fix look current - `PersonDetails` now says "No GPS signal · position from N ago" when the latest packet has no fix for 30 s+. **Route direction in the app (2026-11-06, app 0.3.24):** the Map tab now draws the tapped person's day route (before, only the Track tab did), and the app's route line is drawn like the web's: light teal at the start of the day deepening to dark teal now, direction arrows every ~90 px in the line's colour (re-laid out on zoom), dashed grey estimates and a flag where the day started (`WebMap` `setPieces` / `layoutRouteArrows`, `MapRoutePiece.from/to`, `useDayRoute(imei | null)`). No legend or stay pills in the app yet. Checked by typecheck, lint and a headless-Chrome run of the WebView page; not run on a phone. The usual route to / from a place (§8.5) reached the app in 0.3.3 (2026-10-21). **Map frozen after minimizing (2026-11-17):** the WebView marker glide asked for an animation frame only when none was pending; a frame pending when Android paused the WebView may never come, so `glideFrame` stayed set and every later position left the marker where it was although the data arrived (the page still answered the foreground ping, so it was not rebuilt). Now `WebMap` does not glide while the page is hidden, lands glides on `visibilitychange` and on the ping, and a timer lands them when no frame ran for a second. Reproduced in headless Chrome with `requestAnimationFrame` disabled (old page: marker stuck mid-glide; new: at the latest position). Needs a new app build; not yet confirmed on a phone. **Route stays without the card (2026-11-17):** on the Map tab the day route belonged to the open status card, so closing the card removed it; it now belongs to the person tapped last (`routeOf` in `app/(tabs)/map.tsx`) and stays until another person is tapped, and with only one person to see it is drawn from the start. There is no control to hide it. **Feedback from one phone (2026-11-17, app 0.3.28):** (1) *notifications not always on my phone* - the server cannot see why one phone is treated differently, so Settings -> Notifications now has a "This phone" block (allowed / registered / a channel silenced in the phone settings, read from the OS), **Send a test notification** (`POST /users/me/push-tokens/test { token }` -> `{ accepted, error }`, `PushService.sendTest`) and a hint about battery restrictions and auto-launch on Oppo / Realme / Vivo / Xiaomi; (2) *they arrive silent* - Android keeps a channel's sound and importance from its first creation, so the channels are now `alarms_v2` (max) and `arrivals_v2` (high: sound and a banner; it was normal importance), sent by the backend (`NotificationComposer.CHANNEL_*`); an app older than 0.3.28 has no such channel and Expo uses its own high-importance fallback channel; (3) *location updates, the map does not* - a watch located by Wi-Fi reports speed 0 and never counted as moving, so the map did not follow it: a person whose position changed by 25 m counts as moving for 150 s (`app/(tabs)/map.tsx`); (4) *zoom is not smooth* - route arrows are made only for what is on screen (max 120), after the map has come to rest, and hidden during a zoom; (5) *my location on the opposite side* - Locate me asked for a position at balanced accuracy and drew nothing: it now shows the last known position, then a high-accuracy fix, as a blue dot with its accuracy circle (`WebMap` `me`), and the person whose route is shown gets a faint circle of `accuracyM` when the position comes from Wi-Fi or towers. Checked in headless Chrome and by typecheck / lint; not on a phone. **Silent again after the Play build (2026-11-26, app 1.0.2 / 39):** reported silent "for the last 3-4 days", i.e. since the upload-key builds (1.0.0 / 1.0.1), which can only be installed after uninstalling the debug-signed app. The cause was not reproduced (no phone, no production access in that session). What is known: a phone keeps notification settings per installed app, so the reinstall starts from the phone maker's defaults, which several brands (Xiaomi, Oppo, Realme, Vivo) set to silent; and expo-notifications 0.28.19 makes a notification it builds itself silent when the push names a sound (`setSilent(true)`, fixed upstream in Dec 2024). Done: `mobile/patches/expo-notifications+0.28.19.patch` (sound "default" = the default sound; a named sound is never silence), and Home shows a red card (`components/home/PushWarning.tsx`) while notifications are off or an alert type is silent on this phone, with a button that opens the phone's notification page for EyeOn (`openNotificationSettings` in `src/push.ts`, also used by Settings -> Notifications). Not confirmed on a phone. minSdk is 24 from this build (Play's automatic protection refuses 23). **Regression fixed 2026-11-21 ("after the last update notifications are silent again"):** from 2026-11-17 the backend sent `alarms_v2` / `arrivals_v2` to every phone, but only app 0.3.28 creates them; an older app then shows the alert in a fallback channel, which some phones keep silent. Now each push token records the install's channel generation (V36 `push_tokens.channels`; app 0.3.29 registers with `channels: "v2"`) and `NotificationComposer.forInstall` sends an older install its own `alarms` / `arrivals`. App 0.3.28 (which deleted the old channels and registers without the flag) gets the fallback until it is updated to 0.3.29. **Mobile parity pass (2026-10-13, app 0.3.0):** the owner asked that the app "can do everything like desktop view web". Added: Settings (`app/settings/*`: account + change password, notification matrix, school/family incl. Maps key, users + which people each user sees, Subscription), person edit (`app/person-edit.tsx`) and groups (`app/groups.tsx`, sections in the people list), alarm center with filters / overview / Process sheet / map / Excel export (`(tabs)/alerts.tsx`), alarm rules (`app/alarm-rules.tsx`; only person-type rules can be created), super admin panel incl. tracker delete (`app/admin.tsx`), audit log, reports with xlsx download + share sheet (`src/exportFile.ts`, new native modules `expo-file-system` + `expo-sharing`), and share links (`ShareLinksSheet`). Deliberately not on mobile: the web's "Test sound" / "Preview popup", group icons, group reordering. Tracker **protocol and model are no longer shown** on web or mobile (owner, 2026-10-13). The web app was made phone-friendly the same day: dialogs are bottom sheets below `sm` (`.modal`, `.modal-body` in `globals.css`), tables become card lists below `lg`, touch targets ~44 px. Checked by typecheck/lint/build and headless Chrome at 360-768 px; the app screens have **not been run on a phone**. **Client feedback pass (2026-10-18, app 0.3.1):** the app opens on the Map tab after login; tapping a person on the map centres on them (zoom 17) and shows a status card (state, speed, battery, last seen, "See details"); a single person and the Track tab open at zoom 17 and the Track map is taller; the Telemetry block (ignition, satellites, GSM, voltage, course, fix) is gone from Track; the person screen's Graph and Calendar tabs are replaced by **Stays** (`src/components/StaysView.tsx`, shared with `app/stays.tsx`); the chrome follows the web colours instead of white: teal header and person tab strip (`colors.header`), dark-teal tab bar with the yellow accent for the active tab (`tabBar` / `tabActive`), teal-tinted page background `#E3F0EC` (with `textFaint` darkened to `#5A6A67` to keep 4.5:1), white status-bar icons with a teal strip behind them on the map.

### Launch Phases (12-Week Plan)

### Phase 1 — Foundation (Weeks 1–2)

> **Checkbox status, audited 2026-09-21 against the tree.** `[x]` means verified present in
> this repository. An unchecked box with a `↳` note is partly done or not started, and the
> note says which. Phases 8, 9, 11 and 14 have no notes because nothing in them exists yet.
> Ticks describe code that is present, not code that has been load-tested or run in production.

**Goal:** A real GT06 device can connect, log in, and have its location stored and visible via REST API.

- [x] Bootstrap Spring Boot project with all dependencies
- [x] Flyway migrations V1–V2 (schema + seed data)  
      ↳ schema is now at V20 (V20 turns the V2 vehicle demo rows into a school demo: "EyeOn Demo School" / "Rafi", guarded so user-renamed rows are untouched)
- [x] Netty TCP server + frame decoder (0x78 0x78 and 0x79 0x79 variants)
- [x] CRC-ITU implementation with unit tests  
      ↳ `ChecksumUtilTest`
- [x] LoginHandler with IMEI extraction  
      ↳ `Gt06Handler.handleLogin`, auto-registers unknown IMEIs
- [x] LocationHandler for V1.8 + V3 + V4 + 4G variants  
      ↳ 0x12 / 0x22 / 0x32 / 0xA0 in `PacketType`
- [x] HeartbeatHandler with status decode  
      ↳ plus the Jimi heartbeat variant
- [x] LocationService.saveAndBroadcast (DB + Redis)
- [x] DeviceService basic CRUD
- [x] REST: `/devices`, `/devices/{imei}/locations/last`, `/devices/{imei}/locations`
- [x] JWT auth + multi-tenant TenantContext
- [x] Python device simulator script in `/scripts/simulate_device.py`
- [ ] Integration test: simulator → Netty → DB → REST returns location  
      ↳ **not done** — Testcontainers is a `pom.xml` dependency but no test uses it; all 10 test classes are unit tests

**Exit criteria:** A real Concox GT06N tracker connects to the dev server and its position is queryable via REST. Multi-tenant isolation tested.

### Phase 2 — Live Dashboard (Weeks 3–4)

**Goal:** A user can log in, see live vehicles on a Mapbox map, and they update in real time.

- [x] Next.js 15 project with Tailwind + Mapbox  
      ↳ Leaflet + Google/OSM base layer, not Mapbox — see §2
- [x] Login page + auth flow + JWT storage in HTTP-only cookie  
      ↳ `frontend/src/lib/session.ts`, httpOnly + sameSite=lax
- [x] Dashboard layout (sidebar + map)
- [x] FleetMap component with initial REST fetch + WebSocket subscription
- [x] STOMP WebSocket gateway on backend with org-scoped topics  
      ↳ `StompAuthChannelInterceptor`
- [x] LocationFanout: Redis sub → STOMP topic  
      ↳ plus `BatchLocationFanout` and `AlarmFanout`
- [x] Custom vehicle marker SVG + smooth animation
- [x] Device list sidebar with online/offline indicators
- [x] Click marker → device detail panel
- [x] Bengali / English language toggle (i18n basic strings)

**Exit criteria:** Open dashboard, see all org devices on map, watch positions update live. Bengali toggle works.

### Phase 3 — Operations (Weeks 5–6)

**Goal:** Geofencing, trips, alarms, basic reports.

- [x] Geofence schema, repository, service
- [x] GeofenceService.evaluate() called from LocationService  
      ↳ `LocationService` line ~112
- [x] Geofence editor UI (draw circle and polygon on map)  
      ↳ `components/geofence/GeofenceEditor.tsx`, both CIRCLE and POLYGON
- [x] Trip detection logic (ACC on/off + idle-based fallback)
- [x] Trip list page + replay UI (animated polyline)  
      ↳ `components/trip/TripReplay.tsx`, rAF-driven polyline
- [x] Alarm pipeline: 0x16 packet → Alarm record → SMS + WS broadcast  
      ↳ `AlarmService` publishes to Redis and dispatches SMS + push
- [x] AlarmList page, acknowledge action, alarm banner
- [ ] Daily / monthly reports (Apache POI for Excel, OpenPDF for PDF)  
      ↳ **partial** — Excel via Apache POI (`ExcelExportService`, `/exports/*.xlsx`) is done; there is no PDF output and no OpenPDF/iText dependency
- [x] Background job: stale device → OFFLINE  
      ↳ `DeviceStatusJob`
- [x] DeviceCommandService: cut fuel / restore / query address from UI  
      ↳ `DYD` / `HFYD` / `DWXX` + `CommandSheet.tsx`

**Exit criteria:** Drawing a geofence around a building and driving in/out triggers an alarm and sends an SMS. Trip with start/end appears on report.

### Phase 4 — Bangladesh Polish (Weeks 7–8)

**Goal:** Production-ready for Bangladesh customers.

- [ ] SSL Wireless SMS integration with Bengali templates  
      ↳ **partial** — the SSL Wireless client is done (`SmsService`, with a log stub when the token is blank), but message bodies are English strings built at each call site; there are no Bengali templates
- [ ] bKash subscription billing + webhooks  
      ↳ **not started** — `BillingController` is read-only subscription queries; there is no `BillingService`, checkout, execute call or webhook anywhere in `backend/src`, yet the marketing site advertises bKash/Nagad billing
- [ ] DeviceProvisioningService: SMS-based GT06 config from admin UI  
      ↳ **not started** — no such service exists; devices are configured by hand over SMS
- [x] Org/User management UI (invite, roles, suspend)  
      ↳ Settings → Org / Users tabs, admin-only
- [x] All UI strings translated to Bengali (Hind Siliguri font)  
      ↳ `lib/i18n.ts` + `LanguageContext.tsx`; Hind Siliguri Bengali subsets are imported in `layout.tsx`. Not audited string-by-string
- [x] Numbers/dates formatted for `bn-BD`  
      ↳ `lib/format.ts`
- [x] BDT pricing display with `৳` symbol
- [ ] Audit log + super-admin org-switch UI  
      ↳ **partial** — `audit_log`, `AuditController` and `/dashboard/audit-log` are done, and super admins get an admin console with an org filter; there is no `X-Org-Id` org-switch (the header is only listed in the CORS config, nothing reads it)
- [ ] Bengali installation guide PDF in `/docs`  
      ↳ **not done** — no such file in `docs/`

**Exit criteria:** A new customer can sign up, pay via bKash, provision their first device entirely in Bengali, and start tracking.

### Phase 5 — Mobile App (Weeks 9–10)

**Goal:** End-user (vehicle owner) mobile app.

- [x] React Native (Expo) project setup
- [x] Login + JWT
- [x] Live map screen with own vehicles
- [x] Trip history screen
- [x] Push notifications for alarms — via **Expo Push Service** (relays through FCM on Android / APNs on iOS). Chosen over direct FCM so the backend needs no Firebase credentials and the app stays Expo Go-compatible (no native build). Backend `PushService` POSTs to `exp.host`; tokens live in `push_tokens` (V7), registered via `POST/DELETE /users/me/push-tokens`; WARNING/CRITICAL alarms only. **Dead installs are purged twice (2026-10-18):** from the immediate ticket and from the delivery receipt, which `PushService.checkReceipts` fetches every 5 minutes for tickets at least 15 minutes old (ticket ids kept in memory up to 24 h, so a restart forgets at most a day of receipts). FCM usually reports `DeviceNotRegistered` only in the receipt, so before this a reinstalled phone's old token stayed forever.
- [x] Geofence creation (basic) — circle-only on mobile: tap-to-place center on the WebView map, radius presets, notify-on choice, fleet assignment (preselects all vehicles). List screen with delete. Polygon drawing stays web-dashboard-only.
- [ ] iOS + Android builds via EAS Build  
      ↳ **partial** — Android is built locally with Gradle (Play `.aab`); the iOS project builds for the simulator since 2026-11-27 (see "iPhone app prepared" in §1), no signed iOS build yet

**Exit criteria:** APK installable, owner sees own bike live on map, gets push when SOS button pressed.

### Phase 6 — Production Hardening (Weeks 11–12)

**Goal:** Deploy to AWS Mumbai with monitoring, backups, runbook.

- [ ] Terraform infra (EC2, RDS, ElastiCache, NLB for TCP, CloudFront)  
      ↳ `infra/terraform/` contains only a `.gitkeep`
- [ ] CI/CD pipeline GitHub Actions → ECR → ECS  
      ↳ `.github/workflows/` contains only a `.gitkeep`
- [ ] Prometheus + Grafana dashboards (TCP connections, packet rate, DB queries)  
      ↳ no monitoring config anywhere in the tree
- [ ] CloudWatch alerts (high error rate, low free disk, etc.)
- [ ] RDS automated backups + tested restore
- [ ] Load test: 1000 simulated devices for 24 hours
- [ ] Runbook in `/docs/RUNBOOK.md`: common incidents and fixes  
      ↳ not present
- [ ] DNS, SSL cert, soft-launch with first paying customer

**Exit criteria:** First paying customer is live, monitoring shows healthy metrics, on-call runbook is in place.

Nothing in Phase 6 is done. Deployment today is `scripts/deploy_vps.sh` onto a single
Ubuntu VPS with `docker-compose.prod.yml` and `infra/nginx/nginx.conf` — a different path
from the AWS/ECS/Terraform plan above. See `docs/DEPLOYMENT.md`.

---

### Advanced Roadmap (Post-Launch Phases)

The following phases represent the evolution toward a next-generation AI-powered fleet management platform. These are prioritized by market demand and technical dependencies.

### Phase 7 — Advanced Fleet Management (Month 4)

**Goal:** Enterprise-grade fleet operations with KPIs and driver monitoring.

- [ ] **Fleet Dashboard 2.0** — unified view with fleet-wide KPIs, health indicators, utilization metrics  
      ↳ **partial** — `DashboardService.snapshot()` returns device/alarm/trip counts and distance-today, shown as the KPI strip; no health indicators or utilization metrics
- [x] **Vehicle Groups** — logical groupings (by branch, type, route, driver)  
      ↳ `device_groups` (V11) + per-user ownership (V18), `DeviceGroupService`, group accordion in the vehicle panel
- [ ] **Branch Management** — multi-location support with per-branch admins and reporting
- [ ] **KPI Dashboard** — fleet utilization, on-time delivery, idle time, fuel efficiency metrics  
      ↳ **not started** — none of these four metrics are computed; see the Fleet Dashboard 2.0 note above
- [ ] **Driver Behavior Basics** — harsh braking detection, rapid acceleration, harsh cornering (from accelerometer data)  
      ↳ **partial** — the GT06 reports harsh acceleration/deceleration/collision itself (0xF0/0xF1/0xF2) and those are stored as alarms; there is no per-driver detection, aggregation or scoring
- [x] **Driver Assignment** — link drivers to vehicles, track driver-specific metrics  
      ↳ `drivers` + `driver_assignments` (V12), `DriverService`, `/dashboard/drivers`

**Exit criteria:** Fleet manager can view branch-level KPIs, assign drivers, and see basic driving behavior scores.

### Phase 8 — Fuel & Maintenance Intelligence (Month 5)

**Goal:** Reduce operational costs through fuel monitoring and proactive maintenance.

- [ ] **Fuel Sensor Integration** — support for capacitive/ultrasonic fuel sensors (RS232/RS485)
- [ ] **Fuel Theft Detection** — sudden drop alerts with location and timestamp
- [ ] **Fuel Efficiency Reports** — L/100km, cost per km, fuel consumption trends
- [ ] **Cost Analysis Dashboard** — fuel costs, maintenance costs, total cost of ownership per vehicle
- [ ] **Service Scheduler** — oil change, tire rotation, inspection reminders based on mileage/time
- [ ] **Battery Health Monitoring** — vehicle battery voltage trends, low battery alerts
- [ ] **TPMS Integration** — tire pressure monitoring via BLE sensors (future hardware)

**Exit criteria:** Fleet manager receives fuel theft alert, views fuel efficiency report, and gets maintenance reminder.

### Phase 9 — AI & Predictive Analytics (Month 6–7)

**Goal:** AI-powered insights for proactive fleet management.

- [ ] **Fleet Health Score** — ML model combining vehicle age, maintenance history, fuel efficiency, sensor data
- [ ] **Driver Safety Score** — composite score from harsh events, speeding, fatigue indicators, seat belt usage
- [ ] **Predictive Maintenance** — ML predictions for brake wear, battery replacement, engine issues based on patterns
- [ ] **AI Assistant (Chat)** — natural language queries ("Show me vehicles due for service", "Which driver has the most speeding events?")
- [ ] **Smart Recommendations** — automated suggestions (route optimization, driver training needs, vehicle replacement timing)
- [ ] **Anomaly Detection** — unusual patterns in location, fuel, or behavior flagged automatically

**Tech stack additions:** Python ML service (FastAPI), Redis ML feature store, scheduled model retraining jobs.

**Exit criteria:** AI assistant answers fleet queries, predictive maintenance alert prevents a breakdown.

#### 9.1 AI Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           EyeOn AI Platform                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐                   │
│  │ Spring Boot  │───►│   Kafka /    │───►│  Python ML   │                   │
│  │   Backend    │    │  RabbitMQ    │    │   Service    │                   │
│  └──────────────┘    └──────────────┘    └──────┬───────┘                   │
│         │                                        │                           │
│         │                                        ▼                           │
│         │                               ┌──────────────┐                     │
│         │                               │ Redis ML     │                     │
│         │                               │ Feature Store│                     │
│         │                               └──────────────┘                     │
│         │                                        │                           │
│         ▼                                        ▼                           │
│  ┌──────────────┐                       ┌──────────────┐                     │
│  │  PostgreSQL  │◄──────────────────────│  ML Models   │                     │
│  │  (scores,    │                       │  (scikit,    │                     │
│  │  predictions)│                       │   PyTorch)   │                     │
│  └──────────────┘                       └──────────────┘                     │
│         │                                        │                           │
│         ▼                                        ▼                           │
│  ┌──────────────┐                       ┌──────────────┐                     │
│  │   Next.js    │◄──────────────────────│  AI Chat     │                     │
│  │  Dashboard   │      WebSocket        │  (Claude/    │                     │
│  │              │                       │   OpenAI)    │                     │
│  └──────────────┘                       └──────────────┘                     │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### 9.2 Data Pipeline

**Raw Data Sources (from existing tables):**

| Source Table | Data Points | Update Frequency |
|--------------|-------------|------------------|
| `locations` | lat, lng, speed, course, acc_on, voltage | Real-time |
| `alarms` | type (SOS, SHOCK, OVERSPEED, COLLISION) | Event-driven |
| `trips` | distance, duration, max_speed, avg_speed, idle_time | Per trip |
| `devices` | vehicle_type, model, created_at (age) | On change |
| `fuel_readings` (Phase 8) | liters, consumption_rate | Per reading |
| `maintenance_logs` (Phase 8) | service_type, mileage, cost | On service |

**Feature Engineering Pipeline:**

```sql
-- Daily driver behavior aggregation (scheduled job)
CREATE TABLE driver_daily_metrics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    device_imei     VARCHAR(20) NOT NULL,
    date            DATE NOT NULL,

    -- Driving behavior
    total_distance_km       DECIMAL(10,2),
    total_drive_time_min    INTEGER,
    harsh_braking_count     INTEGER DEFAULT 0,
    harsh_accel_count       INTEGER DEFAULT 0,
    harsh_cornering_count   INTEGER DEFAULT 0,
    overspeed_count         INTEGER DEFAULT 0,
    overspeed_duration_sec  INTEGER DEFAULT 0,
    max_speed_kmh           INTEGER,
    avg_speed_kmh           DECIMAL(5,2),

    -- Efficiency
    idle_time_min           INTEGER DEFAULT 0,
    fuel_consumed_liters    DECIMAL(8,2),
    fuel_efficiency_km_l    DECIMAL(6,2),

    -- Safety events
    sos_count               INTEGER DEFAULT 0,
    collision_count         INTEGER DEFAULT 0,

    -- Computed scores (0-100)
    safety_score            INTEGER,
    efficiency_score        INTEGER,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE(device_imei, date)
);

CREATE INDEX idx_driver_metrics_org_date ON driver_daily_metrics(org_id, date DESC);
CREATE INDEX idx_driver_metrics_device ON driver_daily_metrics(device_imei, date DESC);

-- Vehicle health snapshots
CREATE TABLE vehicle_health_snapshots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    device_imei     VARCHAR(20) NOT NULL,
    snapshot_date   DATE NOT NULL,

    -- Vehicle info
    vehicle_age_days        INTEGER,
    total_mileage_km        BIGINT,

    -- Battery health
    avg_voltage_mv          INTEGER,
    min_voltage_mv          INTEGER,
    voltage_drop_events     INTEGER DEFAULT 0,

    -- Engine indicators (from OBD if available)
    avg_engine_temp_c       INTEGER,
    dtc_codes               TEXT[],

    -- Maintenance
    days_since_last_service INTEGER,
    km_since_last_service   INTEGER,

    -- Computed health score (0-100)
    health_score            INTEGER,
    predicted_issues        JSONB DEFAULT '[]'::jsonb,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE(device_imei, snapshot_date)
);

-- AI predictions log
CREATE TABLE ai_predictions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL,
    device_imei     VARCHAR(20) NOT NULL,
    prediction_type VARCHAR(50) NOT NULL,  -- MAINTENANCE, BREAKDOWN, ANOMALY, DRIVER_RISK

    predicted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    prediction      JSONB NOT NULL,        -- Model output
    confidence      DECIMAL(4,3) NOT NULL, -- 0.000 to 1.000

    -- Outcome tracking
    outcome_at      TIMESTAMPTZ,
    outcome         JSONB,
    was_accurate    BOOLEAN,

    model_version   VARCHAR(50) NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_predictions_org_type ON ai_predictions(org_id, prediction_type, predicted_at DESC);
CREATE INDEX idx_predictions_accuracy ON ai_predictions(prediction_type, was_accurate) WHERE outcome_at IS NOT NULL;
```

#### 9.3 ML Models Specification

**Model 1: Driver Safety Score**

```yaml
model_name: driver_safety_scorer
type: Gradient Boosting (XGBoost)
update_frequency: Daily batch
training_data: 90 days rolling window

features:
  behavioral:
    - harsh_braking_per_100km: float
    - harsh_accel_per_100km: float
    - overspeed_percentage: float  # % of drive time over limit
    - night_driving_ratio: float   # % between 10pm-6am
    - avg_continuous_drive_hours: float

  historical:
    - collision_count_30d: int
    - sos_count_30d: int
    - alarm_count_30d: int
    - score_trend_7d: float  # improving or declining

  contextual:
    - vehicle_type: categorical
    - route_complexity: float  # urban vs highway ratio

output:
  safety_score: int  # 0-100
  risk_factors: list[str]  # ["excessive_speeding", "fatigue_risk"]
  improvement_tips: list[str]

thresholds:
  excellent: 85-100
  good: 70-84
  needs_improvement: 50-69
  high_risk: 0-49
```

**Model 2: Fleet Health Score**

```yaml
model_name: vehicle_health_predictor
type: Random Forest + LSTM (hybrid)
update_frequency: Daily batch
training_data: Full vehicle history

features:
  static:
    - vehicle_age_days: int
    - vehicle_type: categorical
    - manufacturer: categorical (if known)

  telemetry:
    - avg_daily_mileage: float
    - voltage_stability: float  # std dev of readings
    - voltage_trend_7d: float
    - engine_temp_anomalies: int

  maintenance:
    - days_since_service: int
    - km_since_service: int
    - service_adherence_ratio: float  # on-time vs late

  usage_patterns:
    - heavy_load_ratio: float  # inferred from accel patterns
    - harsh_usage_score: float
    - idle_ratio: float

output:
  health_score: int  # 0-100
  predicted_issues:
    - issue_type: str  # "battery", "brakes", "engine"
    - probability: float
    - estimated_days_to_failure: int
    - recommended_action: str

alerts:
  critical: health_score < 30 OR any issue probability > 0.8
  warning: health_score < 50 OR any issue probability > 0.5
```

**Model 3: Anomaly Detection**

```yaml
model_name: fleet_anomaly_detector
type: Isolation Forest + Autoencoder
update_frequency: Real-time (streaming)
training_data: 30 days normal behavior baseline

detection_types:
  location_anomaly:
    features: [lat, lng, time_of_day, day_of_week]
    trigger: Vehicle in unusual location for time

  behavior_anomaly:
    features: [speed_pattern, stop_frequency, route_deviation]
    trigger: Driving pattern deviates from baseline

  fuel_anomaly:
    features: [consumption_rate, sudden_drops, refill_patterns]
    trigger: Unexpected fuel loss (theft indicator)

  usage_anomaly:
    features: [daily_mileage, active_hours, weekend_usage]
    trigger: Unusual usage pattern (possible unauthorized use)

output:
  anomaly_type: str
  severity: float  # 0-1
  description: str
  evidence: list[dict]  # supporting data points
  recommended_action: str
```

#### 9.4 AI Assistant (Chat) Specification

**Architecture:**

```
┌─────────────────────────────────────────────────────────────┐
│                    AI Chat Assistant                         │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  User Query ──► Intent Classifier ──► Query Router           │
│                       │                    │                 │
│                       ▼                    ▼                 │
│              ┌────────────────┐   ┌────────────────┐        │
│              │ Simple Queries │   │ Complex Queries│        │
│              │ (SQL + Rules)  │   │ (LLM + RAG)    │        │
│              └───────┬────────┘   └───────┬────────┘        │
│                      │                    │                 │
│                      ▼                    ▼                 │
│              ┌────────────────────────────────────┐         │
│              │     Response Generator             │         │
│              │  (Natural Language + Charts)       │         │
│              └────────────────────────────────────┘         │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

**Supported Query Types:**

```yaml
simple_queries:  # Direct SQL, no LLM needed
  examples:
    - "How many vehicles are online?"
    - "Show me today's trips for BA-1234"
    - "Which vehicles are overspeeding right now?"
  handler: sql_executor
  response_time: < 500ms

analytical_queries:  # Aggregation + computation
  examples:
    - "What's our fleet's average fuel efficiency this month?"
    - "Compare driver scores between Dhaka and Chittagong branches"
    - "Show me the trend of harsh braking events over 30 days"
  handler: analytics_engine
  response_time: < 2s

predictive_queries:  # ML model inference
  examples:
    - "Which vehicles are likely to need maintenance soon?"
    - "Predict fuel costs for next month"
    - "Which drivers are at high risk of accidents?"
  handler: ml_inference
  response_time: < 3s

complex_queries:  # LLM + RAG for open-ended questions
  examples:
    - "Why is vehicle BA-5678 consuming more fuel than usual?"
    - "What can we do to improve our fleet efficiency?"
    - "Analyze the root cause of increased maintenance costs"
  handler: llm_rag
  response_time: < 10s
```

**API Endpoint:**

```
POST /api/v1/ai/chat
Authorization: Bearer {jwt}

Request:
{
  "message": "Which drivers need safety training?",
  "context": {
    "org_id": "uuid",
    "conversation_id": "uuid",  // for multi-turn
    "filters": {
      "branch_id": "uuid",  // optional
      "date_range": "last_30_days"
    }
  }
}

Response:
{
  "response": {
    "text": "Based on safety scores, 3 drivers need attention:\n1. Driver A (score: 42) - excessive speeding...",
    "data": [
      {"driver": "Driver A", "score": 42, "issues": ["speeding", "harsh_braking"]},
      ...
    ],
    "visualization": {
      "type": "bar_chart",
      "config": { ... }
    },
    "suggested_actions": [
      {"action": "Schedule training", "drivers": ["driver_a_id", ...]},
      {"action": "View detailed reports", "link": "/dashboard/drivers/safety"}
    ]
  },
  "confidence": 0.92,
  "sources": ["driver_daily_metrics", "ai_predictions"],
  "conversation_id": "uuid"
}
```

**LLM Integration (Claude API):**

```python
# ai_service/llm/claude_client.py
from anthropic import Anthropic

class FleetAIAssistant:
    def __init__(self):
        self.client = Anthropic()
        self.model = "claude-sonnet-4-20250514"

    async def analyze_query(self, query: str, context: dict) -> dict:
        # Build context from fleet data
        fleet_context = await self._build_fleet_context(context)

        response = await self.client.messages.create(
            model=self.model,
            max_tokens=1024,
            system="""You are EyeOn AI, a fleet management assistant for Bangladesh.
            You help fleet managers understand their vehicle data, driver performance,
            and make data-driven decisions. Always be specific with numbers and
            actionable with recommendations. Respond in English or Bengali based on
            the user's language preference.""",
            messages=[
                {"role": "user", "content": f"""
                Fleet Context:
                {fleet_context}

                User Query: {query}

                Provide a helpful, data-driven response with specific numbers
                and actionable recommendations.
                """}
            ]
        )

        return self._parse_response(response)
```

#### 9.5 Python ML Service Structure

```
ai_service/
├── Dockerfile
├── requirements.txt
├── pyproject.toml
│
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI app entry
│   ├── config.py               # Settings from env
│   │
│   ├── api/
│   │   ├── __init__.py
│   │   ├── routes/
│   │   │   ├── health.py       # /health, /ready
│   │   │   ├── scores.py       # /scores/driver, /scores/vehicle
│   │   │   ├── predictions.py  # /predict/maintenance, /predict/anomaly
│   │   │   ├── chat.py         # /chat
│   │   │   └── training.py     # /train/trigger (admin only)
│   │   └── dependencies.py     # Auth, DB connections
│   │
│   ├── models/
│   │   ├── __init__.py
│   │   ├── driver_safety.py    # XGBoost model
│   │   ├── vehicle_health.py   # Random Forest + LSTM
│   │   ├── anomaly.py          # Isolation Forest
│   │   └── base.py             # Abstract model class
│   │
│   ├── features/
│   │   ├── __init__.py
│   │   ├── driver_features.py  # Feature extraction
│   │   ├── vehicle_features.py
│   │   └── pipeline.py         # Sklearn pipelines
│   │
│   ├── llm/
│   │   ├── __init__.py
│   │   ├── claude_client.py    # Anthropic API client
│   │   ├── prompts.py          # System prompts
│   │   ├── rag.py              # Retrieval augmented generation
│   │   └── intent.py           # Query classification
│   │
│   ├── data/
│   │   ├── __init__.py
│   │   ├── postgres.py         # SQLAlchemy async
│   │   ├── redis.py            # Feature store client
│   │   └── schemas.py          # Pydantic models
│   │
│   ├── jobs/
│   │   ├── __init__.py
│   │   ├── daily_scoring.py    # Compute daily scores
│   │   ├── model_training.py   # Retrain models
│   │   └── feature_refresh.py  # Update feature store
│   │
│   └── utils/
│       ├── __init__.py
│       ├── logging.py
│       └── metrics.py          # Prometheus metrics
│
├── models/                     # Serialized model files
│   ├── driver_safety_v1.joblib
│   ├── vehicle_health_v1.joblib
│   └── anomaly_detector_v1.joblib
│
├── tests/
│   ├── __init__.py
│   ├── test_models.py
│   ├── test_features.py
│   └── test_api.py
│
└── scripts/
    ├── train_initial_models.py
    └── backfill_features.py
```

#### 9.6 API Endpoints (FastAPI)

```python
# ai_service/app/main.py
from fastapi import FastAPI, Depends, HTTPException
from pydantic import BaseModel

app = FastAPI(title="EyeOn AI Service", version="1.0.0")

# ─────────────────────────────────────────────────────────────
# Health & Readiness
# ─────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "healthy", "models_loaded": True}

# ─────────────────────────────────────────────────────────────
# Scoring Endpoints
# ─────────────────────────────────────────────────────────────

class DriverScoreRequest(BaseModel):
    org_id: str
    device_imei: str
    date: str | None = None  # defaults to today

class DriverScoreResponse(BaseModel):
    device_imei: str
    safety_score: int
    efficiency_score: int
    risk_factors: list[str]
    improvement_tips: list[str]
    trend: str  # "improving", "stable", "declining"

@app.post("/api/v1/scores/driver", response_model=DriverScoreResponse)
async def get_driver_score(req: DriverScoreRequest):
    """Get driver safety and efficiency scores."""
    ...

@app.post("/api/v1/scores/driver/batch")
async def get_driver_scores_batch(org_id: str):
    """Get all driver scores for an organization."""
    ...

class VehicleHealthRequest(BaseModel):
    org_id: str
    device_imei: str

class VehicleHealthResponse(BaseModel):
    device_imei: str
    health_score: int
    predicted_issues: list[dict]
    days_to_next_service: int
    recommended_actions: list[str]

@app.post("/api/v1/scores/vehicle", response_model=VehicleHealthResponse)
async def get_vehicle_health(req: VehicleHealthRequest):
    """Get vehicle health score and predictions."""
    ...

# ─────────────────────────────────────────────────────────────
# Prediction Endpoints
# ─────────────────────────────────────────────────────────────

@app.post("/api/v1/predict/maintenance")
async def predict_maintenance(org_id: str, days_ahead: int = 30):
    """Predict which vehicles will need maintenance in N days."""
    ...

@app.post("/api/v1/predict/anomalies")
async def detect_anomalies(org_id: str, hours_back: int = 24):
    """Detect anomalies in fleet behavior."""
    ...

# ─────────────────────────────────────────────────────────────
# AI Chat
# ─────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str
    conversation_id: str | None = None
    language: str = "en"  # "en" or "bn"

class ChatResponse(BaseModel):
    text: str
    data: dict | None = None
    visualization: dict | None = None
    suggested_actions: list[dict] = []
    conversation_id: str

@app.post("/api/v1/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, org_id: str = Depends(get_org_from_token)):
    """AI assistant chat endpoint."""
    ...

# ─────────────────────────────────────────────────────────────
# Admin / Training
# ─────────────────────────────────────────────────────────────

@app.post("/api/v1/admin/train/{model_name}")
async def trigger_training(model_name: str, admin_key: str = Depends(verify_admin)):
    """Trigger model retraining (admin only)."""
    ...

@app.get("/api/v1/admin/models")
async def list_models(admin_key: str = Depends(verify_admin)):
    """List deployed models and versions."""
    ...
```

#### 9.7 Integration with Spring Boot Backend

```java
// backend/src/main/java/com/webinnovation/eyeon/service/AiService.java
@Service
@RequiredArgsConstructor
@Slf4j
public class AiService {

    private final WebClient aiServiceClient;  // Points to Python service
    private final RedisTemplate<String, Object> redis;

    /**
     * Get driver safety score (cached for 1 hour).
     */
    public Mono<DriverScore> getDriverScore(String imei) {
        String cacheKey = "ai:score:driver:" + imei;

        // Check cache first
        DriverScore cached = (DriverScore) redis.opsForValue().get(cacheKey);
        if (cached != null) {
            return Mono.just(cached);
        }

        return aiServiceClient.post()
            .uri("/api/v1/scores/driver")
            .bodyValue(Map.of("device_imei", imei))
            .retrieve()
            .bodyToMono(DriverScore.class)
            .doOnNext(score -> {
                redis.opsForValue().set(cacheKey, score, Duration.ofHours(1));
            });
    }

    /**
     * AI Chat - proxy to Python service with org context.
     */
    public Mono<ChatResponse> chat(UUID orgId, String message, String conversationId) {
        return aiServiceClient.post()
            .uri("/api/v1/chat")
            .header("X-Org-Id", orgId.toString())
            .bodyValue(Map.of(
                "message", message,
                "conversation_id", conversationId
            ))
            .retrieve()
            .bodyToMono(ChatResponse.class);
    }

    /**
     * Get vehicles predicted to need maintenance.
     */
    public Mono<List<MaintenancePrediction>> predictMaintenance(UUID orgId, int daysAhead) {
        return aiServiceClient.post()
            .uri(uriBuilder -> uriBuilder
                .path("/api/v1/predict/maintenance")
                .queryParam("org_id", orgId)
                .queryParam("days_ahead", daysAhead)
                .build())
            .retrieve()
            .bodyToFlux(MaintenancePrediction.class)
            .collectList();
    }
}
```

#### 9.8 Training Pipeline

```yaml
# Scheduled jobs for model training and scoring

daily_scoring_job:
  schedule: "0 2 * * *"  # 2 AM daily (after midnight data settles)
  tasks:
    - name: compute_driver_daily_metrics
      query: |
        INSERT INTO driver_daily_metrics (...)
        SELECT ... FROM locations, alarms, trips
        WHERE date = CURRENT_DATE - 1

    - name: compute_vehicle_health_snapshots
      query: |
        INSERT INTO vehicle_health_snapshots (...)
        SELECT ... FROM devices, locations, maintenance_logs
        WHERE snapshot_date = CURRENT_DATE

    - name: run_safety_scoring
      endpoint: POST /api/v1/scores/driver/batch

    - name: run_health_scoring
      endpoint: POST /api/v1/scores/vehicle/batch

    - name: run_anomaly_detection
      endpoint: POST /api/v1/predict/anomalies

    - name: generate_predictions
      endpoint: POST /api/v1/predict/maintenance

weekly_training_job:
  schedule: "0 3 * * SUN"  # Sunday 3 AM
  tasks:
    - name: retrain_driver_safety_model
      endpoint: POST /api/v1/admin/train/driver_safety

    - name: retrain_vehicle_health_model
      endpoint: POST /api/v1/admin/train/vehicle_health

    - name: update_anomaly_baseline
      endpoint: POST /api/v1/admin/train/anomaly_detector

    - name: validate_model_accuracy
      script: scripts/validate_predictions.py
```

#### 9.9 Docker Compose Addition

```yaml
# Add to docker-compose.prod.yml

services:
  # ... existing services ...

  ai-service:
    build:
      context: ./ai_service
      dockerfile: Dockerfile
    container_name: eyeon-ai
    restart: unless-stopped
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}
      REDIS_URL: redis://redis:6379/1
      ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY}
      MODEL_PATH: /app/models
      LOG_LEVEL: INFO
    volumes:
      - ai_models:/app/models
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    # Internal only - accessed via backend
    expose:
      - "8000"

volumes:
  ai_models:
```

#### 9.10 Environment Variables

```bash
# Add to .env for AI service

# Anthropic Claude API (for AI Chat)
ANTHROPIC_API_KEY=sk-ant-...

# AI Service config
AI_SERVICE_URL=http://ai-service:8000
AI_MODEL_DRIVER_SAFETY=driver_safety_v1
AI_MODEL_VEHICLE_HEALTH=vehicle_health_v1
AI_MODEL_ANOMALY=anomaly_v1

# Feature store (Redis DB 1)
AI_REDIS_DB=1
AI_FEATURE_TTL_HOURS=24

# Training config
AI_TRAINING_MIN_SAMPLES=1000
AI_TRAINING_WINDOW_DAYS=90
```

#### 9.11 Frontend Integration

```typescript
// frontend/src/lib/ai.ts

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  data?: Record<string, unknown>;
  visualization?: ChartConfig;
  suggestedActions?: Array<{ action: string; link?: string }>;
}

export interface DriverScore {
  deviceImei: string;
  safetyScore: number;
  efficiencyScore: number;
  riskFactors: string[];
  improvementTips: string[];
  trend: 'improving' | 'stable' | 'declining';
}

export interface VehicleHealth {
  deviceImei: string;
  healthScore: number;
  predictedIssues: Array<{
    issueType: string;
    probability: number;
    estimatedDaysToFailure: number;
    recommendedAction: string;
  }>;
  daysToNextService: number;
}

// API calls
export async function sendChatMessage(message: string, conversationId?: string): Promise<ChatMessage> {
  const res = await api.post('/ai/chat', { message, conversationId });
  return res.data;
}

export async function getDriverScore(imei: string): Promise<DriverScore> {
  const res = await api.get(`/ai/scores/driver/${imei}`);
  return res.data;
}

export async function getFleetHealthSummary(): Promise<{
  averageScore: number;
  vehiclesAtRisk: number;
  upcomingMaintenance: number;
}> {
  const res = await api.get('/ai/fleet/health-summary');
  return res.data;
}
```

#### 9.12 Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Driver score accuracy | >85% | Compare predicted risk vs actual incidents |
| Maintenance prediction | >70% precision | Predicted issues that occurred within window |
| Anomaly detection | <5% false positive | User feedback on alerts |
| Chat response time | <3s (simple), <10s (complex) | P95 latency |
| Chat accuracy | >90% user satisfaction | Thumbs up/down feedback |
| Model freshness | <7 days | Time since last training |
| Feature latency | <100ms | Redis feature store reads |

### Phase 10 — Enhanced Tracking & Maps (Month 7–8)

**Goal:** Rich map experience with contextual data overlays.

- [ ] **3D Map View** — building extrusion, terrain (Mapbox GL JS 3D features or Google 3D tiles)
- [ ] **Traffic Overlay** — real-time traffic data on routes (Google Traffic API)
- [ ] **Weather Integration** — weather conditions at vehicle locations, severe weather alerts
- [ ] **ETA Calculations** — accurate arrival time based on traffic, driver behavior, historical patterns
- [x] **Street View Integration** — click location to see Google Street View  
      ↳ link-out only: the vehicle popup's Street view action opens Google Maps in a new tab, it is not an embedded panorama
- [ ] **Historical Traffic Playback** — replay trips with traffic conditions at the time

**Exit criteria:** User views 3D map with traffic overlay, sees ETA for in-progress deliveries.

### Phase 11 — Logistics & Delivery (Month 8–9)

**Goal:** Full logistics and last-mile delivery management.

- [ ] **ePOD (Electronic Proof of Delivery)** — driver app captures signature, photo, timestamp at delivery
- [ ] **QR Code Delivery Verification** — scan package QR to confirm delivery
- [ ] **Shipment Tracking** — end-to-end package tracking with customer-facing tracking page
- [ ] **Route Optimization** — multi-stop route planning with traffic-aware sequencing
- [ ] **Delivery Time Windows** — schedule deliveries, alert on late arrivals
- [ ] **Customer Notifications** — SMS/WhatsApp alerts for "Driver is 10 minutes away"

**Exit criteria:** Delivery driver completes delivery with ePOD, customer receives notification and can track.

### Phase 12 — IoT & Hardware Integration (Month 9–10)

**Goal:** Connect additional sensors and hardware for comprehensive telematics.

- [ ] **Temperature Sensors** — cold chain monitoring for pharma/food logistics (BLE or wired sensors)
- [ ] **Door Sensors** — cargo door open/close alerts with location
- [ ] **RFID Driver ID** — driver swipe to start vehicle, automatic driver assignment  
      ↳ `PacketType.RFID` (0x17) is defined but `Gt06Handler` has no case for it, so swipes are dropped
- [ ] **Dashcam Integration** — live streaming, event-triggered recording, AI incident detection
- [ ] **BLE Beacon Support** — asset tracking within vehicles, trailer attachment detection
- [ ] **OBD-II Integration** — direct vehicle diagnostics, DTC codes, real-time engine data

**Hardware partnerships required.** API-first design for third-party sensor integration.

**Exit criteria:** Temperature alert triggers for cold chain vehicle, dashcam footage accessible after harsh braking event.

### Phase 13 — Enterprise & Security (Month 10–11)

**Goal:** Enterprise-grade security and white-label capabilities.

- [ ] **White Label Platform** — custom branding, domain, logo for resellers
- [ ] **Multi-Company Management** — parent company oversees subsidiaries, consolidated reporting
- [ ] **Enhanced API** — GraphQL API, webhooks, rate limiting tiers, API key management
- [ ] **Advanced Audit Logs** — detailed action logging, compliance reports, data export  
      ↳ **partial** — `audit_log`, `AuditController` and `/dashboard/audit-log` exist; no compliance reports and no export endpoint
- [ ] **2FA (Two-Factor Authentication)** — SMS/authenticator app for all users
- [ ] **Biometric Login** — fingerprint/face ID on mobile app
- [ ] **Device Binding** — lock app to specific devices, prevent unauthorized access
- [ ] **Role-Based Permissions** — granular permissions (view-only, edit, admin per feature)  
      ↳ **partial** — three fixed roles (SUPER_ADMIN / ORG_ADMIN / ORG_USER) plus per-user device assignments (V8); no per-feature granularity

**Exit criteria:** Reseller deploys white-label instance, enterprise client passes security audit.

### Phase 14 — EV, Specialty & Innovation (Month 11–12+)

**Goal:** Future-proof platform with EV support and innovative features.

**EV Fleet Support:**
- [ ] **EV Battery Monitoring** — state of charge, battery health, range estimation
- [ ] **Charging Station Integration** — find nearby chargers, charging session tracking
- [ ] **Range Anxiety Alerts** — warn when range insufficient to reach destination
- [ ] **Charging Cost Tracking** — kWh consumed, cost per charge, comparison to fuel

**Specialty Modes:**
- [ ] **School Bus Tracking** — parent app, stop arrival notifications, student RFID check-in
- [ ] **Family Mode** — simplified UI for personal vehicle tracking, teen driver monitoring
- [ ] **Carbon Footprint Report** — CO2 emissions per vehicle/fleet, sustainability metrics

**Innovation Features:**
- [ ] **Gamification** — driver leaderboards, safety badges, fuel efficiency challenges, rewards
- [ ] **Android Auto / CarPlay Integration** — in-vehicle display of alerts and navigation
- [ ] **Voice Commands** — "Hey EyeOn, where is vehicle BD-123?"
- [ ] **AR Navigation** — augmented reality directions for drivers (experimental)

**Exit criteria:** EV fleet operational with charging tracking, school parents receive bus arrival notifications.

---

### Feature Priority Matrix

| Priority | Category | Features | Business Impact |
|----------|----------|----------|-----------------|
| **P0** (Must Have) | Core | Phases 1–6 | Launch readiness |
| **P1** (High) | Fleet Ops | Phase 7 (Fleet Dashboard, Groups, Driver) | Enterprise sales |
| **P1** (High) | Cost Savings | Phase 8 (Fuel, Maintenance) | Clear ROI for customers |
| **P2** (Medium) | AI | Phase 9 (Scores, Predictions, Assistant) | Differentiation |
| **P2** (Medium) | Logistics | Phase 11 (ePOD, Shipment) | New market segment |
| **P3** (Low) | Enhanced UX | Phase 10 (3D, Traffic, Weather) | User delight |
| **P3** (Low) | Enterprise | Phase 13 (White Label, API) | Reseller channel |
| **P4** (Future) | Innovation | Phase 14 (EV, Gamification, AR) | Market leadership |

---

## 17. Testing Strategy

### 17.1 Unit Tests (mandatory for these areas)

- **Protocol parser:** for every variant (V1.8, V3, V4, 4G), at minimum: login, location, heartbeat, alarm, command reply. Use real packet captures from the Concox doc as fixtures.
- **CRC-ITU:** assert known-good CRCs from doc examples
- **Coordinate decoding:** assert lat/lng for each variant against doc-provided examples
- **GeofenceService.evaluate:** test ENTER/EXIT transitions, no double-fire
- **Trip detection:** test start/end conditions

### 17.2 Integration Tests

- Embedded Postgres + Testcontainers
- Full pipeline test: simulator sends packet → Netty → DB → REST returns
- WebSocket subscription test: connect, subscribe, expect message after publish

### 17.3 Load Test

- Python `simulate_device.py` to spawn N concurrent device sessions sending at realistic rates
- Target: 1000 simultaneous devices on a single t3.medium with p99 latency < 100ms

### 17.4 Manual Test Checklist (pre-release)

- Real GT06 device end-to-end on production
- Real bKash sandbox payment
- Real SSL Wireless SMS to actual phone number
- Bengali UI on Android Chrome (font rendering)
- WebSocket reconnect after network drop

---

## 18. Common Pitfalls — Read Before Coding

0. **Packets that arrive before the login lookup finishes are queued, not dropped (fixed 2026-09-21).** `handleLogin` ACKs at once and resolves the IMEI off the event loop; until 2026-09-21 any location/alarm/heartbeat arriving in that window was ACKed and discarded, so the first location of every session was lost (live: 6 of 9 stored) and an SOS sent right after login never reached anyone. Now each connection gets a `netty/LoginGate` at login: packets submitted before the lookup finishes wait (bounded, 64) and are released in arrival order as one task; an unknown tracker's queue is discarded as before; the gate is resolved in a `finally`, so a failing lookup cannot strand packets. **New packet handlers must go through `gateOf(ctx).submit(...)`**, not read `REGISTERED_KEY`/`IMEI_KEY` directly. Tests: `LoginGateTest`, `Gt06HandlerLoginRaceTest` (slow lookup + location + SOS with real frames). Live after the fix: 9 of 9 stored, and an SOS sent as the first packet after login is stored as CRITICAL.

1. **CRC-ITU is not standard CRC-16.** Use the polynomial 0x1021, init 0xFFFF, no reflection, XOR-out 0xFFFF. Verify against the doc examples in section 6.6.

2. **Coordinate encoding differs by variant.** V1.8 uses degrees-minutes × 30000. V3/V4/4G use raw / 1800000. Mixing them up puts your vehicle in the wrong country.

3. **Login response timing.** Devices disconnect after 5 seconds without an ACK. Send the ACK from the Netty channel before any DB lookup. Move all heavy work to a separate executor.

4. **Don't disconnect unregistered IMEIs.** Reply normally to login and heartbeat; flag as unauthorized in app layer. Disconnecting causes reconnect loops that burn the customer's data plan.

5. **GT06 0x79 0x79 frames use 2-byte length.** Both variants must be decoded in the frame splitter or you'll silently drop ICCID/voltage packets.

6. **All times are UTC over the wire and in DB.** Convert to `Asia/Dhaka` only at the display layer.

7. **GT06 password defaults to `123456`.** It's part of every server command (`DYD,123456#`). Customer-changeable but most devices ship with the default.

8. **APN matters more than people think.** Wrong APN = no data = no connection. Bangladesh APNs: `gpinternet` (GP), `internet` (Robi), `blweb` (Banglalink), `gprsunl` (Teletalk).

9. **Multi-tenant filter at the WebSocket gateway.** Never broadcast to all clients and filter in the browser — that's a privacy leak and an instant CVE.

10. **Hot path = no JPA.** `LocationService.saveAndBroadcast` runs on every packet (potentially thousands per second). Use `JdbcTemplate` with prepared statements. JPA's first-level cache and dirty checking will kill you.

11. **Always seed the dashboard from REST first.** WebSocket only delivers new events; an empty map until the first packet arrives is a bad UX.

12. **CRC over what exactly?** From byte 2 (length) through end of serial. Not over start bits. Not over stop bits. Not over the CRC field itself.

13. **`SERVER` SMS format is mode-strict.** `SERVER,1,domain,port,0#` requires a domain. `SERVER,0,IP,port,0#` requires an IP. Mixing the mode flag fails silently.

14. **bKash sandbox tokens expire after 1 hour.** Refresh per request or cache with TTL. Don't share tokens across instances.

15. **Mapbox markers don't auto-rotate with course.** Pass `rotation: course` when creating the marker, and update it on each position change. Forgetting this gives you "vehicles" facing one fixed direction.

---

## 19. Code Style

### 19.1 Java

- Spring Boot conventions
- Lombok `@Value`, `@Data`, `@Builder`, `@RequiredArgsConstructor` — not `@AllArgsConstructor` (forces ordering bugs)
- Records for DTOs (Java 21)
- `var` for local types when obvious; explicit types for public method signatures
- Always write tests for hot paths (protocol decoder, location pipeline)
- Logging: SLF4J, structured with key=value fields

### 19.2 TypeScript

- `strict: true`, `noUnusedLocals`, `noUnusedParameters`
- No `any` — use `unknown` and narrow
- Type imports: `import type { ... }` for type-only imports
- API responses typed in `/types/api.ts` matching backend DTOs exactly

### 19.3 React

- Functional components only, hooks for state
- File naming: `PascalCase.tsx` for components, `camelCase.ts` for utilities
- Tailwind utility-first; one-off CSS modules only when justified
- No prop drilling > 2 levels — extract a context

### 19.4 SQL

- Lowercase keywords (personal preference — adjust if team disagrees, then update doc)
- Snake_case identifiers
- Migrations are immutable once merged — never edit V1 once V2 exists; add V3

### 19.5 Commit Style

- Conventional commits: `feat: add geofence editor`, `fix: correct V1.8 lat decoding`
- One concern per PR
- PR description references CLAUDE.md sections affected

---

## 20. Working with Claude Code in this Repo

### 20.1 Before any task

1. Read this CLAUDE.md (full file, not just the relevant section)
2. Read the section most relevant to the task
3. Check `/docs/GT06_PROTOCOL.md` if working on the protocol layer
4. Check existing tests for conventions

### 20.2 When in doubt

- **Decision not in this doc?** Pause and ask. If the answer is generally useful, update this doc in the same PR.
- **Conflict between this doc and the code?** This doc wins; fix the code OR update this doc explicitly with rationale.

### 20.3 What NOT to do

- Don't introduce new dependencies without checking section 2
- Don't change a Phase 1 component while working on a Phase 4 task
- Don't add features outside the current phase scope; note them as Phase N+1 work
- Don't write JPA entities for time-series tables
- Don't leave `console.log` or `System.out.println` in commits

### 20.4 What TO do

- Write tests alongside code, not after
- When adding a REST endpoint, add the type to `/types/api.ts` AND update `/docs/API.md`
- When adding a DB column, write the migration AND the rollback note in the migration file header
- When fixing a protocol bug, add a unit test with the actual byte stream that broke

---

## 21. References

- Concox GT06 Communication Protocol (V3.0, 2025-07-15) — `/docs/GT06_PROTOCOL.md`
- Traccar source code (Apache License 2.0) for GT06 protocol details — https://github.com/traccar/traccar
- Spring Boot 3.3 reference — https://docs.spring.io/spring-boot/docs/3.3.x/reference/html/
- Netty user guide — https://netty.io/wiki/user-guide-for-4.x.html
- Mapbox GL JS docs — https://docs.mapbox.com/mapbox-gl-js/api/
- bKash Tokenized Checkout — https://developer.bka.sh/docs
- SSL Wireless SMS API — https://smsplus.sslwireless.com/api-doc
- PostGIS reference — https://postgis.net/docs/

---

## 22. Glossary

- **GT06** — Concox's binary GPS tracker protocol; de facto standard for budget Chinese trackers
- **IMEI** — International Mobile Equipment Identity, 15-digit unique device ID
- **ACC** — Accessory line, vehicle ignition status (on/off)
- **APN** — Access Point Name, cellular data configuration
- **LBS** — Location Based Service, cell tower triangulation fallback when GPS is unavailable
- **MCC/MNC/LAC/CellID** — Mobile country / network / area / tower identifiers
- **Geofence** — Geographic boundary that triggers alerts when crossed
- **Heartbeat** — Periodic packet device sends to confirm the TCP connection is alive
- **Hot path** — Code path that runs on every device packet; performance-critical
- **White-label** — Reselling a third-party platform (e.g. GPSWox) under one's own brand; the opposite of EyeOn's owned-stack model

---

## 23. Competitive Positioning

Full teardown lives in [`docs/COMPETITIVE_ANALYSIS.md`](docs/COMPETITIVE_ANALYSIS.md). Summary:

- **Primary competitor: AutoNemo (Autonemo Limited)** — claims 150+ corporate clients, BTRC/VTS/BASSIS certified, iOS + Android apps.
- **They are a GPSWox white-label** (Android pkg `com.autonemovtsgpswox.track`). They rent a generic platform and can't deeply customize it — hence weak reviews on their reskinned UI and no native bKash billing.
- **EyeOn's moat is owning the full stack** (Netty GT06 server → PostGIS → custom dashboard → custom apps). We build what they can't customize: Bengali-first UX, native bKash/Nagad, bespoke corporate self-service.
- **Parity checklist** (match before/around launch): real-time track + route replay, fuel monitoring, geofence alerts, driver behavior, e-lock/immobilization (GT06 `DYD`/`HFYD`), fleet/vertical solutions (bike, school bus, asset). Fuel-sensor hardware and dashcam/video telematics are post-Phase-4 roadmap items.
- **Pricing benchmark:** AutoNemo hardware ৳4,000–9,000 one-time; ~৳500/vehicle/month subscription. EyeOn's ৳200–500/month band is competitive.
- **Non-code blocker for corporate:** BTRC/VTS-type certification is a trust prerequisite for corporate/government fleets — track as a business task.

---

*Last updated: 2026-12-26. Update the date when you change anything substantive.*
