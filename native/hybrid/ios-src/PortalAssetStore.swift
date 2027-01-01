import Foundation

// Public build content only. No user records, credentials or arbitrary URLs cross this store.
final class PortalAssetStore: @unchecked Sendable {
    let index: PortalAssetIndex
    let bundleRoot: URL
    let cacheRoot: URL
    init(bundleRoot: URL, supportRoot: URL) throws {
        self.bundleRoot = bundleRoot
        index = try JSONDecoder().decode(PortalAssetIndex.self, from: Data(contentsOf: bundleRoot.appendingPathComponent("portal-assets.json")))
        guard index.schema == 1, index.origin == "https://acik-ogretim.github.io",
              index.commit.range(of: "^[0-9a-f]{40}$", options: .regularExpression) != nil else { throw PortalAssetError.unknown }
        cacheRoot = supportRoot.appendingPathComponent("AOContent", isDirectory: true).appendingPathComponent(index.commit, isDirectory: true)
    }
    func localFile(_ path: String) -> URL? {
        guard let entry = try? index.entry(path) else { return nil }
        let url = (entry.bundled ? bundleRoot : cacheRoot).appendingPathComponent(path)
        if let data = try? Data(contentsOf: url, options: .mappedIfSafe), PortalAssetIndex.valid(data, entry, served: true) { return url }
        guard !entry.bundled, path.hasSuffix(".html"), let packed = entry.packed,
              let sha = entry.packedSha256, packed == "native-pages.bin", let offset = entry.packedOffset, offset >= 0,
              let size = entry.packedBytes, size > 0, size <= 32 * 1024 * 1024,
              sha.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil,
              let compressed = try? packedData(offset: offset, length: size),
              let data = try? PortalAssetIndex.unpackPage(compressed, entry) else { return nil }
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
            return url
        } catch { return nil }
    }
    private func packedData(offset: Int, length: Int) throws -> Data {
        let archive = try FileHandle(forReadingFrom: bundleRoot.appendingPathComponent("native-pages.bin"))
        defer { try? archive.close() }
        let end = try archive.seekToEnd()
        guard offset >= 0, length > 0, UInt64(offset) <= end,
              UInt64(length) <= end - UInt64(offset) else { throw PortalAssetError.corrupt }
        try archive.seek(toOffset: UInt64(offset))
        guard let data = try archive.read(upToCount: length), data.count == length else { throw PortalAssetError.corrupt }
        return data
    }
    func prepare(_ raw: String) async throws -> URL {
        guard let path = PortalAssetIndex.path(raw) else { throw PortalAssetError.unknown }
        let entry = try index.entry(path)
        if let local = localFile(path) { return local }
        // A corrupt bundled asset cannot be silently replaced by network bytes.
        guard !entry.bundled, path.range(of: #"\.(html|m?js|css|wasm)$"#, options: [.regularExpression,.caseInsensitive]) == nil, let origin = URL(string: index.origin) else { throw PortalAssetError.corrupt }
        let url = origin.appendingPathComponent(path)
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.httpMethod = "GET"
        request.setValue("application/octet-stream, */*", forHTTPHeaderField: "Accept")
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        let session = URLSession(configuration: config, delegate: SamePortalRedirect(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (temporary, response) = try await session.download(for: request)
        defer { try? FileManager.default.removeItem(at: temporary) }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url?.scheme == "https", http.url?.host == origin.host,
              (try temporary.resourceValues(forKeys: [.fileSizeKey])).fileSize == entry.bytes else { throw PortalAssetError.remote }
        let data = try Data(contentsOf: temporary, options: .mappedIfSafe)
        guard PortalAssetIndex.valid(data, entry) else { throw PortalAssetError.corrupt }
        let served = entry.servedSha256 != nil ? try PortalAssetIndex.servedHTML(data) : data
        guard PortalAssetIndex.valid(served, entry, served: true) else { throw PortalAssetError.corrupt }
        let target = cacheRoot.appendingPathComponent(path)
        try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try served.write(to: target, options: .atomic)
        return target
    }
}
private final class SamePortalRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        // Exact published paths normally need no redirect. Never carry a native request elsewhere.
        completionHandler(request.url?.scheme == "https" && request.url?.host == "acik-ogretim.github.io" ? request : nil)
    }
}

// The manifest is parsed once per bundled version rather than per WebView resource.
final class PortalAssetRegistry: @unchecked Sendable {
    static let shared = PortalAssetRegistry()
    private let lock = NSLock()
    private var stores: [String: PortalAssetStore] = [:]
    func store(_ base: URL) throws -> PortalAssetStore {
        lock.lock(); defer { lock.unlock() }
        if let existing = stores[base.path] { return existing }
        guard let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { throw PortalAssetError.unavailable }
        let store = try PortalAssetStore(bundleRoot: base, supportRoot: support)
        stores[base.path] = store
        return store
    }
}
