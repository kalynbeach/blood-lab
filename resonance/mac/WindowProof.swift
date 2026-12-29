import AppKit
import ScreenCaptureKit

@MainActor
func windowProof(_ window: NSWindow, _ view: Instrument) async throws {
    let folder = URL(fileURLWithPath: "build/proof/window")
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    window.level = .init(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
    window.ignoresMouseEvents = true
    window.animationBehavior = .none
    window.orderBack(nil)
    defer { window.orderOut(nil) }
    guard window.makeFirstResponder(view),
          let target = try await SCShareableContent.currentProcess.windows.first(where: { $0.windowID == window.windowNumber })
    else { throw Failure("Cannot find the Resonance window.") }
    let filter = SCContentFilter(desktopIndependentWindow: target)

    func check(_ name: String, x: Int, y: Int) async throws {
        window.layoutIfNeeded()
        let config = SCStreamConfiguration()
        config.width = Int(window.frame.width)
        config.height = Int(window.frame.height)
        config.ignoreShadowsSingleWindow = true
        config.ignoreGlobalClipSingleWindow = true
        config.showsCursor = false
        let top = config.height - Int(view.bounds.height)
        let deadline = ContinuousClock.now + .seconds(4)
        repeat {
            try await Task.sleep(for: .milliseconds(50))
            guard !NSApp.isActive, !window.isKeyWindow else { throw Failure("Test window took focus.") }
            let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
            let pixels = NSBitmapImageRep(cgImage: image)
            var gold = 0, grains = 0
            for row in (y - 10)...(y + 10) {
                for col in (x - 10)...(x + 10) {
                    if let c = pixels.colorAt(x: col, y: top + row)?.usingColorSpace(.sRGB),
                       c.redComponent > 0.8, c.blueComponent < 0.6 { gold += 1 }
                }
            }
            for row in stride(from: 120, to: Int(view.bounds.height) - 180, by: 5) {
                for col in stride(from: 150, to: Int(view.bounds.width) - 450, by: 5) {
                    if let c = pixels.colorAt(x: col, y: top + row)?.usingColorSpace(.sRGB),
                       c.redComponent > 0.55, c.blueComponent > 0.65 { grains += 1 }
                }
            }
            let ready = gold > 30 && grains > 50
            if ready || ContinuousClock.now >= deadline {
                try image.writePNG(to: folder.appendingPathComponent(name + ".png"))
                print(name, "driver pixels:", gold, "bright grain samples:", grains)
                guard ready else { throw Failure("Missing driver or Metal plate at \(name).") }
                return
            }
        } while true
    }

    try await check("initial", x: 489, y: 392)
    try drag(window, CGPoint(x: 489, y: 392), CGPoint(x: 549, y: 503))
    try await check("drag", x: 549, y: 503)
    window.setContentSize(CGSize(width: 960, height: 680))
    try await check("compact", x: 361, y: 379)
}
