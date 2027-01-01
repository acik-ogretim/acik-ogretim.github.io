import Foundation
import Capacitor
import UniformTypeIdentifiers

@objc(PortalStorePlugin)
public class PortalStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PortalStorePlugin"
    public let jsName = "PortalStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]
    private func store() throws -> PortalAssetStore {
        guard let base = bridge?.config.appLocation else { throw PortalAssetError.unavailable }
        return try PortalAssetRegistry.shared.store(base)
    }
    @objc func prepare(_ call: CAPPluginCall) {
        guard let path = call.getString("path") else { call.reject("No path"); return }
        Task {
            do { _ = try await store().prepare(path); call.resolve(["ready": true]) }
            catch { call.reject("Published content unavailable or changed") }
        }
    }
    @objc func read(_ call: CAPPluginCall) {
        guard let raw = call.getString("path"), let path = PortalAssetIndex.path(raw),
              !path.hasSuffix(".html"), !path.hasSuffix(".js"), !path.hasSuffix(".mjs") else { call.reject("Data path required"); return }
        Task {
            do {
                let file = try await store().prepare(raw)
                let data = try Data(contentsOf: file, options: .mappedIfSafe)
                let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                call.resolve(["base64": data.base64EncodedString(), "mime": mime])
            } catch { call.reject("Published content unavailable or changed") }
        }
    }
}
