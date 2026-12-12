import Foundation
import ImageCaptureCore
import CoreImage
import UIKit
import Photos
import WebKit
import UniformTypeIdentifiers

// Cámara por cable (USB‑C): cada foto que disparas pasa al iPhone, se guarda en Fotos y, con
// En vivo › Automático activado, PhotoBridge la manda a la sesión como cualquier foto nueva.
//
// Dos caminos, según el "Modo conexión USB" de la cámara:
//  • Sony "Disparo remoto / PC Remote": protocolo PTP propio de Sony. La cámara sigue disparando
//    y avisa con el evento 0xC201; la foto se lee con el identificador especial 0xFFFFC001.
//  • MTP / PTP estándar: si la cámara deja disparar conectada, las fotos nuevas llegan por didAddItems.
final class TetherBridge: NSObject, ObservableObject, ICDeviceBrowserDelegate, ICCameraDeviceDelegate, ICCameraDeviceDownloadDelegate {
    static let shared = TetherBridge()

    @Published var status = ""          // texto corto que se ve arriba en la app
    @Published var count = 0            // fotos recibidas por cable en esta conexión
    @Published var model = ""           // p. ej. "Sony α7 IV"
    @Published var live = false { didSet { syncWeb() } }   // conexión lista: las fotos van a En vivo
    @Published var pageInLive = false   // la página está en En vivo (fuera del editor): solo ahí se ve el aviso rojo
    // ---- Monitor (imagen en vivo de la cámara) ----
    @Published var monitorOn = false
    @Published var frame: CGImage?
    @Published var fps = 0
    @Published var lutNames: [String] = []
    @Published var lutIndex = -1        // -1 = sin LUT
    var lutFilter: CIFilter?
    private var lvBusy = false
    private var lvFrames = 0, lvT0 = Date()
    private let lvQueue = DispatchQueue(label: "jayp.liveview", qos: .userInteractive)
    let ciContext = CIContext(options: [.cacheIntermediates: false])
    private var isSony = false

    private let browser = ICDeviceBrowser()
    private var camera: ICCameraDevice?
    private var tid: UInt32 = 1
    private var sonyReady = false
    private var catalogReady = false
    private var busy = false            // descargando desde la cámara Sony
    private var pendingEvents = 0
    private var pairs: [String: [URL]] = [:]   // RAW + JPG de la misma foto se guardan juntos

    private let SONY_HANDLE: UInt32 = 0xFFFF_C001
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("tether", isDirectory: true)

    func start() {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        browser.delegate = self
        browser.browsedDeviceTypeMask = ICDeviceTypeMask(rawValue: ICDeviceTypeMask.camera.rawValue | ICDeviceLocationTypeMask.local.rawValue)!
        browser.requestContentsAuthorization { s in
            self.log("permiso contenido: \(s.rawValue)")
            self.browser.requestControlAuthorization { s2 in
                self.log("permiso control: \(s2.rawValue)")
                DispatchQueue.main.async { self.browser.start() }
            }
        }
    }

    private func log(_ s: String) { NSLog("[Tether] %@", s) }
    private func show(_ s: String) { DispatchQueue.main.async { self.status = s }; log(s) }

    // ---- Navegador de dispositivos ----
    func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool) {
        guard let cam = device as? ICCameraDevice else { return }
        log("cámara: \(cam.name ?? "?") caps=\(cam.capabilities)")
        camera = cam; sonyReady = false; catalogReady = false; tid = 1
        let n = cam.name ?? ""
        isSony = n.uppercased().contains("ILCE") || n.lowercased().contains("sony")
        DispatchQueue.main.async { self.count = 0; self.model = Self.prettyName(n) }
        cam.delegate = self
        show("Conectando…")
        cam.requestOpenSession()
    }

    func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) {
        if device == camera { disconnected() }
    }

    private func disconnected() {
        DispatchQueue.main.async { self.stopMonitor() }
        camera = nil; sonyReady = false
        DispatchQueue.main.async { self.live = false; self.model = "" }
        show("")
    }

    // "ILCE-7M4" → "Sony α7 IV"
    static func prettyName(_ raw: String) -> String {
        let u = raw.uppercased()
        guard u.hasPrefix("ILCE-") else { return raw.isEmpty ? "Cámara" : raw }
        var m = String(u.dropFirst(5))                 // 7M4, 7RM5, 7SM3, 7CM2, 6700, 1, 9M3
        let roman = ["2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI"]
        var gen = ""
        if let r = m.range(of: "M", options: .backwards), let g = roman[String(m[r.upperBound...])] {
            gen = " " + g; m = String(m[..<r.lowerBound])
        }
        return "Sony α" + m + gen
    }

    // ---- Sesión ----
    func device(_ device: ICDevice, didOpenSessionWithError error: Error?) {
        if let error = error { show("No se pudo abrir la cámara: \(error.localizedDescription)"); return }
        log("sesión abierta")
        if isSony { sonyHandshake() } else { show("Conectada"); DispatchQueue.main.async { self.live = true } }
    }

    func device(_ device: ICDevice, didCloseSessionWithError error: Error?) { log("sesión cerrada \(String(describing: error))") }
    func didRemove(_ device: ICDevice) { if device == camera { disconnected() } }
    func device(_ device: ICDevice, didEncounterError error: Error?) { log("error: \(String(describing: error))") }
    func deviceDidBecomeReady(withCompleteContentCatalog device: ICCameraDevice) {
        catalogReady = true   // lo que ya estaba en la tarjeta no se baja
        log("catálogo listo: \(device.mediaFiles?.count ?? 0) archivos")
        if !isSony { show("Conectada · dispara") }
    }

    // ---- Camino MTP: archivos nuevos en la tarjeta ----
    func cameraDevice(_ camera: ICCameraDevice, didAdd items: [ICCameraItem]) {
        guard catalogReady, !sonyReady else { return }
        for case let f as ICCameraFile in items {
            log("nuevo (MTP): \(f.name ?? "?")")
            show("Recibiendo \(f.name ?? "foto")…")
            camera.requestDownloadFile(f, options: [.downloadsDirectoryURL: dir, .overwrite: true],
                                       downloadDelegate: self,
                                       didDownloadSelector: #selector(didDownloadFile(_:error:options:contextInfo:)),
                                       contextInfo: nil)
        }
    }

    // requeridos por el protocolo (no los usamos)
    func cameraDevice(_ camera: ICCameraDevice, didRemove items: [ICCameraItem]) {}
    func cameraDevice(_ camera: ICCameraDevice, didRenameItems items: [ICCameraItem]) {}
    func cameraDevice(_ camera: ICCameraDevice, didReceiveThumbnail thumbnail: CGImage?, for item: ICCameraItem, error: Error?) {}
    func cameraDevice(_ camera: ICCameraDevice, didReceiveMetadata metadata: [AnyHashable: Any]?, for item: ICCameraItem, error: Error?) {}
    func cameraDeviceDidChangeCapability(_ camera: ICCameraDevice) {}
    func cameraDeviceDidRemoveAccessRestriction(_ device: ICDevice) {}
    func cameraDeviceDidEnableAccessRestriction(_ device: ICDevice) {}

    @objc func didDownloadFile(_ file: ICCameraFile, error: Error?, options: [String: Any], contextInfo: UnsafeMutableRawPointer?) {
        if let error = error { show("Error al bajar \(file.name ?? ""): \(error.localizedDescription)"); return }
        let name = (options[ICDownloadOption.savedFilename.rawValue] as? String) ?? file.name ?? "foto"
        received(dir.appendingPathComponent(name))
    }

    // ---- Camino Sony PC Remote ----
    private func ptp(_ code: UInt16, _ params: [UInt32] = [], out: Data? = nil,
                     _ done: @escaping (_ ok: Bool, _ data: Data, _ resp: UInt16) -> Void) {
        guard let cam = camera else { done(false, Data(), 0); return }
        var c = Data()
        c.le32(UInt32(12 + 4 * params.count)); c.le16(1); c.le16(code); c.le32(tid); tid &+= 1
        params.forEach { c.le32($0) }
        cam.requestSendPTPCommand(c, outData: out) { data, resp, error in
            let rc: UInt16 = resp.count >= 8 ? resp.u16(6) : 0
            let ok = error == nil && rc == 0x2001
            if !ok { self.log(String(format: "PTP %04X → %04X %@", code, rc, String(describing: error))) }
            DispatchQueue.main.async { done(ok, data, rc) }
        }
    }

    private func sonyHandshake() {
        show("Conectando…")
        ptp(0x9201, [1, 0, 0]) { _, _, _ in
            self.ptp(0x9201, [2, 0, 0]) { _, _, _ in
                // versión del protocolo: 0x012C las Sony nuevas (a7 IV), 0x00C8 las anteriores
                self.ptp(0x9202, [0x012C]) { ok, _, _ in
                    let finish = {
                        self.ptp(0x9201, [3, 0, 0]) { ok3, _, rc in
                            self.sonyReady = ok3
                            if ok3 { self.show("Dispara: las fotos llegan a En vivo"); self.live = true; if self.monitorOn { self.nextFrame() } }
                            else { self.show(String(format: "La Sony no aceptó el modo remoto (%04X). Revisa Modo conexión USB.", rc)) }
                        }
                    }
                    if ok { finish() } else { self.ptp(0x9202, [0x00C8]) { _, _, _ in finish() } }
                }
            }
        }
    }

    func cameraDevice(_ camera: ICCameraDevice, didReceivePTPEvent eventData: Data) {
        guard eventData.count >= 8 else { return }
        let code = eventData.u16(6)
        let p1: UInt32 = eventData.count >= 16 ? eventData.u32(12) : 0
        if code != 0xC203 { log(String(format: "evento %04X p1=%08X", code, p1)) }
        // 0xC201 = foto nueva lista; 0x4002 = ObjectAdded estándar
        if sonyReady && (code == 0xC201 || code == 0x4002) {
            DispatchQueue.main.async { self.pendingEvents += 1; self.pullSony() }
        }
    }

    private func pullSony(attempt: Int = 0) {
        guard pendingEvents > 0 else { return }
        if busy { return }
        if lvBusy { DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { self.pullSony(attempt: attempt) }; return }
        busy = true
        ptp(0x1008, [SONY_HANDLE]) { ok, info, _ in
            guard ok, info.count > 53 else {
                // a veces la cámara aún no termina de escribir: reintentar un poco
                self.busy = false
                if attempt < 10 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.pullSony(attempt: attempt + 1) } }
                else { self.pendingEvents = 0 }
                return
            }
            let size = info.u32(8)
            let name = info.ptpString(at: 52) ?? "DSC\(Int(Date().timeIntervalSince1970)).ARW"
            self.show("Recibiendo \(name) (\(size / 1_000_000) MB)…")
            let t0 = Date()
            self.ptp(0x1009, [self.SONY_HANDLE]) { ok, data, _ in
                self.busy = false
                self.pendingEvents = max(0, self.pendingEvents - 1)
                if ok, !data.isEmpty {
                    let url = self.dir.appendingPathComponent(name)
                    do { try data.write(to: url); self.log(String(format: "%@ %d bytes (info %u) %.1fs", name, data.count, size, Date().timeIntervalSince(t0))); self.received(url) }
                    catch { self.show("No se pudo guardar \(name)") }
                } else { self.show("Error al recibir \(name)") }
                self.pullSony()   // RAW + JPG llegan como dos avisos seguidos
            }
        }
    }

    // ---- Guardar en Fotos (RAW + JPG de la misma toma, juntos) ----
    private func received(_ url: URL) {
        let base = url.deletingPathExtension().lastPathComponent.uppercased()
        pairs[base, default: []].append(url)
        if pairs[base]!.count >= 2 { flush(base); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.flush(base) }
    }

    private func flush(_ base: String) {
        guard let files = pairs.removeValue(forKey: base), !files.isEmpty else { return }
        let isRaw = { (u: URL) in ["ARW", "SR2", "SRF", "DNG"].contains(u.pathExtension.uppercased()) }
        let raw = files.first(where: isRaw), img = files.first(where: { !isRaw($0) })
        // 1) directo a En vivo (el RAW si llegó; si no, el JPG)
        if let main = raw ?? img { Task { @MainActor in PageFeeder.shared.send(file: main, to: .live) } }
        count += 1
        status = "\(count) foto\(count == 1 ? "" : "s") · última \(files[0].lastPathComponent)"
        // 2) copia de respaldo en Fotos (no se vuelve a mandar a En vivo: PhotoBridge la ignora)
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
            guard st == .authorized || st == .limited else { self.log("sin permiso para guardar en Fotos"); return }
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetCreationRequest.forAsset()
                if let img = img {
                    req.addResource(with: .photo, fileURL: img, options: nil)
                    if let raw = raw { req.addResource(with: .alternatePhoto, fileURL: raw, options: nil) }
                } else if let raw = raw {
                    req.addResource(with: .photo, fileURL: raw, options: nil)
                }
                if let id = req.placeholderForCreatedAsset?.localIdentifier {
                    DispatchQueue.main.async { self.ownAssets.insert(id) }
                    self.ownAssetsLock.lock(); self.ownAssetsSync.insert(id); self.ownAssetsLock.unlock()
                }
            }) { ok, err in self.log(ok ? "copia en Fotos: \(files.map { $0.lastPathComponent })" : "Fotos: \(err?.localizedDescription ?? "")") }
        }
    }

    // ---- En vivo ----
    weak var web: WKWebView?
    var ownAssets = Set<String>()
    private var ownAssetsSync = Set<String>()
    private let ownAssetsLock = NSLock()
    /// Fotos que guarda la propia app (descargas del editor): no deben volver a entrar a En vivo.
    func markOwn(_ id: String) {
        ownAssetsLock.lock(); ownAssetsSync.insert(id); ownAssetsLock.unlock()
        DispatchQueue.main.async { self.ownAssets.insert(id) }
    }
    func isOwnAsset(_ id: String) -> Bool { ownAssetsLock.lock(); defer { ownAssetsLock.unlock() }; return ownAssetsSync.contains(id) }

    // archivo recibido por cable → jayp-photo://asset?id=tether:NOMBRE
    func fileURL(forTetherID id: String) -> URL? {
        guard id.hasPrefix("tether:") else { return nil }
        let name = (String(id.dropFirst(7)) as NSString).lastPathComponent
        let u = dir.appendingPathComponent(name)
        return FileManager.default.fileExists(atPath: u.path) ? u : nil
    }

    // marca la página: con la cámara lista, el botón En vivo se pone en rojo
    // ---- Monitor: la Sony entrega la vista en vivo como JPEG en el identificador 0xFFFFC002 ----
    func startMonitor() {
        guard !monitorOn else { return }
        monitorOn = true; frame = nil; fps = 0; lvFrames = 0; lvT0 = Date()
        UIApplication.shared.isIdleTimerDisabled = true
        if sonyReady { nextFrame() }
    }
    func stopMonitor() {
        monitorOn = false; frame = nil
        UIApplication.shared.isIdleTimerDisabled = false
    }
    private func nextFrame(misses: Int = 0) {
        guard monitorOn, sonyReady, camera != nil else { return }
        if busy || pendingEvents > 0 {   // primero las fotos que llegan; luego sigue la imagen en vivo
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { self.nextFrame() }; return
        }
        lvBusy = true
        ptp(0x1009, [0xFFFF_C002]) { ok, data, _ in
            self.lvBusy = false
            if self.pendingEvents > 0 { self.pullSony() }
            guard ok, let jpg = TetherBridge.extractJPEG(data) else {
                if misses == 0 { self.log("vista en vivo: sin imagen (\(data.count) bytes)") }
                DispatchQueue.main.asyncAfter(deadline: .now() + (misses < 20 ? 0.1 : 0.5)) { self.nextFrame(misses: misses + 1) }
                return
            }
            self.nextFrame()   // pedir la siguiente ya, mientras esta se decodifica
            let lut = self.lutFilter
            self.lvQueue.async {
                guard var img = CIImage(data: jpg) else { return }
                if let f = lut { f.setValue(img, forKey: kCIInputImageKey); if let o = f.outputImage { img = o } }
                guard let cg = self.ciContext.createCGImage(img, from: img.extent) else { return }
                DispatchQueue.main.async {
                    guard self.monitorOn else { return }
                    self.frame = cg; self.lvFrames += 1
                    let dt = Date().timeIntervalSince(self.lvT0)
                    if dt >= 1 { self.fps = Int((Double(self.lvFrames) / dt).rounded()); self.lvFrames = 0; self.lvT0 = Date() }
                }
            }
        }
    }
    static func extractJPEG(_ d: Data) -> Data? {
        let b = [UInt8](d); guard b.count > 4 else { return nil }
        var s = -1; for i in 0..<(b.count - 1) where b[i] == 0xFF && b[i + 1] == 0xD8 { s = i; break }
        guard s >= 0 else { return nil }
        var e = b.count; var i = b.count - 2
        while i > s { if b[i] == 0xFF && b[i + 1] == 0xD9 { e = i + 2; break }; i -= 1 }
        return Data(b[s..<e])
    }
    // LUT .cube → filtro de Core Image (los valores van en sRGB, igual que en el editor)
    func setLUT(index: Int, cubeText: String?) {
        lutIndex = index
        guard let t = cubeText, let f = TetherBridge.cubeFilter(t) else { lutFilter = nil; return }
        lutFilter = f
    }
    static func cubeFilter(_ text: String) -> CIFilter? {
        var size = 0; var vals: [Float] = []; vals.reserveCapacity(35 * 35 * 35 * 4)
        for raw in text.split(whereSeparator: { $0 == "\n" || $0 == "\r" }) {
            let line = raw.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line.hasPrefix("#") { continue }
            if line.hasPrefix("LUT_3D_SIZE") { size = Int(line.split(separator: " ").last ?? "") ?? 0; continue }
            guard let c = line.first, c.isNumber || c == "-" || c == "." else { continue }
            let p = line.split(separator: " ", omittingEmptySubsequences: true).compactMap { Float($0) }
            if p.count == 3 { vals.append(p[0]); vals.append(p[1]); vals.append(p[2]); vals.append(1) }
        }
        guard size > 1, vals.count == size * size * size * 4 else { return nil }
        let f = CIFilter(name: "CIColorCubeWithColorSpace")
        f?.setValue(size, forKey: "inputCubeDimension")
        f?.setValue(vals.withUnsafeBufferPointer { Data(buffer: $0) }, forKey: "inputCubeData")
        f?.setValue(CGColorSpace(name: CGColorSpace.sRGB), forKey: "inputColorSpace")
        return f
    }

    func syncWeb() {
        let on = live ? "true" : "false"
        let js = """
        (function(on){
          if (!document.getElementById('jayp-tether-css')) {
            var st = document.createElement('style'); st.id = 'jayp-tether-css';
            st.textContent = '@keyframes jaypPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.8)}}'
              + 'body.jayp-tether .home-nav button[data-h="vivo"]{opacity:1!important}'
              + 'body.jayp-tether .home-nav button[data-h="vivo"] i{position:relative;display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;box-shadow:0 0 0 1px rgba(255,69,58,.55),0 0 10px rgba(255,69,58,.25);color:rgba(255,255,255,.9)}'
              + 'body.jayp-tether .home-nav button[data-h="vivo"] i::after{content:"";position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:#ff453a;box-shadow:0 0 6px #ff453a;animation:jaypPulse 1.2s ease-in-out infinite}';
            document.head.appendChild(st);
          }
          document.body.classList.toggle('jayp-tether', on);
        })(\(on))
        """
        DispatchQueue.main.async { self.web?.evaluateJavaScript(js, completionHandler: nil) }
    }

}

// ---- utilidades PTP (little‑endian) ----
extension Data {
    mutating func le16(_ v: UInt16) { var x = v.littleEndian; Swift.withUnsafeBytes(of: &x) { append(contentsOf: $0) } }
    mutating func le32(_ v: UInt32) { var x = v.littleEndian; Swift.withUnsafeBytes(of: &x) { append(contentsOf: $0) } }
    func u16(_ o: Int) -> UInt16 { UInt16(self[startIndex + o]) | UInt16(self[startIndex + o + 1]) << 8 }
    func u32(_ o: Int) -> UInt32 { UInt32(u16(o)) | UInt32(u16(o + 2)) << 16 }
    // cadena PTP: 1 byte con nº de caracteres (incluye el 0 final) + UTF‑16LE
    func ptpString(at o: Int) -> String? {
        guard count > o else { return nil }
        let n = Int(self[startIndex + o]); guard n > 1, count >= o + 1 + n * 2 else { return nil }
        let units = (0..<(n - 1)).map { u16(o + 1 + $0 * 2) }
        return String(utf16CodeUnits: units, count: units.count)
    }
}
