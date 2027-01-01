import Foundation

// Metadata and membership only: the verified public content bytes already live in PortalAssetStore.
// The namespace follows the existing shared package algorithm. No personal answer, chat, key or login records.
final class PortalPackageCache: @unchecked Sendable {
    struct Row: Codable { let asset: String?; let metadata: String? }
    private typealias Index = [String: [String: Row]]
    private let lock = NSLock()
    private let store: PortalAssetStore
    private var index: Index
    private let file: URL

    init(store: PortalAssetStore) {
        self.store = store
        file = store.cacheRoot.appendingPathComponent("package-membership.json")
        index = (try? JSONDecoder().decode(Index.self, from: Data(contentsOf: file))) ?? [:]
    }
    static func namespace(_ value: String) -> Bool {
        value == "ao-ders-v1" || value == "ao-varlik" ||
        (value.hasPrefix("ao-gecici-ders-") && value.count < 220 &&
         value.range(of: "^[a-zA-Z0-9_-]+$", options: .regularExpression) != nil)
    }
    static func key(_ value: String) -> Bool {
        guard value.hasPrefix("/"), value.count < 1200, !value.hasPrefix("//"),
              !value.contains("\\"), !value.contains("?"), !value.contains("#"),
              value.unicodeScalars.allSatisfy({ $0.value >= 32 }),
              !value.split(separator: "/").contains("..") else { return false }
        return !value.contains("%") || value.hasPrefix("/__ao-gecici-eski__/")
    }
    private func save(_ candidate: Index) throws {
        let data = try JSONEncoder().encode(candidate)
        guard data.count <= 12 * 1024 * 1024 else { throw PortalAssetError.unavailable }
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: file, options: .atomic)
        index = candidate
    }
    func row(namespace: String, key: String) -> Row? {
        guard Self.namespace(namespace), Self.key(key) else { return nil }
        lock.lock(); defer { lock.unlock() }
        return index[namespace]?[key]
    }
    func keys(namespace: String) -> [String] {
        guard Self.namespace(namespace) else { return [] }
        lock.lock(); defer { lock.unlock() }
        return Array(index[namespace]?.keys ?? Dictionary<String, Row>().keys).sorted()
    }
    func put(namespace: String, key: String, asset: String?, metadata: String?) throws {
        guard Self.namespace(namespace), Self.key(key) else { throw PortalAssetError.unknown }
        if let meta = metadata {
            guard namespace == "ao-ders-v1", key.hasPrefix("/__cevrimdisi__/"), meta.utf8.count <= 512 * 1024,
                  let bytes = meta.data(using: .utf8),
                  let doc = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
                  Set(doc.keys).isSubset(of: ["v","uni","ders","ad","uniAd","yol","hash","kabuk","boyut","tarih","durum","dosyalar","varliklar"]),
                  doc["v"] as? Int == 1, let uni = doc["uni"] as? String, let ders = doc["ders"] as? String,
                  key == "/__cevrimdisi__/\(uni)/\(ders).json", asset == nil else { throw PortalAssetError.unknown }
        } else {
            guard let raw = asset, let path = PortalAssetIndex.path(raw),
                  (key == raw || key.hasPrefix("/__ao-gecici-eski__/")),
                  store.localFile(path) != nil else { throw PortalAssetError.corrupt }
        }
        lock.lock(); defer { lock.unlock() }
        var next = index
        next[namespace, default: [:]][key] = Row(asset: asset, metadata: metadata)
        try save(next)
    }
    func removeBinding(namespace: String, key: String?) throws -> Bool {
        // Shared rollback/staging only; actual files and private learner records are never removed.
        guard Self.namespace(namespace) else { throw PortalAssetError.unknown }
        lock.lock(); defer { lock.unlock() }
        var next = index
        let existed: Bool
        if let key {
            guard Self.key(key), !key.hasPrefix("/__cevrimdisi__/") else { throw PortalAssetError.unknown }
            existed = next[namespace]?.removeValue(forKey: key) != nil
        } else {
            guard namespace.hasPrefix("ao-gecici-ders-") else { throw PortalAssetError.unknown }
            existed = next.removeValue(forKey: namespace) != nil
        }
        if existed { try save(next) }
        return existed
    }
    func storage() throws -> (used: Int, quota: Int) {
        let fm = FileManager.default
        let root = store.cacheRoot
        var used = 0
        if let files = fm.enumerator(at: root, includingPropertiesForKeys: [.isRegularFileKey,.fileSizeKey]) {
            for case let url as URL in files {
                let values = try url.resourceValues(forKeys: [.isRegularFileKey,.fileSizeKey])
                if values.isRegularFile == true { used += values.fileSize ?? 0 }
            }
        }
        let attributes = try fm.attributesOfFileSystem(forPath: root.deletingLastPathComponent().deletingLastPathComponent().path)
        guard let free = attributes[.systemFreeSize] as? NSNumber else { throw PortalAssetError.unavailable }
        return (used, used + free.intValue)
    }
}

final class PortalPackageCacheRegistry: @unchecked Sendable {
    static let shared = PortalPackageCacheRegistry()
    private let lock = NSLock()
    private var caches: [String: PortalPackageCache] = [:]
    func cache(_ store: PortalAssetStore) -> PortalPackageCache {
        lock.lock(); defer { lock.unlock() }
        let key = store.cacheRoot.path
        if let old = caches[key] { return old }
        let cache = PortalPackageCache(store: store)
        caches[key] = cache
        return cache
    }
}
