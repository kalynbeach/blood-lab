import AppKit

final class Channel: Panel {
    let fader = Fader()
    private lazy var title = label("", 12, .white, mono: false)
    private lazy var value = label("", 11, .white)
    func configure(_ index: Int, _ dial: Layout.Dial, _ target: AnyObject, _ action: Selector) {
        title.stringValue = dial.name
        title.alignment = .center
        value.alignment = .center
        value.backgroundColor = .black
        value.drawsBackground = true
        fader.minValue = Double(dial.low)
        fader.maxValue = Double(dial.high)
        fader.tag = index
        fader.isVertical = true
        fader.isContinuous = true
        fader.target = target
        fader.action = action
        fader.setAccessibilityLabel(dial.name)
        addSubview(fader)
    }
    func set(_ amount: Int32) {
        fader.integerValue = Int(amount)
        value.stringValue = String(format: "%.3f", Double(amount)/1000)
        fader.setAccessibilityValueDescription(value.stringValue)
    }
    override func layout() {
        super.layout()
        title.frame = NSRect(x: 0, y: 9, width: bounds.width, height: 18)
        fader.frame = NSRect(x: bounds.midX-28, y: 32, width: 56, height: bounds.height-70)
        value.frame = NSRect(x: 6, y: bounds.height-31, width: bounds.width-12, height: 18)
    }
}

final class Modulator: Panel {
    let scope = Scope()
    let depth = NSSlider(), rate = NSSlider()
    private lazy var badge = label("", 14)
    private lazy var depthLabel = label("Depth", 11, .dim, mono: false)
    private lazy var rateLabel = label("Rate", 11, .dim, mono: false)
    private lazy var depthValue = label("", 11, .white)
    private lazy var rateValue = label("", 11, .white)
    private(set) var target: NSPopUpButton!
    func configure(_ index: Int, _ dials: [Layout.Dial], _ owner: AnyObject, _ action: Selector) {
        let letter = index == 0 ? "A" : "B"
        badge.stringValue = letter
        badge.textColor = index == 0 ? .signal : .ice
        scope.color = badge.textColor!
        target = menu("Route " + letter + " target", ["Off"] + dials.map(\.name), owner, action)
        target.tag = index
        addSubview(scope)
        for slider in [depth, rate] {
            slider.minValue = slider === depth ? -1000 : 1
            slider.maxValue = slider === depth ? 1000 : 200
            slider.controlSize = .small
            slider.isContinuous = true
            slider.trackFillColor = scope.color
            slider.action = action
            slider.target = owner
            slider.tag = index
            slider.setAccessibilityLabel("Route " + letter + (slider === depth ? " depth" : " rate in Hz"))
            addSubview(slider)
        }
        depthValue.alignment = .right
        rateValue.alignment = .right
    }
    var route: Patch.Route {
        Patch.Route(target: UInt32(target.indexOfSelectedItem), depth: depth.intValue, rate: rate.intValue)
    }
    func set(_ r: Patch.Route) {
        target.selectItem(at: Int(r.target))
        depth.intValue = r.depth
        rate.intValue = r.rate
        depthValue.stringValue = String(format: "%+.3f", Double(r.depth)/1000)
        rateValue.stringValue = String(format: "%.2f Hz", Double(r.rate)/100)
        depth.setAccessibilityValueDescription(depthValue.stringValue)
        rate.setAccessibilityValueDescription(rateValue.stringValue)
    }
    override func layout() {
        super.layout()
        let w = floor((bounds.width-70)/2)
        let right = 54+w
        badge.frame = NSRect(x: 15, y: 13, width: 22, height: 22)
        target.frame = NSRect(x: 40, y: 8, width: w, height: 28)
        scope.frame = NSRect(x: right, y: 9, width: w, height: 24)
        let y = floor(bounds.height * 0.47)
        depthLabel.frame = NSRect(x: 42, y: y, width: 45, height: 16)
        rateLabel.frame = NSRect(x: right, y: y, width: 40, height: 16)
        depthValue.frame = NSRect(x: 87, y: y, width: w-45, height: 16)
        rateValue.frame = NSRect(x: right+40, y: y, width: w-40, height: 16)
        depth.frame = NSRect(x: 40, y: y+16, width: w, height: 20)
        rate.frame = NSRect(x: right, y: y+16, width: w, height: 20)
    }
}

final class Rack: Panel {
    var channels = [Channel]()
    let mods = [Modulator(), Modulator()]
    private var labels = [NSTextField]()
    var edit: ((Int, Int32) -> Void)?
    var route: ((Int, Patch.Route) -> Void)?
    func prepare(_ dials: [Layout.Dial]) {
        background(.panel)
        labels = ["INPUT", "TRANSFORM", "RETURN", "MODULATION"].map { label($0) }
        for (i, dial) in dials.enumerated() {
            let channel = Channel()
            channel.configure(i, dial, self, #selector(change))
            channels.append(channel)
            addSubview(channel)
        }
        for (i, mod) in mods.enumerated() {
            mod.configure(i, dials, self, #selector(patch))
            addSubview(mod)
        }
    }
    @objc private func change(_ sender: NSSlider) {
        edit?(sender.tag, sender.intValue)
    }
    @objc private func patch(_ sender: NSControl) {
        let mod = mods[sender.tag]
        route?(sender.tag, mod.route)
        mod.set(mod.route)
        modulate(nil)
    }
    func sync(_ patch: Patch) {
        for (channel, value) in zip(channels, patch.values) { channel.set(value) }
        for (mod, r) in zip(mods, patch.routes) {
            mod.set(r)
            mod.scope.trace = Array(repeating: 0, count: 150)
        }
        modulate(nil)
    }
    func modulate(_ words: [Float]?) {
        for channel in channels where !channel.fader.markers.isEmpty {
            channel.fader.markers.removeAll(keepingCapacity: true)
            channel.fader.needsDisplay = true
        }
        for (i, mod) in mods.enumerated() {
            if let words { mod.scope.push(words[14+i]) }
            let target = mod.target.indexOfSelectedItem - 1
            if target >= 0 {
                let fader = channels[target].fader
                fader.markers[i] = words.map { CGFloat($0[target])*1000 } ?? fader.doubleValue
                fader.needsDisplay = true
            }
        }
    }
    private var bay: CGFloat { min(520, max(350, floor(bounds.width*0.3))) }
    override func layout() {
        super.layout()
        let width = (bounds.width-bay)/10
        for (i, channel) in channels.enumerated() {
            channel.frame = NSRect(x: floor(CGFloat(i)*width), y: 32, width: floor(width), height: bounds.height-32)
        }
        for (i, offset) in [0.0,2.0,7.0,10.0].enumerated() {
            labels[i].frame = NSRect(x: floor(width*offset)+14, y: 9, width: 100, height: 16)
        }
        let height = floor((bounds.height-32)/2)
        for (i, mod) in mods.enumerated() {
            mod.frame = NSRect(x: bounds.width-bay, y: 32+CGFloat(i)*height, width: bay, height: height)
        }
    }
    override func draw(_ dirtyRect: NSRect) {
        NSColor.edge.setFill()
        for y in [0.0,31.0] { NSRect(x: 0, y: y, width: bounds.width, height: 1).fill() }
        for i in 1...10 {
            let y: CGFloat = [2,7,10].contains(i) ? 0 : 32
            NSRect(x: floor(CGFloat(i)*(bounds.width-bay)/10), y: y, width: 1, height: bounds.height-y).fill()
        }
        NSRect(x: bounds.width-bay, y: floor((bounds.height+32)/2), width: bay, height: 1).fill()
    }
}
