#import "mac.h"
#import <Metal/Metal.h>

typedef void (*PlasmaAfter)(void *, void *, void *, void *, uint32_t, uint32_t, float);
extern void blood_mac_set_post_pass(uint64_t host, PlasmaAfter after, void *context);

@interface PlasmaLight : NSObject
@property(nonatomic) id<MTLDevice> device;
@property(nonatomic) id<MTLRenderPipelineState> pipeline;
@property(atomic) id<MTLCommandQueue> shared;
@property(nonatomic) id<MTLCommandQueue> own;
@property(nonatomic) id<MTLTexture> target;
@property(nonatomic) id<MTLTexture> image;
@property(nonatomic) uint64_t watching;
@end
@implementation PlasmaLight
@end

static PlasmaLight *light_of(uint64_t light) { return (__bridge PlasmaLight *)(void *)(uintptr_t)light; }

static void learn(void *context, void *device, void *command, void *target, uint32_t w, uint32_t h, float scale) {
    PlasmaLight *light = (__bridge PlasmaLight *)context;
    if (!light.shared) light.shared = ((__bridge id<MTLCommandBuffer>)command).commandQueue;
}

uint64_t plasma_mac_light_open(const uint8_t *msl, size_t length) {
    @autoreleasepool {
        PlasmaLight *light = [PlasmaLight new];
        light.device = MTLCreateSystemDefaultDevice();
        if (!light.device) return 0;
        MTLCompileOptions *options = [MTLCompileOptions new];
        options.mathMode = MTLMathModeSafe;
        NSError *error = nil;
        id<MTLLibrary> library = [light.device newLibraryWithSource:plasma_text(msl, length) options:options error:&error];
        if (!library) {
            fprintf(stderr, "plasma: %s\n", error.localizedDescription.UTF8String);
            return 0;
        }
        MTLRenderPipelineDescriptor *pipeline = [MTLRenderPipelineDescriptor new];
        pipeline.vertexFunction = [library newFunctionWithName:@"shader_vs"];
        pipeline.fragmentFunction = [library newFunctionWithName:@"shader_fs"];
        pipeline.colorAttachments[0].pixelFormat = MTLPixelFormatRGBA8Unorm;
        light.pipeline = [light.device newRenderPipelineStateWithDescriptor:pipeline error:&error];
        if (!light.pipeline) {
            fprintf(stderr, "plasma: %s\n", error.localizedDescription.UTF8String);
            return 0;
        }
        light.own = [light.device newCommandQueue];
        return (uint64_t)(uintptr_t)CFBridgingRetain(light);
    }
}

void plasma_mac_light_watch(uint64_t handle, uint64_t host) {
    PlasmaLight *light = light_of(handle);
    light.watching = host;
    blood_mac_set_post_pass(host, learn, (__bridge void *)light);
}

void plasma_mac_light_close(uint64_t handle) {
    if (!handle) return;
    PlasmaLight *light = CFBridgingRelease((void *)(uintptr_t)handle);
    if (light.watching) blood_mac_set_post_pass(light.watching, NULL, NULL);
}

uint64_t plasma_mac_light_size(uint64_t handle, uint32_t w, uint32_t h) {
    @autoreleasepool {
        PlasmaLight *light = light_of(handle);
        MTLTextureDescriptor *texture = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm width:w height:h mipmapped:NO];
        texture.storageMode = MTLStorageModePrivate;
        texture.usage = MTLTextureUsageShaderRead | MTLTextureUsageRenderTarget | MTLTextureUsagePixelFormatView;
        id<MTLTexture> target = [light.device newTextureWithDescriptor:texture];
        id<MTLTexture> image = [target newTextureViewWithPixelFormat:MTLPixelFormatRGBA8Unorm_sRGB];
        if (!image) return 0;
        light.target = target;
        light.image = image;
        return (uint64_t)(uintptr_t)(__bridge void *)image;
    }
}

bool plasma_mac_light_draw(uint64_t handle, const uint8_t *frame, size_t frameSize, const uint8_t *params, size_t paramSize) {
    @autoreleasepool {
        PlasmaLight *light = light_of(handle);
        if (!light.target) return false;
        id<MTLCommandQueue> shared = light.shared;
        if (shared && light.watching) {
            blood_mac_set_post_pass(light.watching, NULL, NULL);
            light.watching = 0;
        }
        id<MTLCommandBuffer> command = [shared ?: light.own commandBuffer];
        MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
        pass.colorAttachments[0].texture = light.target;
        pass.colorAttachments[0].loadAction = MTLLoadActionDontCare;
        pass.colorAttachments[0].storeAction = MTLStoreActionStore;
        id<MTLRenderCommandEncoder> encoder = [command renderCommandEncoderWithDescriptor:pass];
        if (!encoder) return false;
        [encoder setRenderPipelineState:light.pipeline];
        [encoder setFragmentBytes:frame length:frameSize atIndex:0];
        if (paramSize) [encoder setFragmentBytes:params length:paramSize atIndex:1];
        [encoder drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
        [encoder endEncoding];
        [command commit];
        if (!shared) [command waitUntilCompleted];
        return shared || command.status == MTLCommandBufferStatusCompleted;
    }
}
