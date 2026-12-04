import type { Metadata, Viewport } from "next";
import { DM_Sans, Instrument_Serif, Manrope } from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { AppToaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NavigationProgress } from "@/components/ui/navigation-progress";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";
import { NativeAppBridge } from "@/components/mobile/native-app-bridge";
import { AppLaunchSplash } from "@/components/mobile/app-launch-splash";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://folionz.vercel.app"),
  applicationName: "Folionz",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Folionz",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon-180.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  title: {
    default: "folionz — Your knowledge, organized.",
    template: "%s · folionz",
  },
  description:
    "Your notes, flashcards, and practice quizzes. One thoughtfully organized personal study workspace for structured reviewer notes, active recall, and focused exam prep.",
  keywords: [
    "folionz",
    "personal study workspace",
    "reviewer notes",
    "spaced repetition flashcards",
    "cloze flashcards",
    "image occlusion",
    "practice quiz",
    "exam preparation",
  ],
  creator: "folionz",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://folionz.vercel.app",
    siteName: "folionz",
    title: "folionz — Make room for what matters.",
    description:
      "Your notes, flashcards, and practice quizzes. One thoughtfully organized space for learning.",
    images: [
      {
        url: "/folion-logo.png",
        width: 256,
        height: 256,
        alt: "folionz official logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "folionz — Make room for what matters.",
    description:
      "Your notes, flashcards, and practice quizzes. One thoughtfully organized space for learning.",
    images: ["/folion-logo.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F2F2" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0E11" },
  ],
};

// Runs synchronously before first paint to prevent light/dark flicker and arm
// the 3-stage launch intro exclusively for installed standalone PWAs.
const themeInitScript = `
(function() {
  try {
    var raw = localStorage.getItem('reviewer_app:v2:theme') || localStorage.getItem('reviewer_app:v1:theme');
    var pref = raw ? JSON.parse(raw) : 'system';
    var isDark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
      document.documentElement.style.backgroundColor = '#0E0E11';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
      document.documentElement.style.backgroundColor = '#F2F2F2';
    }
    var isStandalonePwa = (window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
    var isCapacitorNative = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    var hasNativeSplash = Boolean(window.FolionNativeSplash);
    if ((isStandalonePwa || isCapacitorNative) && !hasNativeSplash && sessionStorage.getItem('folion:launch_splash_seen') !== '1') {
      window.__FOLION_SPLASH_START__ = Date.now();
      document.documentElement.dataset.folionPwaSplash = 'active';
    }
  } catch (e) {}
})();
`;

// Critical pre-stylesheet canvas fallback prevents a plain white or black flash during startup & auth transitions
const criticalThemeCanvasCss = `html{background-color:var(--background,#f2f2f2);color:var(--foreground,#141414)}html.dark{background-color:var(--background,#0e0e11);color:var(--foreground,#f5f5f7)}#folion-pwa-splash{display:none}html[data-folion-pwa-splash="active"] #folion-pwa-splash,html[data-folion-pwa-splash="exiting"] #folion-pwa-splash{display:flex}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${manrope.variable} ${instrumentSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          as="image"
          href="/icons/folionz-splash-logo.png"
          type="image/png"
        />
        <style dangerouslySetInnerHTML={{ __html: criticalThemeCanvasCss }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-background text-foreground font-sans antialiased">
        <ThemeProvider>
          <TooltipProvider delayDuration={250} skipDelayDuration={120}>
            <NavigationProgress />
            <NativeAppBridge />
            <PwaRuntime />
            <AppLaunchSplash />
            {children}
            <AppToaster />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
