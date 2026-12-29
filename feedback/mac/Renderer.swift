import AppKit
import MetalKit

final class Renderer {
    let engine: Engine
    let device: MTLDevice
    let queue: MTLCommandQueue
    private let pipeline: MTLRenderPipelineState
    private var pair = [MTLTexture]()
    private var front = 0
    private var output: MTLTexture { pair[2] }
    private var last: MTLCommandBuffer?
    private let empty: MTLTexture
    var input: MTLTexture?
    private(set) var words = [Float](repeating: 0, count: 32)

    init(_ engine: Engine, width: Int, height: Int) throws {
        self.engine = engine
        guard let gpu = MTLCreateSystemDefaultDevice(),
              let commands = gpu.makeCommandQueue(maxCommandBufferCount: 3),
              let blank = gpu.makeTexture(descriptor: .texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false))
        else { throw Failure("Feedback needs a Metal device.") }
        device = gpu
        queue = commands
        empty = blank
        let options = MTLCompileOptions()
        options.mathMode = .safe
        let library = try device.makeLibrary(source: engine.shader, options: options)
        let desc = MTLRenderPipelineDescriptor()
        desc.vertexFunction = library.makeFunction(name: "triangle")
        desc.fragmentFunction = library.makeFunction(name: "process")
        desc.colorAttachments[0].pixelFormat = .bgra8Unorm
        pipeline = try device.makeRenderPipelineState(descriptor: desc)
        try resize(width, height)
    }

    func resize(_ w: Int, _ h: Int) throws {
        let config = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
        config.usage = [.shaderRead, .renderTarget]
        config.storageMode = .shared
        pair = try (0..<3).map { _ in
            guard let tex = device.makeTexture(descriptor: config) else { throw Failure("Cannot allocate frame history.") }
            return tex
        }
        words[28] = Float(w)
        words[29] = Float(h)
        feedback_transport(engine.id, 5)
    }

    private func draw(_ command: MTLCommandBuffer, _ target: MTLTexture, clear: Bool = false, display: Bool = false) throws {
        let pass = MTLRenderPassDescriptor()
        let color = pass.colorAttachments[0]!
        color.texture = target
        color.loadAction = clear ? .clear : .dontCare
        color.storeAction = .store
        color.clearColor = MTLClearColorMake(0, 0, 0, 1)
        guard let encoder = command.makeRenderCommandEncoder(descriptor: pass) else { throw Failure("Cannot encode frame.") }
        defer { encoder.endEncoding() }
        if clear { return }
        words[31] = display ? 1 : 0
        encoder.setRenderPipelineState(pipeline)
        encoder.setFragmentTexture(pair[front], index: 0)
        encoder.setFragmentTexture(input ?? empty, index: 1)
        words.withUnsafeBytes { encoder.setFragmentBytes($0.baseAddress!, length: $0.count, index: 0) }
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    }

    func frame(drawable: CAMetalDrawable? = nil, movie: Movie? = nil) throws {
        if let error = last?.error { throw error }
        guard let command = queue.makeCommandBuffer() else { throw Failure("Metal queue unavailable.") }
        let pass = feedback_render(engine.id, &words, 28)
        guard pass != 0 else { throw Failure("Frame refused.") }
        if pass == 1, let movie { input = try movie.frame() }
        words[30] = input.map { Float($0.width) / Float($0.height) } ?? 0
        if pass >= 2 {
            try draw(command, pair[0], clear: true)
            try draw(command, pair[1], clear: true)
        }
        if pass != 3 {
            try draw(command, pair[1-front])
            front = 1-front
        }
        try draw(command, output, display: true)
        if let drawable {
            guard drawable.texture.width == output.width && drawable.texture.height == output.height else {
                throw Failure("Surface and render sizes differ.")
            }
            guard let copy = command.makeBlitCommandEncoder() else { throw Failure("Cannot present the frame.") }
            copy.copy(from: output, to: drawable.texture)
            copy.endEncoding()
            command.present(drawable)
        }
        command.commit()
        last = command
    }

    func pixels() throws -> Data {
        last?.waitUntilCompleted()
        if let error = last?.error { throw error }
        var pixels = Data(count: output.width * output.height * 4)
        pixels.withUnsafeMutableBytes {
            output.getBytes($0.baseAddress!, bytesPerRow: output.width * 4, from: MTLRegionMake2D(0, 0, output.width, output.height), mipmapLevel: 0)
        }
        return pixels
    }

    func image() throws -> CGImage {
        let info = CGBitmapInfo.byteOrder32Little.union(.init(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue))
        guard let provider = CGDataProvider(data: try pixels() as CFData),
              let image = CGImage(width: output.width, height: output.height, bitsPerComponent: 8, bitsPerPixel: 32,
                    bytesPerRow: output.width*4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info,
                    provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        else { throw Failure("Cannot read the frame.") }
        return image
    }

    func png() throws -> Data {
        guard let data = NSBitmapImageRep(cgImage: try image()).representation(using: .png, properties: [:])
        else { throw Failure("Cannot encode PNG.") }
        return data
    }
}
