import AVFoundation
import MetalKit
import ImageIO

private func upload(_ image: CGImage, _ device: MTLDevice) throws -> MTLTexture {
    let w = image.width, h = image.height
    let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
    desc.usage = .shaderRead
    let info = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
    guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w*4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info),
          let data = context.data, let texture = device.makeTexture(descriptor: desc)
    else { throw Failure("Not enough memory for this image.") }
    context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    texture.replace(region: MTLRegionMake2D(0,0,w,h), mipmapLevel: 0, withBytes: data, bytesPerRow: w*4)
    return texture
}

func picture(_ url: URL, _ device: MTLDevice) throws -> MTLTexture {
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 4096
    ]
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
        throw Failure("Cannot decode the selected image.")
    }
    return try upload(image, device)
}

final class Movie {
    private let reader: AVAssetReader
    private let output: AVAssetReaderTrackOutput
    private let range: CMTimeRange
    private var next: CMSampleBuffer?
    private var last: MTLTexture?
    private var origin: CMTime = .invalid
    private var index: Int64 = 0
    private let device: MTLDevice
    private let transform: CGAffineTransform
    private let context: CIContext

    init(_ url: URL, _ device: MTLDevice) async throws {
        let asset = AVURLAsset(url: url)
        guard let track = try await asset.loadTracks(withMediaType: .video).first else {
            throw Failure("No video track found.")
        }
        range = try await track.load(.timeRange)
        guard range.duration.isNumeric, range.duration > .zero else { throw Failure("Video has no duration.") }
        self.device = device
        transform = try await track.load(.preferredTransform)
        context = CIContext(mtlDevice: device)
        reader = try AVAssetReader(asset: asset)
        reader.timeRange = range
        output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
        ])
        output.alwaysCopiesSampleData = false
        output.supportsRandomAccess = true
        guard reader.canAdd(output) else { throw Failure("Cannot read this video format.") }
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? Failure("Cannot start the video decoder.") }
    }

    func frame(advance: Bool = true) throws -> MTLTexture {
        let current = CMTime(value: index, timescale: 60)
        if current >= range.duration {
            while next != nil { next = output.copyNextSampleBuffer() }
            guard reader.status == .reading else { throw reader.error ?? Failure("Video stopped decoding.") }
            output.reset(forReadingTimeRanges: [NSValue(timeRange: range)])
            index = 0
            origin = .invalid
        }
        if !origin.isValid {
            next = output.copyNextSampleBuffer()
            guard let sample = next else { throw reader.error ?? Failure("No video frame available.") }
            origin = sample.presentationTimeStamp
        }
        let now = origin + CMTime(value: index, timescale: 60)
        var selected: CMSampleBuffer?
        while let sample = next, sample.presentationTimeStamp <= now {
            selected = sample
            next = output.copyNextSampleBuffer()
        }
        if let error = reader.error { throw error }
        if advance { index += 1 }
        if let buffer = selected?.imageBuffer {
            let source = CIImage(cvPixelBuffer: buffer).transformed(by: transform)
            let rect = source.extent
            guard rect.width <= 8192 && rect.height <= 8192,
                  let image = context.createCGImage(source, from: rect) else { throw Failure("Cannot decode this video frame.") }
            last = try upload(image, device)
        }
        guard let last else { throw Failure("This video contains no readable frames.") }
        return last
    }
}
