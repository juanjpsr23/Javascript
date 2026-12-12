import UIKit
import Foundation
import WebKit
import CoreImage
import Photos
import UniformTypeIdentifiers

// Pasa fotos de la parte nativa a la página (En vivo o Galería).
//  • Los RAW se revelan aquí con el motor RAW de Apple (los mismos colores que Fotos y otros editores);
//    el lector RAW de la página no funciona bien en iPhone (sale negro / colores distintos).
//  • El archivo se manda en pedazos: la página no puede leer jayp-photo:// con fetch ("Load failed").
@MainActor final class PageFeeder {
    static let shared = PageFeeder()
    weak var web: WKWebView?
    // Posición física del celular para la cámara (la app sigue en vertical): 0 vertical, 90 girado a la izquierda, -90 a la derecha
    private var orientObs: NSObjectProtocol?
    func watchOrientation() {
        guard orientObs == nil else { return }
        UIDevice.current.beginGeneratingDeviceOrientationNotifications()
        orientObs = NotificationCenter.default.addObserver(forName: UIDevice.orientationDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            let a: Int
            switch UIDevice.current.orientation {
            case .landscapeLeft: a = 90
            case .landscapeRight: a = -90
            case .portrait: a = 0
            default: return   // boca arriba, boca abajo o de cabeza: se queda como estaba
            }
            self?.web?.evaluateJavaScript("window.__jpDevOrient && window.__jpDevOrient(\(a))", completionHandler: nil)
        }
    }
    enum Target: String { case live, gallery }

    private var last: Task<Void, Never>?   // una foto a la vez, en orden
    private var seq = 0

    static let rawExt: Set<String> = ["ARW", "SR2", "SRF", "DNG", "CR2", "CR3", "CRW", "NEF", "NRW", "RAF", "ORF",
                                      "RW2", "PEF", "SRW", "X3F", "3FR", "IIQ", "ERF", "KDC", "MRW", "RAW", "RWL"]
    nonisolated static func isRaw(_ name: String) -> Bool { rawExt.contains((name as NSString).pathExtension.uppercased()) }

    // ---- entradas ----
    func send(file: URL, date: Date = Date(), to target: Target) {
        enqueue(target) { await Task.detached { try? Data(contentsOf: file) }.value.map { ($0, file.lastPathComponent, date) } }
    }

    func send(assetIDs ids: [String], to target: Target) {
        guard !ids.isEmpty else { return }
        let assets = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
        var byId: [String: PHAsset] = [:]
        assets.enumerateObjects { a, _, _ in byId[a.localIdentifier] = a }
        let total = ids.count
        for (i, id) in ids.enumerated() {
            guard let a = byId[id] else { NSLog("[Feeder] sin acceso a %@", id); continue }
            enqueue(target, progress: target == .gallery ? "Cargando \(i + 1) de \(total)…" : nil) {
                guard let res = PhotoBridge.best(a), let data = await Self.data(of: res) else { return nil }
                return (data, res.originalFilename, a.creationDate ?? Date())
            }
        }
        if target == .gallery { enqueue(target, progress: "") { nil } }
    }

    private func enqueue(_ target: Target = .live, progress: String? = nil,
                         _ load: @escaping () async -> (Data, String, Date)?) {
        let prev = last
        last = Task { @MainActor in
            await prev?.value
            if let p = progress { self.galleryMessage(p) }
            guard let (data, name, date) = await load() else { return }
            await self.deliver(data, name: name, date: date, to: target)
        }
    }

    // ---- revelado + envío ----
    private func deliver(_ input: Data, name inName: String, date: Date, to target: Target) async {
        var data = input, name = inName
        var mime = UTType(filenameExtension: (name as NSString).pathExtension)?.preferredMIMEType ?? "image/jpeg"
        if Self.isRaw(name) {
            let t0 = Date(), ext = (name as NSString).pathExtension
            if let jpg = await Task.detached(priority: .userInitiated, operation: { Self.renderRAW(input, ext: ext) }).value {
                data = jpg; name = (name as NSString).deletingPathExtension + ".jpg"; mime = "image/jpeg"
                NSLog("[Feeder] RAW revelado %@ → %d bytes en %.1fs", inName, jpg.count, Date().timeIntervalSince(t0))
            } else { NSLog("[Feeder] no se pudo revelar %@, va el RAW", inName) }
        }
        guard let web = web else { return }
        seq += 1
        let id = "f\(seq)", step = 4 * 1024 * 1024, t0 = Date()
        do {
            for off in stride(from: 0, to: data.count, by: step) {
                let chunk = data.subdata(in: off..<min(off + step, data.count)).base64EncodedString()
                _ = try await web.callAsyncJavaScript(
                    "const s = atob(c); const u = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) u[k] = s.charCodeAt(k);"
                    + "(window.__jpBufs = window.__jpBufs || {}); (window.__jpBufs[id] = window.__jpBufs[id] || []).push(u); return 1;",
                    arguments: ["c": chunk, "id": id], in: nil, contentWorld: .page)
            }
            let r = try await web.callAsyncJavaScript(
                """
                const parts = (window.__jpBufs || {})[id] || []; delete window.__jpBufs[id];
                const f = new File(parts, name, { type: mime, lastModified: t });
                const add = target === 'gallery' ? window.__jpGal : window.__jpAdd;
                if (!add) return 'sin __jpAdd'; add(f); return 'ok ' + f.size;
                """,
                arguments: ["id": id, "name": name, "mime": mime, "t": date.timeIntervalSince1970 * 1000, "target": target.rawValue],
                in: nil, contentWorld: .page)
            NSLog("[Feeder] %@ → %@: %@ (%.1fs)", name, target.rawValue, "\(r ?? "")", Date().timeIntervalSince(t0))
        } catch { NSLog("[Feeder] error enviando %@: %@", name, "\(error)") }
    }

    private func galleryMessage(_ s: String) {
        let js = "var m = document.querySelector('#galEmpty .dz-msg'); if (m) m.textContent = \(String(reflecting: s));"
        web?.evaluateJavaScript(js, completionHandler: nil)
    }

    // RAW → JPG con el motor de Apple. Lado largo máx. 4800 px: el iPhone no dibuja lienzos
    // de más de ~16 MP en la página (salen negros).
    nonisolated static func renderRAW(_ data: Data, ext: String) -> Data? {
        let hint = UTType(filenameExtension: ext)?.identifier
        guard let f = CIRAWFilter(imageData: data, identifierHint: hint), var img = f.outputImage else { return nil }
        let edge = max(img.extent.width, img.extent.height), maxEdge: CGFloat = 4800
        if edge > maxEdge, let l = CIFilter(name: "CILanczosScaleTransform") {
            l.setValue(img, forKey: kCIInputImageKey)
            l.setValue(maxEdge / edge, forKey: kCIInputScaleKey)
            l.setValue(1.0, forKey: kCIInputAspectRatioKey)
            img = l.outputImage ?? img
        }
        let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.extendedLinearSRGB)!])
        return ctx.jpegRepresentation(of: img, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
                                      options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.95])
    }

    nonisolated static func data(of res: PHAssetResource) async -> Data? {
        await withCheckedContinuation { cont in
            var d = Data()
            let o = PHAssetResourceRequestOptions(); o.isNetworkAccessAllowed = true
            PHAssetResourceManager.default().requestData(for: res, options: o, dataReceivedHandler: { d.append($0) }) { err in
                cont.resume(returning: err == nil ? d : nil)
            }
        }
    }

    // ---- lo que se agrega a la página (funciona con el editor tal como está publicado) ----
    static let userScript = """
    (function(){
      if (window.__jpInit) return; window.__jpInit = true;
      var $ = function(id){ return document.getElementById(id); };
      function give(inputId, f){
        var inp = $(inputId); if (!inp) return;
        var dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      // En vivo: abre la vista si estás en el inicio (no interrumpe si estás editando)
      window.__jpAdd = function(f){
        var ed = $('editor'), lv = $('liveView');
        if (lv && lv.hidden && (!ed || ed.hidden)) { var b = document.querySelector('[data-h="vivo"]'); if (b) b.click(); }
        give('liveIn', f);
      };
      // Galería
      var more;
      window.__jpGal = function(f){ give('galleryInput', f); if (more) more.hidden = false; };
      var link = $('linkGallery');
      if (link && window.webkit && webkit.messageHandlers.jayp)
        link.onclick = function(){ webkit.messageHandlers.jayp.postMessage({ cmd: 'pickGallery' }); };
      // botón fijo abajo para sumar más fotos
      var view = document.querySelector('.home-view[data-view="galeria"]');
      if (view && !$('galMore')) {
        more = document.createElement('button'); more.type = 'button'; more.id = 'galMore'; more.className = 'gal-more'; more.hidden = true;
        more.innerHTML = '<b>+</b> Más fotos'; more.onclick = function(){ $('linkGallery').click(); };
        view.appendChild(more);
        var st = document.createElement('style');
        st.textContent = '.gal-more{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(76px + env(safe-area-inset-bottom));z-index:49;border:0;border-radius:999px;padding:12px 22px;background:var(--accent);color:var(--on-accent);font-weight:700;font-size:15px;box-shadow:0 6px 20px rgba(0,0,0,.5)}'
          + '.gal-more b{font-size:18px;margin-right:4px}'
          + '.gal-more[hidden],.home-view[hidden] .gal-more{display:none!important}'
          + '#galGrid{padding-bottom:70px}';
        document.head.appendChild(st);
        if ($('galGrid') && $('galGrid').children.length) more.hidden = false;
      }
    })();
    """
}
