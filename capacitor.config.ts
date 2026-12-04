import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

const PRODUCTION_URL = "https://folionz.vercel.app";

const config: CapacitorConfig = {
  appId: "app.folionz.android",
  appName: "Folion",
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
    backgroundColor: "#0E0E11",
    captureInput: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false,
      backgroundColor: "#0E0E11",
      showSpinner: false,
    },
    Keyboard: {
      resize: KeyboardResize.Native,
      resizeOnFullScreen: true,
    },
    StatusBar: {
      overlaysWebView: false,
    },
  },
};

export default config;
