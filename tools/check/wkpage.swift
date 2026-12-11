// A page in the system's WebKit (Safari's engine) that does what it is told, line by line: the
// other half of `tools/check/wkpage.mjs`, which builds and starts this and says how it is used.
// What a frame costs and how long the office takes to open are measured here, not only in
// Chrome: the two engines differ.
//
//   wkpage [width] [height]        points; the window has the screen's pixels to the point
//
// RATE=screen in the environment: the page is asked for a frame at every refresh of the
// screen. WebKit asks sixty times a second at most unless it is told otherwise ("Prefer page
// rendering updates near 60fps", which Safari has on and which can be switched off there, and
// which Orion does not keep to): on a screen that refreshes 120 times a second that is another
// page to draw for, and it is the one such a screen's owner has.
//
// The page is loaded in a window of this process that is never on a screen, with a store of
// its own that is gone afterwards. One command a line on stdin, as JSON, and one answer a line
// on stdout, `{ id, ok, value }` or `{ id, ok: false, error }`:
//
//   { id, op: "size", width, height }     the window's size in points; answers the pixels to the point
//   { id, op: "first", js }               a script every page from now on runs before anything of its own
//   { id, op: "nav", url }                opens a page; answers when it has loaded (its modules may still be running)
//   { id, op: "eval", js }                evaluates in the page, waits for a promise, answers the value as JSON
//   { id, op: "snap", file }              a PNG of the view as WebKit snapshots it (the page without its 3D canvas)
//
// Whatever the page logs as an error or a warning, and whatever it throws, comes as `{ log }`.
import AppKit
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
var size = NSSize(width: args.count > 1 ? Double(args[1]) ?? 1440 : 1440, height: args.count > 2 ? Double(args[2]) ?? 900 : 900)

let app = NSApplication.shared
app.setActivationPolicy(.prohibited) // no icon in the Dock, never in front

func say(_ answer: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: answer, options: [.fragmentsAllowed]), let line = String(data: data, encoding: .utf8) else { return }
  print(line)
}

/// What the page logs as an error, and what it throws, handed on as it happens.
final class Ear: NSObject, WKScriptMessageHandler {
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    say(["log": "\(message.body)"])
  }
}
final class Door: NSObject, WKNavigationDelegate {
  var waiting: ((String?) -> Void)?
  func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { waiting?(nil); waiting = nil }
  func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { waiting?(error.localizedDescription); waiting = nil }
  func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { waiting?(error.localizedDescription); waiting = nil }
}

let LISTEN = """
(() => {
  const tell = (kind, parts) => { try { webkit.messageHandlers.ear.postMessage(`[${kind}] ${parts.map((a) => (a && a.stack) || (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")}`); } catch {} };
  for (const kind of ["error", "warn"]) { const own = console[kind]; console[kind] = (...parts) => { tell(kind === "warn" ? "warning" : kind, parts); own.apply(console, parts); }; }
  addEventListener("error", (ev) => tell("exception", [ev.error?.stack ?? ev.message ?? "a script failed to load"]), true);
  addEventListener("unhandledrejection", (ev) => tell("exception", [ev.reason?.stack ?? String(ev.reason)]));
})();
"""

let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
if ProcessInfo.processInfo.environment["RATE"] == "screen" {
  // (WebKit's own switches for what is still being tried out, reached by their names; where they are gone, nothing happens and nothing is said)
  let all = Selector(("_features")), set = Selector(("_setEnabled:forFeature:"))
  if let features = (WKPreferences.self as AnyObject).perform(all)?.takeUnretainedValue() as? [NSObject], configuration.preferences.responds(to: set) {
    typealias Setter = @convention(c) (AnyObject, Selector, Bool, AnyObject) -> Void
    let call = unsafeBitCast(configuration.preferences.method(for: set), to: Setter.self)
    for feature in features where (feature.value(forKey: "key") as? String) == "PreferPageRenderingUpdatesNear60FPSEnabled" {
      call(configuration.preferences, set, false, feature)
      FileHandle.standardError.write("rate: the screen's\n".data(using: .utf8)!)
    }
  }
}
let ear = Ear(), door = Door()
configuration.userContentController.add(ear, name: "ear")
func scripts(first: String) {
  let controller = configuration.userContentController
  controller.removeAllUserScripts()
  controller.addUserScript(WKUserScript(source: LISTEN, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  if !first.isEmpty { controller.addUserScript(WKUserScript(source: first, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
}
scripts(first: "")
let view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
view.navigationDelegate = door
// A window that is on no screen counts as covered, and a covered page is hidden: it is asked for
// no frames. The view is told not to look whether its window can be seen (WebKit's own switch
// for tests, `_setWindowOcclusionDetectionEnabled:`, which this reaches by its name).
if view.responds(to: Selector(("_setWindowOcclusionDetectionEnabled:"))) { view.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
let window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: size.width, height: size.height), styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = view
window.orderBack(nil)

func run(_ command: [String: Any]) {
  let id = command["id"] ?? 0
  let done = { (value: Any?) in say(["id": id, "ok": true, "value": value ?? NSNull()]) }
  let failed = { (error: String) in say(["id": id, "ok": false, "error": error]) }
  switch command["op"] as? String ?? "" {
  case "size":
    size = NSSize(width: command["width"] as? Double ?? size.width, height: command["height"] as? Double ?? size.height)
    window.setContentSize(size)
    view.frame = NSRect(origin: .zero, size: size)
    done(["width": size.width, "height": size.height, "scale": window.backingScaleFactor])
  case "first":
    scripts(first: command["js"] as? String ?? "")
    done(nil)
  case "nav":
    guard let url = URL(string: command["url"] as? String ?? "") else { failed("not an address"); return }
    door.waiting = { error in if let error { failed(error) } else { done(nil) } }
    view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
  case "eval":
    // the completion value of the script, as eval gives it, so that a statement or an expression will do; a promise is waited for
    view.callAsyncJavaScript("const value = await (0, eval)(source); return value === undefined ? null : JSON.stringify(value);", arguments: ["source": command["js"] as? String ?? ""], in: nil, in: .page) { result in
      switch result {
      case .success(let value): done(value)
      case .failure(let error):
        let about = (error as NSError).userInfo
        failed("\(about["WKJavaScriptExceptionMessage"] ?? error.localizedDescription) (line \(about["WKJavaScriptExceptionLineNumber"] ?? "?"))")
      }
    }
  case "snap":
    let snapshot = WKSnapshotConfiguration()
    snapshot.afterScreenUpdates = command["after"] as? Bool ?? true
    view.takeSnapshot(with: snapshot) { image, error in
      guard let image, let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let png = bitmap.representation(using: .png, properties: [:]) else { failed("no picture: \(String(describing: error))"); return }
      do { try png.write(to: URL(fileURLWithPath: command["file"] as? String ?? "/tmp/wkpage.png")) } catch { failed("\(error)"); return }
      done(["width": bitmap.pixelsWide, "height": bitmap.pixelsHigh])
    }
  default:
    failed("no such command")
  }
}

// Commands are read off the main thread and run on it, in the order they came.
Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) {
    guard let data = line.data(using: .utf8), let command = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
    DispatchQueue.main.async { run(command) }
  }
  DispatchQueue.main.async { exit(0) } // whoever started this has gone
}
app.run()
