import Capacitor
import SwiftUI
import UIKit
import WebKit

/// Hosts folionz.vercel.app in Capacitor's web view and adds the native parts:
/// launch splash, theme-aware status bar and edge-swipe navigation.
final class FolionzViewController: CAPBridgeViewController {
    private enum Timing {
        static let minimumSplash: TimeInterval = 0.95
        static let slowSplash: TimeInterval = 4
        static let maximumSplash: TimeInterval = 15
        static let exit: TimeInterval = 0.4
    }

    private let splash = LaunchSplashModel(theme: .saved)
    private var splashHost: UIHostingController<LaunchSplashView>?
    private var splashShownAt = Date()
    private var isSplashDismissalScheduled = false
    private var navigationFilter: NavigationFailureFilter?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }

        let content = webView.configuration.userContentController
        content.addUserScript(ShellBridge.userScript)
        content.add(ShellBridge { [weak self] in self?.handle($0) }, name: ShellBridge.handlerName)

        if let handler = webView.navigationDelegate as? WebViewDelegationHandler {
            let filter = NavigationFailureFilter(handler: handler)
            navigationFilter = filter
            webView.navigationDelegate = filter
        }

        webView.allowsBackForwardNavigationGestures = true
    }

    override func viewDidLoad() {
        apply(.saved)
        showSplash()
        super.viewDidLoad()
    }

    private func handle(_ message: ShellBridge.Message) {
        switch message {
        case .theme(let theme):
            theme.save()
            apply(theme)
        case .dismissSplash(let target):
            dismissSplash(target: target, after: Timing.minimumSplash - Date().timeIntervalSince(splashShownAt))
        case .dismissSplashImmediately:
            dismissSplash(target: nil, after: 0)
        }
    }

    // MARK: - Theme

    private func apply(_ theme: ShellTheme) {
        webView?.backgroundColor = theme.canvas
        webView?.scrollView.backgroundColor = theme.canvas
        view.window?.backgroundColor = theme.canvas
        // Also sets prefers-color-scheme, the keyboard and native sheets.
        view.window?.overrideUserInterfaceStyle = theme.preference.interfaceStyle
        splash.canvas = theme.canvas
        splash.isDark = theme.isDark
        setStatusBarStyle(theme.statusBarStyle)
    }

    // MARK: - Splash

    private func showSplash() {
        let host = UIHostingController(rootView: LaunchSplashView(model: splash))
        host.view.backgroundColor = .clear
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        host.view.accessibilityViewIsModal = true
        addChild(host)
        view.addSubview(host.view)
        host.didMove(toParent: self)
        splashHost = host
        splashShownAt = Date()

        DispatchQueue.main.asyncAfter(deadline: .now() + Timing.slowSplash) { [weak self] in
            guard let self = self else { return }
            withAnimation { self.splash.isSlow = true }
        }
        // The page may never report back, for example if its scripts fail.
        DispatchQueue.main.asyncAfter(deadline: .now() + Timing.maximumSplash) { [weak self] in
            self?.dismissSplash(target: nil, after: 0)
        }
    }

    private func dismissSplash(target: SplashTarget?, after delay: TimeInterval) {
        guard splashHost != nil, !isSplashDismissalScheduled else { return }
        isSplashDismissalScheduled = true

        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, delay)) { [weak self] in
            guard let self = self else { return }
            withAnimation(.easeInOut(duration: Timing.exit)) {
                self.splash.target = target
                self.splash.isLeaving = true
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Timing.exit) { [weak self] in
                self?.removeSplash()
            }
        }
    }

    private func removeSplash() {
        splashHost?.willMove(toParent: nil)
        splashHost?.view.removeFromSuperview()
        splashHost?.removeFromParent()
        splashHost = nil
    }
}
