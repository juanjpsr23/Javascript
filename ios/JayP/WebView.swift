import SwiftUI
import WebKit
import Photos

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
        c.photos.onNew = { [weak c] list in c?.send("newPhotos", list) }
        c.photos.onDenied = { [weak c] in c?.send("denied", [] as [Any]) }
        wv.load(URLRequest(url: APP_URL))
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
        weak var web: WKWebView?
        let photos = PhotoBridge()
        private var downloads: [ObjectIdentifier: URL] = [:]

        // ---- Mensajes desde la página (window.webkit.messageHandlers.jayp.postMessage) ----
        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
            switch cmd {
            case "watch": photos.start()
            case "stop": photos.stop()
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
                    PHAssetCreationRequest.creationRequestForAssetFromImage(atFileURL: url)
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

        // ---- alert / confirm / prompt (WKWebView no los muestra solo) ----
        private func present(_ a: UIAlertController) {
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

        // si el sistema cierra el proceso web (poca memoria), recargar
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    }
}
