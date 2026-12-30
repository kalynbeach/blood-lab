#pragma once
#import <AppKit/AppKit.h>
#import <AudioToolbox/AudioToolbox.h>

void unison_wake(void);
void unison_watch(bool enabled);
void unison_sleep(bool sleeping);
void unison_rest(void);
void unison_stop_tone(void);
size_t unison_copy(NSString *text, uint8_t *out, size_t capacity);

static inline AudioStreamBasicDescription pcm(double rate, UInt32 channels) {
    return (AudioStreamBasicDescription){
        .mSampleRate = rate,
        .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kAudioFormatFlagsNativeFloatPacked,
        .mFramesPerPacket = 1,
        .mBytesPerPacket = channels * sizeof(float),
        .mBytesPerFrame = channels * sizeof(float),
        .mChannelsPerFrame = channels,
        .mBitsPerChannel = 32,
    };
}
