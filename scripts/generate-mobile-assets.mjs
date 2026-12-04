/**
 * Generates crisp, pixel-accurate official Folion mobile & PWA icons from the
 * exact sub-pixel traced geometry of `public/folion-logo.png` (256x256 space).
 *
 * Outputs:
 * - PWA standard & maskable PNGs + Apple touch icon in `public/icons/`
 * - Locally bundled Capacitor fallback shell logo in `mobile-shell/`
 * - Android legacy mipmap PNGs (`mdpi`..`xxxhdpi`), adaptive vector layers
 *   (background, foreground, monochrome Material You icon), and Android 12+
 *   SplashScreen logo drawable in `android/app/src/main/res/` when `android/` exists.
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");

// Exact official sub-pixel vector paths traced from public/folion-logo.png (256x256 space)
const PAGE_1_BACK_PATH =
  "M 33 96 C 33 69 44 55 68 47.5 L 149 19 C 158 15.8 164 19.5 164 28.5 L 164 176 L 56 204 L 38 192.5 C 34.4 190 33 187.2 33 182.5 Z";
const PAGE_2_MID_PATH =
  "M 53 108 C 53 84 64 72 89 65.5 L 189 40.5 C 197.8 38.3 202 42.2 202 51 L 202 184 L 86 224 L 58 205.5 C 54.4 203.1 53 200.2 53 195.5 Z";
const PAGE_3_FRONT_F_PATH =
  "M 84 136 C 84 108 96 95 124 89 L 211 69.5 C 218.5 67.8 222 71.2 222 79 L 222 108 C 222 119 214.5 125 202 127.4 L 166 133.5 C 144 137 133 144 133 164 L 133 206 L 97 231 C 89.2 236 84 231.5 84 222 Z";
const PAGE_3_LOWER_LOBE_PATH =
  "M 132.5 161 C 136.5 156 143 153.5 151 152 L 188 145.5 C 194.2 144.4 197 147.8 197 154 L 197 168 C 197 183 186 192 164 195.5 L 143 199.5 C 138.2 200.5 135 202.5 132.5 206 Z";

function buildFullIconSvg({ scale = 1, rounded = false, maskable = false } = {}) {
  const effectiveScale = maskable ? 0.72 : scale;
  const offset = (256 * (1 - effectiveScale)) / 2;
  const clipRect = rounded
    ? `<clipPath id="roundClip"><rect x="0" y="0" width="256" height="256" rx="56" ry="56"/></clipPath>`
    : "";
  const groupClip = rounded ? `clip-path="url(#roundClip)"` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 256 256">
  <defs>
    ${clipRect}
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A17FF5"/>
      <stop offset="48%" stop-color="#7651E6"/>
      <stop offset="100%" stop-color="#4A29C2"/>
    </linearGradient>
    <linearGradient id="p1Grad" x1="15%" y1="10%" x2="78%" y2="92%">
      <stop offset="0%" stop-color="#DFCAFF"/>
      <stop offset="55%" stop-color="#B996FA"/>
      <stop offset="100%" stop-color="#8B63E8"/>
    </linearGradient>
    <linearGradient id="p2Grad" x1="18%" y1="14%" x2="82%" y2="90%">
      <stop offset="0%" stop-color="#EFE4FF"/>
      <stop offset="55%" stop-color="#CEB4FC"/>
      <stop offset="100%" stop-color="#9E7AF0"/>
    </linearGradient>
    <linearGradient id="p3Grad" x1="20%" y1="16%" x2="78%" y2="94%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="60%" stop-color="#F6F0FF"/>
      <stop offset="100%" stop-color="#E7DAFD"/>
    </linearGradient>
    <linearGradient id="lobeGrad" x1="12%" y1="14%" x2="88%" y2="88%">
      <stop offset="0%" stop-color="#E5D1FE"/>
      <stop offset="100%" stop-color="#C6A6F9"/>
    </linearGradient>
    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="-2" dy="6" stdDeviation="5" flood-color="#22105E" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g ${groupClip}>
    <rect x="0" y="0" width="256" height="256" fill="url(#bgGrad)"/>
    <g transform="translate(${offset.toFixed(2)}, ${offset.toFixed(2)}) scale(${effectiveScale.toFixed(4)})">
      <path d="${PAGE_1_BACK_PATH}" fill="url(#p1Grad)" filter="url(#softShadow)"/>
      <path d="${PAGE_2_MID_PATH}" fill="url(#p2Grad)" filter="url(#softShadow)"/>
      <path d="${PAGE_3_LOWER_LOBE_PATH}" fill="url(#lobeGrad)"/>
      <path d="${PAGE_3_FRONT_F_PATH}" fill="url(#p3Grad)" filter="url(#softShadow)"/>
    </g>
  </g>
</svg>`;
}

function buildAndroidBackgroundVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:startX="0"
                android:startY="0"
                android:endX="108"
                android:endY="108"
                android:type="linear">
                <item android:offset="0" android:color="#FFA17FF5" />
                <item android:offset="0.5" android:color="#FF7651E6" />
                <item android:offset="1" android:color="#FF4A29C2" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
`;
}

function buildAndroidForegroundVectorXml() {
  // Map 256x256 artwork into Android adaptive icon safe zone (center 64dp inside 108dp viewport)
  // Scale: 64 / 256 = 0.25, translate = (108 - 64) / 2 = 22
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="22"
        android:translateY="22"
        android:scaleX="0.25"
        android:scaleY="0.25">
        <path android:pathData="${PAGE_1_BACK_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="38"
                    android:startY="25"
                    android:endX="164"
                    android:endY="204"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFDFCAFF" />
                    <item android:offset="0.55" android:color="#FFB996FA" />
                    <item android:offset="1" android:color="#FF8B63E8" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_2_MID_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="53"
                    android:startY="40"
                    android:endX="202"
                    android:endY="224"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFEFE4FF" />
                    <item android:offset="0.55" android:color="#FFCEB4FC" />
                    <item android:offset="1" android:color="#FF9E7AF0" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_3_LOWER_LOBE_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="132"
                    android:startY="145"
                    android:endX="197"
                    android:endY="206"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFE5D1FE" />
                    <item android:offset="1" android:color="#FFC6A6F9" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_3_FRONT_F_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="84"
                    android:startY="69"
                    android:endX="222"
                    android:endY="231"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFFFFFFF" />
                    <item android:offset="0.6" android:color="#FFF6F0FF" />
                    <item android:offset="1" android:color="#FFE7DAFD" />
                </gradient>
            </aapt:attr>
        </path>
    </group>
</vector>
`;
}

function buildAndroidMonochromeVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="22"
        android:translateY="22"
        android:scaleX="0.25"
        android:scaleY="0.25">
        <path
            android:pathData="${PAGE_1_BACK_PATH}"
            android:fillColor="#FFFFFFFF"
            android:fillAlpha="0.45" />
        <path
            android:pathData="${PAGE_2_MID_PATH}"
            android:fillColor="#FFFFFFFF"
            android:fillAlpha="0.72" />
        <path
            android:pathData="${PAGE_3_LOWER_LOBE_PATH}"
            android:fillColor="#FFFFFFFF"
            android:fillAlpha="0.82" />
        <path
            android:pathData="${PAGE_3_FRONT_F_PATH}"
            android:fillColor="#FFFFFFFF" />
    </group>
</vector>
`;
}

function buildAndroidSplashLogoXml() {
  // Android 12+ SplashScreen icon fits cleanly inside a 288dp viewport with 160dp circular safe zone.
  // 116dp emblem centered -> scale 116 / 256 = 0.453125, translate = (288 - 116) / 2 = 86
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="288dp"
    android:height="288dp"
    android:viewportWidth="288"
    android:viewportHeight="288">
    <group
        android:translateX="86"
        android:translateY="86"
        android:scaleX="0.453125"
        android:scaleY="0.453125">
        <path android:pathData="${PAGE_1_BACK_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="38"
                    android:startY="25"
                    android:endX="164"
                    android:endY="204"
                    android:type="linear">
                    <item android:offset="0" android:color="#FF9D7AF0" />
                    <item android:offset="0.52" android:color="#FF7D56DF" />
                    <item android:offset="1" android:color="#FF5C36C4" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_2_MID_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="53"
                    android:startY="40"
                    android:endX="202"
                    android:endY="224"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFC2A5FB" />
                    <item android:offset="0.54" android:color="#FF9A76EF" />
                    <item android:offset="1" android:color="#FF734CD8" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_3_LOWER_LOBE_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="132"
                    android:startY="145"
                    android:endX="197"
                    android:endY="206"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFD9C1FC" />
                    <item android:offset="1" android:color="#FFBC9BF6" />
                </gradient>
            </aapt:attr>
        </path>
        <path android:pathData="${PAGE_3_FRONT_F_PATH}">
            <aapt:attr name="android:fillColor">
                <gradient
                    android:startX="84"
                    android:startY="69"
                    android:endX="222"
                    android:endY="231"
                    android:type="linear">
                    <item android:offset="0" android:color="#FFFFFFFF" />
                    <item android:offset="0.6" android:color="#FFF5EFFE" />
                    <item android:offset="1" android:color="#FFE2D4FC" />
                </gradient>
            </aapt:attr>
        </path>
    </group>
</vector>
`;
}

async function renderPng(svgMarkup, size, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  await sharp(Buffer.from(svgMarkup), { density: 384 })
    .resize(size, size, { fit: "contain" })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(destPath);
}

async function main() {
  const standardSvg = buildFullIconSvg({ scale: 0.9, rounded: false, maskable: false });
  const maskableSvg = buildFullIconSvg({ maskable: true, rounded: false });
  const roundedSvg = buildFullIconSvg({ scale: 0.9, rounded: true, maskable: false });

  // 1. PWA & Apple Touch Icons in public/icons/
  const pwaTargets = [
    { file: "public/icons/icon-192.png", size: 192, svg: standardSvg },
    { file: "public/icons/icon-512.png", size: 512, svg: standardSvg },
    { file: "public/icons/icon-maskable-192.png", size: 192, svg: maskableSvg },
    { file: "public/icons/icon-maskable-512.png", size: 512, svg: maskableSvg },
    { file: "public/icons/apple-touch-icon-180.png", size: 180, svg: standardSvg },
    { file: "mobile-shell/folion-icon.png", size: 192, svg: roundedSvg },
  ];

  for (const target of pwaTargets) {
    await renderPng(target.svg, target.size, path.join(ROOT, target.file));
  }
  console.log(`Generated ${pwaTargets.length} PWA & mobile-shell icons.`);

  // 2. Android launcher, adaptive, monochrome & splash resources (when android/ exists)
  const androidResDir = path.join(ROOT, "android", "app", "src", "main", "res");
  if (!fs.existsSync(androidResDir)) {
    console.log("android/ not scaffolded yet; skipped Android res asset generation.");
    return;
  }

  const legacySizes = [
    { dir: "mipmap-mdpi", size: 48 },
    { dir: "mipmap-hdpi", size: 72 },
    { dir: "mipmap-xhdpi", size: 96 },
    { dir: "mipmap-xxhdpi", size: 144 },
    { dir: "mipmap-xxxhdpi", size: 192 },
  ];

  for (const entry of legacySizes) {
    const outDir = path.join(androidResDir, entry.dir);
    await renderPng(roundedSvg, entry.size, path.join(outDir, "ic_launcher.png"));
    await renderPng(standardSvg, entry.size, path.join(outDir, "ic_launcher_round.png"));
  }

  // Adaptive icon vectors (background, foreground, monochrome) + Android 12+ splash icon
  const drawableDir = path.join(androidResDir, "drawable");
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.writeFileSync(
    path.join(drawableDir, "ic_launcher_background.xml"),
    buildAndroidBackgroundVectorXml(),
    "utf8"
  );
  fs.writeFileSync(
    path.join(drawableDir, "ic_launcher_foreground.xml"),
    buildAndroidForegroundVectorXml(),
    "utf8"
  );
  fs.writeFileSync(
    path.join(drawableDir, "ic_launcher_monochrome.xml"),
    buildAndroidMonochromeVectorXml(),
    "utf8"
  );
  fs.writeFileSync(
    path.join(drawableDir, "ic_splash_logo.xml"),
    buildAndroidSplashLogoXml(),
    "utf8"
  );

  // Adaptive icon manifests for Android 8+ (API 26+) with Material You monochrome (API 33+)
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
  const anydpiDir = path.join(androidResDir, "mipmap-anydpi-v26");
  fs.mkdirSync(anydpiDir, { recursive: true });
  fs.writeFileSync(path.join(anydpiDir, "ic_launcher.xml"), adaptiveXml, "utf8");
  fs.writeFileSync(path.join(anydpiDir, "ic_launcher_round.xml"), adaptiveXml, "utf8");

  // Remove stock Capacitor placeholders (including drawable-v24 Android robot foreground)
  // that would override our official Folion vector drawables on API 24+.
  const obsoleteResources = [
    path.join(androidResDir, "drawable-v24", "ic_launcher_foreground.xml"),
    path.join(androidResDir, "drawable", "splash.png"),
    path.join(androidResDir, "values", "ic_launcher_background.xml"),
  ];
  for (const obsoletePath of obsoleteResources) {
    if (fs.existsSync(obsoletePath)) {
      fs.unlinkSync(obsoletePath);
    }
  }
  const drawableV24Dir = path.join(androidResDir, "drawable-v24");
  if (fs.existsSync(drawableV24Dir) && fs.readdirSync(drawableV24Dir).length === 0) {
    fs.rmdirSync(drawableV24Dir);
  }

  for (const entry of legacySizes) {
    const fgPng = path.join(androidResDir, entry.dir, "ic_launcher_foreground.png");
    if (fs.existsSync(fgPng)) {
      fs.unlinkSync(fgPng);
    }
  }
  for (const oldSplashDir of [
    "drawable-land-hdpi",
    "drawable-land-mdpi",
    "drawable-land-xhdpi",
    "drawable-land-xxhdpi",
    "drawable-land-xxxhdpi",
    "drawable-port-hdpi",
    "drawable-port-mdpi",
    "drawable-port-xhdpi",
    "drawable-port-xxhdpi",
    "drawable-port-xxxhdpi",
  ]) {
    const splashPng = path.join(androidResDir, oldSplashDir, "splash.png");
    if (fs.existsSync(splashPng)) {
      fs.unlinkSync(splashPng);
    }
  }

  console.log("Generated official Folion Android adaptive icons, legacy mipmaps, and SplashScreen vector.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
