import Foundation
import CryptoKit
import Compression

// Only paths and bytes committed in the exact, code-signed build manifest can enter the local web origin.
struct PortalAssetIndex: Decodable {
    struct Entry: Decodable { let sha256: String; let bytes: Int; let bundled: Bool; let servedSha256: String?; let servedBytes: Int?; var packed: String? = nil; var packedSha256: String? = nil; var packedBytes: Int? = nil; var packedOffset: Int? = nil }
    let schema: Int
    let origin: String
    let commit: String
    let assets: [String: Entry]

    static func path(_ raw: String) -> String? {
        guard raw.hasPrefix("/"), !raw.hasPrefix("//"), !raw.contains("\\"), !raw.contains("%"), !raw.contains("?"),
              !raw.contains("#"), raw.unicodeScalars.allSatisfy({ $0.value >= 32 }) else { return nil }
        let pieces = raw.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard pieces.allSatisfy({ !$0.hasPrefix(".") }),
              pieces.joined(separator: "/") == String(raw.dropFirst()).trimmingCharacters(in: CharacterSet(charactersIn: "/")) else { return nil }
        let relative = pieces.joined(separator: "/")
        if relative.isEmpty { return "index.html" }
        if raw.hasSuffix("/") || (relative as NSString).pathExtension.isEmpty { return relative + "/index.html" }
        return relative
    }

    func entry(_ path: String) throws -> Entry {
        guard schema == 1, origin == "https://acik-ogretim.github.io",
              commit.range(of: "^[0-9a-f]{40}$", options: .regularExpression) != nil,
              let entry = assets[path], entry.bytes >= 0, entry.bytes <= 32 * 1024 * 1024,
              entry.sha256.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil else {
            throw PortalAssetError.unknown
        }
        return entry
    }

    static func valid(_ data: Data, _ entry: Entry, served: Bool = false) -> Bool {
        let size = served ? (entry.servedBytes ?? entry.bytes) : entry.bytes
        let hash = served ? (entry.servedSha256 ?? entry.sha256) : entry.sha256
        return data.count == size && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == hash
    }
    static func unpackPage(_ compressed: Data, _ entry: Entry) throws -> Data {
        guard let sha = entry.packedSha256, let packedBytes = entry.packedBytes,
              entry.packed == "native-pages.bin", let offset = entry.packedOffset, offset >= 0,
              sha.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil,
              compressed.count == packedBytes, packedBytes > 0, packedBytes <= 32 * 1024 * 1024,
              SHA256.hash(data: compressed).map({ String(format: "%02x", $0) }).joined() == sha,
              let size = entry.servedBytes, size > 0, size <= 32 * 1024 * 1024 else { throw PortalAssetError.corrupt }
        var output = Data(count: size)
        let count = output.withUnsafeMutableBytes { dst in
            compressed.withUnsafeBytes { src in
                compression_decode_buffer(dst.bindMemory(to: UInt8.self).baseAddress!, dst.count, src.bindMemory(to: UInt8.self).baseAddress!, src.count, nil, COMPRESSION_ZLIB)
            }
        }
        guard count == size, valid(output, entry, served: true) else { throw PortalAssetError.corrupt }
        return output
    }
    static func servedHTML(_ data: Data) throws -> Data {
        guard var text = String(data: data, encoding: .utf8) else { throw PortalAssetError.corrupt }
        let csp = #"<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; media-src 'self' https:; connect-src 'self' https://acik-ogretim.github.io; frame-src https://www.youtube.com https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'">"#
        if let head = text.range(of: #"<head(?:\s[^>]*)?>"#, options: [.regularExpression, .caseInsensitive]) {
            text.insert(contentsOf: csp, at: head.upperBound)
        } else if let doc = text.range(of: #"^<!doctype[^>]*>"#, options: [.regularExpression, .caseInsensitive]) {
            text.insert(contentsOf: csp, at: doc.upperBound)
        } else { text = csp + text }
        return Data(text.utf8)
    }
}
enum PortalAssetError: Error { case unknown, corrupt, remote, unavailable }
