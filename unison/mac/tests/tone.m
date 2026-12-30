#import "../native/host.h"
#include <assert.h>

void unison_wake(void) {}

static OSStatus offline(const AudioStreamBasicDescription *format, AudioQueueOutputCallback callback,
                        void *context, CFRunLoopRef loop, CFStringRef mode, UInt32 flags, AudioQueueRef *q) {
    OSStatus error = AudioQueueNewOutput(format, callback, context, loop, mode, flags, q);
    if (error) return error;
    return AudioQueueSetOfflineRenderFormat(*q, format, NULL);
}

#define AudioQueueNewOutput offline
#import "../native/tone.m"

static void settle(void) {
    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
}

static void fade(AudioQueueRef q, const float *replacement) {
    AudioQueueBufferRef out;
    assert(!AudioQueueAllocateBuffer(q, 2048 * sizeof(float), &out));
    AudioTimeStamp time = {.mFlags = kAudioTimeStampSampleTimeValid};
    assert(!AudioQueueOfflineRender(q, &time, out, 2048));
    float *samples = out->mAudioData;
    assert(samples[2047] == 0.25f);
    if (replacement) unison_sound(2, 48000, replacement, 48000);
    else unison_hush();
    time.mSampleTime += 2048;
    assert(!AudioQueueOfflineRender(q, &time, out, 2048));
    assert(out->mAudioDataByteSize == 2048 * sizeof(float));
    assert(samples[0] > 0.24f && samples[2047] == 0);
    for (int i = 1; i < 2048; i++) {
        assert(samples[i] <= samples[i-1]);
        assert(samples[i-1] - samples[i] < 0.001f);
    }
    settle();
}

int main(void) {
    @autoreleasepool {
        float samples[48000];
        for (size_t i = 0; i < 48000; i++) samples[i] = 0.25f;
        unison_sound(1, 48000, samples, 48000);
        fade(playing, samples);
        assert(!unison_ended());
        fade(playing, NULL);
        assert(unison_ended() == 2);
        assert(!unison_ended());

        unison_sound(3, 48000, samples, 48000);
        AudioQueueBufferRef out;
        assert(!AudioQueueAllocateBuffer(playing, 1024 * sizeof(float), &out));
        AudioTimeStamp time = {.mFlags = kAudioTimeStampSampleTimeValid};
        while (time.mSampleTime < 48000 + 1024) {
            assert(!AudioQueueOfflineRender(playing, &time, out, 1024));
            time.mSampleTime += 1024;
        }
        settle();
        assert(unison_ended() == 3);
        puts("Offline replacement, Hush and natural completion passed.");
    }
}
