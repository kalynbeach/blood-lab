import AppKit
import ScreenCaptureKit

private struct Failed: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

@MainActor private func until(_ studio: Studio, _ check: () -> Bool) async throws {
    let limit = ContinuousClock.now + .seconds(45)
    while !check() {
        if let problem = studio.problem { throw Failed(message: problem) }
        guard ContinuousClock.now < limit else { throw Failed(message: "Timed out awaiting the native renderer.") }
        try await Task.sleep(for: .milliseconds(8))
    }
}

@MainActor private func findPlate(_ view: NSView) -> PlateView? {
    if let plate = view as? PlateView { return plate }
    for child in view.subviews {
        if let plate = findPlate(child) { return plate }
    }
    return nil
}

@MainActor func exercise(_ studio: Studio, _ desk: NSView, _ out: URL) async throws {
    try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    func capture(_ name: String) async throws {
        try await Task.sleep(for: .milliseconds(80))
        desk.layoutSubtreeIfNeeded()
        guard let bitmap = desk.bitmapImageRepForCachingDisplay(in: desk.bounds) else { throw StudioError.image }
        desk.cacheDisplay(in: desk.bounds, to: bitmap)
        guard let data = bitmap.representation(using: .png, properties: [:]) else { throw StudioError.image }
        try data.write(to: out.appendingPathComponent(name + ".png"))
    }

    try await until(studio) { studio.frame != nil }
    guard let first = studio.frame, !first.complete, !first.exact else { throw Failed(message: "No intermediate sample") }
    studio.togglePause()
    try await until(studio) { studio.paused && studio.current }
    try await capture("progress")
    let partial = studio.frame!.attempted
    try await Task.sleep(for: .milliseconds(80))
    guard studio.frame?.attempted == partial, partial < first.total else { throw Failed(message: "Pause failed") }
    print("Paused after \(partial) of \(first.total)")
    studio.restore(first.recipe)
    guard !studio.paused else { throw Failed(message: "Reopening the study left sampling paused") }
    try await until(studio) { studio.canExport }
    try await capture("studio")
    let original = studio.frame!
    let reference = try png(original.image)
    studio.library = true
    try await capture("empty")
    studio.library = false
    try studio.save("First light")
    let saved = try Study.load(studio.directory).studies
    guard saved.count == 1, saved[0].recipe == studio.recipe else { throw StudioError.library }
    guard let plate = findPlate(desk) else { throw Failed(message: "No native canvas") }
    func mouse(_ type: NSEvent.EventType, _ x: Double, _ y: Double, _ clicks: Int) -> NSEvent {
        let p = plate.convert(CGPoint(x: plate.bounds.width * x, y: plate.bounds.height * y), to: nil)
        return NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: 0,
            windowNumber: desk.window!.windowNumber, context: nil, eventNumber: 0, clickCount: clicks, pressure: 1)!
    }
    plate.mouseDown(with: mouse(.leftMouseDown, 0.75, 0.5, 2))
    func viewport() throws -> Data {
        guard let bitmap = plate.bitmapImageRepForCachingDisplay(in: plate.bounds) else { throw StudioError.image }
        plate.cacheDisplay(in: plate.bounds, to: bitmap)
        guard let pixels = bitmap.bitmapData else { throw StudioError.image }
        return Data(bytes: pixels, count: bitmap.bytesPerRow * bitmap.pixelsHigh)
    }
    var views = Set<Data>()
    for step in 1...18 {
        let t = Double(step) / 18
        plate.mouseDragged(with: mouse(.leftMouseDragged, 0.75 - t * 0.125, 0.5 + t * 0.1, 1))
        try await Task.sleep(for: .milliseconds(8))
        if step % 6 == 0 { views.insert(try viewport()) }
    }
    guard views.count == 3 else { throw Failed(message: "The view stopped moving during a drag") }
    print("Three distinct views while dragging")
    plate.mouseUp(with: mouse(.leftMouseUp, 0.625, 0.6, 1))
    try await until(studio) { studio.canExport }
    guard studio.recipe.span == original.recipe.span / 2,
          abs(studio.recipe.x - original.recipe.span * 0.1875) < 0.001, studio.recipe.y < 0
    else { throw Failed(message: "Cursor zoom or drag failed") }
    let zoom = try png(studio.frame!.image)
    studio.recipe.palette = 1
    studio.recipe.exposure = 0.6
    try await until(studio) { studio.canExport }
    guard try png(studio.frame!.image) != zoom, await studio.renderer.runs == 1
    else { throw Failed(message: "Unexpected resampling while recoloring") }
    try await capture("detail")
    studio.focus = true
    try await capture("focus")
    studio.focus = false
    try studio.save("Glacier detail")
    studio.library = true
    try await capture("library")
    studio.library = false
    plate.keyDown(with: NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
        windowNumber: desk.window!.windowNumber, context: nil, characters: "0", charactersIgnoringModifiers: "0",
        isARepeat: false, keyCode: 29)!)
    guard studio.recipe.x == 0, studio.recipe.y == 0, studio.recipe.span == studio.recipe.home
    else { throw Failed(message: "Keyboard fit failed") }
    studio.recipe.order = 19
    try await until(studio) { studio.frame != nil }
    studio.recipe = Recipe(family: 3, order: 5, diagonal: 0, span: 4)
    try await until(studio) { studio.canExport }
    guard let exact = studio.frame, exact.exact, exact.attempted == 32, exact.failures == 0
    else { throw Failed(message: "Stale frame or incorrect enumeration") }
    try await capture("enumeration")
    let exactRuns = await studio.renderer.runs
    studio.recipe.pan(4, 4)
    try await until(studio) { studio.current }
    guard !studio.canExport, studio.frame?.hasDetail == false else { throw Failed(message: "Empty preview") }
    try await capture("out-of-view")
    let empty = out.appendingPathComponent("empty-print.png")
    do {
        try await studio.export(to: empty)
        throw Failed(message: "Single-color PNG was written")
    } catch StudioError.empty {}
    studio.recipe.reset()
    try await until(studio) { studio.canExport }
    guard await studio.renderer.runs == exactRuns, studio.frame?.attempted == 32 else { throw StudioError.engine }
    let file = out.appendingPathComponent("recipe.json")
    try JSONEncoder().encode(Recipe(order: 99)).write(to: file)
    do {
        try studio.openRecipe(file)
        throw Failed(message: "Invalid recipe accepted")
    } catch StudioError.library {}
    let preset = Recipe.presets[1].1
    try JSONEncoder().encode(preset).write(to: file)
    try studio.openRecipe(file)
    try await until(studio) { studio.canExport }
    guard studio.recipe == preset else { throw Failed(message: "Recipe JSON changed") }
    try await capture("blue-hour")
    studio.restore(saved[0].recipe)
    try await until(studio) { studio.canExport }
    guard try png(studio.frame!.image) == reference else { throw Failed(message: "Recipe changed on replay") }
    let url = out.appendingPathComponent("print.png")
    try await studio.export(to: url)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
          image.width == studio.pixels, image.height == studio.pixels,
          let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data)
    else { throw StudioError.image }
    let colors = Set(stride(from: 0, to: CFDataGetLength(data), by: image.bitsPerPixel / 8).map { bytes[$0] })
    guard colors.count > 10 else { throw Failed(message: "Empty export") }
    print("Sampled \(original.attempted), \(original.failures) failed. Camera, color, library replay and 32-matrix enumeration passed.")
    print("PNG \(image.width) × \(image.height) decoded with \(colors.count) channel values.")
}

@MainActor func exerciseWindow(_ studio: Studio, _ window: NSWindow, _ out: URL) async throws {
    guard CGPreflightScreenCaptureAccess(), let desk = window.contentView else {
        throw Failed(message: "Window proof requires existing screen capture permission.")
    }
    try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    window.collectionBehavior = [.transient, .ignoresCycle]
    window.level = .init(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
    window.ignoresMouseEvents = true
    window.animationBehavior = .none
    window.orderBack(nil)
    defer { window.orderOut(nil) }
    studio.recipe = Recipe(family: 3, order: 2, x: 0.2, y: 0.3, span: 4, palette: 3, exposure: 3)
    try await until(studio) { studio.canExport }
    guard let plate = findPlate(desk) else { throw Failed(message: "No native canvas") }
    func checkRoot(_ bitmap: NSBitmapImageRep, _ rect: CGRect, _ x: Double, _ y: Double, _ name: String) throws {
        let column = Int(rect.minX + x * rect.width)
        let row = Int(Double(bitmap.pixelsHigh) - rect.minY - y * rect.height)
        for i in (column - 2)...(column + 2) {
            for j in (row - 2)...(row + 2) {
                if let color = bitmap.colorAt(x: i, y: j)?.usingColorSpace(.sRGB), color.redComponent > 0.4 { return }
            }
        }
        throw Failed(message: "\(name) missing +i at (\(column), \(row))")
    }
    func capture(_ name: String, _ x: Double, _ y: Double) async throws {
        try await until(studio) { studio.canExport }
        try await Task.sleep(for: .milliseconds(180))
        guard !NSApp.isActive, !window.isKeyWindow,
              let target = try await SCShareableContent.currentProcess.windows.first(where: { $0.windowID == window.windowNumber })
        else { throw Failed(message: "No background test window") }
        let config = SCStreamConfiguration()
        config.width = Int(window.frame.width)
        config.height = Int(window.frame.height)
        config.showsCursor = false
        config.ignoreShadowsSingleWindow = true
        config.ignoreGlobalClipSingleWindow = true
        let image = try await SCScreenshotManager.captureImage(
            contentFilter: SCContentFilter(desktopIndependentWindow: target), configuration: config)
        try png(image).write(to: out.appendingPathComponent(name + ".png"))
        try checkRoot(NSBitmapImageRep(cgImage: image), plate.convert(plate.bounds, to: nil), x, y, name)
    }
    func mouse(_ type: NSEvent.EventType, _ x: Double, _ y: Double, _ clicks: Int = 1) {
        let p = plate.convert(CGPoint(x: plate.bounds.width * x, y: plate.bounds.height * y), to: nil)
        let event = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
            windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: clicks, pressure: 1)!
        window.sendEvent(event)
    }
    try await capture("roots", 0.45, 0.675)
    mouse(.leftMouseDown, 0.45, 0.675, 2)
    try await capture("zoom", 0.45, 0.675)
    guard studio.recipe.span == 2, let cursor = studio.cursor, abs(cursor.x + 0.05) < 0.001, abs(cursor.y - 0.175) < 0.001
    else { throw Failed(message: "Wrong pointer coordinates after zoom") }
    mouse(.leftMouseDragged, 0.58, 0.55)
    mouse(.leftMouseUp, 0.58, 0.55)
    try await capture("drag", 0.58, 0.55)
    window.sendEvent(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
        windowNumber: window.windowNumber, context: nil, characters: "\u{f703}", charactersIgnoringModifiers: "\u{f703}",
        isARepeat: false, keyCode: 124)!)
    try await capture("right", 0.53, 0.55)
    try studio.save("Upper half")
    studio.recipe.reset()
    window.setContentSize(NSSize(width: 845, height: 610))
    try await capture("small", 0.5, 0.75)
    guard let saved = try Study.load(studio.directory).studies.first else { throw StudioError.library }
    studio.restore(saved.recipe)
    try await capture("restored", 0.53, 0.55)
    let url = out.appendingPathComponent("print.png")
    try await studio.export(to: url)
    guard let bitmap = NSBitmapImageRep(data: try Data(contentsOf: url)), bitmap.pixelsWide == 3000, bitmap.pixelsHigh == 3000
    else { throw StudioError.image }
    try checkRoot(bitmap, CGRect(x: 0, y: 0, width: 3000, height: 3000), 0.53, 0.55, "print")
    print("Tracked +i through window zoom, drag, right arrow, resize, replay and export.")
}
