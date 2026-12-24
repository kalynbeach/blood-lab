import AppKit
import UniformTypeIdentifiers

final class Console: Panel {
    let engine: Engine
    let renderer: Renderer
    let stage = Stage()
    let rack = Rack()
    let header = Panel()
    lazy var pause = header.button("Pause", self, #selector(transport))
    lazy var step = header.button("Step", self, #selector(transport))
    lazy var clear = header.button("Clear", self, #selector(transport))
    lazy var reseed = header.button("Reseed", self, #selector(transport))
    lazy var reset = header.button("Reset", self, #selector(restore))
    lazy var save = header.button("Save", self, #selector(savePatch))
    lazy var recall = header.button("Recall", self, #selector(openPatch))
    lazy var file = header.button("File…", self, #selector(openMedia))
    lazy var export = header.button("PNG ↓", self, #selector(saveFrame))
    lazy var patches = header.menu("Patch", engine.layout.presets, self, #selector(restore))
    lazy var sources = header.menu("Source", engine.layout.sources, self, #selector(sourceChanged))
    lazy var blend = menu("Blend mode", engine.layout.blends, self, #selector(blendChanged))
    lazy var pen = button("Draw", self, #selector(togglePen))
    lazy var pulse = button("Pulse", self, #selector(burst))
    private let emblem = Emblem()
    private lazy var brand = header.label("Feedback", 20, .white, mono: false)
    lazy var focus = button("Focus", self, #selector(toggleFocus))
    private lazy var live = label("LIVE", 11, .signal)
    private lazy var notice = label("")
    lazy var dimensions = menu("Resolution. Changing size restarts the loop.",
        engine.layout.formats.map { "\($0.width) × \($0.height)" }, self, #selector(resizeOutput))
    private var recalled: Data?
    private var movie: Movie?
    private var generation = 0
    private var link: CADisplayLink?
    private var last: Double = 0
    private(set) var paused = false
    private var hint: String { stage.drawLight ? "Draw on the image · D to steer" : "Drag to steer · Shift-drag to draw" }
    private let offscreen: Bool

    init(offscreen: Bool, reduceMotion: Bool) throws {
        self.offscreen = offscreen
        engine = try Engine()
        let format = engine.layout.formats[1]
        renderer = try Renderer(engine, width: format.width, height: format.height)
        super.init(frame: NSRect(x: 0, y: 0, width: 1320, height: 860))
        appearance = NSAppearance(named: .darkAqua)
        background(NSColor(white: 0.016, alpha: 1))
        header.background(.panel)
        addSubview(header)
        header.addSubview(emblem)
        addSubview(stage)
        addSubview(rack)
        stage.prepare(renderer)
        stage.steer = { [weak self] x, y in self?.steer(x, y) }
        stage.pen = { [weak self] x, y, down in
            guard let self else { return }
            feedback_pen(engine.id, Float(x), Float(y), down)
            editHint()
        }
        stage.nudge = { [weak self] dx, dy in
            guard let self else { return }
            steer(rack.channels[5].fader.doubleValue/1000 + dx, rack.channels[6].fader.doubleValue/1000 + dy)
        }
        rack.prepare(engine.layout.dials)
        rack.edit = { [weak self] i, v in self?.set(i, v) }
        rack.route = { [weak self] i, r in
            guard let self else { return }
            feedback_route(engine.id, UInt32(i), r.target, r.depth, r.rate)
            editHint()
        }
        pause.contentTintColor = .signal
        pause.toolTip = "Pause or resume (Space)"
        for (i, key) in [pause, clear, reseed, step].enumerated() { key.tag = i+1 }
        for key in [save, recall, file, export, reset, focus] { key.setButtonType(.momentaryPushIn) }
        brand.font = .systemFont(ofSize: 20, weight: .semibold)
        pen.setButtonType(.toggle)
        pen.toolTip = "Draw light (D or Shift-drag)"
        pulse.toolTip = "Inject a half-second burst (B)"
        dimensions.selectItem(at: 1)
        dimensions.toolTip = "Changing resolution restarts the loop"
        _ = patches
        _ = sources
        try sync()
        command(reduceMotion ? 1 : 0)
    }

    required init?(coder: NSCoder) { nil }

    func start() {
        let display = displayLink(target: self, selector: #selector(update))
        display.add(to: .main, forMode: .common)
        link = display
    }

    func stop() { link?.invalidate(); link = nil }

    override func layout() {
        super.layout()
        let w = bounds.width, h = bounds.height
        header.frame = NSRect(x: 0, y: 0, width: w, height: 56)
        emblem.frame = NSRect(x: 14, y: 12, width: 32, height: 32)
        brand.frame = NSRect(x: 53, y: 13, width: 103, height: 30)
        var x: CGFloat = 160
        let start: [(NSControl, CGFloat)] = [(patches, 141), (save, 58), (recall, 62), (sources, 106), (file, 58)]
        for (control, width) in start {
            if control === sources { x += 10 }
            control.frame = NSRect(x: x, y: 14, width: width, height: 30)
            x += width + 3
        }
        x = w - 14
        let end: [(NSButton, CGFloat)] = [(export, 70), (reset, 62), (reseed, 71), (clear, 58), (step, 57), (pause, 85)]
        for (control, width) in end {
            x -= width
            control.frame = NSRect(x: x, y: 14, width: width, height: 30)
            x -= control === export ? 14 : 3
        }
        let deck = rack.isHidden ? 0 : min(282, max(218, floor(h*0.27)))
        rack.frame = NSRect(x: 0, y: h-deck, width: w, height: deck)
        let top: CGFloat = header.isHidden ? 0 : 72
        let area = h-deck-top-42
        let width = min(w-32, area*16/9)
        stage.frame = NSRect(x: (w-width)/2, y: top + (area-width*9/16)/2, width: width, height: width*9/16)
        let y = h-deck-29
        live.frame = NSRect(x: 20, y: y, width: 65, height: 18)
        notice.frame = NSRect(x: 90, y: y, width: w-628, height: 18)
        pen.frame = NSRect(x: w-530, y: y-6, width: 64, height: 28)
        blend.frame = NSRect(x: w-462, y: y-6, width: 115, height: 28)
        pulse.frame = NSRect(x: w-344, y: y-6, width: 66, height: 28)
        dimensions.frame = NSRect(x: w-267, y: y-6, width: 132, height: 28)
        focus.frame = NSRect(x: w-125, y: y-6, width: 110, height: 28)
    }

    private func message(_ text: String, error: Bool = false) {
        notice.stringValue = text
        notice.textColor = error ? .signal : .dim
        notice.toolTip = text
    }

    private func editHint() { if paused { message("Paused · Step or resume to see edits") } }

    func set(_ index: Int, _ value: Int32) {
        if feedback_set(engine.id, UInt32(index), value) {
            rack.channels[index].set(value)
            if index == 0 { message(value == 0 ? "Feed off · Draw, pulse or reseed for light" : hint) }
            editHint()
        }
    }

    func steer(_ x: Double, _ y: Double) {
        for (i, value) in [x,y].enumerated() { set(5+i, Int32((min(1,max(-1,value))*1000).rounded())) }
    }

    private func sync() throws {
        let patch = try engine.patch()
        rack.sync(patch)
        blend.selectItem(at: Int(patch.blend))
        if renderer.input == nil { sources.selectItem(at: Int(patch.source)) }
    }

    @objc func transport(_ sender: NSButton) { command(UInt32(sender.tag)) }

    func command(_ action: UInt32) {
        paused = feedback_transport(engine.id, action)
        pause.title = paused ? "Resume" : "Pause"
        live.stringValue = paused ? "PAUSED" : "LIVE"
        last = 0
        link?.isPaused = false
        switch action {
        case 2: message(paused ? "History cleared · Step or reseed to draw" : "History cleared · Pulse or reseed for light")
        case 3: message("Reseeded")
        default: message(hint)
        }
    }

    @objc func restore() {
        generation += 1
        if patches.indexOfSelectedItem == engine.layout.presets.count, let recalled { _ = engine.load(recalled) }
        else { feedback_preset(engine.id, UInt32(patches.indexOfSelectedItem)) }
        do { try sync(); command(0) } catch { message(error.localizedDescription, error: true) }
    }

    @objc func sourceChanged() {
        let index = sources.indexOfSelectedItem
        guard index >= 0, index < engine.layout.sources.count else { return }
        generation += 1
        movie = nil
        renderer.input = nil
        if sources.numberOfItems > engine.layout.sources.count { sources.removeItem(at: engine.layout.sources.count) }
        feedback_source(engine.id, UInt32(index))
        command(0)
    }

    @objc func resizeOutput() {
        let format = engine.layout.formats[dimensions.indexOfSelectedItem]
        do {
            try renderer.resize(format.width, format.height)
            command(0)
            message("Resolution changed · History restarted")
        } catch {
            if let old = engine.layout.formats.firstIndex(where: { Float($0.width) == renderer.words[28] }) {
                dimensions.selectItem(at: old)
            }
            message(error.localizedDescription, error: true)
        }
    }

    @objc func blendChanged() {
        feedback_blend(engine.id, UInt32(blend.indexOfSelectedItem))
        editHint()
    }

    @objc func togglePen() {
        stage.drawLight.toggle()
        pen.state = stage.drawLight ? .on : .off
        message(hint)
    }

    @objc func burst() {
        feedback_transport(engine.id, 6)
        message(paused ? "Pulse ready · Step or resume" : "Pulse · 0.5 s")
    }

    @objc func toggleFocus() {
        header.isHidden.toggle()
        rack.isHidden = header.isHidden
        focus.title = rack.isHidden ? "Show controls" : "Focus"
        window?.makeFirstResponder(stage)
        needsLayout = true
    }

    func shortcut(_ key: String) -> Bool {
        switch key {
        case " ": command(1)
        case "c": command(2)
        case "b": burst()
        case "d": togglePen()
        case "s": command(3)
        case ".": command(4)
        case "r": restore()
        case "f": toggleFocus()
        case "\u{1b}" where rack.isHidden: toggleFocus()
        case "p": saveFrame()
        default: return false
        }
        return true
    }

    @objc private func update(_ display: CADisplayLink) {
        do { try advance(display.timestamp) }
        catch {
            link?.isPaused = true
            live.stringValue = "STOPPED"
            message(error.localizedDescription, error: true)
        }
    }

    func advance(_ now: Double) throws {
        let count = feedback_due(engine.id, last > 0 ? now-last : 0)
        last = now
        for i in 0..<count {
            if let movie { renderer.input = try movie.frame() }
            let present = !offscreen && i+1 == count
            if present {
                let size = CGSize(width: CGFloat(renderer.words[28]), height: CGFloat(renderer.words[29]))
                if stage.surface.drawableSize != size { stage.surface.drawableSize = size }
            }
            try renderer.frame(drawable: present ? stage.surface.nextDrawable() : nil)
            rack.modulate(renderer.words)
        }
        if paused { link?.isPaused = true }
    }

    func load(_ data: Data) throws {
        guard engine.load(data) else { throw Failure("Invalid Feedback patch. Current settings kept.") }
        recalled = data
        if patches.numberOfItems == engine.layout.presets.count { patches.addItem(withTitle: "Recalled patch") }
        patches.selectItem(at: engine.layout.presets.count)
        try sync()
        command(0)
    }

    func attach(_ url: URL, video: Bool) async throws {
        generation += 1
        let ticket = generation
        let clip: Movie?
        do { clip = video ? try await Movie(url, renderer.device) : nil }
        catch {
            guard ticket == generation else { return }
            throw error
        }
        guard ticket == generation else { return }
        let texture = try clip?.frame(advance: false) ?? picture(url, renderer.device)
        renderer.input = texture
        movie = clip
        if sources.numberOfItems > engine.layout.sources.count { sources.removeItem(at: engine.layout.sources.count) }
        sources.addItem(withTitle: video ? "Video" : "Image")
        sources.selectItem(at: engine.layout.sources.count)
        command(5)
        message(url.lastPathComponent + " · Select a generator to disconnect")
    }

    private func choose(_ types: [UTType], _ use: @escaping (URL) async throws -> Void) {
        guard let window, !offscreen else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = types
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { return }
            Task { @MainActor in
                do { try await use(url) }
                catch { self.message(error.localizedDescription, error: true) }
            }
        }
    }

    @objc func openMedia() {
        choose([.image, .movie]) { url in
            let type = try url.resourceValues(forKeys: [.contentTypeKey]).contentType
            try await self.attach(url, video: type?.conforms(to: .movie) == true)
        }
    }

    @objc func openPatch() {
        choose([.json]) { url in
            let handle = try FileHandle(forReadingFrom: url)
            defer { try? handle.close() }
            try self.load(handle.read(upToCount: 4097) ?? Data())
        }
    }

    private func write(_ data: Data, _ type: UTType) {
        guard let window, !offscreen else { return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [type]
        panel.nameFieldStringValue = type == .png ? "Feedback.png" : "Feedback.json"
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { return }
            do {
                try data.write(to: url, options: .atomic)
                self.message(type == .json && self.renderer.input != nil ? "Saved controls without media" : "Saved " + url.lastPathComponent)
            } catch { self.message(error.localizedDescription, error: true) }
        }
    }

    @objc func saveFrame() {
        do { write(try renderer.png(), .png) }
        catch { message(error.localizedDescription, error: true) }
    }

    @objc func savePatch() { write(engine.save(), .json) }
}
