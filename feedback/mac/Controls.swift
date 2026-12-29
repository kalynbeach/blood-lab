import AppKit
import QuartzCore

extension NSColor {
    static let panel = NSColor(white: 0.082, alpha: 1)
    static let edge = NSColor(white: 0.19, alpha: 1)
    static let dim = NSColor(white: 0.7, alpha: 1)
    static let signal = NSColor(srgbRed: 1, green: 0.52, blue: 0.34, alpha: 1)
    static let ice = NSColor(srgbRed: 0.44, green: 0.87, blue: 0.96, alpha: 1)
}

class Panel: NSView {
    override var isFlipped: Bool { true }
    func background(_ color: NSColor) {
        wantsLayer = true
        layer?.backgroundColor = color.cgColor
    }
    func label(_ text: String, _ size: CGFloat = 11, _ color: NSColor = .dim, mono: Bool = true) -> NSTextField {
        let field = NSTextField(labelWithString: text)
        field.textColor = color
        field.font = mono ? .monospacedSystemFont(ofSize: size, weight: .regular) : .systemFont(ofSize: size, weight: .medium)
        field.lineBreakMode = .byTruncatingMiddle
        addSubview(field)
        return field
    }
    func button(_ text: String, _ target: AnyObject, _ action: Selector) -> NSButton {
        let key = NSButton(title: text, target: target, action: action)
        key.bezelStyle = .push
        key.controlSize = .regular
        key.font = .systemFont(ofSize: 12, weight: .medium)
        addSubview(key)
        return key
    }
    func menu(_ name: String, _ items: [String], _ target: AnyObject, _ action: Selector) -> NSPopUpButton {
        let control = NSPopUpButton(frame: .zero, pullsDown: false)
        control.addItems(withTitles: items)
        control.setAccessibilityLabel(name)
        control.target = target
        control.action = action
        control.font = .systemFont(ofSize: 12, weight: .medium)
        addSubview(control)
        return control
    }
}

final class Emblem: NSView {
    override func draw(_ dirtyRect: NSRect) {
        NSColor.signal.setStroke()
        for angle in [44.0, 14.0, -16.0] {
            let path = NSBezierPath(ovalIn: NSRect(x: -14, y: -7, width: 28, height: 14))
            var transform = AffineTransform()
            transform.translate(x: 16, y: 16)
            transform.rotate(byDegrees: angle)
            path.transform(using: transform)
            path.lineWidth = 1.5
            path.stroke()
        }
    }
}

final class Fader: NSSlider {
    var markers: [Int: CGFloat] = [:]
    private func position(_ value: CGFloat) -> CGFloat {
        let amount = (value - minValue) / (maxValue - minValue)
        return 9 + (bounds.height - 18) * (isFlipped ? 1 - amount : amount)
    }
    override func draw(_ dirtyRect: NSRect) {
        let x = bounds.midX.rounded(), y = position(doubleValue).rounded()
        NSColor(white: 0.42, alpha: 1).setFill()
        for j in 0...10 {
            let at = (9 + CGFloat(j) * (bounds.height-18) * 0.1).rounded()
            for dx in [-21.0, 16.0] { NSRect(x: x+dx, y: at, width: 5, height: 1).fill() }
        }
        NSColor.black.setFill()
        NSRect(x: x-3, y: 9, width: 7, height: bounds.height-18).fill()
        NSColor.dim.setFill()
        NSRect(x: x-1, y: min(y, position(0)), width: 3, height: abs(y - position(0))).fill()
        let cap = NSRect(x: x-14, y: y-6, width: 29, height: 13)
        NSColor.black.setFill()
        cap.insetBy(dx: -1, dy: -1).fill()
        NSGradient(starting: .darkGray, ending: NSColor(white: 0.15, alpha: 1))?.draw(in: cap, angle: 90)
        NSColor.white.setFill()
        NSRect(x: x-13, y: y, width: 27, height: 1).fill()
        for (index, value) in markers {
            let attributes: [NSAttributedString.Key: Any] = [
                .font: NSFont.monospacedSystemFont(ofSize: 10, weight: .medium),
                .foregroundColor: index == 0 ? NSColor.signal : NSColor.ice,
                .backgroundColor: NSColor.panel
            ]
            (index == 0 ? "A" : "B").draw(at: NSPoint(x: x + (index == 0 ? -26 : 20), y: position(value)-6), withAttributes: attributes)
        }
    }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            doubleValue = 0
            sendAction(action, to: target)
        } else { super.mouseDown(with: event) }
    }
}

final class Scope: NSView {
    var trace = [CGFloat](repeating: 0, count: 150)
    var color = NSColor.signal
    func push(_ value: Float) {
        trace.removeFirst()
        trace.append(CGFloat(value))
        needsDisplay = true
    }
    override func draw(_ dirtyRect: NSRect) {
        NSColor.black.setFill()
        bounds.fill()
        let path = NSBezierPath()
        for (i, v) in trace.enumerated() {
            let point = NSPoint(x: CGFloat(i)*bounds.width/149, y: bounds.midY + v*bounds.height*0.41)
            if i == 0 { path.move(to: point) } else { path.line(to: point) }
        }
        color.setStroke()
        path.lineWidth = 1.3
        path.stroke()
    }
}

final class Stage: NSView {
    let surface = CAMetalLayer()
    var steer: ((Double, Double) -> Void)?
    var drawLight = false
    private var painting = false
    var pen: ((Double, Double, Bool) -> Void)?
    var nudge: ((Double, Double) -> Void)?
    override var acceptsFirstResponder: Bool { true }
    override var isFlipped: Bool { true }
    override func makeBackingLayer() -> CALayer { surface }
    func prepare(_ renderer: Renderer) {
        surface.device = renderer.device
        surface.pixelFormat = .bgra8Unorm
        surface.framebufferOnly = false
        surface.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        wantsLayer = true
        surface.drawableSize = CGSize(width: CGFloat(renderer.words[28]), height: CGFloat(renderer.words[29]))
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Feedback output. Drag or use arrows to steer. Double-click to center.")
    }
    override func mouseDown(with event: NSEvent) {
        window?.makeFirstResponder(self)
        painting = drawLight || event.modifierFlags.contains(.shift)
        if !painting && event.clickCount == 2 { steer?(0, 0) }
        else { mouseDragged(with: event) }
    }
    override func mouseDragged(with event: NSEvent) {
        let point = convert(event.locationInWindow, from: nil)
        let x = point.x / bounds.width, y = point.y / bounds.height
        if painting { pen?(min(1, max(0, x)), min(1, max(0, y)), true) }
        else { steer?(2*x-1, 2*y-1) }
    }
    override func mouseUp(with event: NSEvent) {
        if painting { pen?(0, 0, false) }
        painting = false
    }
    override func keyDown(with event: NSEvent) {
        switch event.keyCode {
        case 123: nudge?(-0.025, 0)
        case 124: nudge?(0.025, 0)
        case 125: nudge?(0, 0.025)
        case 126: nudge?(0, -0.025)
        default: super.keyDown(with: event)
        }
    }
}
