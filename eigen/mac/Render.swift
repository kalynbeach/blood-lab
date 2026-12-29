import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

struct Recipe: Codable, Equatable {
    static let families = ["Hessenberg", "Toeplitz", "Tridiagonal", "Companion", "Circulant"]
    static let populations = ["−1, +1", "−1, 0, +1", "0, +1", "−2, −1, +1, +2"]
    static let palettes = ["Ember", "Glacier", "Iris", "Silver", "Ink"]
    static let transfers = ["Log", "Root", "Linear"]
    static let descriptions = [
        "The subdiagonal is +1. Entries on and above the diagonal can vary.",
        "Each upper diagonal is constant. The subdiagonal is +1.",
        "Only the three central diagonals can vary.",
        "The last column varies. The subdiagonal is +1.",
        "Each row shifts the previous row one place to the right.",
    ]
    static let presets = [
        ("Compass", Recipe()),
        ("Blue hour", Recipe(family: 3, order: 17, diagonal: 0, span: 4, palette: 1)),
        ("Lace", Recipe(family: 1, entries: 1, order: 12, diagonal: 0, span: 7.5, palette: 2)),
        ("Afterimage", Recipe(family: 0, order: 12, span: 6, palette: 4)),
        ("Orbit", Recipe(family: 4, entries: 1, order: 15, diagonal: 0, span: 14, palette: 3)),
    ]

    var version = 1
    var family = 2
    var entries = 0
    var order = 18
    var diagonal = 1
    var budget = 100_000
    var seed = 42
    var x = 0.0
    var y = 0.0
    var span = 4.6
    var palette = 0
    var curve = 0
    var exposure = 0.0

    var valid: Bool {
        version == 1 && Self.families.indices.contains(family) && Self.populations.indices.contains(entries)
            && (2...20).contains(order) && (0...1).contains(diagonal) && (1...500_000).contains(budget)
            && (0...2_147_483_647).contains(seed) && abs(x) <= 100 && abs(y) <= 100
            && (0.001...100).contains(span) && Self.palettes.indices.contains(palette)
            && Self.transfers.indices.contains(curve) && abs(exposure) <= 4
    }

    var home: Double { [6, 7.5, 4.6, 4, 14][family] * (entries == 3 ? 2 : 1) }
    var title: String { "\(Self.families[family])  ·  \(order) × \(order)" }

    func samePopulation(_ other: Recipe) -> Bool {
        (family, entries, order, diagonal, budget, seed) ==
            (other.family, other.entries, other.order, other.diagonal, other.budget, other.seed)
    }

    mutating func reset() {
        x = 0
        y = 0
        span = home
    }

    mutating func pan(_ dx: Double, _ dy: Double) {
        x = min(100, max(-100, x + dx * span))
        y = min(100, max(-100, y + dy * span))
    }

    mutating func zoom(_ factor: Double, at point: CGPoint = .zero) {
        let next = min(100, max(0.001, span / factor))
        pan(point.x * (1 - next / span), point.y * (1 - next / span))
        span = next
    }
}

struct Frame {
    let recipe: Recipe
    let image: CGImage
    let hasDetail: Bool
    let attempted, total, failures: UInt32
    let exact: Bool
    let freeEntries: UInt32
    var complete: Bool { attempted == total }
}

enum StudioError: String, LocalizedError {
    case engine = "Couldn’t render this recipe. Try another matrix or a smaller budget."
    case image = "Couldn’t create the image."
    case empty = "The print would be a single color. Reset the view or adjust the light."
    case library = "This recipe is damaged or from a different version of Eigen."
    var errorDescription: String? { rawValue }
}

func png(_ image: CGImage) throws -> Data {
    let data = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
    else { throw StudioError.image }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { throw StudioError.image }
    return data as Data
}

actor Renderer {
    nonisolated var unownedExecutor: UnownedSerialExecutor { BloodThread.shared.asUnownedSerialExecutor() }

    private var handle: UInt64 = 0
    private var recipe: Recipe?
    private var side = 0
    private var attempted: UInt32 = 0
    private(set) var runs = 0

    private func paint(_ r: Recipe, _ pixels: Int) throws -> (image: CGImage, hasDetail: Bool) {
        if side != pixels || recipe?.x != r.x || recipe?.y != r.y || recipe?.span != r.span {
            guard eigen_view(handle, UInt32(pixels), r.x, r.y, r.span) == 1 else { throw StudioError.engine }
            side = pixels
        }
        recipe = r
        var bytes = Data(count: pixels * pixels * 4)
        let ok = bytes.withUnsafeMutableBytes { buffer in
            eigen_paint(handle, UInt32(r.palette), UInt32(r.curve), r.exposure,
                        buffer.bindMemory(to: UInt8.self).baseAddress, buffer.count)
        }
        guard ok == 1, let provider = CGDataProvider(data: bytes as CFData),
              let image = CGImage(width: pixels, height: pixels, bitsPerComponent: 8, bitsPerPixel: 32,
                bytesPerRow: pixels * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
                provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        else { throw StudioError.image }
        let hasDetail = bytes.withUnsafeBytes { buffer in
            eigen_has_detail(buffer.bindMemory(to: UInt8.self).baseAddress, buffer.count) == 1
        }
        return (image, hasDetail)
    }

    func next(_ r: Recipe, paused: Bool) throws -> Frame {
        try Task.checkCancellation()
        if recipe?.samePopulation(r) != true || handle == 0 {
            if handle != 0 { eigen_close(handle) }
            handle = eigen_open(UInt32(r.family), UInt32(r.entries), UInt32(r.order), UInt32(r.diagonal),
                                UInt32(r.budget), UInt32(r.seed))
            guard handle != 0 else { throw StudioError.engine }
            recipe = r
            side = 0
            attempted = 0
            runs += 1
        }
        let total = eigen_total(handle)
        guard total > 0 else { throw StudioError.engine }
        let deadline = ContinuousClock.now + .milliseconds(36)
        while (!paused && recipe == r || attempted == 0) && attempted < total && ContinuousClock.now < deadline {
            try Task.checkCancellation()
            let count = eigen_step(handle, 256)
            guard count > attempted else { throw StudioError.engine }
            attempted = count
        }
        try Task.checkCancellation()
        let preview = try paint(r, 1024)
        return Frame(recipe: r, image: preview.image, hasDetail: preview.hasDetail,
                     attempted: attempted, total: total, failures: eigen_failures(handle),
                     exact: eigen_exact(handle) == 1, freeEntries: eigen_free_entries(handle))
    }

    func export(_ r: Recipe, pixels: Int, to url: URL) throws {
        guard recipe == r, attempted == eigen_total(handle) else { throw StudioError.engine }
        let print = try paint(r, pixels)
        guard print.hasDetail else { throw StudioError.empty }
        let data = try png(print.image)
        try data.write(to: url, options: .atomic)
    }
}
