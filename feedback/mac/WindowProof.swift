import AppKit
import ScreenCaptureKit

@MainActor
func windowProof(_ directory: URL) async throws {
    let console = try Console(offscreen: false, reduceMotion: true)
    let window = makeWindow(console)
    window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
    window.ignoresMouseEvents = true
    window.orderBack(nil)
    defer { console.stop(); window.close() }
    let list = try await SCShareableContent.currentProcess
    guard let target = list.windows.first(where: { $0.windowID == window.windowNumber && $0.owningApplication?.processID == getpid() })
        else { throw Failure("Missing Feedback window.") }
    let filter = SCContentFilter(desktopIndependentWindow: target)
    let stage = console.stage

    func capture(_ name: String) async throws -> NSBitmapImageRep {
        console.layoutSubtreeIfNeeded()
        CATransaction.flush()
        try await Task.sleep(for: .milliseconds(150))
        try require(!NSApp.isActive && !window.isKeyWindow, "Window proof took focus")
        let config = SCStreamConfiguration()
        config.width = Int(window.frame.width)
        config.height = Int(window.frame.height)
        config.showsCursor = false
        config.ignoreShadowsSingleWindow = true
        let frame = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
        let shot = NSBitmapImageRep(cgImage: frame)
        guard let png = shot.representation(using: .png, properties: [:]) else { throw Failure("Missing window capture.") }
        try png.write(to: directory.appendingPathComponent("window-\(name).png"))
        return shot
    }

    func point(_ x: Double, _ y: Double) -> NSPoint {
        let box = stage.convert(stage.bounds, to: nil)
        return NSPoint(x: box.minX + x*box.width, y: box.maxY - y*box.height)
    }

    func color(_ shot: NSBitmapImageRep, _ x: Double, _ y: Double) throws -> NSColor {
        let p = point(x, y)
        guard let rgb = shot.colorAt(x: Int(p.x), y: shot.pixelsHigh-Int(p.y))?.usingColorSpace(.sRGB)
            else { throw Failure("Cannot sample the captured window.") }
        return rgb
    }

    func checkCard(_ name: String) async throws {
        let shot = try await capture(name)
        let red = try color(shot, 0.25, 0.25), green = try color(shot, 0.75, 0.25)
        let blue = try color(shot, 0.25, 0.75), white = try color(shot, 0.75, 0.75)
        try require(red.redComponent > 0.8 && red.blueComponent < 0.3 && blue.blueComponent > 0.8 && blue.redComponent < 0.3
            && green.greenComponent > 0.4 && green.redComponent < 0.4 && white.redComponent > 0.8 && white.blueComponent > 0.8,
            "Incorrect window orientation or missing picture in \(name)")
    }

    try await console.attach(URL(fileURLWithPath: "proof/card.png"), video: false)
    console.start()
    try await checkCard("card")
    window.setContentSize(NSSize(width: 1060, height: 600))
    try window.press("f")
    window.orderOut(nil)
    window.orderBack(nil)
    try await checkCard("focus")
    let patch = console.engine.save()
    let feed = console.rack.channels[0].fader
    feed.integerValue = 0
    try require(feed.sendAction(feed.action, to: feed.target), "Feed control failed")
    try window.press("c")
    console.pen.performClick(nil)
    let location = point(0.30, 0.20)
    guard let parent = console.superview, console.hitTest(parent.convert(location, from: nil)) === stage else {
        throw Failure("Pointer missed the canvas.")
    }
    for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
        guard let event = NSEvent.mouseEvent(with: type, location: location, modifierFlags: [], timestamp: 1,
            windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1)
            else { throw Failure("Missing pen event.") }
        if type == .leftMouseDown { stage.mouseDown(with: event) } else { stage.mouseUp(with: event) }
    }
    try window.press(".")
    let ink = try await capture("ink")
    try require(try color(ink, 0.30, 0.20).redComponent > 0.7 && color(ink, 0.30, 0.80).redComponent < 0.1, "Pen missed pointer")
    try window.press("\u{1b}")
    try require(!console.rack.isHidden && window.firstResponder === stage, "Escape lost stage focus")
    try console.load(patch)
    try require(console.engine.save() == patch && feed.integerValue == 680, "Patch recall failed")
    console.sources.selectItem(at: 0)
    console.sourceChanged()
    try window.press("d")
    try window.press("r")
    let seed = try await capture("seed")
    try window.press(" ")
    let live = try await capture("live")
    let region = stage.convert(stage.bounds, to: nil)
    let crop = CGRect(x: region.minX, y: CGFloat(live.pixelsHigh)-region.maxY, width: region.width, height: region.height).insetBy(dx: 4, dy: 4)
    guard let before = seed.cgImage?.cropping(to: crop)?.dataProvider?.data,
          let after = live.cgImage?.cropping(to: crop)?.dataProvider?.data else { throw Failure("Missing stage pixels") }
    try require(console.renderer.words[10] > 0 && !CFEqual(before, after), "Display link did not resume")
    print("Background window passed orientation, resize, hide/show, pen, focus and resume")
}
