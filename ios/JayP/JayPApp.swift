import SwiftUI

@main
struct JayPApp: App {
    @ObservedObject private var tether = TetherBridge.shared

    init() { TetherBridge.shared.start() }

    var body: some Scene {
        WindowGroup {
            WebContainer()
                .background(Color.black.ignoresSafeArea())
                .preferredColorScheme(.dark)
                .overlay(alignment: .top) {
                    // aviso de la cámara por cable (solo se ve con una cámara conectada)
                    if !tether.status.isEmpty {
                        Text(tether.status)
                            .font(.caption.weight(.semibold))
                            .foregroundColor(.white)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Capsule().fill(Color.black.opacity(0.75)))
                            .overlay(Capsule().stroke(Color.white.opacity(0.2)))
                            .padding(.top, 4)
                            .allowsHitTesting(false)
                    }
                }
        }
    }
}
