import Capacitor
import WebKit

/// Capacitor opens the offline page after every failed navigation, including
/// ones that were only cancelled because a newer navigation replaced them.
/// This drops those and passes everything else on to Capacitor's own delegate.
final class NavigationFailureFilter: NSObject, WKNavigationDelegate {
    private nonisolated(unsafe) let handler: WebViewDelegationHandler

    init(handler: WebViewDelegationHandler) {
        self.handler = handler
        super.init()
    }

    override func responds(to aSelector: Selector!) -> Bool {
        super.responds(to: aSelector) || handler.responds(to: aSelector)
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        handler
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard !Self.isInterruption(error) else { return }
        handler.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard !Self.isInterruption(error) else { return }
        handler.webView(webView, didFail: navigation, withError: error)
    }

    private static func isInterruption(_ error: Error) -> Bool {
        let error = error as NSError
        let frameLoadInterrupted = 102
        return (error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled)
            || (error.domain == "WebKitErrorDomain" && error.code == frameLoadInterrupted)
    }
}
