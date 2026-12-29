import CoreGraphics

let display = CGMainDisplayID()
let modes = CGDisplayCopyAllDisplayModes(display, nil) as? [CGDisplayMode] ?? []
let roomy = modes.filter { $0.width >= 1600 && $0.height >= 900 }
guard let mode = roomy.min(by: { $0.width * $0.height < $1.width * $1.height }) else {
    fatalError("No screen mode fits Plasma's window: \(modes.map { "\($0.width)x\($0.height)" })")
}
var change: CGDisplayConfigRef?
guard CGBeginDisplayConfiguration(&change) == .success,
      CGConfigureDisplayWithDisplayMode(change, display, mode, nil) == .success,
      CGCompleteDisplayConfiguration(change, .forSession) == .success else { fatalError("The screen kept its size") }
print("The screen is \(CGDisplayPixelsWide(display))x\(CGDisplayPixelsHigh(display))")
