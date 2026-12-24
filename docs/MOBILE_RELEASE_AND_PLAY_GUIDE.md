# Folion Mobile Release, PWA & Google Play Store Guide

This guide documents the production architecture, signing, build pipeline, automatic landing-page APK delivery, iPhone/iPad Progressive Web App (PWA) installation, and Google Play Store submission checklist for **Folion** (`folionz`, package ID `app.folionz.android`).

---

## 1. Architecture Summary

Folion preserves a **single shared Next.js 16 + Supabase + Cloudflare R2 codebase** across all client platforms:

| Platform | Distribution | Technology | Unauthenticated `/` Entry |
| :--- | :--- | :--- | :--- |
| **Desktop, Tablet & Mobile Web Browsers** | `https://folionz.vercel.app/` | Next.js 16 (App Router) | Responsive landing page (`EditorialLandingPage`) with direct Android APK download & iOS PWA guide |
| **Android App** | Signed APK (direct download) + Signed AAB (Google Play Store) | Capacitor 8.6.3 + Gradle (AGP 8.13, JDK 21, API 24–36) | Direct Sign In (`/login`) or Workspace (`/`) |
| **iPhone & iPad App** | Unsigned IPA (sideloading with Sideloadly or AltStore) | Capacitor 8.6.3 + Swift/SwiftUI shell (iOS 15+) | Direct Sign In (`/login`) or Workspace (`/`) |
| **iPhone & iPad PWA** | Installable Standalone PWA (Safari → Add to Home Screen) | Web App Manifest (`app/manifest.ts`) + Static-Only Service Worker (`public/sw.js`) | Direct Sign In (`/login`) or Workspace (`/`) |

### Why Capacitor 8 instead of a React Native rewrite or Next.js static export?

- Folion relies on Next.js Server Actions (`features/*`), SSR auth verification (`proxy.ts` + `lib/supabase/auth.ts`), Brevo transactional email delivery, and authenticated Cloudflare R2 presigned image routes (`/api/assets/*`). A static export (`output: 'export'`) would break these server-only capabilities.
- A React Native rewrite would duplicate Tiptap v3 rich-text editing, Image Occlusion masking, Cloze rendering, and SM-2 spaced repetition with double maintenance cost.
- Capacitor 8 loads the live HTTPS production app (`https://folionz.vercel.app`) inside a hardened Android WebView with a **locally bundled offline fallback shell** (`mobile-shell/offline.html`), native Android Back stack integration, edge-to-edge `StatusBar` theme sync, `Keyboard` scroll assistance, Chrome Custom Tabs for external links, Android App Links deep-linking, and zero backend egress increase.

---

## 2. Android Project & Google Play Compliance Configuration

| Setting | Value | Source |
| :--- | :--- | :--- |
| **Application ID** | `app.folionz.android` | `capacitor.config.ts`, `android/app/build.gradle` |
| **App Name** | `Folion` | `capacitor.config.ts`, `android/app/src/main/res/values/strings.xml` |
| **Min SDK** | Android 7.0 (`minSdkVersion = 24`) | `android/variables.gradle` |
| **Compile & Target SDK** | Android 16 (`compileSdkVersion = 36`, `targetSdkVersion = 36`) | `android/variables.gradle` |
| **16 KB Memory Page Size** | Compliant (pure Java/Kotlin + AndroidX; zero unaligned native `.so` libraries) | Verified against built APK/AAB |
| **Permissions** | `INTERNET`, `ACCESS_NETWORK_STATE` only | `android/app/src/main/AndroidManifest.xml` |
| **Cleartext HTTP** | Disabled (`usesCleartextTraffic="false"`, `network_security_config.xml`) | `AndroidManifest.xml`, `res/xml/network_security_config.xml` |
| **Auto Backup** | Disabled (`allowBackup="false"`, `data_extraction_rules.xml`) | `AndroidManifest.xml`, `res/xml/data_extraction_rules.xml` |
| **Production WebView Debugging** | Disabled (`WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)`) | `MainActivity.java`, `capacitor.config.ts` |
| **Code Shrinking** | R8 enabled (`minifyEnabled true`, `shrinkResources true`) | `android/app/build.gradle`, `proguard-rules.pro` |
| **In-App & Web Account Deletion** | `Settings → Account → Delete account` AND public `https://folionz.vercel.app/delete-account` | `features/auth/actions.ts`, `app/(workspace)/settings/page.tsx`, `app/delete-account/page.tsx` |

---

## 3. Signing, Keystore Security & Automatic APK Updates on Deploy

### Never Commit Signing Credentials
The following paths are strictly ignored in `.gitignore`:
- `android/keystore/` (contains `folion-upload.jks`)
- `android/keystore.properties`
- `android/local.properties`
- `*.jks`, `*.keystore`, `*.apk`, `*.aab`

**Back up `android/keystore/folion-upload.jks` and `android/keystore.properties` in an encrypted password manager immediately.** Losing your upload keystore makes updating an existing signed Android install impossible without an upload key reset via Google Play Console.

### Enabling Automatic Landing-Page APK Updates (GitHub Actions)

Every push to `main` runs `.github/workflows/android-release.yml`, which compiles, signs, verifies (`apksigner verify` + `jarsigner -verify`), and publishes the rolling **`android-latest`** GitHub Release (`folion-android-latest.apk` + `android-release.json`). The landing page's **Download for Android** button (`/api/download/android`) dynamically resolves this rolling release with 60-second caching and **zero Supabase queries**.

To activate automatic signed builds on GitHub Actions, add these **4 Repository Secrets** under **GitHub → Repository → Settings → Secrets and variables → Actions**:

1. `ANDROID_KEYSTORE_BASE64`: Base64-encoded contents of `android/keystore/folion-upload.jks`:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("android\keystore\folion-upload.jks")) | Set-Clipboard
   ```
2. `ANDROID_KEYSTORE_PASSWORD`: Value of `storePassword` from local `android/keystore.properties`
3. `ANDROID_KEY_ALIAS`: Value of `keyAlias` (`folion-upload`)
4. `ANDROID_KEY_PASSWORD`: Value of `keyPassword` from local `android/keystore.properties`

> **Optional override:** If you ever host the signed APK on a custom CDN instead of GitHub Releases, set `ANDROID_APK_DOWNLOAD_URL` (HTTPS) in Vercel environment variables.

---

## 4. Building Locally (Windows / macOS / Linux)

Prerequisites:
- **Node.js 20+**
- **JDK 21** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME`) with `platform-tools`, `platforms;android-36`, and `build-tools;36.0.0`
- Local `android/keystore.properties` (copied from `android/keystore.properties.example`)

```powershell
# 1. Regenerate official icons & sync Capacitor shell
npm run assets:mobile
npm run cap:sync

# 2. Build signed release APK & Play Store AAB
cd android
.\gradlew.bat assembleRelease bundleRelease
```

Outputs:
- Signed APK (direct sideloading): `android/app/build/outputs/apk/release/app-release.apk`
- Signed AAB (Google Play Console): `android/app/build/outputs/bundle/release/app-release.aab`

Verify signatures locally:
```powershell
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --verbose --print-certs android\app\build\outputs\apk\release\app-release.apk
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify android\app\build\outputs\bundle\release\app-release.aab
```

---

## 5. iPhone & iPad Progressive Web App (PWA) Installation

Apple Safari natively supports installing Folion directly to the Home Screen without an `.ipa` file or App Store sideloading:
1. Open `https://folionz.vercel.app/` in **Safari** on iPhone or iPad.
2. Tap the **Share** icon.
3. Tap **Add to Home Screen**, then **Add**.
4. Open **Folion** from the Home Screen — it launches in standalone full-screen mode (`/?source=pwa`), bypassing the desktop landing page straight to Sign In or Workspace.

### iPhone & iPad App (IPA)

`.github/workflows/ios-release.yml` builds `Folionz-iOS.ipa` whenever the native shell changes and publishes it to the `ios-latest` GitHub Release from `main`. Web changes reach the app without a new IPA.

The IPA is unsigned because signing needs an Apple account. iOS cannot install it by tapping the file; it has to be signed first:

1. On a computer, install **Sideloadly** or **AltStore**.
2. Connect the iPhone or iPad and open `Folionz-iOS.ipa` in that tool. Sign in with your own Apple ID.
3. On the device, open **Settings → General → VPN & Device Management** and trust the developer profile.
4. On iOS 16 or later, turn on **Settings → Privacy & Security → Developer Mode**.

With a free Apple ID the app stops opening after 7 days until it is refreshed. An Apple Developer Program membership is needed for TestFlight or the App Store; add signing to the workflow at that point.

Study progress is stored per device, so the app starts empty even for someone who already uses the PWA. Move it with **Export local progress** and **Import local progress** in Settings.

### Offline Study & Service Worker (`public/sw.js`)
- Registered in browsers, the installed PWA, **and the Android and iOS apps**, so the workspace opens without a connection.
- Caches immutable static bundles (`/_next/static/*`), brand icons, `/manifest.webmanifest`, `/offline`, and the signed-in workspace pages (Home, Subjects, Reviewers, Flashcards, Memorize, Quiz, Mistakes, Bookmarks, Settings, plus reviewer, subject and topic pages). Pages are network-first; the saved copy is shown offline or after 8 seconds without a response.
- While online, `components/pwa/offline-access-manager.tsx` downloads the 50 most recently updated reviewers, every topic's questions and flashcards (IndexedDB), and the pages above. Settings → Cache & device storage shows the status and has **Download now**.
- **Never** caches `/api/*`, `/auth/*`, RSC requests, Server Actions, signed Cloudflare R2 image URLs, or redirects (a signed-out visit bounced to `/login` is never saved).
- Automatically clears all Service Worker caches and the IndexedDB content cache on Sign Out and Account Deletion.

### Offline Is Read-Only (`lib/offline/study-actions.ts`)
- Offline, learners can read downloaded reviewers and use Practice Quiz, Flashcards and Memorize. Study progress (quiz history, mistakes, bookmarks, flashcard ratings) stays on the device as before.
- Adding, editing and deleting are not available offline. Client code imports the study server actions through `lib/offline/study-actions.ts`, which returns a clear "You're offline…" error instead of calling the server. Every control that adds, edits or deletes (and Smart Import links) carries `data-requires-online`; while offline `NetworkStatusBanner` sets `html[data-offline]` and a rule in `app/globals.css` hides them. An editor already open when the connection drops shows a notice (`components/ui/offline-edit-notice.tsx`).
- Not available offline: Smart Import and image uploads (both say so), and account settings.

---

## 6. Google Play Console Submission Checklist (Owner-Controlled Steps)

The following steps must be completed by the app owner inside **Google Play Console** before production rollout:

1. **Google Play Developer Account & App Creation**:
   - Create the app entry for **Folion** (`app.folionz.android`) in Google Play Console.
   - Enroll in **Play App Signing** (required for new apps) and upload the signed `.aab` (`app-release.aab`).
   - Once Play App Signing issues the **App signing key certificate SHA-256 fingerprint**, append it to `public/.well-known/assetlinks.json` alongside the upload certificate fingerprint so Android App Links verify automatically for Play Store installs as well as direct APK installs.
2. **Privacy Policy & Account Deletion URLs**:
   - **Privacy Policy URL**: `https://folionz.vercel.app/privacy`
   - **Account Deletion URL**: `https://folionz.vercel.app/delete-account`
   - **Terms & Conditions URL**: `https://folionz.vercel.app/terms`
3. **Data Safety Form Declaration**:
   - **Personal info — Email address**: Collected for Account Management & App Functionality (encrypted in transit; user-deletable).
   - **User-generated content — Study notes, questions, flashcards, uploaded photos**: Collected for App Functionality (encrypted in transit; stored privately per account; user-deletable).
   - **Data sold or shared for advertising / third-party analytics**: **No**.
   - **Account deletion supported**: **Yes** (both in-app under `Settings → Account → Delete account` and on web at `/delete-account`).
4. **App Access (Reviewer Credentials)**:
   - Because Folion requires authentication, provide a dedicated non-admin reviewer demo account (verified email + password) in **Play Console → App content → App access** with sample study materials so Google Play reviewers can inspect all features.
5. **Content Rating & Target Audience**:
   - Complete the IARC questionnaire (Education / study utility; no user-to-user public chat, no ads, no in-app purchases).
6. **Store Listing Assets**:
   - App icon (512×512 PNG — official `public/icons/icon-512.png`), 1024×500 feature graphic, and real phone/tablet screenshots captured from the live Folion workspace.
7. **Closed Testing (Personal Developer Accounts)**:
   - New personal Google Play developer accounts created after Nov 2023 must complete Google Play's closed testing requirement before requesting production access.

> **Important Note on Store Review & Play Protect**: Proper release signing, target API 36 compliance, minimal permissions, HTTPS-only transport, and self-service account deletion fulfill technical readiness requirements, but Google Play review approval and Play Protect reputation depend on Google's automated and human review systems after Play Console submission. Never instruct users to disable Google Play Protect.
