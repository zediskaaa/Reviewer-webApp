"use client";

import * as React from "react";

const globalErrorThemeScript = `
(function() {
  try {
    var raw = localStorage.getItem('reviewer_app:v2:theme') || localStorage.getItem('reviewer_app:v1:theme');
    var pref = raw ? JSON.parse(raw) : 'system';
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
  --ge-bg: #f2f2f2;
  --ge-card: #ffffff;
  --ge-border: #e5e5e5;
  --ge-border-strong: #d4d4d4;
  --ge-fg: #141414;
  --ge-muted: #595959;
  --ge-primary: #141414;
  --ge-primary-fg: #ffffff;
}
html.dark {
  --ge-bg: #0e0e11;
  --ge-card: #17171c;
  --ge-border: #272731;
  --ge-border-strong: #393947;
  --ge-fg: #f5f5f7;
  --ge-muted: #b0b0bc;
  --ge-primary: #f5f5f7;
  --ge-primary-fg: #141414;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  min-height: 100%;
  background: var(--ge-bg);
  color: var(--ge-fg);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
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
  border-radius: 22px;
  border: 1px solid var(--ge-border);
  background: var(--ge-card);
  padding: 32px 24px;
  text-align: center;
}
.ge-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.02em;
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
