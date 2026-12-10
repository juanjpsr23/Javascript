import Foundation
import Photos
import WebKit
import UniformTypeIdentifiers

// Vigila la galería: cada foto que llega (por ejemplo, desde la transferencia automática de la
// Creators' App de Sony) se avisa a la página al instante. La página pide el archivo original
// (RAW si lo hay) por la dirección jayp-photo://asset?id=…
final class PhotoBridge: NSObject, PHPhotoLibraryChangeObserver, WKURLSchemeHandler {
    var onNew: (([[String: Any]]) -> Void)?
    var onDenied: (() -> Void)?
    private var all: PHFetchResult<PHAsset>?
    private var watching = false
    private var stopped = Set<ObjectIdentifier>()

    func start() {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            guard status == .authorized || status == .limited else {
                DispatchQueue.main.async { self.onDenied?() }; return
            }
            DispatchQueue.main.async {
                guard !self.watching else { return }
                self.all = PHAsset.fetchAssets(with: .image, options: nil)   // lo que ya había: no se muestra
                PHPhotoLibrary.shared().register(self)
                self.watching = true
            }
        }
    }

    func stop() {
        guard watching else { return }
        PHPhotoLibrary.shared().unregisterChangeObserver(self)
        watching = false
    }

    func photoLibraryDidChange(_ change: PHChange) {
        DispatchQueue.main.async {
            guard let cur = self.all, let d = change.changeDetails(for: cur) else { return }
            self.all = d.fetchResultAfterChanges
            let list: [[String: Any]] = d.insertedObjects.filter { !TetherBridge.shared.isOwnAsset($0.localIdentifier) }.map { a in
                let r = Self.best(a)
                return ["id": a.localIdentifier,
                        "name": r?.originalFilename ?? "foto.jpg",
                        "t": (a.creationDate ?? Date()).timeIntervalSince1970 * 1000]
            }
            if !list.isEmpty { self.onNew?(list) }
        }
    }

    // el RAW si existe; si no, la foto normal
    static func best(_ a: PHAsset) -> PHAssetResource? {
        let res = PHAssetResource.assetResources(for: a)
        if let raw = res.first(where: { UTType($0.uniformTypeIdentifier)?.conforms(to: .rawImage) == true }) { return raw }
        return res.first(where: { $0.type == .fullSizePhoto }) ?? res.first(where: { $0.type == .photo }) ?? res.first
    }

    // ---- jayp-photo://asset?id=… → bytes del archivo original ----
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        if let url = task.request.url,
           let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value,
           let file = TetherBridge.shared.fileURL(forTetherID: id) {
            let key = ObjectIdentifier(task)
            DispatchQueue.global(qos: .userInitiated).async {
                let data = (try? Data(contentsOf: file)) ?? Data()
                DispatchQueue.main.async {
                    guard !self.stopped.contains(key) else { self.stopped.remove(key); return }
                    let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                    let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
                        "Content-Type": mime, "Content-Length": String(data.count), "Access-Control-Allow-Origin": "*"])!
                    task.didReceive(resp); task.didReceive(data); task.didFinish()
                }
            }
            return
        }
        guard let url = task.request.url,
              let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value,
              let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject,
              let res = Self.best(asset) else {
            task.didFailWithError(NSError(domain: "JayP", code: 404)); return
        }
        let key = ObjectIdentifier(task)
        let opts = PHAssetResourceRequestOptions(); opts.isNetworkAccessAllowed = true
        var data = Data()
        PHAssetResourceManager.default().requestData(for: res, options: opts, dataReceivedHandler: { chunk in
            data.append(chunk)
        }, completionHandler: { error in
            DispatchQueue.main.async {
                guard !self.stopped.contains(key) else { self.stopped.remove(key); return }
                if let error = error { task.didFailWithError(error); return }
                let mime = UTType(res.uniformTypeIdentifier)?.preferredMIMEType ?? "application/octet-stream"
                let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
                    "Content-Type": mime, "Content-Length": String(data.count), "Access-Control-Allow-Origin": "*"])!
                task.didReceive(resp); task.didReceive(data); task.didFinish()
            }
        })
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { stopped.insert(ObjectIdentifier(task)) }
}
