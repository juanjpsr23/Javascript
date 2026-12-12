import SwiftUI

// Celular como monitor: la imagen en vivo de la cámara (por cable) con LUTs y guías.
struct MonitorView: View {
    @ObservedObject var tether: TetherBridge
    @State private var grid = true
    @State private var scope = false     // líneas de 2.39:1
    @State private var zebra = false
    @State private var showUI = true

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            GeometryReader { geo in
                ZStack {
                    if let f = tether.frame {
                        let img = Image(decorative: f, scale: 1)
                        let ar = CGFloat(f.width) / CGFloat(max(1, f.height))
                        let w = min(geo.size.width, geo.size.height * ar), h = w / ar
                        ZStack {
                            img.resizable().interpolation(.medium).frame(width: w, height: h)
                            if zebra { ZebraOverlay(frame: f).frame(width: w, height: h) }
                            if grid { ThirdsGrid().frame(width: w, height: h) }
                            if scope { ScopeLines(target: 2.39).frame(width: w, height: h) }
                        }
                        .position(x: geo.size.width / 2, y: geo.size.height / 2)
                    } else {
                        VStack(spacing: 10) {
                            ProgressView().tint(.white)
                            Text(tether.live ? "Esperando imagen de la cámara…" : "Conecta la cámara por cable (modo Disparo remoto)")
                                .font(.system(size: 14)).foregroundColor(.white.opacity(0.75)).multilineTextAlignment(.center)
                        }.position(x: geo.size.width / 2, y: geo.size.height / 2)
                    }
                }
                .contentShape(Rectangle())
                .onTapGesture { withAnimation(.easeInOut(duration: 0.2)) { showUI.toggle() } }
            }
            .ignoresSafeArea()

            if showUI {
                VStack(spacing: 0) {
                    HStack(spacing: 10) {
                        Button { tether.stopMonitor() } label: {
                            Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).frame(width: 36, height: 36)
                                .background(Circle().fill(Color.black.opacity(0.55))).foregroundColor(.white)
                        }
                        HStack(spacing: 6) {
                            Circle().fill(Color.red).frame(width: 7, height: 7)
                            Text(tether.model.isEmpty ? "Monitor" : tether.model).font(.system(size: 13, weight: .semibold))
                            if tether.fps > 0 { Text("\(tether.fps) fps").font(.system(size: 12, weight: .medium)).opacity(0.7) }
                        }
                        .padding(.horizontal, 10).padding(.vertical, 7)
                        .background(Capsule().fill(Color.black.opacity(0.55))).foregroundColor(.white)
                        Spacer()
                    }
                    .padding(.horizontal, 14).padding(.top, 8)
                    Spacer()
                    VStack(spacing: 10) {
                        HStack(spacing: 8) {
                            Toggle3(title: "Cuadrícula", on: $grid)
                            Toggle3(title: "2.39:1", on: $scope)
                            Toggle3(title: "Zebra", on: $zebra)
                        }
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                LutChip(title: "Sin LUT", active: tether.lutIndex < 0) { pickLUT(-1) }
                                ForEach(Array(tether.lutNames.enumerated()), id: \.offset) { i, n in
                                    LutChip(title: n, active: tether.lutIndex == i) { pickLUT(i) }
                                }
                            }.padding(.horizontal, 14)
                        }
                    }
                    .padding(.vertical, 12)
                    .background(LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
                }
                .transition(.opacity)
            }
        }
        .statusBarHidden(true)
        .preferredColorScheme(.dark)
    }

    // la página tiene los LUTs (los de JayP y los de tus packs): se le piden y vuelven por mensaje
    private func pickLUT(_ i: Int) {
        if i < 0 { tether.setLUT(index: -1, cubeText: nil); return }
        tether.lutIndex = i
        PageFeeder.shared.web?.evaluateJavaScript("window.__jpLut && window.__jpLut(\(i))", completionHandler: nil)
    }
}

private struct Toggle3: View {
    let title: String; @Binding var on: Bool
    var body: some View {
        Button { on.toggle() } label: {
            Text(title).font(.system(size: 12.5, weight: .semibold)).padding(.horizontal, 12).padding(.vertical, 7)
                .background(Capsule().fill(on ? Color.white : Color.black.opacity(0.55)))
                .foregroundColor(on ? .black : .white)
        }
    }
}

private struct LutChip: View {
    let title: String; let active: Bool; let tap: () -> Void
    var body: some View {
        Button(action: tap) {
            Text(title).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                .padding(.horizontal, 14).padding(.vertical, 9)
                .background(RoundedRectangle(cornerRadius: 10).fill(active ? Color(red: 0.78, green: 0.96, blue: 0.26) : Color.white.opacity(0.14)))
                .foregroundColor(active ? .black : .white)
        }
    }
}

private struct ThirdsGrid: View {
    var body: some View {
        GeometryReader { g in
            Path { p in
                for k in 1...2 {
                    let x = g.size.width * CGFloat(k) / 3, y = g.size.height * CGFloat(k) / 3
                    p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: g.size.height))
                    p.move(to: CGPoint(x: 0, y: y)); p.addLine(to: CGPoint(x: g.size.width, y: y))
                }
            }.stroke(Color.white.opacity(0.35), lineWidth: 0.7)
        }.allowsHitTesting(false)
    }
}

private struct ScopeLines: View {
    let target: CGFloat
    var body: some View {
        GeometryReader { g in
            let h = g.size.width / target, bar = max(0, (g.size.height - h) / 2)
            VStack(spacing: 0) {
                Color.black.opacity(0.55).frame(height: bar)
                Spacer(minLength: 0)
                Color.black.opacity(0.55).frame(height: bar)
            }
        }.allowsHitTesting(false)
    }
}

// zebra: marca con rayas las zonas casi quemadas (>95 %)
private struct ZebraOverlay: View {
    let frame: CGImage
    var body: some View {
        if let m = ZebraOverlay.mask(frame) {
            Image(decorative: m, scale: 1).resizable().allowsHitTesting(false)
        }
    }
    static func mask(_ f: CGImage) -> CGImage? {
        let img = CIImage(cgImage: f)
        // luminancia > 0.95 → blanco, el resto transparente
        let lum = img.applyingFilter("CIColorMatrix", parameters: [
            "inputRVector": CIVector(x: 0.2126, y: 0.7152, z: 0.0722, w: 0),
            "inputGVector": CIVector(x: 0.2126, y: 0.7152, z: 0.0722, w: 0),
            "inputBVector": CIVector(x: 0.2126, y: 0.7152, z: 0.0722, w: 0),
            "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0),
            "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 1)])
        let th = lum.applyingFilter("CIColorThreshold", parameters: ["inputThreshold": 0.95])
        let stripes = CIFilter(name: "CIStripesGenerator", parameters: ["inputColor0": CIColor(red: 0, green: 0, blue: 0, alpha: 0.85),
            "inputColor1": CIColor(red: 1, green: 1, blue: 1, alpha: 0.85), "inputWidth": 4])!.outputImage!
            .transformed(by: CGAffineTransform(rotationAngle: .pi / 4)).cropped(to: img.extent)
        let clear = CIImage(color: .clear).cropped(to: img.extent)
        let out = stripes.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: clear, kCIInputMaskImageKey: th])
        return TetherBridge.shared.ciContext.createCGImage(out, from: img.extent)
    }
}
