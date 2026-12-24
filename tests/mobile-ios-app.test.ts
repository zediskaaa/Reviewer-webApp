import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import capacitorConfig from "@/capacitor.config";
import {
  FOLION_IOS_UA_TOKEN,
  resolveUnauthenticatedRootSurface,
} from "@/lib/routing/entry-policy";

const ROOT = path.resolve(__dirname, "..");
const APP_DIR = path.join(ROOT, "ios/App/App");

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("iOS app entry routing", () => {
  it("opens /login instead of the landing page", () => {
    expect(
      resolveUnauthenticatedRootSurface({
        userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ${FOLION_IOS_UA_TOKEN}/1.0`,
      })
    ).toEqual({ surface: "login", reason: "native-app-shell-ua" });
    expect(capacitorConfig.ios?.appendUserAgent).toContain(FOLION_IOS_UA_TOKEN);
  });
});

describe("iOS Capacitor project", () => {
  const infoPlist = read("ios/App/App/Info.plist");
  const project = read("ios/App/App.xcodeproj/project.pbxproj");

  it("app-binds the site and the offline page so service workers run", () => {
    expect(capacitorConfig.ios?.limitsNavigationsToAppBoundDomains).toBe(true);
    const domains = infoPlist
      .split("<key>WKAppBoundDomains</key>")[1]
      ?.split("</array>")[0];
    expect(domains).toContain(
      `<string>${new URL(capacitorConfig.server!.url!).hostname}</string>`
    );
    expect(domains).toContain("<string>localhost</string>");
  });

  it("declares the camera and microphone text iOS requires for file inputs", () => {
    expect(infoPlist).toContain("NSCameraUsageDescription");
    expect(infoPlist).toContain("NSMicrophoneUsageDescription");
  });

  it("compiles every Swift file and uses its own bundle ID", () => {
    const swiftFiles = fs
      .readdirSync(APP_DIR)
      .filter((name) => name.endsWith(".swift"));
    expect(swiftFiles.length).toBeGreaterThan(0);
    for (const name of swiftFiles) {
      expect(project).toContain(`/* ${name} in Sources */,`);
    }
    expect(project).toContain("PRODUCT_BUNDLE_IDENTIFIER = app.folionz.ios;");
    expect(project).not.toContain("app.folionz.android");
  });

  it("implements every native splash call the web code makes", () => {
    const bridge = read("ios/App/App/ShellBridge.swift");
    for (const method of [
      "syncTheme",
      "syncThemeWithPreference",
      "dismiss",
      "dismissImmediate",
      "dismissToTarget",
      "hasNativeSafeInsets",
      "flushCookies",
    ]) {
      expect(bridge).toContain(`${method}: function`);
    }
  });

  it("has a 1024px app icon without transparency", async () => {
    const icon = await sharp(
      path.join(APP_DIR, "Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
    ).metadata();
    expect([icon.width, icon.height, icon.hasAlpha]).toEqual([1024, 1024, false]);
  });

  it("keeps IPAs, certificates and profiles out of Git", () => {
    const gitignore = read(".gitignore");
    for (const pattern of ["*.ipa", "*.p12", "*.mobileprovision"]) {
      expect(gitignore).toContain(pattern);
    }
  });
});
