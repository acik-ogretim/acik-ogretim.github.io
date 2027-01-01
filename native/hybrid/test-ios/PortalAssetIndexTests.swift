import Foundation
import CryptoKit

@main struct PortalAssetIndexTests {
    static func require(_ value: @autoclosure () -> Bool, _ message: String) {
        guard value() else { fatalError(message) }
    }
    static func main() throws {
        require(PortalAssetIndex.path("/") == "index.html", "root")
        require(PortalAssetIndex.path("/auzef/cocuk-gelisimi/") == "auzef/cocuk-gelisimi/index.html", "real directory")
        require(PortalAssetIndex.path("/ders/a/1.json") == "ders/a/1.json", "data path")
        for path in ["/../private","/%2e%2e/x","//x","/a//b","/a\\b","/a?x","/.env","https://evil.invalid/x"] {
            require(PortalAssetIndex.path(path) == nil, "unsafe path accepted: " + path)
        }
        let original = Data("<!doctype html><html><head><title>Real</title></head><body>Test</body></html>".utf8)
        let entry = PortalAssetIndex.Entry(sha256: "8df2dee4b43e1df07fa109ebc6ba9c10b7566332dd2dd1937b5beea18dcc8012", bytes: 77, bundled: true, servedSha256: "a6a99d8b923903399ca353011e12ae4f609c5701e3de8563757a3f611cccc3ec", servedBytes: 525)
        let served = try PortalAssetIndex.servedHTML(original)
        require(PortalAssetIndex.valid(original, entry), "raw hash")
        require(PortalAssetIndex.valid(served, entry, served: true), "cross-language CSP hash")
        require(!PortalAssetIndex.valid(original, entry, served: true), "raw HTML must never bypass CSP")
        require(!PortalAssetIndex.valid(Data("wrong".utf8), entry), "tampered bytes")
        var packedEntry = entry
        packedEntry.packedSha256 = "240edda259fe927657bfcbee73a2079e5a09384eb279157aa83095db05f92d25"
        packedEntry.packed = "native-pages.bin"
        packedEntry.packedOffset = 0
        packedEntry.packedBytes = 265
        let packed = Data(base64Encoded: "fVHNboMwDH6VjEtPIfeSctkLTNtewARDvSYxS5wh3n4C2qrSfi6R9f3Zse1Tz06WCdVZgm/t9UXoWxtQQJ1FJo2fhb5O1TNHwSj6DV1JJIt+YU9uqZTbiVPV4wDFi87JqUNGPxwalV2i6RFShxIzDKgpeoq4SmTx+I9imyIfjRk4Sq5H5tEjTJRrx6FRFMZHcw8Cx6ulUavlL/YemAWE3J4WsCd4dNySHMeITn5SxoCji+YxoVCoR5Jz6WriRg0Jwv6xm3Ke53rhIqXDtd1vuI7smC+E+zzcfdy7Rt721UFGXRLddzxwChqcEMcrVrVWSDy2rwjemr22Zr9sx/3SvmMWa7bSmu3u3w==")!
        let decompressed = try PortalAssetIndex.unpackPage(packed, packedEntry)
        require(decompressed == served, "local route pack matches signed HTML")
        do { _ = try PortalAssetIndex.unpackPage(Data(packed.dropLast()), packedEntry); fatalError("corrupt pack accepted") }
        catch { /* expected */ }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let bundle = root.appendingPathComponent("bundle"), support = root.appendingPathComponent("support")
        try FileManager.default.createDirectory(at: bundle, withIntermediateDirectories: true)
        let path = "auzef/cocuk-gelisimi/real/index.html"
        let manifest: [String: Any] = ["schema": 1, "origin": "https://acik-ogretim.github.io", "commit": String(repeating: "a", count: 40), "assets":[path: ["sha256": entry.sha256, "bytes": entry.bytes, "bundled": false, "servedSha256": entry.servedSha256!, "servedBytes": entry.servedBytes!, "packed": "native-pages.bin", "packedSha256": packedEntry.packedSha256!, "packedBytes": packed.count, "packedOffset": 2]]]
        try JSONSerialization.data(withJSONObject: manifest).write(to: bundle.appendingPathComponent("portal-assets.json"))
        try (Data([1, 2]) + packed).write(to: bundle.appendingPathComponent("native-pages.bin"))
        let store = try PortalAssetStore(bundleRoot: bundle, supportRoot: support)
        guard let route = store.localFile(path) else { fatalError("local route not materialized") }
        let materialized = try Data(contentsOf: route)
        require(materialized == served, "archive slice at nonzero offset")
        try Data("bad cache".utf8).write(to: route)
        guard let recovered = store.localFile(path) else { fatalError("no verified cache recovery") }
        let recoveredData = try Data(contentsOf: recovered)
        require(recoveredData == served, "corrupt cache repaired from signed route")
        require(store.localFile("foreign/index.html") == nil, "unknown path rejected")
        let cache = PortalPackageCache(store:store)
        try cache.put(namespace:"ao-ders-v1",key:"/auzef/cocuk-gelisimi/real/",asset:"/auzef/cocuk-gelisimi/real/",metadata:nil)
        let meta = #"{"v":1,"uni":"auzef","ders":"real","durum":"tamam"}"#
        try cache.put(namespace:"ao-ders-v1",key:"/__cevrimdisi__/auzef/real.json",asset:nil,metadata:meta)
        let reopened=PortalPackageCache(store:store)
        require(reopened.keys(namespace:"ao-ders-v1").count == 2, "native membership persists on reopen")
        require(reopened.row(namespace:"ao-ders-v1", key:"/__cevrimdisi__/auzef/real.json")?.metadata == meta, "metadata persists")
        do { _ = try reopened.removeBinding(namespace:"ao-ders-v1",key:"/__cevrimdisi__/auzef/real.json"); fatalError("metadata deletion allowed") } catch {}
        do { try reopened.put(namespace:"ao-ders-v1",key:"/__cevrimdisi__/auzef/real.json",asset:nil,metadata:#"{"v":1,"uni":"auzef","ders":"real","password":"private"}"#);fatalError("arbitrary private data accepted") } catch {}
        require(reopened.row(namespace:"ao-ders-v1", key:"/__cevrimdisi__/auzef/real.json")?.metadata == meta, "old state preserved")
        print("Swift native path + exact raw/served SHA + local compressed route and package membership PASS (no network)")
    }
}
