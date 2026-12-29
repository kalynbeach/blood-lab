import AppKit

func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8))
    exit(1)
}

func check(_ name: String, selectedRow: Int, haze: Bool) {
    let path = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(name + ".png")
    guard let bytes = try? Data(contentsOf: path), let image = NSBitmapImageRep(data: bytes) else {
        fail("\(name) missing or unreadable window")
    }
    guard image.pixelsWide >= 990, image.pixelsHigh >= 660 else {
        fail("\(name) below minimum window size at \(image.pixelsWide) x \(image.pixelsHigh)")
    }
    func pixel(_ x: Int, _ y: Int) -> NSColor {
        guard let color = image.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else {
            fail("\(name) unreadable pixel")
        }
        return color
    }
    let selection = pixel(1, 228 + 62 * selectedRow)
    guard selection.greenComponent > 0.7, selection.greenComponent > selection.blueComponent + 0.1 else {
        fail("\(name) missing selected set stripe")
    }
    let timelineStart = 497
    let timelineWidth = image.pixelsWide - timelineStart - 30
    let hazeCenter = 379
    let clip = pixel(timelineStart + timelineWidth / 3, hazeCenter)
    guard clip.blueComponent > 0.6, clip.blueComponent > clip.redComponent + 0.1 else {
        fail("\(name) missing upright Haze clip")
    }
    let contrast = pixel(445, hazeCenter).greenComponent - pixel(445, hazeCenter - 43).greenComponent
    guard (haze ? contrast : -contrast) > 0.05 else { fail("\(name) wrong track highlighted") }
}

check("startup", selectedRow: 0, haze: false)
check("set", selectedRow: 1, haze: false)
check("haze", selectedRow: 1, haze: true)
check("rescanned", selectedRow: 1, haze: true)
