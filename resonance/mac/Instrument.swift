import AppKit
import UniformTypeIdentifiers

private final class Controls: CALayer {
    var content: Frame?
    override func draw(in ctx: CGContext) { content?.paint(in: ctx) }
}

final class Instrument: NSView {
    let renderer: Renderer
    private let stage = CAMetalLayer()
    private let controls = Controls()
    private var link: CADisplayLink?
    private var lastTick: CFTimeInterval?
    private var tracking: NSTrackingArea?
    private var pointerInside = false
    private var choosingFile = false

    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override var isOpaque: Bool { true }

    init(size: CGSize, reduced: Bool) throws {
        renderer = try Renderer(reduced: reduced)
        super.init(frame: NSRect(origin: .zero, size: size))
        layer = CALayer()
        wantsLayer = true
        stage.device = renderer.device
        stage.pixelFormat = .bgra8Unorm
        stage.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        controls.actions = ["contents": NSNull()]
        layer?.sublayers = [stage, controls]
        setAccessibilityElement(true)
        setAccessibilityRole(.group)
        setAccessibilityLabel("Resonance plate")
        setAccessibilityHelp("Tab selects a control. Use arrows to adjust, Space to play or pause, and ? for keys.")
        send(0, size.width, size.height)
    }

    required init?(coder: NSCoder) { nil }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        link?.invalidate()
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        guard window != nil else { return }
        link = displayLink(target: self, selector: #selector(refresh(_:)))
        link?.preferredFrameRateRange = CAFrameRateRange(minimum: 24, maximum: 60, preferred: 60)
        link?.add(to: .main, forMode: .common)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(reduceMotion),
            name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
    }

    @objc private func reduceMotion() {
        send(7, NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 1 : 0)
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        stage.frame = bounds
        stage.contentsScale = window?.backingScaleFactor ?? 1
        stage.drawableSize = convertToBacking(bounds).size
        controls.frame = bounds
        controls.contentsScale = stage.contentsScale
        CATransaction.commit()
        send(0, bounds.width, bounds.height)
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        needsLayout = true
    }

    @objc private func refresh(_ sender: CADisplayLink) {
        do { try redraw() }
        catch {
            link?.invalidate()
            guard NSApp.activationPolicy() == .regular else {
                fputs("Resonance: \(error.localizedDescription)\n", stderr)
                exit(1)
            }
            NSAlert(error: error).runModal()
            NSApp.terminate(nil)
        }
    }

    func redraw() throws {
        guard !choosingFile, let drawable = stage.nextDrawable() else { return }
        let now = CACurrentMediaTime()
        if let lastTick { send(6, now - lastTick) }
        let frame = try renderer.draw(into: drawable.texture, size: bounds.size, present: drawable)
        controls.content = frame
        controls.setNeedsDisplay()
        setAccessibilityValue(frame.status)
        if pointerInside && window?.isKeyWindow == true { updateCursor() }
        lastTick = frame.moving ? now : nil
        link?.isPaused = !frame.moving
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: .zero, options: [.inVisibleRect, .activeInKeyWindow,
            .mouseEnteredAndExited, .mouseMoved, .cursorUpdate], owner: self, userInfo: nil)
        addTrackingArea(area)
        tracking = area
    }

    private func updateCursor() {
        switch controls.content?.cursor {
        case "crosshair": NSCursor.crosshair.set()
        case "pointer": NSCursor.pointingHand.set()
        case "ew-resize": NSCursor.columnResize.set()
        case "grab": NSCursor.openHand.set()
        case "grabbing": NSCursor.closedHand.set()
        default: NSCursor.arrow.set()
        }
    }

    override func cursorUpdate(with event: NSEvent) { updateCursor() }
    override func mouseEntered(with event: NSEvent) { pointerInside = true; pointer(2, event) }
    override func mouseExited(with event: NSEvent) { pointerInside = false; pointer(2, event) }
    override func mouseDown(with event: NSEvent) { window?.makeFirstResponder(self); pointer(1, event) }
    override func mouseDragged(with event: NSEvent) { pointer(2, event) }
    override func mouseMoved(with event: NSEvent) { pointerInside = true; pointer(2, event) }
    override func mouseUp(with event: NSEvent) { pointer(3, event) }
    override func scrollWheel(with event: NSEvent) {
        guard event.scrollingDeltaY != 0 else { return }
        pointer(2, event)
        send(5, -event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 1 : 20), 0, event.modifiers)
    }

    private func pointer(_ kind: UInt32, _ event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        send(kind, p.x, p.y, event.modifiers)
    }

    override func keyDown(with event: NSEvent) {
        let key: CGFloat
        switch event.keyCode {
        case 123: key = 37
        case 126: key = 38
        case 124: key = 39
        case 125: key = 40
        case 53: key = 27
        case 48: key = 9
        case 36, 76: key = 13
        default:
            guard let code = event.charactersIgnoringModifiers?.uppercased().first?.asciiValue,
                  !(37...40).contains(code) else { return }
            key = CGFloat(code)
        }
        if event.isARepeat && !(37...40).contains(key) && key != 46 { return }
        if event.modifiers & 2 != 0 && ![79, 83, 69].contains(key) { return }
        send(4, key, 0, event.modifiers)
    }

    @objc func openFile(_ sender: Any?) { send(4, 79, 0, 2) }
    @objc func saveFile(_ sender: Any?) { send(4, 83, 0, 2) }
    @objc func exportPNG(_ sender: Any?) { send(4, 69, 0, 2) }
    @objc func guide(_ sender: Any?) { send(4, 63) }

    func send(_ kind: UInt32, _ x: CGFloat = 0, _ y: CGFloat = 0, _ mods: UInt32 = 0) {
        guard !choosingFile else { return }
        let command = rs_event(renderer.handle, kind, Double(x), Float(y), mods)
        defer { link?.isPaused = false; choosingFile = false }
        guard command != 0, NSApp.activationPolicy() == .regular else { return }
        choosingFile = true
        link?.isPaused = true
        lastTick = nil
        rs_event(renderer.handle, 9, 0, 0, 0)
        do {
            if command == 2 {
                let panel = NSOpenPanel()
                panel.allowedContentTypes = [.json]
                guard panel.runModal() == .OK, let file = panel.url else { return }
                _ = try renderer.open(file)
            } else {
                let panel = NSSavePanel()
                panel.allowedContentTypes = command == 1 ? [.json] : [.png]
                panel.nameFieldStringValue = command == 1 ? "Plate.resonance.json" : "Plate.png"
                guard panel.runModal() == .OK, let file = panel.url else { return }
                if command == 1 { try renderer.save().write(to: file, options: .atomic) }
                else { try renderer.image().1.writePNG(to: file) }
                rs_event(renderer.handle, 8, command == 1 ? 1 : 2, 0, 0)
            }
        } catch {
            rs_event(renderer.handle, 8, command == 2 ? 4 : 3, 0, 0)
        }
    }
}

private extension NSEvent {
    var modifiers: UInt32 {
        (modifierFlags.contains(.shift) ? 1 : 0) |
        (!modifierFlags.isDisjoint(with: [.command, .control]) ? 2 : 0) |
        (modifierFlags.contains(.option) ? 4 : 0)
    }
}
