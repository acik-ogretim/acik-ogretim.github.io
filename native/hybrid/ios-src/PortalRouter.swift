import Foundation
import Capacitor

// Capacitor's default Router sends every extensionless URL to /index.html (SPA).
// The existing Astro site is multi-page: route directories must retain their own index.html.
struct PortalRouter: Router {
    var basePath = ""
    func route(for raw: String) -> String {
        let base = URL(fileURLWithPath: basePath, isDirectory: true)
        guard let path = PortalAssetIndex.path(raw),
              let store = try? PortalAssetRegistry.shared.store(base) else {
            return base.appendingPathComponent("__invalid_asset__").path
        }
        if let local = store.localFile(path) { return local.path }
        // Never render a different lesson or SPA home for a missing URL.
        if path.hasSuffix("/index.html") || path == "index.html" {
            return store.localFile("offline/index.html")?.path ?? base.appendingPathComponent("__unavailable__").path
        }
        return base.appendingPathComponent("__unavailable__").path
    }
}
