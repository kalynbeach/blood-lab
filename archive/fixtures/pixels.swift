import AppKit

func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8))
    exit(1)
}

func check(_ name: String, selectedRow: Int, haze: Bool) {
    let path = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(name + ".png")
    guard let bytes = try? Data(contentsOf: path), let image = NSBitmapImageRep(data: bytes),
          image.pixelsWide == 1280, image.pixelsHigh >= 900 else {
        fail("\(name) missing or wrong window dimensions")
    }
    func pixel(_ x: Int, _ y: Int) -> NSColor {
        guard let color = image.colorAt(x: x, y: image.pixelsHigh - 900 + y)?.usingColorSpace(.sRGB) else {
            fail("\(name) unreadable pixel")
        }
        return color
    }
    let selection = pixel(1, 196 + 62 * selectedRow)
    guard selection.greenComponent > 0.7, selection.greenComponent > selection.blueComponent + 0.1 else {
        fail("\(name) missing selected set stripe")
    }
    let clip = pixel(709, 347)
    guard clip.blueComponent > 0.6, clip.blueComponent > clip.redComponent + 0.1 else {
        fail("\(name) missing upright Haze clip")
    }
    let contrast = pixel(445, 347).greenComponent - pixel(445, 304).greenComponent
    guard (haze ? contrast : -contrast) > 0.05 else { fail("\(name) wrong track highlighted") }
}

check("startup", selectedRow: 0, haze: false)
check("set", selectedRow: 1, haze: false)
check("haze", selectedRow: 1, haze: true)
check("rescanned", selectedRow: 1, haze: true)
