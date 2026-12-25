#import "host.h"
#import "ring.h"
#import <AVFoundation/AVFoundation.h>
#import <CoreAudio/CoreAudio.h>

static Ring input;
static AudioQueueRef queue;
static ExtAudioFileRef wav;
static float *block;
static UInt32 blockFrames;
static AudioDeviceID active;
static double activeRate;
static bool changed = true, sleeping;
static NSArray<NSNumber *> *devices;
static _Atomic bool failed;

static const AudioObjectPropertyAddress defaults[] = {
    {kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal, 0},
    {kAudioHardwarePropertyDefaultInputDevice, kAudioObjectPropertyScopeGlobal, 0},
};
static const AudioObjectPropertyAddress format[] = {
    {kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, 0},
    {kAudioDevicePropertyDeviceIsAlive, kAudioObjectPropertyScopeGlobal, 0},
    {kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeInput, 0},
};

static void refresh(void) {
    changed = true;
    unison_wake();
}

static AudioObjectPropertyListenerBlock const listener = ^(UInt32 count, const AudioObjectPropertyAddress *properties) {
    refresh();
};

static void watch(AudioObjectID id, const AudioObjectPropertyAddress *property, bool enabled) {
    if (enabled) AudioObjectAddPropertyListenerBlock(id, property, dispatch_get_main_queue(), listener);
    else AudioObjectRemovePropertyListenerBlock(id, property, dispatch_get_main_queue(), listener);
}

void unison_watch(bool enabled) {
    for (size_t i = 0; i < sizeof(defaults) / sizeof(*defaults); i++)
        watch(kAudioObjectSystemObject, defaults + i, enabled);
}

bool unison_changed(void) {
    if (sleeping) return false;
    if (atomic_exchange(&failed, false)) {
        unison_rest();
        changed = true;
    }
    bool dirty = changed;
    changed = false;
    return dirty;
}

static bool get(AudioObjectID id, AudioObjectPropertySelector key, void *value, UInt32 size) {
    AudioObjectPropertyAddress address = {key, kAudioObjectPropertyScopeGlobal, 0};
    return AudioObjectGetPropertyData(id, &address, 0, NULL, &size, value) == noErr;
}

static NSString *label(AudioDeviceID device, AudioObjectPropertySelector key) {
    CFStringRef value = NULL;
    if (!get(device, key, &value, sizeof(value))) return nil;
    return CFBridgingRelease(value);
}

static UInt32 channels(AudioDeviceID device) {
    UInt32 size = 0, count = 0;
    AudioObjectPropertyAddress address = {kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeInput, 0};
    if (AudioObjectGetPropertyDataSize(device, &address, 0, NULL, &size) || !size) return 0;
    AudioBufferList *buffers = malloc(size);
    if (!buffers) return 0;
    if (!AudioObjectGetPropertyData(device, &address, 0, NULL, &size, buffers))
        for (UInt32 i = 0; i < buffers->mNumberBuffers; i++) count += buffers->mBuffers[i].mNumberChannels;
    free(buffers);
    return count;
}

size_t unison_devices(void) {
    @autoreleasepool {
        UInt32 size;
        NSMutableArray *list = [NSMutableArray new];
        if (!AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, defaults, 0, NULL, &size)) {
            AudioDeviceID *ids = malloc(size);
            if (ids && !AudioObjectGetPropertyData(kAudioObjectSystemObject, defaults, 0, NULL, &size, ids)) {
                for (size_t i = 0; i < size / sizeof(*ids); i++) {
                    UInt32 alive = 0;
                    if (get(ids[i], kAudioDevicePropertyDeviceIsAlive, &alive, sizeof(alive)) && alive && channels(ids[i]))
                        [list addObject:@(ids[i])];
                }
            }
            free(ids);
        }
        devices = list;
        return list.count;
    }
}

size_t unison_device(size_t index, bool uid, uint8_t *out, size_t capacity) {
    @autoreleasepool {
        return unison_copy(label(devices[index].unsignedIntValue, uid ? kAudioDevicePropertyDeviceUID : kAudioObjectPropertyName), out, capacity);
    }
}

bool unison_reopen(bool automatic) {
    @autoreleasepool {
        if (!active || ![devices containsObject:@(active)]) return true;
        AudioDeviceID device;
        if (automatic && (!get(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultInputDevice, &device, sizeof(device)) || device != active))
            return true;
        double rate;
        return !get(active, kAudioDevicePropertyNominalSampleRate, &rate, sizeof(rate)) ||
               rate != activeRate || channels(active) * sizeof(float) != input.stride;
    }
}

void unison_rest(void) {
    if (active) {
        for (size_t i = 0; i < sizeof(format) / sizeof(*format); i++) watch(active, format + i, false);
        active = 0;
    }
    if (queue) {
        AudioQueueStop(queue, true);
        AudioQueueDispose(queue, true);
        queue = NULL;
    }
    if (wav) {
        ExtAudioFileDispose(wav);
        wav = NULL;
        free(block);
        block = NULL;
    }
    free(input.samples);
    input.samples = NULL;
    atomic_store(&failed, false);
}

void unison_sleep(bool asleep) {
    sleeping = asleep;
    if (asleep) {
        unison_rest();
        unison_stop_tone();
    }
    refresh();
}

static void capture(void *ctx, AudioQueueRef q, AudioQueueBufferRef buffer, const AudioTimeStamp *time,
                    UInt32 packets, const AudioStreamPacketDescription *desc) {
    ring_write(&input, buffer->mAudioData, buffer->mAudioDataByteSize / input.stride);
    if (AudioQueueEnqueueBuffer(q, buffer, 0, NULL)) atomic_store(&failed, true);
}

size_t unison_drain(float *out, size_t capacity) {
    if (!input.samples) return 0;
    size_t n = input.stride / sizeof(float);
    return ring_read(&input, out, capacity / n) * n;
}

static bool prepare(double rate, UInt32 count, uint32_t *info) {
    if (!(rate >= 1000 && rate <= 768000) || !count || count > 4096) return false;
    blockFrames = (UInt32)round(rate / 60);
    if ((uint64_t)blockFrames * count > 1024 * 1024) return false;
    if (!ring_open(&input, blockFrames * 12, count)) return false;
    info[0] = (UInt32)round(rate);
    info[1] = count;
    info[2] = (UInt32)input.frames * count;
    return true;
}

enum { Live, Asking, Denied, Missing, Failed };

int32_t unison_listen(const uint8_t *bytes, size_t length, bool ask, uint32_t *info, size_t size) {
    @autoreleasepool {
        unison_rest();
        if (sleeping) return Missing;
        switch ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio]) {
            case AVAuthorizationStatusNotDetermined:
                if (ask) [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL ok) {
                    dispatch_async(dispatch_get_main_queue(), ^{ refresh(); });
                }];
                return Asking;
            case AVAuthorizationStatusAuthorized: break;
            default: return Denied;
        }
        NSString *wanted = [[NSString alloc] initWithBytes:bytes length:length encoding:NSUTF8StringEncoding];
        AudioDeviceID device = 0;
        if (!length) get(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultInputDevice, &device, sizeof(device));
        else for (NSNumber *id in devices)
            if ([label(id.unsignedIntValue, kAudioDevicePropertyDeviceUID) isEqualToString:wanted]) {
                device = id.unsignedIntValue;
                break;
            }
        NSString *uid = device ? label(device, kAudioDevicePropertyDeviceUID) : nil;
        UInt32 count = device ? channels(device) : 0;
        if (!uid || !count) return Missing;
        double rate;
        if (size < 3 || !get(device, kAudioDevicePropertyNominalSampleRate, &rate, sizeof(rate)) || !prepare(rate, count, info)) return Failed;
        active = device;
        activeRate = rate;
        for (size_t i = 0; i < sizeof(format) / sizeof(*format); i++) watch(active, format + i, true);
        AudioStreamBasicDescription stream = pcm(rate, count);
        CFStringRef key = (__bridge CFStringRef)uid;
        OSStatus error = AudioQueueNewInput(&stream, capture, NULL, NULL, NULL, 0, &queue);
        if (!error) error = AudioQueueSetProperty(queue, kAudioQueueProperty_CurrentDevice, &key, sizeof(key));
        for (int i = 0; !error && i < 4; i++) {
            AudioQueueBufferRef buffer;
            error = AudioQueueAllocateBuffer(queue, (blockFrames / 2) * stream.mBytesPerFrame, &buffer);
            if (!error) error = AudioQueueEnqueueBuffer(queue, buffer, 0, NULL);
        }
        if (!error) error = AudioQueueStart(queue, NULL);
        if (!error) return Live;
        unison_rest();
        if (error == kAudioQueueErr_CannotStartYet)
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 250 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{ refresh(); });
        return Failed;
    }
}

bool unison_wav(const uint8_t *path, size_t length, uint32_t *info, size_t size) {
    @autoreleasepool {
        NSString *name = [[NSString alloc] initWithBytes:path length:length encoding:NSUTF8StringEncoding];
        if (!name.length || size < 3 || ExtAudioFileOpenURL((__bridge CFURLRef)[NSURL fileURLWithPath:name], &wav)) return false;
        AudioStreamBasicDescription file;
        UInt32 bytes = sizeof(file);
        if (ExtAudioFileGetProperty(wav, kExtAudioFileProperty_FileDataFormat, &bytes, &file) ||
            !prepare(file.mSampleRate, file.mChannelsPerFrame, info)) return false;
        AudioStreamBasicDescription stream = pcm(file.mSampleRate, file.mChannelsPerFrame);
        if (ExtAudioFileSetProperty(wav, kExtAudioFileProperty_ClientDataFormat, sizeof(stream), &stream)) return false;
        block = calloc(blockFrames, input.stride);
        return block != NULL;
    }
}

int32_t unison_feed(void) {
    UInt32 n = blockFrames;
    AudioBufferList list = {1, {{(UInt32)(input.stride / sizeof(float)), (UInt32)(n * input.stride), block}}};
    if (ExtAudioFileRead(wav, &n, &list) || ring_write(&input, block, n) != n) return -1;
    return n;
}
