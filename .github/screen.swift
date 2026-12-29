import CoreGraphics

let display = CGMainDisplayID()
let modes = CGDisplayCopyAllDisplayModes(display, nil) as? [CGDisplayMode] ?? []
guard let mode = modes.first(where: { $0.width == 1920 && $0.height == 1080 }) else { fatalError("This screen has no 1920x1080 mode") }
var change: CGDisplayConfigRef?
guard CGBeginDisplayConfiguration(&change) == .success,
      CGConfigureDisplayWithDisplayMode(change, display, mode, nil) == .success,
      CGCompleteDisplayConfiguration(change, .forSession) == .success else { fatalError("The screen kept its size") }
print("The screen is \(CGDisplayPixelsWide(display))x\(CGDisplayPixelsHigh(display))")
