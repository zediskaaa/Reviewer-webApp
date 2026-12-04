package app.folionz.android;

import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PRODUCTION_ORIGIN = "https://folionz.vercel.app";
    private static final String APP_SHELL_COOKIE =
        "folion_app_shell=android; Path=/; Max-Age=31536000; SameSite=Lax; Secure";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Seed the first-party app-shell cookie before WebView loads so the server
        // routes directly to Sign In / Workspace without flashing the desktop landing page.
        seedAppShellCookie();

        super.onCreate(savedInstanceState);

        // Strictly disable remote WebView inspection in production release builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        hardenWebView();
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
    }
}
