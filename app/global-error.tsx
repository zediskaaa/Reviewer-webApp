"use client";

import * as React from "react";

const globalErrorThemeScript = `
(function() {
  try {
    var raw = localStorage.getItem('reviewer_app:v2:theme') || localStorage.getItem('reviewer_app:v1:theme');
    var pref = raw ? JSON.parse(raw) : 'dark';
    var isDark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
`;

const globalErrorStyles = `
:root {
  --ge-bg: #f4f2fb;
  --ge-card: #fdfcff;
  --ge-border: rgba(10, 10, 10, 0.12);
  --ge-border-strong: rgba(10, 10, 10, 0.2);
  --ge-fg: #0a0a0a;
  --ge-muted: #5d5870;
  --ge-primary: #0a0a0a;
  --ge-primary-fg: #f4f2fb;
}
html.dark {
  --ge-bg: #0a0a0a;
  --ge-card: #131219;
  --ge-border: rgba(244, 242, 251, 0.1);
  --ge-border-strong: rgba(244, 242, 251, 0.16);
  --ge-fg: #f4f2fb;
  --ge-muted: #938fa5;
  --ge-primary: #f4f2fb;
  --ge-primary-fg: #0a0a0a;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  min-height: 100%;
  background: var(--ge-bg);
  color: var(--ge-fg);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.ge-wrap {
  min-height: 100svh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.ge-card {
  width: 100%;
  max-width: 420px;
  border-radius: 24px;
  border: 1px solid var(--ge-border);
  background: var(--ge-card);
  padding: 36px 32px;
}
.ge-title {
  margin: 0;
  font-family: "Instrument Serif", Georgia, serif;
  font-size: 40px;
  font-weight: 400;
  line-height: 1.05;
  letter-spacing: -0.015em;
}
.ge-desc {
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--ge-muted);
}
.ge-actions {
  margin-top: 24px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.ge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 9999px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  text-decoration: none;
  transition: opacity 150ms ease;
}
.ge-btn:hover { opacity: 0.9; }
.ge-btn-outline {
  border: 1px solid var(--ge-border-strong);
  background: transparent;
  color: var(--ge-fg);
}
.ge-btn-primary {
  border: 1px solid transparent;
  background: var(--ge-primary);
  color: var(--ge-primary-fg);
}
`;

export default function AppGlobalError({
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
    } else if (typeof reset === "function") {
      reset();
    } else {
      window.location.reload();
    }
  };

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>Unable to load · folionz</title>
        <style dangerouslySetInnerHTML={{ __html: globalErrorStyles }} />
        <script dangerouslySetInnerHTML={{ __html: globalErrorThemeScript }} />
      </head>
      <body>
        <main className="ge-wrap">
          <section className="ge-card" role="alert">
            <h1 className="ge-title">Unable to load page</h1>
            <p className="ge-desc">
              Something interrupted this view while loading. Your study data is
              safe—reload or try again to continue.
            </p>
            <div className="ge-actions">
              <button
                type="button"
                className="ge-btn ge-btn-outline"
                onClick={() => window.location.replace("/")}
              >
                Reload workspace
              </button>
              <button
                type="button"
                className="ge-btn ge-btn-primary"
                onClick={handleRetry}
              >
                Try again
              </button>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
