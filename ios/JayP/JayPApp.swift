import SwiftUI
import UIKit

// La app va en vertical; solo la pantalla de Cámara deja girar a horizontal (la página lo pide con "orient")
final class OrientationLock {
    static var landscapeOK = false
    static func set(_ ok: Bool) {
        landscapeOK = ok
        print("[JayP] orient landscapeOK=\(ok) device=\(UIDevice.current.orientation.rawValue)")
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene else { return }
        scene.windows.first?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
        if !ok { scene.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait)) { _ in } }
    }
}
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        OrientationLock.landscapeOK ? [.portrait, .landscapeLeft, .landscapeRight] : .portrait
    }
}

@main
struct JayPApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @ObservedObject private var tether = TetherBridge.shared

    init() { TetherBridge.shared.start() }

    var body: some Scene {
        WindowGroup {
            WebContainer()
                .ignoresSafeArea()   // la página ocupa toda la pantalla; ella misma respeta el notch y la barra de abajo
                .background(Color.black.ignoresSafeArea())
                .preferredColorScheme(.dark)
                .overlay(alignment: .top) {
                    // aviso de la cámara por cable (solo se ve con una cámara conectada)
                    if !tether.status.isEmpty && tether.pageInLive && !tether.monitorOn { TetherBanner(tether: tether) }
                }
                .fullScreenCover(isPresented: Binding(get: { tether.monitorOn }, set: { if !$0 { tether.stopMonitor() } })) {
                    MonitorView(tether: tether)
                }
        }
    }
}

// aviso de la cámara por cable: rojo, con el modelo y un punto que late
struct TetherBanner: View {
    @ObservedObject var tether: TetherBridge
    @State private var pulse = false

    var body: some View {
        HStack(spacing: 8) {
            Circle().fill(Color.white)
                .frame(width: 7, height: 7)
                .opacity(pulse ? 0.3 : 1).scaleEffect(pulse ? 0.75 : 1)
                .animation(.easeInOut(duration: 0.7).repeatForever(autoreverses: true), value: pulse)
                .onAppear { pulse = true }
            VStack(alignment: .leading, spacing: 1) {
                Text(tether.live ? "\(tether.model.isEmpty ? "Cámara" : tether.model) conectada" : (tether.model.isEmpty ? "Cámara" : tether.model))
                    .font(.system(size: 13, weight: .bold))
                Text(tether.status).font(.system(size: 10.5, weight: .medium)).opacity(0.9).lineLimit(1)
            }
            if tether.count > 0 {
                Text("\(tether.count)").font(.system(size: 12, weight: .heavy))
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Capsule().fill(Color.white)).foregroundColor(Color(red: 0.88, green: 0.14, blue: 0.11))
            }
        }
        .foregroundColor(.white)
        .padding(.horizontal, 13).padding(.vertical, 5)
        .background(Capsule().fill(tether.live ? Color(red: 0.88, green: 0.14, blue: 0.11) : Color(white: 0.15)))
        .overlay(Capsule().stroke(Color.white.opacity(0.25)))
        .shadow(color: Color.black.opacity(0.35), radius: 6, y: 2)
        .padding(.top, 10)
        .allowsHitTesting(false)
        .transition(.move(edge: .top).combined(with: .opacity))
    }
}
