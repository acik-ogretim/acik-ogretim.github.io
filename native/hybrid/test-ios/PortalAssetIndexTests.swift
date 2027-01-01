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
        print("Swift native path + exact raw/served SHA controls PASS (no network)")
    }
}
