#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include "flac.h"

@interface PlasmaSource : NSObject
@property(nonatomic) ExtAudioFileRef file;
@property(nonatomic) FlacStream *flac;
@property(nonatomic) float *discrete;
@property(nonatomic) UInt32 channels;
@property(nonatomic) double rate;
@property(nonatomic) int64_t length;
@property(nonatomic) int64_t remaining;
@property(nonatomic) AVAssetReader *reader;
@property(nonatomic) AVAssetReaderTrackOutput *output;
@property(nonatomic) CMSampleBufferRef pending;
@property(nonatomic) size_t offset;
@property(nonatomic) int64_t skip;
@property(nonatomic) int64_t start;
@property(nonatomic) BOOL placed;
@end

@implementation PlasmaSource
- (void)dealloc {
    if (_file) ExtAudioFileDispose(_file);
    flac_close(_flac);
    free(_discrete);
    if (_pending) CFRelease(_pending);
    [_reader cancelReading];
}
@end

static void trim_mp3(PlasmaSource *s, NSURL *url, SInt64 frames, UInt32 packet) {
    AudioFileID file;
    UInt32 size = sizeof(file);
    if (!packet || ExtAudioFileGetProperty(s.file, kExtAudioFileProperty_AudioFile, &size, &file)) return;
    AudioFilePacketTableInfo table;
    size = sizeof(table);
    if (!AudioFileGetProperty(file, kAudioFilePropertyPacketTableInfo, &size, &table)) return;
    SInt64 offset;
    size = sizeof(offset);
    if (AudioFileGetProperty(file, kAudioFilePropertyDataOffset, &size, &offset) || offset <= 0) return;
    uint8_t header[2048];
    size_t length = MIN((uint64_t)offset, sizeof(header));
    int fd = open(url.fileSystemRepresentation, O_RDONLY);
    if (fd < 0) return;
    ssize_t n = pread(fd, header, length, offset - length);
    close(fd);
    if (n != (ssize_t)length) return;
    for (size_t i = 0; i + 12 <= length; ++i) {
        const uint8_t *tag = header + i;
        if (memcmp(tag, "Info", 4) && memcmp(tag, "Xing", 4)) continue;
        uint32_t flags = OSReadBigInt32(tag, 4);
        if (!(flags & 1) || (flags & ~15u) || (int64_t)OSReadBigInt32(tag, 8) * packet != frames) continue;
        size_t base = i + 12 + ((flags & 2) ? 4 : 0) + ((flags & 4) ? 100 : 0) + ((flags & 8) ? 4 : 0);
        if (base + 24 > length || (memcmp(header + base, "LAME", 4) && memcmp(header + base, "Lavc", 4))) continue;
        const uint8_t *p = header + base + 21;
        int delay = (p[0] << 4) | (p[1] >> 4);
        int padding = ((p[1] & 15) << 8) | p[2];
        if (delay + padding >= frames) return;
        s.skip = llround(delay * 48000.0 / s.rate);
        s.length = llround((frames - delay - padding) * 48000.0 / s.rate);
        s.remaining = MAX(0, s.length - s.start);
        return;
    }
}

static BOOL has_layout(ExtAudioFileRef file) {
    UInt32 bytes = 0;
    AudioChannelLayout layout = {0};
    if (ExtAudioFileGetPropertyInfo(file, kExtAudioFileProperty_FileChannelLayout, &bytes, NULL)) return NO;
    if (bytes > sizeof(layout)) return YES;
    if (!bytes || ExtAudioFileGetProperty(file, kExtAudioFileProperty_FileChannelLayout, &bytes, &layout)) return NO;
    return layout.mChannelLayoutTag || layout.mNumberChannelDescriptions;
}

static BOOL open_audio(PlasmaSource *s, NSURL *url, const struct stat *info) {
    ExtAudioFileRef file;
    if (ExtAudioFileOpenURL((__bridge CFURLRef)url, &file)) return NO;
    s.file = file;
    AudioStreamBasicDescription src;
    SInt64 frames;
    UInt32 size = sizeof(src);
    if (ExtAudioFileGetProperty(file, kExtAudioFileProperty_FileDataFormat, &size, &src) ||
        !isfinite(src.mSampleRate) || src.mSampleRate <= 0 || !src.mChannelsPerFrame) return NO;
    size = sizeof(frames);
    AudioStreamBasicDescription format = {
        .mSampleRate = 48000, .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kAudioFormatFlagsNativeFloatPacked,
        .mBytesPerPacket = 8, .mFramesPerPacket = 1, .mBytesPerFrame = 8,
        .mChannelsPerFrame = 2, .mBitsPerChannel = 32,
    };
    if (src.mChannelsPerFrame > 2 && !has_layout(file)) {
        if (src.mChannelsPerFrame > UINT16_MAX) return NO;
        s.channels = src.mChannelsPerFrame;
        s.discrete = malloc(65536 * sizeof(float));
        if (!s.discrete) return NO;
        format.mChannelsPerFrame = s.channels;
        format.mBytesPerPacket = format.mBytesPerFrame = s.channels * sizeof(float);
    }
    if (ExtAudioFileGetProperty(file, kExtAudioFileProperty_FileLengthFrames, &size, &frames) ||
        ExtAudioFileSetProperty(file, kExtAudioFileProperty_ClientDataFormat, sizeof(format), &format)) return NO;
    if (src.mChannelsPerFrame > 2 && !s.discrete) {
        AudioConverterRef converter;
        size = sizeof(converter);
        UInt32 mix = 1;
        CFArrayRef config = NULL;
        if (ExtAudioFileGetProperty(file, kExtAudioFileProperty_AudioConverter, &size, &converter) ||
            !converter || AudioConverterSetProperty(converter, kAudioConverterPropertyPerformDownmix, sizeof(mix), &mix) ||
            ExtAudioFileSetProperty(file, kExtAudioFileProperty_ConverterConfig, sizeof(config), &config)) return NO;
    }
    s.rate = src.mSampleRate;
    s.length = llround(frames * 48000.0 / s.rate);
    s.remaining = -1;
    if (src.mFormatID == kAudioFormatMPEGLayer3) trim_mp3(s, url, frames, src.mFramesPerPacket);
    if (s.start && s.start < s.length) {
        SInt64 target = llround(s.start * s.rate / 48000.0);
        if (ExtAudioFileSeek(file, target)) return NO;
        if (src.mFormatID == kAudioFormatFLAC && src.mChannelsPerFrame <= 2)
            s.flac = flac_open(url.fileSystemRepresentation, info, src, frames, target, format);
    }
    return s.length >= 0;
}

static AVAssetTrack *first_track(AVURLAsset *asset, AVMediaType type) {
    __block AVAssetTrack *track = nil;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    [asset loadTracksWithMediaType:type completionHandler:^(NSArray<AVAssetTrack *> *tracks, NSError *error) {
        (void)error;
        track = tracks.firstObject;
        dispatch_semaphore_signal(done);
    }];
    return dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) ? nil : track;
}

static BOOL open_video(PlasmaSource *s, NSURL *url) {
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
    AVAssetTrack *track = first_track(asset, AVMediaTypeAudio);
    if (!track && !first_track(asset, AVMediaTypeVideo)) return NO;
    CMTime duration = asset.duration;
    if (!CMTIME_IS_NUMERIC(duration)) return NO;
    s.length = CMTimeConvertScale(duration, 48000, kCMTimeRoundingMethod_RoundHalfAwayFromZero).value;
    if (s.length <= 0) return NO;
    s.remaining = MAX(0, s.length - s.start);
    if (!track || !s.remaining) return YES;
    s.reader = [AVAssetReader assetReaderWithAsset:asset error:nil];
    if (!s.reader) return NO;
    s.output = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:track outputSettings:@{
        AVFormatIDKey : @(kAudioFormatLinearPCM),
        AVSampleRateKey : @48000,
        AVNumberOfChannelsKey : @2,
        AVLinearPCMBitDepthKey : @32,
        AVLinearPCMIsFloatKey : @YES,
        AVLinearPCMIsBigEndianKey : @NO,
        AVLinearPCMIsNonInterleaved : @NO,
    }];
    s.output.alwaysCopiesSampleData = NO;
    if (![s.reader canAddOutput:s.output]) return NO;
    [s.reader addOutput:s.output];
    s.reader.timeRange = CMTimeRangeMake(CMTimeMake(s.start, 48000), kCMTimePositiveInfinity);
    return [s.reader startReading];
}

uint64_t plasma_audio_open(const uint8_t *path, size_t bytes, uint64_t start, bool video) {
    @autoreleasepool {
        if (!bytes || memchr(path, 0, bytes)) return 0;
        NSString *p = [[NSString alloc] initWithBytes:path length:bytes encoding:NSUTF8StringEncoding];
        if (!p.length || start > INT64_MAX) return 1;
        NSURL *url = [NSURL fileURLWithPath:p isDirectory:NO];
        struct stat info;
        if (stat(url.fileSystemRepresentation, &info)) return errno == ENOENT || errno == ENOTDIR ? 0 : 1;
        if (!S_ISREG(info.st_mode)) return 1;
        PlasmaSource *s = [PlasmaSource new];
        s.start = start;
        NSString *ext = url.pathExtension.lowercaseString;
        if (video || [ext isEqual:@"mp4"] || [ext isEqual:@"mov"] || [ext isEqual:@"m4v"]) {
            if (!open_video(s, url)) return 1;
        } else {
            if (!open_audio(s, url, &info)) return 1;
        }
        return (uint64_t)CFBridgingRetain(s);
    }
}

void plasma_audio_close(uint64_t handle) {
    if (handle > 1) @autoreleasepool {
        (void)CFBridgingRelease((void *)handle);
    }
}

uint64_t plasma_audio_length(uint64_t handle) {
    return ((__bridge PlasmaSource *)(void *)handle).length;
}

int64_t plasma_audio_read(uint64_t handle, float *out, size_t out_len) {
    if (handle <= 1 || out_len % 2 || out_len > UINT32_MAX / sizeof(float)) return -1;
    @autoreleasepool {
        PlasmaSource *a = (__bridge PlasmaSource *)(void *)handle;
        if (a.flac) {
            if (!out_len) return 0;
            UInt32 frames = (UInt32)(out_len / 2);
            AudioBufferList list = {1, {{2, frames * 8, out}}};
            OSStatus status = ExtAudioFileRead(a.flac->decoder, &frames, &list);
            if (!a.file) return status ? -1 : (int64_t)frames;
            SInt64 tolerance = a.rate == 44100 ? 1 : 0;
            if (!status && frames && (frames == out_len / 2 || a.length - a.start <= frames + tolerance)) {
                ExtAudioFileDispose(a.file);
                a.file = NULL;
                return frames;
            }
            flac_close(a.flac);
            a.flac = NULL;
        }
        if (a.discrete) {
            UInt32 channels = a.channels;
            UInt32 frames = (UInt32)MIN(out_len / 2, 65536 / channels);
            float *input = a.discrete;
            AudioBufferList list = {1, {{channels, frames * channels * 4, input}}};
            if (ExtAudioFileRead(a.file, &frames, &list)) return -1;
            for (UInt32 i = 0; i < frames; ++i, input += channels) {
                double center = 0;
                for (UInt32 j = 2; j < channels; ++j) center += input[j];
                out[2 * i] = (float)((2.0 * input[0] + center) / channels);
                out[2 * i + 1] = (float)((2.0 * input[1] + center) / channels);
            }
            return frames;
        }
        if (a.file) {
            if (!out_len || !a.remaining) return 0;
            for (;;) {
                UInt32 frames = (UInt32)(out_len / 2);
                if (a.skip) frames = MIN(frames, a.skip);
                else if (a.remaining > 0) frames = MIN(frames, a.remaining);
                AudioBufferList list = {1, {{2, frames * 8, out}}};
                if (ExtAudioFileRead(a.file, &frames, &list)) return -1;
                if (!frames) return 0;
                if (a.skip) {
                    a.skip -= frames;
                    continue;
                }
                if (a.remaining > 0) a.remaining -= frames;
                return frames;
            }
        }
        size_t want = MIN(out_len / 2, (size_t)a.remaining), got = 0;
        if (!a.reader) {
            memset(out, 0, want * 8);
            got = want;
        }
        while (got < want) {
            if (!a.pending) {
                a.pending = [a.output copyNextSampleBuffer];
                a.offset = 0;
                if (!a.pending) {
                    if (a.reader.status != AVAssetReaderStatusCompleted) return -1;
                    memset(out + got * 2, 0, (want - got) * 8);
                    got = want;
                    break;
                }
                if (!a.placed && CMSampleBufferGetNumSamples(a.pending) > 0) {
                    CMTime pts = CMTimeConvertScale(CMSampleBufferGetPresentationTimeStamp(a.pending), 48000, kCMTimeRoundingMethod_RoundHalfAwayFromZero);
                    a.skip = a.start - pts.value;
                    a.placed = YES;
                }
            }
            if (a.skip < 0) {
                size_t n = MIN(want - got, (size_t)-a.skip);
                memset(out + got * 2, 0, n * 2 * sizeof(float));
                a.skip += (int64_t)n;
                got += n;
                continue;
            }
            size_t frames = (size_t)CMSampleBufferGetNumSamples(a.pending);
            if (a.skip > 0) {
                size_t n = MIN(frames - a.offset, (size_t)a.skip);
                a.offset += n;
                a.skip -= (int64_t)n;
            }
            size_t n = MIN(frames - a.offset, want - got);
            if (n) {
                CMBlockBufferRef block = CMSampleBufferGetDataBuffer(a.pending);
                if (!block || CMBlockBufferCopyDataBytes(block, a.offset * 8, n * 8, out + got * 2) != noErr) return -1;
                a.offset += n;
                got += n;
            }
            if (a.offset >= frames) {
                CFRelease(a.pending);
                a.pending = NULL;
            }
        }
        a.remaining -= got;
        return (int64_t)got;
    }
}
