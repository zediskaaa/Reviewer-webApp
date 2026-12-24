import SwiftUI

/// Where the page's own logo sits, so the splash logo can land on it.
struct SplashTarget: Equatable {
    /// Fractions of the web view's width and height.
    let center: CGPoint
    /// Width in points.
    let size: CGFloat
}

@MainActor
final class LaunchSplashModel: ObservableObject {
    @Published var canvas: UIColor
    @Published var isDark: Bool
    @Published var isSlow = false
    @Published var isLeaving = false
    @Published var target: SplashTarget?

    init(theme: ShellTheme) {
        canvas = theme.canvas
        isDark = theme.isDark
    }
}

/// Continues LaunchScreen.storyboard with the same centred 120 pt logo and
/// stays up until the page reports that it has painted.
struct LaunchSplashView: View {
    private static let logoSize: CGFloat = 120

    @ObservedObject var model: LaunchSplashModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var sweep: CGFloat = -1

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                Color(model.canvas)

                logo
                    .scaleEffect(logoScale)
                    .position(logoCenter(in: proxy.size))

                if model.isSlow {
                    ProgressView()
                        .tint(model.isDark ? .white : .black)
                        .position(x: proxy.size.width / 2,
                                  y: proxy.size.height / 2 + Self.logoSize)
                        .transition(.opacity)
                }
            }
            .opacity(model.isLeaving ? 0 : 1)
        }
        .ignoresSafeArea()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Opening Folionz")
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.8).delay(0.15)) { sweep = 1 }
        }
    }

    private var logo: some View {
        Image("SplashLogo")
            .resizable()
            .frame(width: Self.logoSize, height: Self.logoSize)
            .overlay(
                LinearGradient(colors: [.clear, .white.opacity(0.35), .clear],
                               startPoint: .leading,
                               endPoint: .trailing)
                    .frame(width: Self.logoSize * 0.6, height: Self.logoSize * 1.6)
                    .rotationEffect(.degrees(20))
                    .offset(x: sweep * Self.logoSize * 1.2)
            )
            .mask(
                Image("SplashLogo")
                    .resizable()
                    .frame(width: Self.logoSize, height: Self.logoSize)
            )
    }

    private var landing: SplashTarget? {
        model.isLeaving && !reduceMotion ? model.target : nil
    }

    private var logoScale: CGFloat {
        landing.map { $0.size / Self.logoSize } ?? 1
    }

    private func logoCenter(in size: CGSize) -> CGPoint {
        let unit = landing?.center ?? CGPoint(x: 0.5, y: 0.5)
        return CGPoint(x: size.width * unit.x, y: size.height * unit.y)
    }
}
