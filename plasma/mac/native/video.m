#import <AVFoundation/AVFoundation.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <VideoToolbox/VideoToolbox.h>
#import "mac.h"

enum { PLASMA_VIDEO_LOADING = 0, PLASMA_VIDEO_READY = 1, PLASMA_VIDEO_SEEKING = 2, PLASMA_VIDEO_FAILED = -1 };

@interface PlasmaVideo : NSObject
@property(nonatomic) AVPlayer *player;
@property(nonatomic) AVPlayerItem *item;
@property(nonatomic) AVPlayerItemVideoOutput *output;
@property(nonatomic) CVPixelBufferRef frame;
@property(nonatomic) CFStringRef turn;
@property(nonatomic) VTPixelRotationSessionRef turner;
@property(nonatomic) CVPixelBufferPoolRef upright;
@property(nonatomic) CMTime shown;
@property(nonatomic) uint64_t seekSerial;
@property(nonatomic) BOOL seeking;
@property(nonatomic) BOOL prepared;
@property(nonatomic) BOOL broken;
@end

@implementation PlasmaVideo
- (void)dealloc {
    if (_frame) CVPixelBufferRelease(_frame);
    if (_turner) {
        VTPixelRotationSessionInvalidate(_turner);
        CFRelease(_turner);
    }
    CVPixelBufferPoolRelease(_upright);
}
@end

static PlasmaVideo *video_of(uint64_t h) { return (__bridge PlasmaVideo *)(void *)(uintptr_t)h; }

static NSURL *url_of(const uint8_t *path, size_t len) {
    NSString *s = [[NSString alloc] initWithBytes:path length:len encoding:NSUTF8StringEncoding];
    return s.length ? [NSURL fileURLWithPath:s isDirectory:NO] : nil;
}

static CMTime ns_time(int64_t ns) { return CMTimeMake(ns, 1000000000); }

static int64_t time_ns(CMTime t) {
    if (!CMTIME_IS_NUMERIC(t)) return -1;
    return CMTimeConvertScale(t, 1000000000, kCMTimeRoundingMethod_RoundHalfAwayFromZero).value;
}

uint64_t plasma_mac_video_host_ns(void) { return (uint64_t)time_ns(CMClockGetTime(CMClockGetHostTimeClock())); }

uint64_t plasma_mac_video_open(const uint8_t *path, size_t path_len) {
    @autoreleasepool {
        static dispatch_once_t once;
        dispatch_once(&once, ^{
            VTRegisterSupplementalVideoDecoderIfAvailable(kCMVideoCodecType_VP9);
            VTRegisterSupplementalVideoDecoderIfAvailable(kCMVideoCodecType_AV1);
        });
        NSURL *url = url_of(path, path_len);
        if (!url) return 0;
        PlasmaVideo *v = [PlasmaVideo new];
        AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
        v.item = [AVPlayerItem playerItemWithAsset:asset];
        v.output = [[AVPlayerItemVideoOutput alloc] initWithPixelBufferAttributes:@{
            (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferMetalCompatibilityKey : @YES,
            (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
        }];
        v.output.suppressesPlayerRendering = YES;
        [v.item addOutput:v.output];
        v.shown = kCMTimeInvalid;
        v.player = [AVPlayer new];
        v.player.muted = YES;
        v.player.automaticallyWaitsToMinimizeStalling = NO;
        v.player.actionAtItemEnd = AVPlayerActionAtItemEndPause;
        [v.player replaceCurrentItemWithPlayerItem:v.item];
        return (uint64_t)(uintptr_t)CFBridgingRetain(v);
    }
}

void plasma_mac_video_close(uint64_t video) {
    if (!video) return;
    @autoreleasepool {
        PlasmaVideo *v = CFBridgingRelease((void *)(uintptr_t)video);
        [v.player pause];
        [v.item removeOutput:v.output];
        [v.player replaceCurrentItemWithPlayerItem:nil];
    }
}

static CFStringRef turn_of(CGAffineTransform t) {
    if (t.b > 0.5 && t.c < -0.5) return kVTRotation_CW90;
    if (t.b < -0.5 && t.c > 0.5) return kVTRotation_CCW90;
    if (t.a < -0.5 && t.d < -0.5) return kVTRotation_180;
    return NULL;
}

static bool prepare_turn(PlasmaVideo *v, size_t w, size_t h) {
    BOOL sideways = v.turn != kVTRotation_180;
    VTPixelRotationSessionRef session = NULL;
    CVPixelBufferPoolRef pool = NULL;
    if (VTPixelRotationSessionCreate(NULL, &session) == noErr &&
        VTSessionSetProperty(session, kVTPixelRotationPropertyKey_Rotation, v.turn) == noErr &&
        CVPixelBufferPoolCreate(NULL, NULL, (__bridge CFDictionaryRef)@{
            (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferWidthKey : @(sideways ? h : w),
            (id)kCVPixelBufferHeightKey : @(sideways ? w : h),
            (id)kCVPixelBufferMetalCompatibilityKey : @YES,
            (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
        }, &pool) == kCVReturnSuccess) {
        v.turner = session;
        v.upright = pool;
        return true;
    }
    if (session) {
        VTPixelRotationSessionInvalidate(session);
        CFRelease(session);
    }
    return false;
}

static CVPixelBufferRef upright(PlasmaVideo *v, CVPixelBufferRef source) CF_RETURNS_RETAINED {
    if (!v.turn) return source;
    CVPixelBufferRef turned = NULL;
    if (!v.broken && !v.turner) v.broken = !prepare_turn(v, CVPixelBufferGetWidth(source), CVPixelBufferGetHeight(source));
    if (!v.broken && CVPixelBufferPoolCreatePixelBuffer(NULL, v.upright, &turned) == kCVReturnSuccess &&
        VTPixelRotationSessionRotateImage(v.turner, source, turned) != noErr) {
        CVPixelBufferRelease(turned);
        turned = NULL;
    }
    CVPixelBufferRelease(source);
    return turned;
}

int32_t plasma_mac_video_state(uint64_t video) {
    if (!video) return PLASMA_VIDEO_FAILED;
    PlasmaVideo *v = video_of(video);
    if (v.broken || v.item.status == AVPlayerItemStatusFailed || v.player.status == AVPlayerStatusFailed) return PLASMA_VIDEO_FAILED;
    if (v.item.status != AVPlayerItemStatusReadyToPlay) return PLASMA_VIDEO_LOADING;
    if (!v.prepared) {
        v.prepared = YES;
        for (AVPlayerItemTrack *t in v.item.tracks) {
            if ([t.assetTrack.mediaType isEqualToString:AVMediaTypeAudio]) t.enabled = NO;
            if ([t.assetTrack.mediaType isEqualToString:AVMediaTypeVideo]) v.turn = turn_of(t.assetTrack.preferredTransform);
        }
    }
    if (v.item.presentationSize.width < 1) return PLASMA_VIDEO_FAILED;
    return v.seeking ? PLASMA_VIDEO_SEEKING : PLASMA_VIDEO_READY;
}

uint64_t plasma_mac_video_size(uint64_t video) {
    if (!video) return 0;
    CGSize s = video_of(video).item.presentationSize;
    return ((uint64_t)llround(s.width) << 32) | (uint64_t)llround(s.height);
}

int32_t plasma_mac_video_play(uint64_t video, int64_t item_ns, uint64_t host_ns) {
    if (!video) return 0;
    PlasmaVideo *v = video_of(video);
    if (v.item.status != AVPlayerItemStatusReadyToPlay) return 0;
    CMTime item = item_ns < 0 ? kCMTimeInvalid : ns_time(item_ns);
    CMTime host = host_ns == 0 ? kCMTimeInvalid : ns_time((int64_t)host_ns);
    [v.player setRate:1.0f time:item atHostTime:host];
    return 1;
}

int32_t plasma_mac_video_pause(uint64_t video) {
    if (!video) return 0;
    [video_of(video).player pause];
    return 1;
}

int32_t plasma_mac_video_seek(uint64_t video, int64_t item_ns, int64_t tolerance_ns) {
    if (!video) return 0;
    PlasmaVideo *v = video_of(video);
    if (v.item.status != AVPlayerItemStatusReadyToPlay || item_ns < 0) return 0;
    uint64_t serial = ++v.seekSerial;
    v.seeking = YES;
    CMTime tol = tolerance_ns < 0 ? kCMTimePositiveInfinity : ns_time(tolerance_ns);
    __weak PlasmaVideo *weak = v;
    [v.item seekToTime:ns_time(item_ns) toleranceBefore:tol toleranceAfter:tol completionHandler:^(BOOL finished) {
        (void)finished;
        dispatch_async(dispatch_get_main_queue(), ^{
            PlasmaVideo *s = weak;
            if (s && s.seekSerial == serial) s.seeking = NO;
        });
    }];
    return 1;
}

int64_t plasma_mac_video_position_ns(uint64_t video, uint64_t host_ns) {
    if (!video) return -1;
    PlasmaVideo *v = video_of(video);
    if (host_ns == 0) return time_ns(v.item.currentTime);
    return time_ns([v.output itemTimeForHostTime:(CFTimeInterval)host_ns / 1e9]);
}

uint64_t plasma_mac_video_frame(uint64_t video, uint64_t host_ns, int64_t *shown_ns, size_t shown_len) {
    if (!video) return 0;
    @autoreleasepool {
        PlasmaVideo *v = video_of(video);
        if (v.seeking) return 0;
        CMTime at = v.player.rate == 0 ? v.item.currentTime : [v.output itemTimeForHostTime:(CFTimeInterval)host_ns / 1e9];
        if (![v.output hasNewPixelBufferForItemTime:at]) return 0;
        CMTime shown = kCMTimeInvalid;
        CVPixelBufferRef pb = [v.output copyPixelBufferForItemTime:at itemTimeForDisplay:&shown];
        if (pb) pb = upright(v, pb);
        if (!pb) return 0;
        if (v.frame) CVPixelBufferRelease(v.frame);
        v.frame = pb;
        v.shown = shown;
        if (shown_len) shown_ns[0] = time_ns(shown);
        return (uint64_t)(uintptr_t)pb;
    }
}

