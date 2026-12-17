import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import {
  extractEntrySignalsFromHeaders,
  FOLION_ANDROID_UA_TOKEN,
  PWA_START_SOURCE_PARAM,
  resolveUnauthenticatedRootSurface,
} from "@/lib/routing/entry-policy";
import {
  BUNDLED_ANDROID_RELEASE,
  formatApkFileSize,
  isNewerAndroidRelease,
  parseGitHubReleaseToAndroidInfo,
} from "@/lib/mobile/android-release";
import { deleteAccountSchema } from "@/lib/validation/schemas";
import { BackNavigationStack } from "@/hooks/use-back-navigation-layer";
import { LEGAL_DOCUMENTS } from "@/lib/legal/policies";

const ROOT = path.resolve(__dirname, "..");

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("Android & installed iPhone/iPad PWA entry routing policy", () => {
  it("routes FolionAndroidApp user-agent directly to /login regardless of desktop-like UA flags", () => {
    const decision = resolveUnauthenticatedRootSurface({
      userAgent: `Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 ${FOLION_ANDROID_UA_TOKEN}/1.0`,
      secChUaMobile: "?0",
    });

    expect(decision).toEqual({
      surface: "login",
      reason: "native-app-shell-ua",
    });
  });

  it("routes installed iPhone/iPad PWA start_url (?source=pwa) directly to /login even on iPadOS desktop-class UA", () => {
    const headers = new Headers({
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
      "sec-ch-ua-mobile": "?0",
    });

    const signals = extractEntrySignalsFromHeaders(
      headers,
      null,
      PWA_START_SOURCE_PARAM
    );

    expect(resolveUnauthenticatedRootSurface(signals)).toEqual({
      surface: "login",
      reason: "installed-pwa-start-url",
    });
  });

  it("shows the responsive landing page on ordinary desktop, mobile phone, and iPad browsers without PWA source or app-shell cookie", () => {
    const browserUAs = [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    ];

    for (const ua of browserUAs) {
      const headers = new Headers({
        "user-agent": ua,
        "sec-ch-ua-mobile": ua.includes("Mobile") ? "?1" : "?0",
      });
      const signals = extractEntrySignalsFromHeaders(headers, null, null);
      expect(resolveUnauthenticatedRootSurface(signals)).toEqual({
        surface: "landing",
        reason: "web-browser",
      });
    }
  });
});

describe("Native Android Back button integration with BackNavigationStack", () => {
  it("unwinds nested sheets/dialogs in LIFO order and respects dirty-editor 'stay' guards", () => {
    const pushed: string[] = [];
    const popped: Array<string | undefined> = [];
    const stack = new BackNavigationStack({
      pushSentinel: (id) => {
        pushed.push(id);
        return true;
      },
      popSentinel: (id) => {
        popped.push(id);
        return true;
      },
    });
    const closed: string[] = [];
    let guardBlocks = true;

    stack.register("base-sheet", () => {
      closed.push("base-sheet");
    });
    stack.register("editor", () => {
      if (guardBlocks) {
        closed.push("prompt-unsaved");
        return "stay";
      }
      closed.push("editor-closed");
    });

    expect(stack.depth).toBe(2);

    // First Back press hits dirty editor guard -> keeps layer open
    expect(stack.handleNativeBack()).toBe(true);
    expect(closed).toEqual(["prompt-unsaved"]);
    expect(stack.depth).toBe(2);

    // Once user confirms discard -> Back closes editor layer
    guardBlocks = false;
    expect(stack.handleNativeBack()).toBe(true);
    expect(closed).toEqual(["prompt-unsaved", "editor-closed"]);
    expect(stack.depth).toBe(1);

    // Next Back press closes base sheet
    expect(stack.handleNativeBack()).toBe(true);
    expect(closed).toEqual(["prompt-unsaved", "editor-closed", "base-sheet"]);
    expect(stack.depth).toBe(0);

    // Empty stack returns false so NativeAppBridge can fall back to history.back / minimizeApp
    expect(stack.handleNativeBack()).toBe(false);
    expect(pushed).toEqual(["base-sheet", "editor"]);
    expect(popped.length).toBeGreaterThanOrEqual(2);
  });
});

describe("PWA Manifest, Service Worker & Mobile Icon Assets", () => {
  it("exposes a valid standalone web app manifest with official icons and ?source=pwa start_url", () => {
    const m = manifest();
    expect(m.name).toContain("Folionz");
    expect(m.short_name).toBe("Folionz");
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe(`/?source=${PWA_START_SOURCE_PARAM}`);
    expect(Array.isArray(m.icons)).toBe(true);
    expect(m.icons?.some((icon) => icon.sizes === "192x192")).toBe(true);
    expect(m.icons?.some((icon) => icon.sizes === "512x512")).toBe(true);
    expect(m.icons?.some((icon) => icon.purpose === "maskable")).toBe(true);

    // Verify all declared public icon files exist on disk
    for (const icon of m.icons ?? []) {
      const filePath = path.join(ROOT, "public", icon.src.replace(/^\//, ""));
      expect(fs.existsSync(filePath)).toBe(true);
    }
    expect(
      fs.existsSync(path.join(ROOT, "public/icons/apple-touch-icon-180.png"))
    ).toBe(true);
  });

  it("keeps Service Worker caching to bundles and workspace pages (never /api, /auth, RSC payloads or redirects)", () => {
    const sw = readRepoFile("public/sw.js");
    expect(sw).toContain('pathname.startsWith("/api/")');
    expect(sw).toContain('pathname.startsWith("/auth/")');
    expect(sw).toContain('request.headers.get("RSC")');
    expect(sw).toContain('request.headers.get("Next-Action")');
    expect(sw).toContain("CLEAR_RUNTIME_CACHES");
    expect(sw).toContain('"/offline"');
    expect(sw).toContain('"/icons/folionz-splash-logo.png"');
    // Immutable Next.js bundles, brand assets, and the signed-in workspace pages
    expect(sw).toContain('pathname.startsWith("/_next/static/")');
    expect(sw).toContain("function isOfflinePagePath");
    expect(sw).toContain("response.redirected");
  });
});

describe("Android Capacitor project hardening & Play Store compliance invariants", () => {
  it("enforces HTTPS-only Capacitor config with production debugging disabled and offline fallback", () => {
    const capConfig = readRepoFile("capacitor.config.ts");
    expect(capConfig).toContain('appId: "app.folionz.android"');
    expect(capConfig).toContain('appName: "Folionz"');
    expect(capConfig).toContain('url: PRODUCTION_URL');
    expect(capConfig).toContain('https://folionz.vercel.app');
    expect(capConfig).toContain("cleartext: false");
    expect(capConfig).toContain("allowMixedContent: false");
    expect(capConfig).toContain("webContentsDebuggingEnabled: false");
    expect(capConfig).toContain('errorPath: "offline.html"');
    expect(capConfig).toContain(`appendUserAgent: "${FOLION_ANDROID_UA_TOKEN}/1.0"`);
    expect(capConfig).toContain('insetsHandling: "disable"');
    // Must never hardcode a dark WebView/Splash background that causes black flashes in Light Mode
    expect(capConfig).not.toContain("#0E0E11");

    const syncedCapJsonPath = path.join(
      ROOT,
      "android/app/src/main/assets/capacitor.config.json"
    );
    if (fs.existsSync(syncedCapJsonPath)) {
      expect(fs.readFileSync(syncedCapJsonPath, "utf8")).not.toContain("#0E0E11");
    }

    const stringsXml = readRepoFile("android/app/src/main/res/values/strings.xml");
    expect(stringsXml).toContain('<string name="app_name">Folionz</string>');
    expect(stringsXml).toContain('<string name="title_activity_main">Folionz</string>');

    // Offline screens must never include broken external/file <img> elements
    const mobileOffline = readRepoFile("mobile-shell/offline.html");
    const pwaOffline = readRepoFile("app/offline/page.tsx");
    expect(mobileOffline).not.toMatch(/<img\b/i);
    expect(mobileOffline).toContain("Unable to reach Folionz");
    expect(pwaOffline).not.toContain("BrandMark");
    expect(pwaOffline).not.toMatch(/<img\b/i);
    expect(pwaOffline).toContain("This page isn&apos;t saved yet");
  });

  it("targets Android 16 (API 36), minSdk 24, minimal permissions, no cleartext, no backup, and BuildConfig.DEBUG guard", () => {
    const vars = readRepoFile("android/variables.gradle");
    expect(vars).toContain("minSdkVersion = 24");
    expect(vars).toContain("compileSdkVersion = 36");
    expect(vars).toContain("targetSdkVersion = 36");

    const manifestXml = readRepoFile("android/app/src/main/AndroidManifest.xml");
    const permissions = Array.from(
      manifestXml.matchAll(/<uses-permission\s+android:name="([^"]+)"/g),
      (m) => m[1]
    );
    expect(permissions.sort()).toEqual([
      "android.permission.ACCESS_NETWORK_STATE",
      "android.permission.INTERNET",
    ]);
    expect(manifestXml).toContain('android:allowBackup="false"');
    expect(manifestXml).toContain('android:usesCleartextTraffic="false"');
    expect(manifestXml).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    expect(manifestXml).toContain('android:windowSoftInputMode="adjustResize"');

    const netSec = readRepoFile(
      "android/app/src/main/res/xml/network_security_config.xml"
    );
    expect(netSec).toContain('cleartextTrafficPermitted="false"');

    const mainActivity = readRepoFile(
      "android/app/src/main/java/app/folionz/android/MainActivity.java"
    );
    expect(mainActivity).toContain(
      "WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)"
    );
    expect(mainActivity).toContain("setAllowFileAccess(false)");
    expect(mainActivity).toContain("setAllowUniversalAccessFromFileURLs(false)");
    expect(mainActivity).toContain("MIXED_CONTENT_NEVER_ALLOW");
    expect(mainActivity).toContain("SplashScreen.installSplashScreen(this)");
    expect(mainActivity).toContain("attachNativeBrandIntro");
    expect(mainActivity).toContain("R.drawable.folionz_splash_logo");
    expect(mainActivity).toContain("LogoLightingSweepView");
    expect(mainActivity).toContain("coldLaunchIntroCompleted");
    expect(mainActivity).toContain("syncThemeWithPreference");
    expect(mainActivity).toContain("dismissToTarget");
    expect(mainActivity).toContain("FolionNativeSplash");
    expect(mainActivity).toContain("configureSafeAreaSystemBars");
    expect(mainActivity).toContain("WindowInsetsCompat.Type.displayCutout()");
    expect(mainActivity).toContain("getInsetsIgnoringVisibility");
    expect(mainActivity).toContain("addOnAttachStateChangeListener");
    expect(mainActivity).toContain("hasNativeSafeInsets()");
    expect(mainActivity).toContain("ViewGroup.MarginLayoutParams");
    expect(mainActivity).toContain("setMargins(");

    // Official complete rounded-square splash logo (Picture 1) must be used on Android & PWA
    expect(
      fs.existsSync(path.join(ROOT, "public/icons/folionz-splash-logo.png"))
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          ROOT,
          "android/app/src/main/res/drawable-nodpi/folionz_splash_logo.png"
        )
      )
    ).toBe(true);
    const splashDrawableXml = readRepoFile(
      "android/app/src/main/res/drawable/ic_splash_logo.xml"
    );
    expect(splashDrawableXml).toContain("<layer-list");
    expect(splashDrawableXml).toContain("@drawable/folionz_splash_logo");
    expect(splashDrawableXml).not.toContain("<vector");

    const splashWindowBgXml = readRepoFile(
      "android/app/src/main/res/drawable/splash_window_background.xml"
    );
    expect(splashWindowBgXml).toContain("@color/folion_splash_bg");
    expect(splashWindowBgXml).toContain("@drawable/folionz_splash_logo");

    const stylesXml = readRepoFile("android/app/src/main/res/values/styles.xml");
    expect(stylesXml).toContain("@drawable/splash_window_background");
    expect(stylesXml).toContain("android:forceDarkAllowed");
    expect(mainActivity).toContain("setKeepOnScreenCondition");
    expect(mainActivity).toContain("setForceDarkAllowed(false)");

    const proguardRules = readRepoFile("android/app/proguard-rules.pro");
    expect(proguardRules).toContain("MainActivity$LogoLightingSweepView");

    const pwaSplashSrc = readRepoFile("components/mobile/app-launch-splash.tsx");
    expect(pwaSplashSrc).toContain("/icons/folionz-splash-logo.png");
    expect(pwaSplashSrc).not.toContain("PAGE_1_BACK_PATH");

    const css = readRepoFile("app/globals.css");
    expect(css).toContain("@keyframes folio-launch-entrance");
    expect(css).toContain("@keyframes folio-launch-settle");
    expect(css).toContain("@keyframes folio-launch-sweep");
    expect(css).toContain("folio-app-launch-splash");
    expect(css).toContain(".folio-app-header");
    expect(css).toContain("env(safe-area-inset-top");
    expect(css).toContain("var(--safe-area-inset-top");
    expect(css).toContain("var(--folion-status-bar-inset-top");
    // Android shell header rule must NEVER hardcode padding-top: 4px and erase safe-area insets
    expect(css).not.toMatch(
      /html\[data-folion-shell="android"\]\s+\.folio-app-header\s*\{\s*padding-top:\s*4px;\s*\}/
    );

    const headerSrc = readRepoFile("components/layout/header.tsx");
    expect(headerSrc).toContain("folio-app-header");
    expect(headerSrc).toContain("folio-page-gutter-x");

    // Ensure safe-area primitives live inside @layer base and responsive gutters
    // never collapse workspace/admin horizontal padding to 0px under Tailwind v4
    expect(css).toContain("--folion-gutter-x: 16px;");
    expect(css).toMatch(/@layer\s+base\s*\{[\s\S]*?\.folio-safe-x\s*\{/);
    expect(css).toMatch(
      /\.folio-page-gutter-x\s*\{\s*padding-left:\s*calc\(var\(--folion-gutter-x\)\s*\+\s*var\(--folion-safe-left\)\);/
    );
    expect(readRepoFile("components/layout/app-shell.tsx")).toContain(
      "folio-page-gutter-x"
    );
    expect(readRepoFile("components/admin/admin-shell.tsx")).toContain(
      "folio-page-gutter-x"
    );

    // Ensure Flashcards Previous / Show answer / Next bar never overflows mobile viewports
    const flashcardStudioSrc = readRepoFile(
      "components/flashcards/flashcard-studio.tsx"
    );
    expect(flashcardStudioSrc).toContain(
      "grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    );

    // Ensure mobile navigation loading indicator portals to the bottom edge of
    // every panel's sticky header rather than hiding above the OS status bar
    const navProgressSrc = readRepoFile("components/ui/navigation-progress.tsx");
    expect(navProgressSrc).toContain('data-folion-nav-header="true"');
    expect(navProgressSrc).toContain('data-placement="header-bottom"');
    expect(navProgressSrc).toContain("createPortal");
    expect(headerSrc).toContain('data-folion-nav-header="true"');
    expect(readRepoFile("components/admin/admin-shell.tsx")).toContain(
      'data-folion-nav-header="true"'
    );
    expect(
      readRepoFile("components/landing/editorial-landing-page.tsx")
    ).toContain('data-folion-nav-header="true"');
    expect(readRepoFile("app/delete-account/page.tsx")).toContain(
      'data-folion-nav-header="true"'
    );

    const appGradle = readRepoFile("android/app/build.gradle");
    expect(appGradle).toContain("minifyEnabled true");
    expect(appGradle).toContain("shrinkResources true");
    expect(appGradle).toContain("debuggable false");
    expect(appGradle).toContain("Release signing credentials are missing");

    // Ensure Capacitor's stock Android robot drawable-v24 never overrides Folion's official adaptive icon
    expect(
      fs.existsSync(
        path.join(
          ROOT,
          "android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml"
        )
      )
    ).toBe(false);
    expect(
      readRepoFile(
        "android/app/src/main/res/drawable/ic_launcher_foreground.xml"
      )
    ).toContain("M 84 136 C 84 108");
  });

  it("excludes Android keystores, signing properties, and binary artifacts from Git", () => {
    const gitignore = readRepoFile(".gitignore");
    expect(gitignore).toContain("android/keystore/");
    expect(gitignore).toContain("android/keystore.properties");
    expect(gitignore).toContain("*.jks");
    expect(gitignore).toContain("*.keystore");
    expect(gitignore).toContain("*.apk");
    expect(gitignore).toContain("*.aab");
  });

  it("publishes valid Digital Asset Links for app.folionz.android", () => {
    const assetLinks = JSON.parse(
      readRepoFile("public/.well-known/assetlinks.json")
    ) as Array<{
      target: {
        namespace: string;
        package_name: string;
        sha256_cert_fingerprints: string[];
      };
    }>;
    expect(assetLinks).toHaveLength(1);
    expect(assetLinks[0]?.target.namespace).toBe("android_app");
    expect(assetLinks[0]?.target.package_name).toBe("app.folionz.android");
    expect(assetLinks[0]?.target.sha256_cert_fingerprints[0]).toMatch(
      /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/
    );
  });
});

describe("Self-service account deletion & Android APK release metadata", () => {
  it("validates strict password + uppercase DELETE confirmation for self-service account deletion", () => {
    expect(
      deleteAccountSchema.safeParse({
        password: "MyPassword123",
        confirmation: "DELETE",
      }).success
    ).toBe(true);

    expect(
      deleteAccountSchema.safeParse({
        password: "MyPassword123",
        confirmation: "delete",
      }).success
    ).toBe(false);

    expect(
      deleteAccountSchema.safeParse({
        password: "",
        confirmation: "DELETE",
      }).success
    ).toBe(false);
  });

  it("reflects Android app, iPhone/iPad PWA, SW static cache, and self-service account deletion in legal policies", () => {
    const privacyText = JSON.stringify(LEGAL_DOCUMENTS.privacy);
    const termsText = JSON.stringify(LEGAL_DOCUMENTS.terms);
    expect(privacyText).toContain("/delete-account");
    expect(privacyText).toContain("Service Worker");
    expect(privacyText).toContain("Android application");
    expect(privacyText).toContain("Progressive Web App");
    expect(termsText).toContain("/delete-account");
  });

  it("parses GitHub Releases rolling android-latest payload cleanly with zero Supabase dependency", () => {
    const parsed = parseGitHubReleaseToAndroidInfo(
      {
        tag_name: "android-latest",
        name: "Folion Android v1.0.14",
        html_url:
          "https://github.com/zediskaaa/Reviewer-webApp/releases/tag/android-latest",
        published_at: "2026-12-04T11:00:00Z",
        body: "SHA-256: `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`",
        assets: [
          {
            name: "folion-android-latest.apk",
            size: 4_850_000,
            updated_at: "2026-12-04T11:01:00Z",
            browser_download_url:
              "https://github.com/zediskaaa/Reviewer-webApp/releases/download/android-latest/folion-android-latest.apk",
          },
        ],
      },
      "https://github.com/zediskaaa/Reviewer-webApp/releases/tag/android-latest",
      {
        versionName: "1.0.14",
        versionCode: 114,
        sizeBytes: 4_850_000,
        sha256:
          "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        updatedAt: "2026-12-04T11:01:00Z",
        commitSha: "abcdef1234567890",
      }
    );

    expect(parsed.available).toBe(true);
    expect(parsed.source).toBe("github-release");
    expect(parsed.versionName).toBe("1.0.14");
    expect(parsed.versionCode).toBe(114);
    expect(formatApkFileSize(parsed.sizeBytes)).toBe("4.6 MB");
    expect(parsed.apkUrl).toContain("folion-android-latest.apk");
    expect(isNewerAndroidRelease(parsed, BUNDLED_ANDROID_RELEASE)).toBe(true);
    expect(isNewerAndroidRelease(BUNDLED_ANDROID_RELEASE, parsed)).toBe(false);
  });

  it("ships a verified signed APK in public/downloads matching bundled metadata and attachment download headers", () => {
    expect(BUNDLED_ANDROID_RELEASE.available).toBe(true);
    expect(BUNDLED_ANDROID_RELEASE.apkUrl).toBe(
      "/downloads/folion-android-latest.apk"
    );

    const apkFile = path.join(
      ROOT,
      "public",
      "downloads",
      "folion-android-latest.apk"
    );
    expect(fs.existsSync(apkFile)).toBe(true);
    const bytes = fs.readFileSync(apkFile);
    expect(bytes.length).toBe(BUNDLED_ANDROID_RELEASE.sizeBytes);
    const actualSha256 = crypto
      .createHash("sha256")
      .update(bytes)
      .digest("hex");
    expect(actualSha256).toBe(BUNDLED_ANDROID_RELEASE.sha256);

    const nextConfig = readRepoFile("next.config.ts");
    expect(nextConfig).toContain("application/vnd.android.package-archive");
    expect(nextConfig).toContain('attachment; filename="Folionz-Android.apk"');
  });
});
