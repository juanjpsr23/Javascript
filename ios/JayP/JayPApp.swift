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
                    if !tether.status.isEmpty { TetherBanner(tether: tether) }
                }
        }
    }
}

// aviso de la cámara por cable: rojo, con el modelo y un punto que late
struct TetherBanner: View {
    @ObservedObject var tether: TetherBridge
    @State private var pulse = false

    var body: some View {
        HStack(spacing: 10) {
            Circle().fill(Color.white)
                .frame(width: 10, height: 10)
                .opacity(pulse ? 0.3 : 1).scaleEffect(pulse ? 0.75 : 1)
                .animation(.easeInOut(duration: 0.7).repeatForever(autoreverses: true), value: pulse)
                .onAppear { pulse = true }
            VStack(alignment: .leading, spacing: 1) {
                Text(tether.live ? "\(tether.model.isEmpty ? "Cámara" : tether.model) conectada" : (tether.model.isEmpty ? "Cámara" : tether.model))
                    .font(.system(size: 15, weight: .heavy))
                Text(tether.status).font(.system(size: 12, weight: .semibold)).opacity(0.9).lineLimit(1)
            }
            if tether.count > 0 {
                Text("\(tether.count)").font(.system(size: 15, weight: .heavy))
                    .padding(.horizontal, 9).padding(.vertical, 3)
                    .background(Capsule().fill(Color.white)).foregroundColor(Color(red: 0.88, green: 0.14, blue: 0.11))
            }
        }
        .foregroundColor(.white)
        .padding(.horizontal, 16).padding(.vertical, 9)
        .background(Capsule().fill(tether.live ? Color(red: 0.88, green: 0.14, blue: 0.11) : Color(white: 0.15)))
        .overlay(Capsule().stroke(Color.white.opacity(0.25)))
        .shadow(color: (tether.live ? Color.red : Color.black).opacity(0.5), radius: 12, y: 4)
        .padding(.top, 2)
        .allowsHitTesting(false)
        .transition(.move(edge: .top).combined(with: .opacity))
    }
}
