import Capacitor
import WebKit

class PortalBridgeViewController: CAPBridgeViewController {
    override func router() -> Router { PortalRouter() }
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PortalStorePlugin())
    }
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        if let url = Bundle.main.url(forResource: "native-bridge", withExtension: "js", subdirectory: "public"),
           let script = try? String(contentsOf: url, encoding: .utf8) {
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        return config
    }
}
