package app.folionz.android;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.AnimatorSet;
import android.animation.Keyframe;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.animation.PathInterpolator;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PRODUCTION_ORIGIN = "https://folionz.vercel.app";
    private static final String APP_SHELL_COOKIE =
        "folion_app_shell=android; Path=/; Max-Age=31536000; SameSite=Lax; Secure";
    private static final int LIGHT_SYSTEM_BAR_BG = Color.parseColor("#F2F2F2");
    private static final int DARK_SYSTEM_BAR_BG = Color.parseColor("#0E0E11");
    private static final long MIN_SPLASH_VISIBLE_MS = 950L;
    private static final long MAX_SPLASH_FAILSAFE_MS = 8000L;
    private static final long HEARTBEAT_CYCLE_MS = 2600L;
    private static final long SPLASH_EXIT_MS = 460L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private View webContainerView;
    private FrameLayout launchOverlay;
    private ImageView launchLogoView;
    private View launchHaloView;
    private AnimatorSet heartbeatAnimator;
    private long launchOverlayShownAtMs = 0L;
    private boolean launchOverlayDismissed = false;
    private final Runnable failsafeDismissRunnable = () -> dismissLaunchOverlay(true);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Seed the first-party app-shell cookie before WebView loads so the server
        // routes directly to Sign In / Workspace without flashing the landing page.
        seedAppShellCookie();

        super.onCreate(savedInstanceState);

        // Strictly disable remote WebView inspection in production release builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        hardenWebView();
        configureSafeAreaSystemBars();
        attachNativeHeartbeatSplash();
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        stopHeartbeatAnimation();
        super.onDestroy();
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
     * Applies Android 15/16 (API 35/36) edge-to-edge WindowInsets cleanly onto the
     * WebView's host container (system bars, display cutouts/notches, and IME keyboard)
     * while leaving the launch splash overlay true edge-to-edge. Returning CONSUMED
     * prevents double top padding inside the WebView.
     */
    private void configureSafeAreaSystemBars() {
        if (this.bridge == null) {
            return;
        }
        WebView webView = this.bridge.getWebView();
        if (webView == null) {
            return;
        }

        ViewParent parent = webView.getParent();
        View container = parent instanceof View ? (View) parent : webView;
        this.webContainerView = container;

        boolean initialDark =
            (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        applySystemBarAppearance(initialDark);

        ViewCompat.setOnApplyWindowInsetsListener(container, (view, windowInsets) -> {
            Insets safeInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(
                safeInsets.left,
                safeInsets.top,
                safeInsets.right,
                safeInsets.bottom
            );
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(container);
    }

    private void applySystemBarAppearance(boolean isDark) {
        int bgColor = isDark ? DARK_SYSTEM_BAR_BG : LIGHT_SYSTEM_BAR_BG;
        if (this.webContainerView != null) {
            this.webContainerView.setBackgroundColor(bgColor);
        }
        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(bgColor);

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
     * Seamlessly takes over from Android's static system splash screen with the exact
     * same official Folionz emblem geometry and starts a calm, slow double-beat heartbeat
     * animation + soft ambient lavender halo while the login panel or workspace loads.
     */
    private void attachNativeHeartbeatSplash() {
        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) {
            return;
        }

        launchOverlayShownAtMs = SystemClock.uptimeMillis();
        launchOverlayDismissed = false;

        FrameLayout overlay = new FrameLayout(this);
        overlay.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        overlay.setBackgroundColor(ContextCompat.getColor(this, R.color.folion_splash_bg));
        overlay.setClickable(true);
        overlay.setFocusable(true);
        overlay.setElevation(dpToPx(24));

        // Soft ambient lavender glow breathing behind the floating official logo
        int haloSize = dpToPx(236);
        View halo = new View(this);
        halo.setBackgroundResource(R.drawable.ic_splash_halo);
        halo.setAlpha(0.42f);
        FrameLayout.LayoutParams haloParams = new FrameLayout.LayoutParams(haloSize, haloSize);
        haloParams.gravity = Gravity.CENTER;
        overlay.addView(halo, haloParams);

        // Official Folionz 3-page folded emblem (288dp viewport matches Android 12+ system splash 1:1)
        int logoSize = dpToPx(288);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_splash_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setContentDescription(getString(R.string.app_name));
        FrameLayout.LayoutParams logoParams = new FrameLayout.LayoutParams(logoSize, logoSize);
        logoParams.gravity = Gravity.CENTER;
        overlay.addView(logo, logoParams);

        root.addView(overlay);
        this.launchOverlay = overlay;
        this.launchLogoView = logo;
        this.launchHaloView = halo;

        startSlowHeartbeatAnimation(logo, halo);
        mainHandler.postDelayed(failsafeDismissRunnable, MAX_SPLASH_FAILSAFE_MS);
    }

    private void startSlowHeartbeatAnimation(View logo, View halo) {
        PathInterpolator organicEase = new PathInterpolator(0.42f, 0f, 0.2f, 1f);

        // Slow, calm organic lub-dub heartbeat curve (2.6s per resting cycle)
        Keyframe[] logoScaleFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, 1.000f),
            withInterpolator(Keyframe.ofFloat(0.15f, 1.060f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.27f, 1.012f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.42f, 1.080f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.66f, 1.000f), organicEase),
            Keyframe.ofFloat(1.00f, 1.000f)
        };

        ObjectAnimator logoPulse = ObjectAnimator.ofPropertyValuesHolder(
            logo,
            PropertyValuesHolder.ofKeyframe(View.SCALE_X, logoScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.SCALE_Y, logoScaleFrames)
        );
        logoPulse.setDuration(HEARTBEAT_CYCLE_MS);
        logoPulse.setRepeatCount(ValueAnimator.INFINITE);
        logoPulse.setRepeatMode(ValueAnimator.RESTART);

        // Synchronized lavender aura harmonic breath
        Keyframe[] haloScaleFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, 0.94f),
            withInterpolator(Keyframe.ofFloat(0.15f, 1.09f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.27f, 1.00f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.42f, 1.18f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.66f, 0.94f), organicEase),
            Keyframe.ofFloat(1.00f, 0.94f)
        };
        Keyframe[] haloAlphaFrames = new Keyframe[] {
            Keyframe.ofFloat(0.00f, 0.42f),
            withInterpolator(Keyframe.ofFloat(0.15f, 0.78f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.27f, 0.52f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.42f, 0.92f), organicEase),
            withInterpolator(Keyframe.ofFloat(0.66f, 0.42f), organicEase),
            Keyframe.ofFloat(1.00f, 0.42f)
        };

        ObjectAnimator haloBreath = ObjectAnimator.ofPropertyValuesHolder(
            halo,
            PropertyValuesHolder.ofKeyframe(View.SCALE_X, haloScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.SCALE_Y, haloScaleFrames),
            PropertyValuesHolder.ofKeyframe(View.ALPHA, haloAlphaFrames)
        );
        haloBreath.setDuration(HEARTBEAT_CYCLE_MS);
        haloBreath.setRepeatCount(ValueAnimator.INFINITE);
        haloBreath.setRepeatMode(ValueAnimator.RESTART);

        AnimatorSet set = new AnimatorSet();
        set.playTogether(logoPulse, haloBreath);
        set.start();
        this.heartbeatAnimator = set;
    }

    private static Keyframe withInterpolator(Keyframe frame, PathInterpolator interpolator) {
        frame.setInterpolator(interpolator);
        return frame;
    }

    private void stopHeartbeatAnimation() {
        if (heartbeatAnimator != null) {
            heartbeatAnimator.cancel();
            heartbeatAnimator = null;
        }
    }

    private void dismissLaunchOverlay(boolean immediate) {
        mainHandler.post(() -> {
            if (launchOverlayDismissed || launchOverlay == null) {
                return;
            }
            long elapsed = SystemClock.uptimeMillis() - launchOverlayShownAtMs;
            long delay = immediate ? 0L : Math.max(0L, MIN_SPLASH_VISIBLE_MS - elapsed);

            mainHandler.removeCallbacks(failsafeDismissRunnable);
            mainHandler.postDelayed(() -> {
                if (launchOverlayDismissed || launchOverlay == null) {
                    return;
                }
                launchOverlayDismissed = true;
                stopHeartbeatAnimation();

                final FrameLayout overlay = launchOverlay;
                final ImageView logo = launchLogoView;
                PathInterpolator exitEase = new PathInterpolator(0.22f, 1f, 0.36f, 1f);

                if (logo != null) {
                    logo.animate()
                        .scaleX(1.045f)
                        .scaleY(1.045f)
                        .alpha(0f)
                        .setDuration(SPLASH_EXIT_MS)
                        .setInterpolator(exitEase)
                        .start();
                }

                overlay.animate()
                    .alpha(0f)
                    .setDuration(SPLASH_EXIT_MS)
                    .setInterpolator(exitEase)
                    .setListener(new AnimatorListenerAdapter() {
                        @Override
                        public void onAnimationEnd(Animator animation) {
                            ViewGroup parent = (ViewGroup) overlay.getParent();
                            if (parent != null) {
                                parent.removeView(overlay);
                            }
                            launchOverlay = null;
                            launchLogoView = null;
                            launchHaloView = null;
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

    private final class NativeSplashBridge {
        @JavascriptInterface
        public void dismiss() {
            dismissLaunchOverlay(false);
        }

        @JavascriptInterface
        public void dismissImmediate() {
            dismissLaunchOverlay(true);
        }

        @JavascriptInterface
        public void syncTheme(boolean isDark) {
            mainHandler.post(() -> applySystemBarAppearance(isDark));
        }
    }
}
