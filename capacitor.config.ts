import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

const PRODUCTION_URL = "https://folionz.vercel.app";

const config: CapacitorConfig = {
  appId: "app.folionz.android",
  appName: "Folionz",
  webDir: "mobile-shell",
  server: {
    url: PRODUCTION_URL,
    cleartext: false,
    androidScheme: "https",
    errorPath: "offline.html",
    allowNavigation: ["folionz.vercel.app"],
  },
  android: {
    appendUserAgent: "FolionAndroidApp/1.0",
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
    captureInput: false,
  },
  ios: {
    appendUserAgent: "FolionIosApp/1.0",
    preferredContentMode: "mobile",
    contentInset: "never",
    allowsLinkPreview: false,
    webContentsDebuggingEnabled: false,
    // Service workers (offline pages) only run in WKWebView for the domains
    // listed under WKAppBoundDomains in ios/App/App/Info.plist.
    limitsNavigationsToAppBoundDomains: true,
    // Status bar and splash are handled natively in FolionzViewController.swift.
    includePlugins: [
      "@capacitor/app",
      "@capacitor/browser",
      "@capacitor/keyboard",
      "@capacitor/network",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      showSpinner: false,
    },
    SystemBars: {
      insetsHandling: "disable",
    },
    Keyboard: {
      resize: KeyboardResize.Native,
    },
    StatusBar: {
      overlaysWebView: false,
    },
  },
};

export default config;
