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

    func platePoint(_ u: CGFloat, _ v: CGFloat) -> CGPoint {
        window.layoutIfNeeded()
        let width = view.bounds.width - 374
        let height = view.bounds.height - 268
        let side = min(width, height)
        return CGPoint(x: 26 + width / 2 + side * (u - 0.5), y: 96 + height / 2 + side * (v - 0.5))
    }

    func check(_ name: String, at point: CGPoint) async throws {
        guard view.bounds.width >= window.contentMinSize.width, view.bounds.height >= window.contentMinSize.height
        else { throw Failure("Window clips the plate controls at \(view.bounds.size).") }
        let x = Int(point.x.rounded()), y = Int(point.y.rounded())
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
                print(name, view.bounds.size, point, "driver pixels:", gold, "bright grain samples:", grains)
                guard ready else { throw Failure("Missing driver or Metal plate at \(name).") }
                return
            }
        } while true
    }

    let center = platePoint(0.5, 0.5)
    let destination = platePoint(0.6, 0.7)
    try await check("initial", at: center)
    try drag(window, center, destination)
    try await check("drag", at: destination)
    var size = window.contentMinSize
    if view.bounds.size == size { size.width += 64 }
    window.setContentSize(size)
    let resized = platePoint(0.6, 0.7)
    guard resized != destination else { throw Failure("Window did not resize.") }
    try await check("resized", at: resized)
}
