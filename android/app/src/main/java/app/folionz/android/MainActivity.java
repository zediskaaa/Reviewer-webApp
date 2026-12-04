package app.folionz.android;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.AnimatorSet;
import android.animation.Keyframe;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.ViewParent;
import android.view.animation.PathInterpolator;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PRODUCTION_ORIGIN = "https://folionz.vercel.app";
    private static final String APP_SHELL_COOKIE =
        "folion_app_shell=android; Path=/; Max-Age=31536000; SameSite=Lax; Secure";
    private static final String THEME_PREFS_NAME = "folionz_theme_prefs";
    private static final String KEY_THEME_PREF = "theme_pref";
    private static final String KEY_RESOLVED_DARK = "resolved_dark";

    private static final int LIGHT_SURFACE_BG = Color.parseColor("#F2F2F2");
    private static final int DARK_SURFACE_BG = Color.parseColor("#0E0E11");
    private static final int LIGHT_WORDMARK_INK = Color.parseColor("#18171F");
    private static final int DARK_WORDMARK_INK = Color.parseColor("#F2F2F7");

    private static final int SPLASH_LOGO_DP = 120;
    private static final float SPLASH_CORNER_RATIO = 0.285f;
    private static final long MIN_SPLASH_VISIBLE_MS = 780L;
    private static final long MAX_SPLASH_FAILSAFE_MS = 6500L;
    private static final long STAGE1_ENTRANCE_MS = 320L;
    private static final long STAGE2_CYCLE_MS = 2200L;
    private static final long STAGE3_EXIT_MS = 380L;

    // Process-scoped cold-launch guard so returning from Recents or config changes
    // never replays the startup intro unnecessarily.
    private static boolean coldLaunchIntroCompleted = false;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private View webContainerView;
    private WebView appWebView;
    private FrameLayout launchOverlay;
    private FrameLayout logoCardFrame;
    private LogoLightingSweepView logoSweepView;
    private View launchHaloView;
    private TextView launchWordmarkView;
    private AnimatorSet introPresentationAnimator;
    private long launchOverlayShownAtMs = 0L;
    private boolean launchOverlayDismissed = false;
    private boolean currentDarkMode = false;
    private volatile int lastTopSafeInsetPx = 0;
    private int lastLeftSafeInsetPx = 0;
    private final Runnable failsafeDismissRunnable =
        () -> dismissLaunchOverlay(true, false, 0.5f, 0.5f, 0f);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install Android 12+ SplashScreen before super.onCreate so the system splash
        // hands off directly to MainActivity with zero intermediate black/blank frame.
        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        splashScreen.setOnExitAnimationListener(splashScreenView -> splashScreenView.remove());

        // Seed the first-party app-shell cookie before WebView loads so the server
        // routes directly to Sign In / Workspace without flashing the landing page.
        seedAppShellCookie();

        super.onCreate(savedInstanceState);

        // Strictly disable remote WebView inspection in production release builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        this.currentDarkMode = resolveInitialDarkMode();
        hardenWebView();
        configureSafeAreaSystemBars(this.currentDarkMode);

        // Only play the 3-stage brand intro on a genuine cold app launch.
        if (savedInstanceState == null && !coldLaunchIntroCompleted) {
            attachNativeBrandIntro(this.currentDarkMode);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (this.webContainerView != null) {
            ViewCompat.requestApplyInsets(this.webContainerView);
        }
    }

    @Override
    public void onPause() {
        flushWebViewCookies();
        super.onPause();
    }

    @Override
    public void onStop() {
        flushWebViewCookies();
        super.onStop();
    }

    @Override
    public void onDestroy() {
        flushWebViewCookies();
        mainHandler.removeCallbacksAndMessages(null);
        stopIntroAnimations();
        super.onDestroy();
    }

    private void flushWebViewCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // Non-blocking best-effort SQLite cookie persistence
        }
    }

    private void seedAppShellCookie() {
        try {
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setCookie(PRODUCTION_ORIGIN, APP_SHELL_COOKIE);
            cookieManager.flush();
        } catch (Exception ignored) {
            // Fall back safely to the FolionAndroidApp user-agent signal
        }
    }

    /**
     * Resolves startup theme immediately from the user's persisted Folionz preference
     * (falling back to Android OS night mode when set to "system" or on first install).
     */
    private boolean resolveInitialDarkMode() {
        SharedPreferences prefs = getSharedPreferences(THEME_PREFS_NAME, Context.MODE_PRIVATE);
        String savedPref = prefs.getString(KEY_THEME_PREF, "system");
        if ("dark".equals(savedPref)) {
            return true;
        }
        if ("light".equals(savedPref)) {
            return false;
        }
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    }

    private void persistThemePreference(boolean isDark, String themePref) {
        String normalizedPref =
            ("light".equals(themePref) || "dark".equals(themePref) || "system".equals(themePref))
                ? themePref
                : (isDark ? "dark" : "light");
        getSharedPreferences(THEME_PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME_PREF, normalizedPref)
            .putBoolean(KEY_RESOLVED_DARK, isDark)
            .apply();
    }

    private boolean isReducedMotionEnabled() {
        try {
            float scale = Settings.Global.getFloat(
                getContentResolver(),
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1.0f
            );
            return scale <= 0f;
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * Applies Android 15/16 (API 35/36) edge-to-edge WindowInsets physically onto the
     * WebView via MarginLayoutParams (system bars, display cutouts/notches, and IME
     * keyboard) while keeping the CoordinatorLayout host painted with the active theme
     * surface color behind the status/nav bars and keeping the launch intro edge-to-edge.
     *
     * Applying margins directly to the WebView (instead of CoordinatorLayout padding)
     * guarantees the Folionz header can never sit underneath the Android status bar or
     * camera cutout on any OEM or WebView version, while zeroing forwarded system bar
     * insets prevents double top spacing inside CSS.
     */
    private void configureSafeAreaSystemBars(boolean initialDark) {
        if (this.bridge == null) {
            return;
        }
        WebView webView = this.bridge.getWebView();
        if (webView == null) {
            return;
        }
        this.appWebView = webView;

        ViewParent parent = webView.getParent();
        View container = parent instanceof View ? (View) parent : webView;
        this.webContainerView = container;

        applySurfaceTheme(initialDark);

        // Explicitly opt into consistent edge-to-edge WindowInsets dispatch across
        // Android 7-16 so MainActivity always receives deterministic status bar &
        // cutout metrics and physically insets the WebView below the status bar.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        ViewCompat.setOnApplyWindowInsetsListener(container, (view, windowInsets) -> {
            Insets barAndCutout = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
            );
            Insets stableTopAndCutout = windowInsets.getInsetsIgnoringVisibility(
                WindowInsetsCompat.Type.statusBars()
                    | WindowInsetsCompat.Type.displayCutout()
            );
            int effectiveTop = Math.max(barAndCutout.top, stableTopAndCutout.top);
            Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            int effectiveBottom = Math.max(barAndCutout.bottom, imeInsets.bottom);

            this.lastLeftSafeInsetPx = barAndCutout.left;
            this.lastTopSafeInsetPx = effectiveTop;

            ViewGroup.LayoutParams rawParams = webView.getLayoutParams();
            if (rawParams instanceof ViewGroup.MarginLayoutParams) {
                ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) rawParams;
                if (
                    lp.leftMargin != barAndCutout.left
                        || lp.topMargin != effectiveTop
                        || lp.rightMargin != barAndCutout.right
                        || lp.bottomMargin != effectiveBottom
                ) {
                    lp.setMargins(
                        barAndCutout.left,
                        effectiveTop,
                        barAndCutout.right,
                        effectiveBottom
                    );
                    webView.setLayoutParams(lp);
                    webView.requestLayout();
                }
            } else {
                view.setPadding(
                    barAndCutout.left,
                    effectiveTop,
                    barAndCutout.right,
                    effectiveBottom
                );
            }

            // Explicitly zero forwarded system bar insets instead of returning CONSUMED
            // so Chromium recalculates layout cleanly without double CSS top padding.
            return new WindowInsetsCompat.Builder(windowInsets)
                .setInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout(),
                    Insets.NONE
                )
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                .build();
        });

        // Guarantee insets are applied as soon as the container attaches to the window
        // (calling requestApplyInsets during onCreate alone can be dropped on some OEMs).
        if (container.isAttachedToWindow()) {
            ViewCompat.requestApplyInsets(container);
        } else {
            container.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener() {
                @Override
                public void onViewAttachedToWindow(View v) {
                    v.removeOnAttachStateChangeListener(this);
                    ViewCompat.requestApplyInsets(v);
                }

                @Override
                public void onViewDetachedFromWindow(View v) {
                    // No-op
                }
            });
        }
    }

    /**
     * Synchronizes Window, WebView, host container, launch overlay, and system bar icon
     * luminance atomically so the WebView never exposes an unintended dark or white flash.
     */
    private void applySurfaceTheme(boolean isDark) {
        this.currentDarkMode = isDark;
        int bgColor = isDark ? DARK_SURFACE_BG : LIGHT_SURFACE_BG;

        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(bgColor);

        if (this.webContainerView != null) {
            this.webContainerView.setBackgroundColor(bgColor);
        }
        if (this.appWebView != null) {
            this.appWebView.setBackgroundColor(bgColor);
        }
        if (this.launchOverlay != null && !this.launchOverlayDismissed) {
            this.launchOverlay.setBackgroundColor(bgColor);
            if (this.launchWordmarkView != null) {
                this.launchWordmarkView.setTextColor(
                    isDark ? DARK_WORDMARK_INK : LIGHT_WORDMARK_INK
                );
            }
            if (this.launchHaloView != null) {
                this.launchHaloView.setAlpha(isDark ? 0.44f : 0.24f);
            }
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            decorView
        );
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    @SuppressWarnings("deprecation")
    private void hardenWebView() {
        if (this.bridge == null) {
            return;
        }
        WebView webView = this.bridge.getWebView();
        if (webView == null) {
            return;
        }
        this.appWebView = webView;

        // Paint WebView immediately with the resolved theme surface before any URL loads.
        webView.setBackgroundColor(this.currentDarkMode ? DARK_SURFACE_BG : LIGHT_SURFACE_BG);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        // Content access stays enabled for Android Photo Picker / file upload URIs
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);

        webView.addJavascriptInterface(new NativeSplashBridge(), "FolionNativeSplash");
    }

    /**
     * Seamlessly continues from Android's system SplashScreen using the exact complete
     * official Folionz rounded-square purple logo (120dp, 1:1 geometry lock) and plays a
     * refined 3-stage startup experience:
     *   Stage 1 (Entrance)     -> Calm opacity + scale settle & subtle Folionz wordmark reveal
     *   Stage 2 (Presentation) -> Subtle dimensional settle + clipped diagonal lighting sweep
     *   Stage 3 (Transition)   -> Coordinated handoff toward header logo + seamless crossfade
     */
    private void attachNativeBrandIntro(boolean isDark) {
        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) {
            return;
        }

        launchOverlayShownAtMs = SystemClock.uptimeMillis();
        launchOverlayDismissed = false;

        int bgColor = isDark ? DARK_SURFACE_BG : LIGHT_SURFACE_BG;
        boolean reducedMotion = isReducedMotionEnabled();

        FrameLayout overlay = new FrameLayout(this);
        overlay.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        overlay.setBackgroundColor(bgColor);
        overlay.setClickable(true);
        overlay.setFocusable(true);
        overlay.setElevation(dpToPx(24));

        // Subtle ambient lavender halo behind the complete purple squircle logo
        int haloSize = dpToPx(204);
        View halo = new View(this);
        halo.setBackgroundResource(R.drawable.ic_splash_halo);
        halo.setAlpha(isDark ? 0.44f : 0.24f);
        FrameLayout.LayoutParams haloParams = new FrameLayout.LayoutParams(haloSize, haloSize);
        haloParams.gravity = Gravity.CENTER;
        overlay.addView(halo, haloParams);

        // Centered logo container (exact 120dp matching Android 12+ ic_splash_logo 1:1)
        final int logoPx = dpToPx(SPLASH_LOGO_DP);
        FrameLayout logoCard = new FrameLayout(this);
        logoCard.setElevation(dpToPx(isDark ? 10 : 8));
        logoCard.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                float radius = Math.min(view.getWidth(), view.getHeight()) * SPLASH_CORNER_RATIO;
                outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), radius);
            }
        });
        logoCard.setClipToOutline(true);

        // Exact complete official Folionz rounded-square purple gradient logo (Picture 1)
        ImageView logoImage = new ImageView(this);
        logoImage.setImageResource(R.drawable.folionz_splash_logo);
        logoImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logoImage.setContentDescription(getString(R.string.app_name));
        logoCard.addView(
            logoImage,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        // Refined diagonal lighting sweep strictly clipped inside the squircle logo outline
        LogoLightingSweepView sweepView = new LogoLightingSweepView(this);
        logoCard.addView(
            sweepView,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        FrameLayout.LayoutParams logoParams = new FrameLayout.LayoutParams(logoPx, logoPx);
        logoParams.gravity = Gravity.CENTER;
        overlay.addView(logoCard, logoParams);

        // Subtle brand label anchored cleanly below the centered logo (zero center shift)
        TextView wordmark = new TextView(this);
        wordmark.setText(R.string.app_name);
        wordmark.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f);
        wordmark.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        wordmark.setLetterSpacing(-0.02f);
        wordmark.setTextColor(isDark ? DARK_WORDMARK_INK : LIGHT_WORDMARK_INK);
        wordmark.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams wordmarkParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        wordmarkParams.gravity = Gravity.CENTER;
        wordmarkParams.topMargin = dpToPx(86);
        overlay.addView(wordmark, wordmarkParams);

        root.addView(overlay);
        this.launchOverlay = overlay;
        this.logoCardFrame = logoCard;
        this.logoSweepView = sweepView;
        this.launchHaloView = halo;
        this.launchWordmarkView = wordmark;

        if (!reducedMotion) {
            runStage1AndStage2Animations(logoCard, sweepView, halo, wordmark, isDark);
        } else {
            wordmark.setAlpha(0.92f);
        }

        mainHandler.postDelayed(failsafeDismissRunnable, MAX_SPLASH_FAILSAFE_MS);
    }

    private void runStage1AndStage2Animations(
        View logoCard,
        LogoLightingSweepView sweepView,
        View halo,
        TextView wordmark,
        boolean isDark
    ) {
        PathInterpolator easeOut = new PathInterpolator(0.22f, 1f, 0.36f, 1f);
        PathInterpolator calmEase = new PathInterpolator(0.4f, 0f, 0.2f, 1f);

        // Stage 1 — Entrance: calm opacity & scale settle from the system splash lock-in
        logoCard.setScaleX(0.965f);
        logoCard.setScaleY(0.965f);
        logoCard.setAlpha(0.94f);
        wordmark.setAlpha(0f);
        wordmark.setTranslationY(dpToPx(8));

        ObjectAnimator logoEnter = ObjectAnimator.ofPropertyValuesHolder(
            logoCard,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.965f, 1.0f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.965f, 1.0f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 0.94f, 1.0f)
        );
        logoEnter.setDuration(STAGE1_ENTRANCE_MS);
        logoEnter.setInterpolator(easeOut);

        ObjectAnimator wordmarkEnter = ObjectAnimator.ofPropertyValuesHolder(
            wordmark,
            PropertyValuesHolder.ofFloat(View.ALPHA, 0f, 0.92f),
            PropertyValuesHolder.ofFloat(View.TRANSLATION_Y, dpToPx(8), 0f)
        );
        wordmarkEnter.setStartDelay(110L);
        wordmarkEnter.setDuration(300L);
        wordmarkEnter.setInterpolator(easeOut);

        // Stage 2 — Logo presentation: subtle dimensional settle + refined lighting sweep
        Keyframe[] settleScaleFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, 1.000f),
            withInterpolator(Keyframe.ofFloat(0.28f, 1.028f), calmEase),
            withInterpolator(Keyframe.ofFloat(0.62f, 1.000f), calmEase),
            Keyframe.ofFloat(1.00f, 1.000f)
        };
        ObjectAnimator dimensionalSettle = ObjectAnimator.ofPropertyValuesHolder(
            logoCard,
            PropertyValuesHolder.ofKeyframe(View.SCALE_X, settleScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.SCALE_Y, settleScaleFrames)
        );
        dimensionalSettle.setDuration(STAGE2_CYCLE_MS);
        dimensionalSettle.setRepeatCount(ValueAnimator.INFINITE);
        dimensionalSettle.setRepeatMode(ValueAnimator.RESTART);

        // Refined diagonal lighting sweep gliding smoothly across the purple squircle
        Keyframe[] sweepFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, -0.55f),
            withInterpolator(Keyframe.ofFloat(0.36f, 1.55f), calmEase),
            Keyframe.ofFloat(1.00f, 1.55f)
        };
        ObjectAnimator sweepAnim = ObjectAnimator.ofPropertyValuesHolder(
            sweepView,
            PropertyValuesHolder.ofKeyframe("sweepProgress", sweepFrames)
        );
        sweepAnim.setDuration(STAGE2_CYCLE_MS);
        sweepAnim.setRepeatCount(ValueAnimator.INFINITE);
        sweepAnim.setRepeatMode(ValueAnimator.RESTART);

        float baseHaloAlpha = isDark ? 0.42f : 0.22f;
        float peakHaloAlpha = isDark ? 0.68f : 0.40f;
        Keyframe[] haloAlphaFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, baseHaloAlpha),
            withInterpolator(Keyframe.ofFloat(0.28f, peakHaloAlpha), calmEase),
            withInterpolator(Keyframe.ofFloat(0.62f, baseHaloAlpha), calmEase),
            Keyframe.ofFloat(1.00f, baseHaloAlpha)
        };
        Keyframe[] haloScaleFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, 0.96f),
            withInterpolator(Keyframe.ofFloat(0.28f, 1.06f), calmEase),
            withInterpolator(Keyframe.ofFloat(0.62f, 0.96f), calmEase),
            Keyframe.ofFloat(1.00f, 0.96f)
        };
        ObjectAnimator haloBreath = ObjectAnimator.ofPropertyValuesHolder(
            halo,
            PropertyValuesHolder.ofKeyframe(View.SCALE_X, haloScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.SCALE_Y, haloScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.ALPHA, haloAlphaFrames)
        );
        haloBreath.setDuration(STAGE2_CYCLE_MS);
        haloBreath.setRepeatCount(ValueAnimator.INFINITE);
        haloBreath.setRepeatMode(ValueAnimator.RESTART);

        AnimatorSet stage1 = new AnimatorSet();
        stage1.playTogether(logoEnter, wordmarkEnter);

        AnimatorSet stage2 = new AnimatorSet();
        stage2.playTogether(dimensionalSettle, sweepAnim, haloBreath);

        AnimatorSet fullSequence = new AnimatorSet();
        fullSequence.playSequentially(stage1, stage2);
        fullSequence.start();
        this.introPresentationAnimator = fullSequence;
    }

    private static Keyframe withInterpolator(Keyframe frame, PathInterpolator interpolator) {
        frame.setInterpolator(interpolator);
        return frame;
    }

    private void stopIntroAnimations() {
        if (introPresentationAnimator != null) {
            introPresentationAnimator.cancel();
            introPresentationAnimator = null;
        }
    }

    /**
     * Stage 3 — Seamless Transition into the rendered login panel or workspace.
     * Coordinates the logo smoothly toward the rendered header BrandMark when available
     * while cross-fading the overlay with zero blank frames.
     */
    private void dismissLaunchOverlay(
        boolean immediate,
        boolean hasTarget,
        float targetCenterXRatio,
        float targetCenterYRatio,
        float targetSizeDp
    ) {
        mainHandler.post(() -> {
            if (launchOverlayDismissed || launchOverlay == null) {
                return;
            }
            boolean reducedMotion = isReducedMotionEnabled();
            long elapsed = SystemClock.uptimeMillis() - launchOverlayShownAtMs;
            long minDuration = reducedMotion ? 220L : MIN_SPLASH_VISIBLE_MS;
            long delay = immediate ? 0L : Math.max(0L, minDuration - elapsed);

            mainHandler.removeCallbacks(failsafeDismissRunnable);
            mainHandler.postDelayed(() -> {
                if (launchOverlayDismissed || launchOverlay == null) {
                    return;
                }
                launchOverlayDismissed = true;
                coldLaunchIntroCompleted = true;
                stopIntroAnimations();

                final FrameLayout overlay = launchOverlay;
                final FrameLayout logoCard = logoCardFrame;
                final View halo = launchHaloView;
                final TextView wordmark = launchWordmarkView;
                final LogoLightingSweepView sweep = logoSweepView;

                if (sweep != null) {
                    sweep.setSweepProgress(2f);
                }

                PathInterpolator exitEase = new PathInterpolator(0.22f, 1f, 0.36f, 1f);
                long exitMs = reducedMotion ? 180L : STAGE3_EXIT_MS;

                if (wordmark != null) {
                    wordmark.animate()
                        .alpha(0f)
                        .translationY(reducedMotion ? 0f : -dpToPx(6))
                        .setDuration(Math.min(200L, exitMs))
                        .setInterpolator(exitEase)
                        .start();
                }

                if (halo != null) {
                    halo.animate()
                        .alpha(0f)
                        .setDuration(Math.min(220L, exitMs))
                        .setInterpolator(exitEase)
                        .start();
                }

                if (logoCard != null) {
                    if (!reducedMotion && hasTarget && targetSizeDp >= 24f && targetSizeDp <= 96f) {
                        int overlayW = overlay.getWidth();
                        int overlayH = overlay.getHeight();
                        int webW = appWebView != null && appWebView.getWidth() > 0
                            ? appWebView.getWidth()
                            : overlayW;
                        int webH = appWebView != null && appWebView.getHeight() > 0
                            ? appWebView.getHeight()
                            : overlayH;

                        float targetAbsX = lastLeftSafeInsetPx + (targetCenterXRatio * webW);
                        float targetAbsY = lastTopSafeInsetPx + (targetCenterYRatio * webH);
                        float dx = targetAbsX - (overlayW * 0.5f);
                        float dy = targetAbsY - (overlayH * 0.5f);
                        float targetScale = Math.max(
                            0.25f,
                            Math.min(0.85f, targetSizeDp / (float) SPLASH_LOGO_DP)
                        );

                        logoCard.animate()
                            .translationX(dx)
                            .translationY(dy)
                            .scaleX(targetScale)
                            .scaleY(targetScale)
                            .alpha(0f)
                            .setDuration(exitMs)
                            .setInterpolator(exitEase)
                            .start();
                    } else {
                        logoCard.animate()
                            .scaleX(reducedMotion ? 1.0f : 0.96f)
                            .scaleY(reducedMotion ? 1.0f : 0.96f)
                            .alpha(0f)
                            .setDuration(exitMs)
                            .setInterpolator(exitEase)
                            .start();
                    }
                }

                overlay.animate()
                    .alpha(0f)
                    .setDuration(exitMs)
                    .setInterpolator(exitEase)
                    .setListener(new AnimatorListenerAdapter() {
                        @Override
                        public void onAnimationEnd(Animator animation) {
                            ViewGroup parent = (ViewGroup) overlay.getParent();
                            if (parent != null) {
                                parent.removeView(overlay);
                            }
                            launchOverlay = null;
                            logoCardFrame = null;
                            logoSweepView = null;
                            launchHaloView = null;
                            launchWordmarkView = null;
                        }
                    })
                    .start();
            }, delay);
        });
    }

    private int dpToPx(int dp) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                dp,
                getResources().getDisplayMetrics()
            )
        );
    }

    /**
     * Lightweight GPU-friendly diagonal lighting sweep drawn across the clipped
     * rounded-square logo without altering the underlying official logo artwork.
     */
    private static final class LogoLightingSweepView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Matrix shaderMatrix = new Matrix();
        private LinearGradient gradient;
        private float sweepProgress = -0.55f;

        LogoLightingSweepView(Context context) {
            super(context);
            setWillNotDraw(false);
        }

        public float getSweepProgress() {
            return sweepProgress;
        }

        public void setSweepProgress(float progress) {
            this.sweepProgress = progress;
            invalidate();
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldw, int oldh) {
            super.onSizeChanged(w, h, oldw, oldh);
            if (w <= 0 || h <= 0) {
                return;
            }
            float bandWidth = w * 0.56f;
            gradient = new LinearGradient(
                0f,
                0f,
                bandWidth,
                bandWidth * 0.42f,
                new int[] {
                    Color.TRANSPARENT,
                    Color.argb(46, 255, 255, 255),
                    Color.argb(72, 255, 255, 255),
                    Color.argb(38, 255, 255, 255),
                    Color.TRANSPARENT
                },
                new float[] { 0f, 0.34f, 0.50f, 0.66f, 1f },
                Shader.TileMode.CLAMP
            );
            paint.setShader(gradient);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (gradient == null || sweepProgress < -0.5f || sweepProgress > 1.5f) {
                return;
            }
            float w = getWidth();
            float h = getHeight();
            shaderMatrix.reset();
            shaderMatrix.setTranslate((sweepProgress * (w + h * 0.45f)) - (w * 0.45f), 0f);
            gradient.setLocalMatrix(shaderMatrix);
            canvas.drawRect(0f, 0f, w, h, paint);
        }
    }

    private final class NativeSplashBridge {
        @JavascriptInterface
        public void dismiss() {
            dismissLaunchOverlay(false, false, 0.5f, 0.5f, 0f);
        }

        @JavascriptInterface
        public void dismissToTarget(
            float centerXRatio,
            float centerYRatio,
            float targetSizeDp,
            boolean hasTarget
        ) {
            dismissLaunchOverlay(
                false,
                hasTarget,
                centerXRatio,
                centerYRatio,
                targetSizeDp
            );
        }

        @JavascriptInterface
        public void dismissImmediate() {
            dismissLaunchOverlay(true, false, 0.5f, 0.5f, 0f);
        }

        @JavascriptInterface
        public void syncTheme(boolean isDark) {
            persistThemePreference(isDark, isDark ? "dark" : "light");
            mainHandler.post(() -> applySurfaceTheme(isDark));
        }

        @JavascriptInterface
        public void syncThemeWithPreference(boolean isDark, String preference) {
            persistThemePreference(isDark, preference);
            mainHandler.post(() -> applySurfaceTheme(isDark));
        }

        @JavascriptInterface
        public void flushCookies() {
            flushWebViewCookies();
        }

        @JavascriptInterface
        public boolean hasNativeSafeInsets() {
            return lastTopSafeInsetPx > 0;
        }
    }
}
