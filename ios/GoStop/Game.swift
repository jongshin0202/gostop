import UIKit
import WebKit
import SafariServices

@main final class AppDelegate: UIResponder, UIApplicationDelegate {}
final class GameScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let win = UIWindow(windowScene: scene)
        win.rootViewController = GameController()
        window = win
        win.makeKeyAndVisible()
    }
    func sceneDidEnterBackground(_ scene: UIScene) {
        (window?.rootViewController as? GameController)?.shield.isHidden = false
    }
    func sceneWillEnterForeground(_ scene: UIScene) {
        (window?.rootViewController as? GameController)?.shield.isHidden = true
    }
}

final class GameController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    let home = URL(string: "https://gostoplive.com/")!
    private var game: WKWebView!
    let shield = UIView()
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Felt")
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "gameAction")
        game = WKWebView(frame: .zero, configuration: config)
        game.navigationDelegate = self
        game.uiDelegate = self
        game.isOpaque = false
        game.backgroundColor = .clear
        game.scrollView.bounces = false
        game.scrollView.contentInsetAdjustmentBehavior = .never
        game.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(game)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            game.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            game.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            game.topAnchor.constraint(equalTo: safe.topAnchor),
            game.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        shield.backgroundColor = view.backgroundColor
        shield.frame = view.bounds
        shield.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        shield.isHidden = true
        view.addSubview(shield)
        loadGame()
    }
    func loadGame() {
        guard let file = Bundle.main.url(forResource: "Game", withExtension:"html"),
              let html = try? String(contentsOf:file, encoding:.utf8) else {
            fatalError("Missing bundled game")
        }
        game.loadHTMLString(html, baseURL:home)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadGame() }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        guard let u = action.request.url else { decisionHandler(.cancel); return }
        if u.scheme == "about" || (u.scheme == "https" && u.host == home.host && u.port == nil) {
            decisionHandler(.allow); return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated {
            if u.scheme == "https" { present(SFSafariViewController(url:u),animated:true) }
            if u.scheme == "mailto" { UIApplication.shared.open(u) }
        }
    }
    private func share(_ url: URL) {
        let sheet = UIActivityViewController(activityItems:["GoStop Live!",url], applicationActivities:nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1)
        present(sheet,animated:true)
    }
    private func about() {
        let box = UIAlertController(title:"GoStop Live! 1.1",message:"Two-player Korean Go-Stop\n\nSolo and Training use the bundled game. Online games and rankings use GoStop Live servers.\n\nHwatu artwork by Spenĉjo, Wikimedia Commons, CC BY-SA 4.0. The card fan is a scaled arrangement.",preferredStyle:.alert)
        box.addAction(UIAlertAction(title:"Share GoStop Live!",style:.default){ [weak self] _ in if let self { self.share(self.home) } })
        for (title,link) in [("Card artwork","https://commons.wikimedia.org/wiki/File:Hwatu_January_Hikari.svg"),("Artwork license","https://creativecommons.org/licenses/by-sa/4.0/")] {
            box.addAction(UIAlertAction(title:title,style:.default){ [weak self] _ in self?.present(SFSafariViewController(url:URL(string:link)!),animated:true) })
        }
        box.addAction(UIAlertAction(title:"Close",style:.cancel))
        present(box,animated:true)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == home.host,
              message.frameInfo.securityOrigin.protocol == "https", let data = message.body as? [String:String] else {
            replyHandler(nil,"Unknown origin"); return
        }
        switch data["action"] {
        case "tap": UISelectionFeedbackGenerator().selectionChanged()
        case "about" where presentedViewController == nil: about()
        case "invite" where presentedViewController == nil:
            guard let value = data["url"], value.count < 2048, let u = URL(string:value),
                  u.scheme == "https", u.host == home.host, u.user == nil, u.password == nil, u.port == nil,
                  u.path == "/", u.fragment == nil else { replyHandler(nil,"Invalid invite");return }
            share(u)
        default: replyHandler(nil,"Action unavailable");return
        }
        replyHandler(true,nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-GoStopSmoke") {
            guard let file = Bundle.main.url(forResource:"Smoke",withExtension:"js"), let js = try? String(contentsOf:file,encoding:.utf8) else {return}
            try? "ready".write(to:FileManager.default.temporaryDirectory.appendingPathComponent("menu.txt"),atomically:true,encoding:.utf8)
            webView.callAsyncJavaScript(js,arguments:[:],in:nil,in:.page) { result in
                let output: String
                switch result {case .success(let value): output = String(describing:value); case .failure(let error):output = "FAIL " + error.localizedDescription}
                try? output.write(to:FileManager.default.temporaryDirectory.appendingPathComponent("smoke.txt"),atomically:true,encoding:.utf8)
            }
        }
        #endif
    }
}
