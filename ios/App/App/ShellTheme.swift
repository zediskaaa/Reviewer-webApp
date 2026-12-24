import UIKit

/// The theme last chosen on the web side, kept so the next launch opens in the
/// right colours before the page has loaded.
struct ShellTheme: Equatable {
    enum Preference: String {
        case light, dark, system

        var interfaceStyle: UIUserInterfaceStyle {
            switch self {
            case .light: return .light
            case .dark: return .dark
            case .system: return .unspecified
            }
        }
    }

    let preference: Preference
    let isDark: Bool

    /// Same values as `--background` in app/globals.css.
    var canvas: UIColor {
        isDark
            ? UIColor(red: 10 / 255, green: 10 / 255, blue: 10 / 255, alpha: 1)
            : UIColor(red: 244 / 255, green: 242 / 255, blue: 251 / 255, alpha: 1)
    }

    var statusBarStyle: UIStatusBarStyle {
        isDark ? .lightContent : .darkContent
    }

    private static let preferenceKey = "folionz.themePreference"

    /// Dark is the web app's default when nothing has been chosen.
    static var saved: ShellTheme {
        let raw = UserDefaults.standard.string(forKey: preferenceKey) ?? ""
        let preference = Preference(rawValue: raw) ?? .dark
        let isDark: Bool
        switch preference {
        case .light: isDark = false
        case .dark: isDark = true
        case .system: isDark = UIScreen.main.traitCollection.userInterfaceStyle == .dark
        }
        return ShellTheme(preference: preference, isDark: isDark)
    }

    func save() {
        UserDefaults.standard.set(preference.rawValue, forKey: Self.preferenceKey)
    }
}
