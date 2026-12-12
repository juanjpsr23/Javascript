import SwiftUI
import WebKit
import Photos
import PhotosUI

// La app carga el mismo JayP de GitHub Pages: todo lo del editor se actualiza solo, sin pasar por Xcode.
let APP_URL = URL(string: "https://juanjpsr23.github.io/Javascript/editor-presets/?app=1")!
let APP_HOST = "juanjpsr23.github.io"

struct WebContainer: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let c = context.coordinator
        let cfg = WKWebViewConfiguration()
        cfg.limitsNavigationsToAppBoundDomains = true   // necesario para que funcione el modo sin internet (service worker)
        cfg.allowsInlineMediaPlayback = true
        cfg.setURLSchemeHandler(c.photos, forURLScheme: "jayp-photo")
        cfg.userContentController.add(c, name: "jayp")
        cfg.userContentController.addUserScript(WKUserScript(source: PageFeeder.userScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.isOpaque = false
        wv.backgroundColor = .black
        wv.scrollView.backgroundColor = .black
        wv.scrollView.contentInsetAdjustmentBehavior = .never
        wv.allowsBackForwardNavigationGestures = false
        wv.navigationDelegate = c
        wv.uiDelegate = c
        if #available(iOS 16.4, *) { wv.isInspectable = true }   // depurar desde Safari del Mac
        c.web = wv
        TetherBridge.shared.web = wv
        PageFeeder.shared.web = wv; PageFeeder.shared.watchOrientation()
        // Automático: las fotos nuevas de la galería entran a En vivo (RAW revelado con el motor de Apple)
        c.photos.onNew = { list in PageFeeder.shared.send(assetIDs: list.compactMap { $0["id"] as? String }, to: .live) }
        c.photos.onDenied = { [weak c] in c?.send("denied", [] as [Any]) }
        // borrar la copia guardada (no los datos ni los presets) para cargar siempre la última versión del editor
        WKWebsiteDataStore.default().removeData(ofTypes: [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache],
                                                modifiedSince: .distantPast) {
            wv.load(URLRequest(url: APP_URL, cachePolicy: .reloadIgnoringLocalCacheData))
        }
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate, PHPickerViewControllerDelegate {
        weak var web: WKWebView?
        let photos = PhotoBridge()
        private var downloads: [ObjectIdentifier: URL] = [:]

        // ---- Mensajes desde la página (window.webkit.messageHandlers.jayp.postMessage) ----
        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
            switch cmd {
            case "watch": photos.start()
            case "stop": photos.stop()
            case "pickGallery": pickGallery()
            case "ui": TetherBridge.shared.pageInLive = (body["live"] as? Bool) ?? false
            case "orient": OrientationLock.set((body["landscape"] as? Bool) ?? false)
            case "monitor":
                TetherBridge.shared.lutNames = (body["luts"] as? [String]) ?? []
                TetherBridge.shared.startMonitor()
            case "monitorLut":
                let i = (body["i"] as? Int) ?? -1
                TetherBridge.shared.setLUT(index: i, cubeText: body["text"] as? String)
            default: break
            }
        }

        func send(_ fn: String, _ payload: Any) {
            guard let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8) else { return }
            web?.evaluateJavaScript("window.JayPNative && JayPNative.\(fn)(\(json))", completionHandler: nil)
        }

        // ---- Navegación: enlaces externos (WhatsApp, etc.) se abren fuera de la app ----
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.shouldPerformDownload { decisionHandler(.download); return }
            if let url = action.request.url, let scheme = url.scheme?.lowercased() {
                let isInternal = (scheme == "https" && url.host == APP_HOST) || scheme == "blob" || scheme == "data" || scheme == "about" || scheme == "jayp-photo"
                if !isInternal {
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel); return
                }
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            decisionHandler(response.canShowMIMEType ? .allow : .download)
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

        // ---- Galería: selector de Fotos con varias a la vez (trae el RAW original) ----
        func pickGallery() {
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { st in
                DispatchQueue.main.async {
                    guard st == .authorized || st == .limited else {
                        let a = UIAlertController(title: "Acceso a Fotos", message: "Para abrir tu galería, permite el acceso a todas las fotos en Ajustes › JayP › Fotos.", preferredStyle: .alert)
                        a.addAction(UIAlertAction(title: "Ahora no", style: .cancel))
                        a.addAction(UIAlertAction(title: "Abrir Ajustes", style: .default) { _ in
                            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } })
                        self.present(a); return
                    }
                    var cfg = PHPickerConfiguration(photoLibrary: .shared())
                    cfg.filter = .images
                    cfg.selectionLimit = 0                       // sin límite
                    cfg.selection = .ordered
                    cfg.preferredAssetRepresentationMode = .current   // sin convertir: el RAW llega como RAW
                    let picker = PHPickerViewController(configuration: cfg)
                    picker.delegate = self
                    self.present(picker)
                }
            }
        }

        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            picker.dismiss(animated: true)
            let ids = results.compactMap { $0.assetIdentifier }
            guard !ids.isEmpty else { return }
            PageFeeder.shared.send(assetIDs: ids, to: .gallery)
        }

        // ventanas nuevas (target=_blank / window.open) → Safari
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url { UIApplication.shared.open(url) }
            return nil
        }

        // ---- Descargas: se guardan directo en Fotos ----
        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                      suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + suggestedFilename)
            downloads[ObjectIdentifier(download)] = url
            completionHandler(url)
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                guard status == .authorized || status == .limited else { DispatchQueue.main.async { self.share(url) }; return }
                PHPhotoLibrary.shared().performChanges({
                    let ext = url.pathExtension.lowercased()
                    let req = ["mp4", "mov", "m4v", "webm"].contains(ext)
                        ? PHAssetCreationRequest.creationRequestForAssetFromVideo(atFileURL: url)
                        : PHAssetCreationRequest.creationRequestForAssetFromImage(atFileURL: url)
                    if let id = req?.placeholderForCreatedAsset?.localIdentifier { TetherBridge.shared.markOwn(id) }
                }) { ok, _ in DispatchQueue.main.async { if !ok { self.share(url) } } }
            }
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            downloads.removeValue(forKey: ObjectIdentifier(download))
        }

        private func share(_ url: URL) {
            guard let vc = web?.window?.rootViewController else { return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = web
            vc.present(sheet, animated: true)
        }

        // cámara y micrófono para la página de JayP: iOS ya pidió el permiso a la app, no volver a preguntar en cada visita
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                     type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(origin.host == APP_HOST ? .grant : .prompt)
        }

        // ---- alert / confirm / prompt (WKWebView no los muestra solo) ----
        private func present(_ a: UIViewController) {
            guard let vc = web?.window?.rootViewController else { return }
            (vc.presentedViewController ?? vc).present(a, animated: true)
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(a)
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            present(a)
        }

        func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
            let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            a.addTextField { $0.text = defaultText }
            a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(nil) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
            present(a)
        }

        // al cargar (o recargar) la página, volver a marcar En vivo si la cámara sigue conectada
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            TetherBridge.shared.syncWeb()
            // registro: qué versión del editor cargó (se ve con devicectl --console)
            webView.evaluateJavaScript("[(document.querySelector('script[src*=\"app.js\"]')||{}).src, !!navigator.serviceWorker && !!navigator.serviceWorker.controller, 'apply=' + !!document.getElementById('liveApply'), 'tabs=' + document.querySelectorAll('.live-tabs button').length, 'sheetMin=' + getComputedStyle(document.querySelector('.sheet')).minHeight, 'camBox=' + !!document.getElementById('camOpenBox'), 'camJs=' + !!(window.VintageCams && VintageCams.getSigSize), 'extrasBlank=' + (document.querySelector('#camStart') ? document.querySelector('#camStart').className : 'none')].join(' | ')") { r, _ in
                print("[JayP] editor cargado: \(r ?? "?")")
            }
        }

        // si el sistema cierra el proceso web (poca memoria), recargar
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    }
}
