import AppKit

private struct Experiment: Decodable {
    struct Plate: Decodable { let hz, ax, ay: Double }
    let plate: Plate
    let ticks: UInt64
    let spatial, grains: Bool
}

@MainActor
private func checkDriver(_ view: Instrument, at point: CGPoint) throws {
    try view.redraw()
    let side = 24
    let center = CGFloat(side) / 2
    var pixels = [SIMD4<UInt8>](repeating: .zero, count: side * side)
    try pixels.withUnsafeMutableBytes { bytes in
        guard let layer = view.layer,
              let probe = CGContext(data: bytes.baseAddress, width: side, height: side, bitsPerComponent: 8,
                                    bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { throw Failure("Cannot inspect the driver overlay.") }
        probe.translateBy(x: center - point.x, y: center + point.y)
        probe.scaleBy(x: 1, y: -1)
        layer.render(in: probe)
    }
    guard pixels.contains(where: { $0.x > 200 && $0.z < 150 })
    else { throw Failure("Driver A was not drawn at the mouse release position.") }
}

@MainActor
func drag(_ window: NSWindow, _ start: CGPoint, _ end: CGPoint) throws {
    guard let view = window.contentView,
          let target = view.hitTest(view.convert(start, to: nil))
    else { throw Failure("Cannot locate the drag target.") }
    for kind in [NSEvent.EventType.leftMouseDown, .leftMouseDragged, .leftMouseUp] {
        let input = kind == .leftMouseDown ? start : end
        let point = view.convert(input, to: nil)
        guard let event = NSEvent.mouseEvent(with: kind, location: point, modifierFlags: [],
            timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1)
        else { throw Failure("Cannot create a pointer event.") }
        switch kind {
        case .leftMouseDown: target.mouseDown(with: event)
        case .leftMouseDragged: target.mouseDragged(with: event)
        default: target.mouseUp(with: event)
        }
    }
}

@MainActor
func proof(_ folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let size = CGSize(width: 1300, height: 860)
    let view = try Instrument(size: size, reduced: true)
    let lab = view.renderer
    let window = NSWindow(contentRect: view.bounds, styleMask: [.titled, .resizable], backing: .buffered, defer: false)
    window.isRestorable = false
    window.isReleasedWhenClosed = false
    window.contentView = view
    window.layoutIfNeeded()
    defer { window.close() }
    try view.redraw()
    guard !window.isVisible, window.makeFirstResponder(view), view.accessibilityValue() != nil
    else { throw Failure("Could not draw and focus the offscreen window.") }
    func state() throws -> Experiment { try JSONDecoder().decode(Experiment.self, from: lab.save()) }
    func key(_ value: String, code: UInt16 = 0, mods: NSEvent.ModifierFlags = [], repeating: Bool = false) throws {
        guard let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods,
            timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: value, charactersIgnoringModifiers: value,
            isARepeat: repeating, keyCode: code) else { throw Failure("Cannot create a key event.") }
        view.keyDown(with: event)
    }
    @discardableResult
    func capture(_ name: String, viewport: CGSize = size) throws -> Frame {
        let (frame, image) = try lab.image(viewport: viewport)
        try image.writePNG(to: folder.appendingPathComponent(name + ".png"))
        print(name, frame.status)
        return frame
    }
    func export(_ name: String) throws -> Data {
        let url = folder.appendingPathComponent(name + ".png")
        try lab.image().1.writePNG(to: url)
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
              image.width == 3200, image.height == 3200, let pixels = image.dataProvider?.data
        else { throw Failure("Invalid PNG export.") }
        return pixels as Data
    }

    guard try !capture("before").moving else { throw Failure("Reduced motion started running.") }
    let before = try export("before-export")
    let original = try state()
    for _ in 0..<40 { try key("\u{F703}", code: 124) }
    try capture("after")
    let after = try export("after-export")
    let saved = try lab.save()
    let swept = try state()
    guard abs(swept.plate.hz - original.plate.hz - 40) < 0.001, before != after
    else { throw Failure("Frequency sweep did not change the image.") }
    let file = folder.appendingPathComponent("after.resonance.json")
    try saved.write(to: file, options: .atomic)
    try key("v")
    try key(" ")
    try key(" ", repeating: true)
    for _ in 0..<50 { view.send(6, 0.02) }
    try key(" ")
    let tilted = try state()
    guard tilted.ticks == swept.ticks + 60 else { throw Failure("One second did not advance exactly 60 ticks.") }
    try capture("spatial")
    try key("g")
    try key(".")
    try capture("field")
    let step = try state()
    guard step.spatial, !step.grains, step.ticks == tilted.ticks + 1
    else { throw Failure("Spatial field or step key failed.") }
    guard try lab.open(file), try lab.save() == saved, try export("reopened-export") == after
    else { throw Failure("Reopened experiment differs from its saved frame.") }
    let bad = folder.appendingPathComponent("bad.json")
    try Data("{".utf8).write(to: bad, options: .atomic)
    guard try !lab.open(bad), try lab.save() == saved else { throw Failure("Invalid file changed the experiment.") }
    try capture("error")
    try drag(window, CGPoint(x: 96, y: 745), CGPoint(x: 196, y: 745))
    let destination = CGPoint(x: 549, y: 503)
    try drag(window, CGPoint(x: 489, y: 393), destination)
    let moved = try state().plate
    guard abs(moved.hz - swept.plate.hz - 10) < 0.001, moved.ax > 0.55, moved.ay > 0.55
    else { throw Failure("Dial or plate drag failed.") }
    try checkDriver(view, at: destination)
    try capture("drag")
    try key("\t", code: 48)
    try key("\u{F703}", code: 124, mods: .option)
    guard abs(try state().plate.hz - moved.hz - 0.1) < 0.001 else { throw Failure("Fine tuning failed.") }
    try capture("focus")
    try key("?", mods: .shift)
    try capture("help")
    try key("\u{1B}", code: 53)
    try key("r")
    guard try state().ticks == 0, !window.isVisible else { throw Failure("Scatter failed.") }
    try capture("reset")
    window.setContentSize(CGSize(width: 960, height: 680))
    window.layoutIfNeeded()
    try capture("compact", viewport: view.bounds.size)
    print("Reopened PNG matches decoded pixels. Malformed input left the experiment unchanged.")
}

@MainActor
func render(_ experiment: URL, to file: URL) throws {
    guard file.pathExtension.lowercased() == "png", experiment.standardizedFileURL != file.standardizedFileURL
    else { throw Failure("Choose a separate PNG output file.") }
    let lab = try Renderer(reduced: true)
    guard try lab.open(experiment) else { throw Failure("Invalid experiment.") }
    try lab.image().1.writePNG(to: file)
}
