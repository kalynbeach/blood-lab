#import "host.h"

static AudioQueueRef playing;
static uint64_t current, ended;

uint32_t unison_output_rate(void) {
    AudioObjectPropertyAddress key = {kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, 0};
    AudioDeviceID device;
    UInt32 size = sizeof(device);
    if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &key, 0, NULL, &size, &device)) return 0;
    key.mSelector = kAudioDevicePropertyNominalSampleRate;
    double rate;
    size = sizeof(rate);
    if (AudioObjectGetPropertyData(device, &key, 0, NULL, &size, &rate) || !(rate >= 1000 && rate <= 768000)) return 0;
    return (uint32_t)round(rate);
}

void unison_stop_tone(void) {
    if (playing) {
        AudioQueueDispose(playing, true);
        playing = NULL;
        ended = current;
    }
}

void unison_hush(void) {
    if (!playing) return;
    AudioQueueRef old = playing;
    playing = NULL;
    uint64_t id = current;
    AudioQueueSetParameter(old, kAudioQueueParam_VolumeRampTime, 0.012f);
    AudioQueueSetParameter(old, kAudioQueueParam_Volume, 0);
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 45 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        AudioQueueDispose(old, true);
        if (id == current) {
            ended = current;
            unison_wake();
        }
    });
}

static void finish(void *ctx, AudioQueueRef q, AudioQueueBufferRef buffer) {
    AudioQueueStop(q, false);
}

static void running_changed(void *ctx, AudioQueueRef q, AudioQueuePropertyID key) {
    UInt32 running, size = sizeof(running);
    if (!AudioQueueGetProperty(q, key, &running, &size) && running) return;
    uint64_t id = (uintptr_t)ctx;
    dispatch_async(dispatch_get_main_queue(), ^{
        if (id == current && playing) {
            unison_stop_tone();
            unison_wake();
        }
    });
}

void unison_sound(uint64_t id, uint32_t rate, const float *samples, size_t count) {
    unison_hush();
    current = id;
    ended = 0;
    if (!count || !rate || count > UINT32_MAX / sizeof(float)) {
        ended = current;
        return;
    }
    AudioStreamBasicDescription stream = pcm(rate, 1);
    AudioQueueBufferRef buffer;
    UInt32 bytes = (UInt32)(count * sizeof(float));
    OSStatus error = AudioQueueNewOutput(&stream, finish, NULL, NULL, NULL, 0, &playing);
    if (!error) error = AudioQueueAddPropertyListener(playing, kAudioQueueProperty_IsRunning, running_changed, (void *)(uintptr_t)id);
    if (!error) error = AudioQueueAllocateBuffer(playing, bytes, &buffer);
    if (!error) {
        memcpy(buffer->mAudioData, samples, bytes);
        buffer->mAudioDataByteSize = bytes;
        error = AudioQueueEnqueueBuffer(playing, buffer, 0, NULL);
    }
    if (!error) error = AudioQueueStart(playing, NULL);
    if (error) {
        unison_stop_tone();
        ended = current;
    }
}

uint64_t unison_ended(void) {
    uint64_t result = ended;
    ended = 0;
    return result;
}
