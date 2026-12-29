import SwiftUI

struct Plate: NSViewRepresentable {
    let studio: Studio
    let snapshot: Frame?
    let camera: Recipe

    func makeNSView(context: Context) -> PlateView { PlateView(studio) }

    func updateNSView(_ view: PlateView, context: Context) {
        if view.snapshot?.image !== snapshot?.image || view.camera != camera {
            view.snapshot = snapshot
            view.camera = camera
            view.needsDisplay = true
        }
    }
}

final class PlateView: NSView {
    let studio: Studio
    var snapshot: Frame?
    var camera = Recipe()
    private var last: CGPoint?

    init(_ studio: Studio) {
        self.studio = studio
        super.init(frame: .zero)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Eigenvalue density. Use arrows to pan, plus and minus to zoom, and zero to reset.")
    }

    required init?(coder: NSCoder) { nil }
    override var acceptsFirstResponder: Bool { true }

    override func draw(_ dirtyRect: NSRect) {
        guard let snapshot, let context = NSGraphicsContext.current?.cgContext else { return }
        let previous = snapshot.recipe
        let scale = previous.span / camera.span
        let dx = (previous.x - camera.x) / camera.span
        let dy = (previous.y - camera.y) / camera.span
        let target = CGRect(x: bounds.width * (0.5 + dx - scale / 2),
                            y: bounds.height * (0.5 + dy - scale / 2),
                            width: bounds.width * scale, height: bounds.height * scale)
        context.clip(to: bounds)
        context.interpolationQuality = .high
        context.draw(snapshot.image, in: target)
    }

    override func resetCursorRects() { addCursorRect(bounds, cursor: .openHand) }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas where area.owner === self { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseMoved, .mouseEnteredAndExited, .activeInKeyWindow],
                                       owner: self, userInfo: nil))
    }

    override func mouseEntered(with event: NSEvent) { focus(event) }
    override func mouseMoved(with event: NSEvent) { focus(event) }
    override func mouseExited(with event: NSEvent) { studio.cursor = nil }

    @discardableResult private func focus(_ event: NSEvent) -> CGPoint {
        let p = convert(event.locationInWindow, from: nil)
        let point = CGPoint(x: p.x / bounds.width - 0.5, y: p.y / bounds.height - 0.5)
        studio.cursor = bounds.contains(p) ? point : nil
        return point
    }

    override func mouseDown(with event: NSEvent) {
        window?.makeFirstResponder(self)
        last = event.locationInWindow
        let point = focus(event)
        if event.clickCount == 2 { studio.recipe.zoom(2, at: point) }
    }

    override func mouseUp(with event: NSEvent) { last = nil }

    override func mouseDragged(with event: NSEvent) {
        guard let origin = last else { return }
        focus(event)
        let next = event.locationInWindow
        studio.recipe.pan((origin.x - next.x) / bounds.width, (origin.y - next.y) / bounds.height)
        last = next
    }

    override func scrollWheel(with event: NSEvent) {
        let amount = Double(event.scrollingDeltaY) * (event.hasPreciseScrollingDeltas ? 0.009 : 0.14)
        studio.recipe.zoom(exp(max(-1, min(1, amount))), at: focus(event))
    }

    override func magnify(with event: NSEvent) {
        studio.recipe.zoom(max(0.1, 1 + event.magnification), at: focus(event))
    }

    override func keyDown(with event: NSEvent) {
        let delta = event.modifierFlags.contains(.shift) ? 0.2 : 0.05
        switch event.keyCode {
        case 123: studio.recipe.pan(-delta, 0)
        case 124: studio.recipe.pan(delta, 0)
        case 125: studio.recipe.pan(0, -delta)
        case 126: studio.recipe.pan(0, delta)
        default:
            switch event.charactersIgnoringModifiers {
            case "0": studio.recipe.reset()
            case "+", "=": studio.recipe.zoom(1.25)
            case "-": studio.recipe.zoom(0.8)
            case " ": studio.togglePause()
            case "f": studio.focus.toggle()
            case "l": studio.library.toggle()
            default: super.keyDown(with: event)
            }
        }
    }
}
