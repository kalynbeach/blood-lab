#import <Foundation/Foundation.h>
#import <Metal/Metal.h>

static id<MTLRenderPipelineState> pipeline;
static id<MTLCommandQueue> queue;

int32_t plasma_light_compile(const void *source, size_t length) {
    @autoreleasepool {
        id<MTLDevice> device = MTLCreateSystemDefaultDevice();
        NSString *msl = [[NSString alloc] initWithBytes:source length:length encoding:NSUTF8StringEncoding];
        MTLCompileOptions *options = [MTLCompileOptions new];
        options.mathMode = MTLMathModeSafe;
        NSError *error = nil;
        id<MTLLibrary> library = [device newLibraryWithSource:msl options:options error:&error];
        if (!library) { fprintf(stderr, "%s\n", error.localizedDescription.UTF8String); return 0; }
        MTLRenderPipelineDescriptor *desc = [MTLRenderPipelineDescriptor new];
        desc.vertexFunction = [library newFunctionWithName:@"shader_vs"];
        desc.fragmentFunction = [library newFunctionWithName:@"shader_fs"];
        desc.colorAttachments[0].pixelFormat = MTLPixelFormatRGBA8Unorm;
        pipeline = [device newRenderPipelineStateWithDescriptor:desc error:&error];
        if (!pipeline) { fprintf(stderr, "%s\n", error.localizedDescription.UTF8String); return 0; }
        queue = [device newCommandQueue];
        return 1;
    }
}

int32_t plasma_light_draw(const void *frame, size_t frameSize, const void *params, size_t paramSize, float *times, size_t samples, uint8_t *pixels, size_t pixelSize) {
    @autoreleasepool {
        const float *size = frame;
        NSUInteger w = size[0], h = size[1];
        if (pixelSize != w * h * 4) return 0;
        MTLTextureDescriptor *desc = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm width:w height:h mipmapped:NO];
        desc.storageMode = MTLStorageModePrivate;
        desc.usage = MTLTextureUsageRenderTarget;
        id<MTLTexture> target = [queue.device newTextureWithDescriptor:desc];
        id<MTLBuffer> controls = [queue.device newBufferWithBytes:params length:paramSize options:MTLResourceStorageModeShared];
        id<MTLBuffer> read = [queue.device newBufferWithLength:pixelSize options:MTLResourceStorageModeShared];
        for (size_t i = 0; i < samples; i++) {
            @autoreleasepool {
                id<MTLCommandBuffer> command = [queue commandBuffer];
                MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
                pass.colorAttachments[0].texture = target;
                pass.colorAttachments[0].loadAction = MTLLoadActionDontCare;
                pass.colorAttachments[0].storeAction = MTLStoreActionStore;
                id<MTLRenderCommandEncoder> encoder = [command renderCommandEncoderWithDescriptor:pass];
                [encoder setRenderPipelineState:pipeline];
                [encoder setFragmentBytes:frame length:frameSize atIndex:0];
                [encoder setFragmentBuffer:controls offset:0 atIndex:1];
                [encoder drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
                [encoder endEncoding];
                [command commit];
                [command waitUntilCompleted];
                if (command.status != MTLCommandBufferStatusCompleted) {
                    fprintf(stderr, "%s\n", command.error.localizedDescription.UTF8String);
                    return 0;
                }
                times[i] = (command.GPUEndTime - command.GPUStartTime) * 1000;
            }
        }
        id<MTLCommandBuffer> command = [queue commandBuffer];
        id<MTLBlitCommandEncoder> blit = [command blitCommandEncoder];
        [blit copyFromTexture:target sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0, 0, 0) sourceSize:MTLSizeMake(w, h, 1)
                     toBuffer:read destinationOffset:0 destinationBytesPerRow:w * 4 destinationBytesPerImage:pixelSize];
        [blit endEncoding];
        [command commit];
        [command waitUntilCompleted];
        if (command.status != MTLCommandBufferStatusCompleted || !read.contents) {
            fprintf(stderr, "Metal readback failed: %s\n", command.error.localizedDescription.UTF8String ?: "missing pixels");
            return 0;
        }
        memcpy(pixels, read.contents, pixelSize);
        return 1;
    }
}
