import CoreGraphics
import WebKit

/// Receives calls from `window.FolionNativeSplash`, the same object the Android
/// app exposes, so components/mobile/native-app-bridge.tsx drives both apps.
final class ShellBridge: NSObject, WKScriptMessageHandler {
    enum Message {
        case theme(ShellTheme)
        case dismissSplash(target: SplashTarget?)
        case dismissSplashImmediately
    }

    static let handlerName = "folionShell"

    static let userScript = WKUserScript(
        source: """
        (function () {
          if (window.FolionNativeSplash) return;
          function send(message) {
            try { window.webkit.messageHandlers.\(handlerName).postMessage(message); } catch (e) {}
          }
          window.__FOLION_APP_SHELL__ = "ios";
          window.FolionNativeSplash = Object.freeze({
            syncTheme: function (dark) {
              send({ type: "theme", dark: Boolean(dark), preference: dark ? "dark" : "light" });
            },
            syncThemeWithPreference: function (dark, preference) {
              send({ type: "theme", dark: Boolean(dark), preference: String(preference) });
            },
            dismiss: function () { send({ type: "dismiss" }); },
            dismissImmediate: function () { send({ type: "dismissImmediate" }); },
            dismissToTarget: function (x, y, size, hasTarget) {
              send(hasTarget
                ? { type: "dismiss", x: Number(x), y: Number(y), size: Number(size) }
                : { type: "dismiss" });
            },
            hasNativeSafeInsets: function () { return false; },
            flushCookies: function () {}
          });
        })();
        """,
        injectionTime: .atDocumentStart,
        forMainFrameOnly: true
    )

    private let onMessage: (Message) -> Void

    init(onMessage: @escaping (Message) -> Void) {
        self.onMessage = onMessage
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              Self.isTrusted(message.frameInfo.securityOrigin),
              let body = message.body as? [String: Any],
              let type = body["type"] as? String
        else { return }

        switch type {
        case "theme":
            guard let isDark = body["dark"] as? Bool else { return }
            let raw = body["preference"] as? String ?? ""
            let preference = ShellTheme.Preference(rawValue: raw) ?? (isDark ? .dark : .light)
            onMessage(.theme(ShellTheme(preference: preference, isDark: isDark)))
        case "dismiss":
            onMessage(.dismissSplash(target: Self.target(from: body)))
        case "dismissImmediate":
            onMessage(.dismissSplashImmediately)
        default:
            break
        }
    }

    private static func isTrusted(_ origin: WKSecurityOrigin) -> Bool {
        (origin.protocol == "https" && origin.host == "folionz.vercel.app")
            || (origin.protocol == "capacitor" && origin.host == "localhost")
    }

    private static func target(from body: [String: Any]) -> SplashTarget? {
        guard let x = body["x"] as? Double,
              let y = body["y"] as? Double,
              let size = body["size"] as? Double,
              (0...1).contains(x), (0...1).contains(y), (1...200).contains(size)
        else { return nil }
        return SplashTarget(center: CGPoint(x: x, y: y), size: size)
    }
}
