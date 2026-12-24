import AppKit

func require(_ condition: Bool, _ message: String) throws {
    if !condition { throw Failure(message) }
}

@MainActor
func capture(_ console: Console, _ url: URL) throws {
    console.layoutSubtreeIfNeeded()
    let size = console.bounds.size
    let image = NSImage(size: size)
    image.lockFocus()
    guard let context = NSGraphicsContext.current else { throw Failure("Missing snapshot context") }
    console.displayIgnoringOpacity(console.bounds, in: context)
    let frame = console.stage.frame
    let stage = NSRect(x: frame.minX, y: size.height-frame.maxY, width: frame.width, height: frame.height)
    context.cgContext.draw(try console.renderer.image(), in: stage)
    image.unlockFocus()
    guard let bytes = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: bytes),
          let png = bitmap.representation(using: .png, properties: [:]) else { throw Failure("No panel snapshot") }
    try png.write(to: url)
}

@MainActor
func proof() async throws {
    let dir = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent(".evidence/mac")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let console = try Console(offscreen: true, reduceMotion: false)
    let window = makeWindow(console)
    defer { window.close() }
    console.layoutSubtreeIfNeeded()
    var now = 0.0
    func tick() throws {
        now += 1.0 / 60
        try autoreleasepool { try console.advance(now) }
    }
    func click(_ control: NSControl) throws {
        try require(control.sendAction(control.action, to: control.target), "Could not dispatch control")
    }
    func key(_ text: String) throws {
        guard let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: now,
                windowNumber: window.windowNumber, context: nil, characters: text, charactersIgnoringModifiers: text,
                isARepeat: false, keyCode: text == " " ? 49 : 15) else { throw Failure("Missing key event") }
        window.sendEvent(event)
    }
    let renderer = console.renderer
    let engine = console.engine
    let fixture = dir.deletingLastPathComponent().appendingPathComponent("fixtures")
    for i in 1...150 {
        try tick()
        if [1,30,120].contains(i) { try renderer.png().write(to: dir.appendingPathComponent("tide-\(i).png")) }
    }
    try renderer.png().write(to: dir.appendingPathComponent("frame.png"))
    try capture(console, dir.appendingPathComponent("console.png"))
    try require(!window.isVisible, "Proof must stay offscreen")
    try key(" ")
    try require(console.paused, "Space did not pause")
    let frozen = try renderer.pixels()
    for _ in 0..<20 { try tick() }
    try require(try renderer.pixels() == frozen, "Pause changed pixels")
    try click(console.step)
    try tick()
    try require(try renderer.pixels() != frozen, "Step did not advance")
    try click(console.clear)
    try tick()
    let black = try renderer.pixels()
    try require(black.withUnsafeBytes { $0.bindMemory(to: UInt32.self).allSatisfy { $0 == 0xff000000 } }, "Clear leaked color")
    try click(console.reseed)
    try tick()
    try require(try renderer.pixels() != black, "Reseed stayed black")
    let saved = engine.save()
    try saved.write(to: dir.appendingPathComponent("native.json"))
    let fader = console.rack.channels[4].fader
    for i in 0...1000 {
        fader.integerValue = i
        try click(fader)
        if i % 50 == 0 { try require(try engine.patch().values[4] == Int32(i), "Fader edit dropped") }
    }
    let mod = console.rack.mods[1]
    mod.target.selectItem(at: 6)
    mod.depth.intValue = -745
    mod.rate.intValue = 130
    try click(mod.depth)
    let route = try engine.patch().routes[1]
    try require(route.target == 6 && route.depth == -745 && route.rate == 130, "Patch cable mismatch")
    let before = engine.save()
    try require(!engine.load(Data("{}".utf8)) && engine.save() == before, "Bad patch replaced live edits")
    try console.load(saved)
    try require(engine.save() == saved && fader.integerValue == 145, "Recall missed an edit")
    try key("f")
    console.layoutSubtreeIfNeeded()
    try require(console.rack.isHidden, "Focus did not hide controls")
    try click(console.focus)
    console.layoutSubtreeIfNeeded()
    let point = console.stage.convert(NSPoint(x: console.stage.bounds.width*0.75, y: console.stage.bounds.height*0.25), to: nil)
    guard let drag = NSEvent.mouseEvent(with: .leftMouseDown, location: point, modifierFlags: [], timestamp: now,
              windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1) else { throw Failure("Missing pointer event") }
    console.stage.mouseDown(with: drag)
    let drift = try engine.patch().values
    try require(drift[5] == 500 && drift[6] == -500, "Steering axes \(drift)")
    try key("r")
    try require(engine.save() == saved, "Reset did not restore recalled patch")
    print("AppKit controls, drag, shortcuts, 1001 edits, patch, pause, step, clear and reseed passed")

    console.blend.selectItem(at: 2)
    try click(console.blend)
    try require(try engine.patch().blend == 2, "Blend control did not update the patch")
    console.set(0, 0)
    try click(console.clear)
    try tick()
    let silent = engine.save()
    try click(console.pen)
    console.stage.mouseDown(with: drag)
    let end = console.stage.convert(NSPoint(x: console.stage.bounds.width*0.25, y: console.stage.bounds.height*0.75), to: nil)
    guard let stroke = NSEvent.mouseEvent(with: .leftMouseDragged, location: end, modifierFlags: [], timestamp: now,
              windowNumber: window.windowNumber, context: nil, eventNumber: 2, clickCount: 1, pressure: 1) else { throw Failure("Missing pen event") }
    console.stage.mouseDragged(with: stroke)
    console.stage.mouseUp(with: stroke)
    try click(console.pen)
    try click(console.step)
    try tick()
    let line = try renderer.pixels()
    let center = 4*(540*1920+960)
    try require(line[center] > 200 && line[center+1] > 200 && line[center+2] > 200, "Stroke failed to connect")
    for _ in 0..<12 { try click(console.step); try tick() }
    let afterglow = try renderer.pixels()
    try require(afterglow != black && afterglow != line, "Stroke did not feed back")
    try renderer.png().write(to: dir.appendingPathComponent("trail.png"))
    try click(console.clear)
    try tick()
    try click(console.step)
    try tick()
    try require(try renderer.pixels() == black, "Pen kept drawing after release")
    try click(console.pulse)
    for _ in 0..<15 { try click(console.step); try tick() }
    try require(try renderer.pixels() != black && engine.save() == silent, "Pulse failed or changed the saved patch")
    try key("r")
    print("Blend, Draw, Pulse controls and ink history passed")
    try await console.attach(fixture.appendingPathComponent("card.png"), video: false)
    try tick()
    let card = try renderer.pixels()
    func rgb(_ x: Int, _ y: Int) -> [UInt8] {
        let at = 4*(y*1920 + x)
        return [card[at+2],card[at+1],card[at]]
    }
    let quadrants = [rgb(480,270),rgb(1440,270),rgb(480,810),rgb(1440,810)]
    print("Card RGB", quadrants)
    try require(quadrants[0][0] > 240 && quadrants[1][1] > 110 && quadrants[2][2] > 240 && quadrants[3].min()! > 240, "Input orientation")
    try renderer.png().write(to: dir.appendingPathComponent("card.png"))
    console.patches.selectItem(at: 1)
    try click(console.patches)
    try tick()
    try require(renderer.input != nil, "Patch change disconnected media")
    try await console.attach(fixture.appendingPathComponent("motion.mp4"), video: true)
    try tick()
    var samples = Set<Data>()
    for i in 0..<135 {
        try click(console.step)
        try tick()
        if i % 10 == 0 {
            let pixels = try renderer.pixels()
            samples.insert(pixels.prefix(1920*40*4))
        }
    }
    try require(samples.count > 5, "Video frames did not move")
    try renderer.png().write(to: dir.appendingPathComponent("movie.png"))
    console.sources.selectItem(at: 2)
    try click(console.sources)
    try tick()
    try require(renderer.input == nil, "Generator kept the clip")
    print("PNG and movie passed, \(samples.count) unique samples")
    try history()
    let drawableLayer = console.stage.surface
    drawableLayer.drawableSize = CGSize(width: 1920, height: 1080)
    guard let drawable = drawableLayer.nextDrawable() else { throw Failure("No offscreen drawable available") }
    try renderer.frame(drawable: drawable)
    _ = try renderer.pixels()
    print("Offscreen CAMetalLayer presentation command completed")
    let testMovie = try await Movie(fixture.appendingPathComponent("motion.mp4"), renderer.device)
    var reference: Data?
    for tick in 0...60 {
        try autoreleasepool {
            let texture = try testMovie.frame()
            var bytes = Data(count: texture.width * texture.height * 4)
            bytes.withUnsafeMutableBytes {
                texture.getBytes($0.baseAddress!, bytesPerRow: texture.width*4, from: MTLRegionMake2D(0,0,texture.width,texture.height), mipmapLevel: 0)
            }
            if tick == 0 { reference = bytes }
            if tick == 59 { try require(bytes != reference, "Loop ended early") }
            if tick == 60 { try require(bytes == reference, "One-second clip failed to loop at tick 60") }
        }
    }
    let web = dir.deletingLastPathComponent().appendingPathComponent("web/web.json")
    if FileManager.default.fileExists(atPath: web.path) {
        let bytes = try Data(contentsOf: web)
        try console.load(bytes)
        try require(engine.save() == bytes, "Web patch changed in native host")
        print("Browser patch round-tripped through AppKit")
    }
    console.patches.selectItem(at: 0)
    try click(console.patches)
    for (index, width) in [(0,1280), (2,3840), (1,1920)] {
        console.dimensions.selectItem(at: index)
        try click(console.dimensions)
        try tick()
        let image = try renderer.image()
        try require(image.width == width && image.height == width*9/16 && renderer.words[10] == 0, "Incorrect resize")
        if index == 2 {
            for _ in 0..<90 {
                try click(console.step)
                try tick()
            }
            try renderer.png().write(to: dir.appendingPathComponent("tidal-4k.png"))
        }
    }
    print("720p, 4K and 1080p resize and PNG export passed")
    let reduced = try Console(offscreen: true, reduceMotion: true)
    try reduced.advance(1)
    let still = try reduced.renderer.pixels()
    try reduced.advance(2)
    try require(reduced.paused && (try reduced.renderer.pixels()) == still, "Reduce motion did not hold first frame")
    if CommandLine.arguments.contains("--pace") {
        console.patches.selectItem(at: 0)
        try click(console.patches)
        if console.paused { console.command(1) }
        print("1080p")
        try await Pacing(console).measure()
        console.dimensions.selectItem(at: 2)
        try click(console.dimensions)
        print("4K")
        try await Pacing(console).measure()
        try durability(engine)
    }
}

@MainActor
func history() throws {
    let engine = try Engine()
    let renderer = try Renderer(engine, width: 160, height: 90)
    let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false)
    guard let input = renderer.device.makeTexture(descriptor: desc) else { throw Failure("No pulse texture") }
    var pixel: [UInt8] = [32,64,128,255]
    input.replace(region: MTLRegionMake2D(0,0,1,1), mipmapLevel: 0, withBytes: &pixel, bytesPerRow: 4)
    renderer.input = input
    for i in 0..<10 { feedback_set(engine.id, UInt32(i), i == 7 ? 250 : 0) }
    for i in 0..<2 { feedback_route(engine.id, UInt32(i), 0, 0, 1) }
    func sample() throws -> [UInt8] {
        try renderer.frame()
        let bytes = try renderer.pixels()
        let offset = bytes.count/2 + 80*4
        return Array(bytes[offset..<(offset+4)])
    }
    feedback_set(engine.id, 0, 1000)
    feedback_set(engine.id, 1, 250)
    let mixed: [[UInt8]] = [[26,52,103,255], [23,47,95,255], [20,41,82,255]]
    for mode in 0..<3 {
        feedback_blend(engine.id, UInt32(mode))
        feedback_transport(engine.id, 5)
        _ = try sample()
        try require(try sample() == mixed[mode], "Blend arithmetic failed")
    }
    feedback_set(engine.id, 0, 0)
    feedback_blend(engine.id, 0)
    feedback_transport(engine.id, 5)
    for _ in 0..<9 {
        let got = try sample()
        try require(got == pixel, "Decay expected \(pixel), got \(got)")
        for i in 0..<3 { pixel[i] = UInt8(max(0, (Double(pixel[i])*0.995*0.75-0.51).rounded())) }
    }
    feedback_transport(engine.id, 2)
    for _ in 0..<3 { try require(try sample() == [0,0,0,255], "Stale history after clear") }
    feedback_transport(engine.id, 3)
    try require(try sample() == [32,64,128,255], "Reseed did not inject the pulse")
    pixel = [0,0,0,255]
    input.replace(region: MTLRegionMake2D(0,0,1,1), mipmapLevel: 0, withBytes: &pixel, bytesPerRow: 4)
    try renderer.resize(320, 180)
    for _ in 0..<3 { try require(try sample() == pixel, "Stale history after resize") }
    print("Nine known frames, clear, reseed and resize passed")
}

@MainActor
private final class Pacing {
    let console: Console
    private var completion: CheckedContinuation<Void, Error>?
    private var intervals = [Double]()
    private var previous: Double = 0
    private var firstTime: Float = 0
    private var samples = Set<Data>()
    private var links: CADisplayLink?
    private var blocks = 0

    init(_ console: Console) { self.console = console }

    func measure() async throws {
        guard let screen = NSScreen.main else { throw Failure("No display for pacing.") }
        let display = screen.displayLink(target: self, selector: #selector(tick))
        links = display
        defer { display.invalidate(); links = nil }
        try await withCheckedThrowingContinuation { continuation in
            completion = continuation
            display.add(to: .main, forMode: .common)
            DispatchQueue.main.asyncAfter(deadline: .now()+30) { [weak self] in
                self?.finish(.failure(Failure("Display link did not finish.")))
            }
        }
    }

    private func finish(_ result: Result<Void, Error>) {
        links?.invalidate()
        completion?.resume(with: result)
        completion = nil
    }

    @objc private func tick(_ link: CADisplayLink) {
        do {
            try console.advance(link.timestamp)
            defer { previous = link.timestamp }
            if previous == 0 { return }
            intervals.append((link.timestamp-previous)*1000)
            if intervals.count < 120 { return }
            let time = console.renderer.words[10]
            let elapsed = intervals.reduce(0,+)/1000
            let frames = Int(((time-firstTime)*60).rounded())
            let ordered = intervals.sorted()
            let pixels = try console.renderer.pixels()
            samples.insert(pixels[4_000_000..<4_000_256])
            print("120 callbacks, \(frames) ticks, \(elapsed) s, median \(ordered[59]) ms, p95 \(ordered[113]) ms, Metal \(console.renderer.device.currentAllocatedSize) bytes")
            try require(frames > 0, "Clock stopped")
            intervals.removeAll(keepingCapacity: true)
            firstTime = time
            blocks += 1
            if blocks == 5 {
                try require(samples.count > 1, "Paced renders did not change")
                finish(.success(()))
            }
        } catch { finish(.failure(error)) }
    }
}

@MainActor
private func durability(_ engine: Engine) throws {
    let display = try Renderer(engine, width: 320, height: 180)
    var samples = [Int]()
    for batch in 0..<100 {
        try autoreleasepool {
            feedback_preset(engine.id, UInt32(batch%4))
            try display.resize(320+16*(batch%2), 180+9*(batch%2))
            for i in 0..<100 {
                feedback_set(engine.id, 4, Int32((i*23+batch*97)%1001))
                if i == 20 { feedback_transport(engine.id, 2) }
                if i == 52 { feedback_transport(engine.id, 3) }
                if i == 70 { feedback_transport(engine.id, 6) }
                try display.frame()
            }
            let bytes = try display.pixels()
            try require(bytes.withUnsafeBytes { $0.bindMemory(to: UInt32.self).contains { $0 != 0xff000000 } }, "Empty batch \(batch)")
        }
        if batch % 10 == 9 { samples.append(display.device.currentAllocatedSize) }
    }
    print("10,000 Metal frames across 100 resizes. Device allocations after each thousand: \(samples)")
}
