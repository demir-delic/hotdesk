// A still of the office as the system's WebKit draws it: Safari's engine, without touching
// Safari. Safari has drawn things Chrome did not (specks of colour
// in every pool of lamp light, from a canvas with see-through pixels), so what is changed in
// how the office is drawn is looked at here too. `tools/check/webkit.sh` builds and runs this.
//
//   webkit <url> <out.png> [seconds to wait at most] [javascript to run first] [seconds after it]
//
// The page is loaded in a window of this process that is never on a screen, with a store of
// its own that is gone afterwards. It is asked twice a second whether the office is there
// (`window.hotdesk`), and the still is taken once it is: a fixed wait took a picture of an empty
// page whenever the machine was busy. The 3D canvas is asked of the page itself (a snapshot of
// the view leaves it out), so the still is the canvas alone, without the page round it:
// 2880 x 1800. If the office has not come up in time the page is snapped as it is, the tool
// says so and ends with status 3 (4 if the office is there and its canvas could not be read), so
// that nobody takes that picture for the office.
//
// For a page that is not the office (the line-up, a journey's own page), two expressions can be
// given in the environment; without them everything is as described above:
//
//   READY    true once the page is there (default: the office, its building and its people exist)
//   CANVAS   draws one frame and gives the picture as a data URL of a PNG, or '' while there is none
import AppKit
import WebKit

let args = CommandLine.arguments
guard args.count >= 3, let url = URL(string: args[1]) else {
  print("usage: webkit <url> <out.png> [seconds to settle] [javascript to run first] [seconds after it]")
  exit(2)
}
let out = args[2]
let patience = args.count > 3 ? Double(args[3]) ?? 40 : 40
let script = args.count > 4 ? args[4] : ""
let after = args.count > 5 ? Double(args[5]) ?? 3 : 3

let app = NSApplication.shared
app.setActivationPolicy(.prohibited) // no icon in the Dock, never in front

let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
let size = NSSize(width: 1440, height: 900)
let view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
let window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: size.width, height: size.height), styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = view
window.orderBack(nil)

let given = ProcessInfo.processInfo.environment
/// One frame drawn the way the page draws it, handed over as a PNG.
let canvas = given["CANVAS"] ?? "(() => { const o = window.hotdesk; if (!o) return ''; o.painter.render(o.sky.scene, o.camera); return o.renderer.domElement.toDataURL('image/png'); })()"
/// Whether the page is there.
let ready = given["READY"] ?? "!!(window.hotdesk && window.hotdesk.office && window.hotdesk.people)"

var late = false // the office did not come up: what is saved is the page as it is
var unread = false // the office is there and its canvas could not be read: what is saved is the page without it
func snap() {
  let snapshot = WKSnapshotConfiguration()
  snapshot.afterScreenUpdates = true
  view.takeSnapshot(with: snapshot) { image, error in
    guard let image, let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let png = bitmap.representation(using: .png, properties: [:]) else {
      print("no picture: \(String(describing: error))")
      exit(1)
    }
    try? png.write(to: URL(fileURLWithPath: out))
    print("\(out): the page, \(bitmap.pixelsWide) x \(bitmap.pixelsHigh)\(late ? " (no office in it after \(Int(patience)) s)" : "")")
    exit(late ? 3 : unread ? 4 : 0)
  }
}
var tries = 0
func shoot() {
  view.evaluateJavaScript(canvas) { result, error in
    if let text = result as? String, text.hasPrefix("data:image/png;base64,"), let data = Data(base64Encoded: String(text.dropFirst(22))) {
      try? data.write(to: URL(fileURLWithPath: out))
      print("\(out): \(given["CANVAS"] == nil ? "the office's canvas" : "the page's picture")")
      exit(0)
    }
    if let error { print("the canvas could not be read: \(error)") } else { print("the canvas gave \(String(describing: result).prefix(60))") }
    tries += 1
    if tries < 3 { DispatchQueue.main.asyncAfter(deadline: .now() + 2) { shoot() }; return } // a busy machine: ask again
    unread = true
    snap()
  }
}
view.load(URLRequest(url: url))
let began = Date()
/// Runs the script, if there is one, and takes the still.
func go() {
  if script.isEmpty { shoot(); return }
  view.evaluateJavaScript(script) { result, error in
    if let error { print("script: \(error.localizedDescription)") } else if let result { print("script: \(result)") }
    DispatchQueue.main.asyncAfter(deadline: .now() + after) { shoot() }
  }
}
/// Asks whether the office is there yet, twice a second, and goes on two seconds after it is.
func look() {
  view.evaluateJavaScript(ready) { result, _ in
    if (result as? Bool) == true { DispatchQueue.main.asyncAfter(deadline: .now() + 2) { go() }; return }
    if Date().timeIntervalSince(began) > patience { late = true; snap(); return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { look() }
  }
}
DispatchQueue.main.asyncAfter(deadline: .now() + 1) { look() }
app.run()
