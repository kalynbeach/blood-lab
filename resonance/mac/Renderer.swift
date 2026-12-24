import AppKit
import Metal
import UniformTypeIdentifiers

struct Failure: LocalizedError {
    let reason: String
    init(_ message: String) { reason = message }
    var errorDescription: String? { reason }
}

struct Frame: Decodable {
    let side, grains: Int
    let moving: Bool
    let cursor, status: String
    let ops: [Operation]

    struct Operation: Decodable {
        let k: Int
        let x, y, w, h, s: CGFloat
        let c, t: String
    }

    func paint(in ctx: CGContext, height: CGFloat) {
        ctx.saveGState()
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState(); ctx.restoreGState() }
        ctx.translateBy(x: 0, y: height)
        ctx.scaleBy(x: 1, y: -1)
        NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: true)
        for op in ops {
            guard let rgb = Int(op.c.dropFirst(), radix: 16) else { continue }
            let color = NSColor(srgbRed: CGFloat(rgb >> 16) / 255,
                                green: CGFloat((rgb >> 8) & 255) / 255,
                                blue: CGFloat(rgb & 255) / 255, alpha: 1)
            color.set()
            let (x, y, w, h, s) = (op.x, op.y, op.w, op.h, op.s)
            switch op.k {
            case 0:
                let rect = NSRect(x: x, y: y, width: w, height: h)
                NSBezierPath(roundedRect: rect, xRadius: s, yRadius: s).fill()
            case 1:
                let path = NSBezierPath()
                path.move(to: NSPoint(x: x, y: y))
                path.line(to: NSPoint(x: w, y: h))
                path.lineWidth = s
                path.stroke()
            case 2:
                let weight: NSFont.Weight = w == 1 || w == 3 ? .bold : .regular
                let font = w >= 2 ? NSFont.monospacedSystemFont(ofSize: s, weight: weight)
                                  : NSFont.systemFont(ofSize: s, weight: weight)
                let text = NSAttributedString(string: op.t, attributes: [.font: font, .foregroundColor: color])
                let size = text.size()
                text.draw(at: NSPoint(x: x - h * size.width / 2, y: y - size.height / 2))
            case 3, 4:
                let path = NSBezierPath(ovalIn: NSRect(x: x - s, y: y - s, width: 2 * s, height: 2 * s))
                if op.k == 3 { path.fill() }
                else { path.lineWidth = w; path.stroke() }
            default: break
            }
        }
    }
}

private let shader = """
#include <metal_stdlib>
using namespace metal;

struct Vertex {
    packed_float3 position;
    packed_float4 rgba;
    float size;
};

struct Raster {
    float4 position [[position]];
    float4 rgba;
    float size [[point_size]];
    float contour;
};

vertex Raster project(uint id [[vertex_id]], device const Vertex *vertices [[buffer(0)]],
                      constant float3 &view [[buffer(1)]]) {
    Vertex v = vertices[id];
    float2 p = float2(v.position.xy) / view.xy;
    return {float4(2 * p.x - 1, 1 - 2 * p.y, v.position.z, 1), v.rgba, max(1.0f, v.size * view.z), v.size};
}

fragment float4 surface(Raster v [[stage_in]]) {
    float width = max(fwidth(v.contour), 0.0001f);
    float line = 1.0f - smoothstep(0.0f, width, abs(fract(v.contour) - 0.5f));
    return float4(v.rgba.rgb + 0.19f * line * (1.0f - smoothstep(0.35f, 0.8f, width)), 1);
}

fragment float4 grain(Raster v [[stage_in]], float2 uv [[point_coord]]) {
    return float4(v.rgba.rgb, v.rgba.a * (1 - smoothstep(0.28, 0.5, length(uv - 0.5))));
}
"""

@MainActor
final class Renderer {
    let device: MTLDevice
    let handle: UInt64
    private let queue: MTLCommandQueue
    private let mesh, dust: MTLRenderPipelineState
    private let writeDepth, testDepth: MTLDepthStencilState
    private let vertices: MTLBuffer
    private var metadata = [UInt8](repeating: 0, count: 512 * 1024)
    private var indices: MTLBuffer?
    private var depth: MTLTexture?
    private var pending: MTLCommandBuffer?

    init(reduced: Bool) throws {
        guard let gpu = MTLCreateSystemDefaultDevice(), let queue = gpu.makeCommandQueue(),
              let vertices = gpu.makeBuffer(length: 4 * 1024 * 1024, options: .storageModeShared)
        else { throw Failure("A Metal graphics device is required.") }
        device = gpu
        self.queue = queue
        self.vertices = vertices
        let library = try gpu.makeLibrary(source: shader, options: nil)
        let desc = MTLRenderPipelineDescriptor()
        desc.vertexFunction = library.makeFunction(name: "project")
        desc.fragmentFunction = library.makeFunction(name: "surface")
        desc.depthAttachmentPixelFormat = .depth32Float
        let color = desc.colorAttachments[0]!
        color.pixelFormat = .bgra8Unorm
        mesh = try gpu.makeRenderPipelineState(descriptor: desc)
        desc.fragmentFunction = library.makeFunction(name: "grain")
        color.isBlendingEnabled = true
        color.sourceRGBBlendFactor = .sourceAlpha
        color.destinationRGBBlendFactor = .oneMinusSourceAlpha
        color.sourceAlphaBlendFactor = .one
        color.destinationAlphaBlendFactor = .oneMinusSourceAlpha
        dust = try gpu.makeRenderPipelineState(descriptor: desc)
        let z = MTLDepthStencilDescriptor()
        z.depthCompareFunction = .lessEqual
        z.isDepthWriteEnabled = true
        guard let write = gpu.makeDepthStencilState(descriptor: z) else { throw Failure("Missing depth buffer.") }
        writeDepth = write
        z.isDepthWriteEnabled = false
        guard let test = gpu.makeDepthStencilState(descriptor: z) else { throw Failure("Missing depth test.") }
        testDepth = test
        handle = rs_open(reduced ? 1 : 0)
        guard handle != 0 else { throw Failure("Could not start the plate simulation.") }
    }

    deinit { rs_close(handle) }

    private func grid(_ side: Int) throws -> MTLBuffer {
        let count = (side - 1) * (side - 1) * 6
        let length = count * MemoryLayout<UInt32>.stride
        if let indices, indices.length == length { return indices }
        guard let buffer = device.makeBuffer(length: length, options: .storageModeShared)
        else { throw Failure("Could not allocate the plate mesh.") }
        let out = buffer.contents().bindMemory(to: UInt32.self, capacity: count)
        var offset = 0
        for y in 0..<(side - 1) {
            for x in 0..<(side - 1) {
                let i = y * side + x
                for n in [i, i + 1, i + side, i + 1, i + side + 1, i + side] {
                    out[offset] = UInt32(n)
                    offset += 1
                }
            }
        }
        indices = buffer
        return buffer
    }

    func draw(into target: MTLTexture, size: CGSize, exporting: Bool = false,
              present: CAMetalDrawable? = nil) throws -> Frame {
        pending?.waitUntilCompleted()
        if let error = pending?.error { throw error }
        let floats = vertices.length / MemoryLayout<Float>.stride
        let count = rs_frame(handle, vertices.contents().assumingMemoryBound(to: Float.self),
                             floats, &metadata, metadata.count, exporting ? 1 : 0)
        guard count > 0, count <= metadata.count else { throw Failure("Could not read the plate geometry.") }
        let frame = try JSONDecoder().decode(Frame.self, from: Data(metadata.prefix(Int(count))))
        let n = frame.side
        guard n >= 2, n <= floats / 8, frame.grains >= 0, frame.grains <= floats / 8 - n * n
        else { throw Failure("The plate geometry is outside the draw buffer.") }
        let grid = try grid(n)
        if depth?.width != target.width || depth?.height != target.height {
            let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .depth32Float,
                width: target.width, height: target.height, mipmapped: false)
            descriptor.storageMode = .private
            descriptor.usage = .renderTarget
            depth = device.makeTexture(descriptor: descriptor)
        }
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].clearColor = MTLClearColorMake(9.0 / 255, 11.0 / 255, 14.0 / 255, 1)
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].storeAction = .store
        pass.depthAttachment.texture = depth
        pass.depthAttachment.loadAction = .clear
        pass.depthAttachment.storeAction = .dontCare
        guard depth != nil, let command = queue.makeCommandBuffer(),
              let draw = command.makeRenderCommandEncoder(descriptor: pass)
        else { throw Failure("Could not start the Metal render pass.") }
        var view = SIMD3<Float>(Float(size.width), Float(size.height), Float(CGFloat(target.width) / size.width))
        draw.setVertexBytes(&view, length: MemoryLayout.size(ofValue: view), index: 1)
        draw.setVertexBuffer(vertices, offset: 0, index: 0)
        draw.setRenderPipelineState(mesh)
        draw.setDepthStencilState(writeDepth)
        draw.drawIndexedPrimitives(type: .triangle, indexCount: grid.length / 4, indexType: .uint32,
                                   indexBuffer: grid, indexBufferOffset: 0)
        if frame.grains > 0 {
            draw.setRenderPipelineState(dust)
            draw.setDepthStencilState(testDepth)
            draw.drawPrimitives(type: .point, vertexStart: n * n, vertexCount: frame.grains)
        }
        draw.endEncoding()
        if let present { command.present(present) }
        command.commit()
        pending = command
        if present == nil {
            command.waitUntilCompleted()
            if let error = command.error { throw error }
        }
        return frame
    }

    func image(viewport: CGSize? = nil) throws -> (Frame, CGImage) {
        let size = viewport ?? CGSize(width: 3200, height: 3200)
        let w = Int(size.width), h = Int(size.height)
        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
        desc.usage = .renderTarget
        desc.storageMode = .shared
        let info = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
        guard let texture = device.makeTexture(descriptor: desc),
              let color = CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: color, bitmapInfo: info),
              let data = ctx.data else { throw Failure("Could not allocate the image.") }
        let frame = try draw(into: texture, size: size, exporting: viewport == nil)
        texture.getBytes(data, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        if viewport != nil { frame.paint(in: ctx, height: size.height) }
        guard let image = ctx.makeImage() else { throw Failure("Could not read the rendered image.") }
        return (frame, image)
    }

    func save() throws -> Data {
        var bytes = [UInt8](repeating: 0, count: 65536)
        let length = rs_save(handle, &bytes, bytes.count)
        guard length > 0, length <= bytes.count else { throw Failure("Could not save the experiment.") }
        return Data(bytes.prefix(Int(length)))
    }

    func open(_ file: URL) throws -> Bool {
        let reader = try FileHandle(forReadingFrom: file)
        defer { try? reader.close() }
        let data = try reader.read(upToCount: 65537) ?? Data()
        guard data.count <= 65536 else { throw Failure("Experiment exceeds 64 KiB.") }
        return data.withUnsafeBytes { rs_load(handle, $0.bindMemory(to: UInt8.self).baseAddress, $0.count) == 1 }
    }
}

extension CGImage {
    func writePNG(to url: URL) throws {
        let bytes = NSMutableData()
        guard let target = CGImageDestinationCreateWithData(bytes, UTType.png.identifier as CFString, 1, nil)
        else { throw Failure("Could not create a PNG.") }
        CGImageDestinationAddImage(target, self, nil)
        guard CGImageDestinationFinalize(target) else { throw Failure("Could not encode the image.") }
        try (bytes as Data).write(to: url, options: .atomic)
    }
}
