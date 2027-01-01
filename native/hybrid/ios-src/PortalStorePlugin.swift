import Foundation
import Capacitor
import UniformTypeIdentifiers

@objc(PortalStorePlugin)
public class PortalStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PortalStorePlugin"
    public let jsName = "PortalStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cachePut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheKeys", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheDelete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheVerify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storage", returnType: CAPPluginReturnPromise)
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
        guard let raw = call.getString("path"), PortalAssetIndex.path(raw) != nil else { call.reject("Asset path required"); return }
        Task {
            do {
                let file = try await store().prepare(raw)
                let data = try Data(contentsOf: file, options: .mappedIfSafe)
                let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                call.resolve(["base64": data.base64EncodedString(), "mime": mime, "asset": raw])
            } catch { call.reject("Published content unavailable or changed") }
        }
    }
    private func cache() throws -> PortalPackageCache { PortalPackageCacheRegistry.shared.cache(try store()) }
    @objc func cacheGet(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let key = call.getString("key") else { call.reject("Cache key required"); return }
        Task {
            do {
                guard let row = try cache().row(namespace: name, key: key) else { call.resolve(["found": false]); return }
                if let json = row.metadata { call.resolve(["found": true, "metadata": json]); return }
                guard let raw = row.asset, let path = PortalAssetIndex.path(raw), let file = try store().localFile(path) else { call.resolve(["found": false]); return }
                let data = try Data(contentsOf: file, options: .mappedIfSafe)
                let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                call.resolve(["found": true, "base64": data.base64EncodedString(), "mime": mime, "asset": raw])
            } catch { call.reject("Local cache unavailable") }
        }
    }
    @objc func cachePut(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let key = call.getString("key") else { call.reject("Cache key required"); return }
        do { try cache().put(namespace:name,key:key,asset:call.getString("asset"),metadata:call.getString("metadata")); call.resolve() }
        catch { call.reject("Invalid verified cache member") }
    }
    @objc func cacheKeys(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), PortalPackageCache.namespace(name) else { call.reject("Cache namespace required"); return }
        do { call.resolve(["keys":try cache().keys(namespace:name)]) }
        catch { call.reject("Local cache unavailable") }
    }
    @objc func cacheDelete(_ call: CAPPluginCall) {
        guard let name = call.getString("name") else { call.reject("Cache namespace required"); return }
        do { call.resolve(["removed":try cache().removeBinding(namespace:name,key:call.getString("key"))]) }
        catch { call.reject("Only temporary or rollback membership may be removed") }
    }
    @objc func cacheVerify(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let keys = call.getArray("keys", String.self), keys.count <= 10000 else { call.reject("Cache keys required"); return }
        Task {
            do {
                let cache = try cache(), store = try store()
                let ok = keys.allSatisfy { key in
                    guard let row = cache.row(namespace:name,key:key), let asset = row.asset, let path = PortalAssetIndex.path(asset) else { return false }
                    return store.localFile(path) != nil
                }
                call.resolve(["ready":ok])
            } catch { call.reject("Local cache unavailable") }
        }
    }
    @objc func storage(_ call: CAPPluginCall) {
        do { let s = try cache().storage(); call.resolve(["kullanilan":s.used,"kota":s.quota,"kalici":true]) }
        catch { call.reject("Storage measurement unavailable") }
    }

}
