#import "mac.h"
#import <MediaPlayer/MediaPlayer.h>

typedef NS_ENUM(int64_t, PlasmaMedia) {
    PlasmaMediaToggle = 1,
    PlasmaMediaPlay,
    PlasmaMediaPause,
    PlasmaMediaStop,
    PlasmaMediaNext,
    PlasmaMediaPrevious,
};

static MPMediaItemArtwork *artwork;
static NSMutableDictionary *info;

static void on(MPRemoteCommand *command, PlasmaMedia media) {
    [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        plasma_post(PlasmaMailMedia, media, @[]);
        return MPRemoteCommandHandlerStatusSuccess;
    }];
}

void plasma_mac_media(void) {
    MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
    on(center.togglePlayPauseCommand, PlasmaMediaToggle);
    on(center.playCommand, PlasmaMediaPlay);
    on(center.pauseCommand, PlasmaMediaPause);
    on(center.stopCommand, PlasmaMediaStop);
    on(center.nextTrackCommand, PlasmaMediaNext);
    on(center.previousTrackCommand, PlasmaMediaPrevious);
    [center.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        double at = ((MPChangePlaybackPositionCommandEvent *)event).positionTime;
        plasma_post(PlasmaMailScrub, (int64_t)(MAX(at, 0) * 1000), @[]);
        return MPRemoteCommandHandlerStatusSuccess;
    }];
}

void plasma_mac_playing(const uint8_t *text, size_t length, uint64_t position, uint64_t duration, int32_t state, bool video) {
    @autoreleasepool {
        MPNowPlayingInfoCenter *center = MPNowPlayingInfoCenter.defaultCenter;
        if (state == 0) {
            info = nil;
            center.nowPlayingInfo = nil;
            center.playbackState = MPNowPlayingPlaybackStateStopped;
            return;
        }
        NSArray<NSString *> *parts = [plasma_text(text, length) componentsSeparatedByString:@"\0"];
        if (parts.count < 3) return;
        info = [@{
            MPMediaItemPropertyTitle : parts[0],
            MPMediaItemPropertyArtist : parts[1],
            MPMediaItemPropertyAlbumTitle : parts[2],
            MPMediaItemPropertyPlaybackDuration : @(duration / 1000.0),
            MPNowPlayingInfoPropertyElapsedPlaybackTime : @(position / 1000.0),
            MPNowPlayingInfoPropertyPlaybackRate : @(state == 1 ? 1.0 : 0.0),
            MPNowPlayingInfoPropertyMediaType : @(video ? MPNowPlayingInfoMediaTypeVideo : MPNowPlayingInfoMediaTypeAudio),
        } mutableCopy];
        if (artwork) info[MPMediaItemPropertyArtwork] = artwork;
        center.nowPlayingInfo = info;
        center.playbackState = state == 1 ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
    }
}

void plasma_mac_playing_art(const uint8_t *rgba, size_t length, uint32_t w, uint32_t h) {
    @autoreleasepool {
        artwork = nil;
        if (w && h && length >= (size_t)w * h * 4) {
            CFDataRef data = CFDataCreate(NULL, rgba, (CFIndex)((size_t)w * h * 4));
            CGDataProviderRef provider = CGDataProviderCreateWithCFData(data);
            CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
            CGImageRef image = CGImageCreate(w, h, 8, 32, (size_t)w * 4, space, (uint32_t)kCGImageAlphaNoneSkipLast | (uint32_t)kCGBitmapByteOrder32Big, provider, NULL, false, kCGRenderingIntentDefault);
            NSSize size = NSMakeSize(w, h);
            NSImage *picture = [[NSImage alloc] initWithCGImage:image size:size];
            artwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:size requestHandler:^NSImage *(CGSize want) { return picture; }];
            CGImageRelease(image);
            CGColorSpaceRelease(space);
            CGDataProviderRelease(provider);
            CFRelease(data);
        }
        if (!info) return;
        info[MPMediaItemPropertyArtwork] = artwork;
        MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = info;
    }
}
