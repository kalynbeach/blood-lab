#include <AudioToolbox/AudioToolbox.h>
#include <CoreAudio/CoreAudio.h>
#include <math.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

enum { CAPACITY = 16384, UNREAD = 8192, HISTORY = 2048, CUT = 1440, RAMP = 240, HOLD = 4800 };
enum { SILENT, FAST, DEVICE };
static const uint64_t IDLE = 2000000000;
_Static_assert(ATOMIC_LLONG_LOCK_FREE == 2 && ATOMIC_INT_LOCK_FREE == 2 && ATOMIC_BOOL_LOCK_FREE == 2,
               "lock-free callback required");

typedef struct {
    AudioDeviceID id;
    Float64 rate;
    UInt32 source, transport;
} Route;

typedef struct {
    int mode;
    _Atomic bool claimed, playing, editing, reading, unplugged;
    _Atomic uint32_t volume;
    _Atomic uint64_t head, tail, limited, callbacks;
    _Atomic uint64_t samples[CAPACITY];
    uint8_t meter[CAPACITY];
    float overlap[CUT * 2];
    _Atomic float ceiling;
    unsigned old, fade, level, remaining;
    float gain, target;
    AudioUnit unit;
    Route route;
    uint64_t check, last_tick, last_callbacks, last_active, deadline;
    bool started;
} Output;

uint64_t plasma_audio_create(int mode) {
    Output *o = calloc(1, sizeof(*o));
    if (!o) return 0;
    o->mode = mode;
    o->target = o->gain = 1;
    o->level = 0;
    o->volume = 1000000;
    return (uint64_t)o;
}

bool plasma_audio_claim(uint64_t h) {
    return !atomic_exchange(&((Output *)h)->claimed, true);
}

uint64_t plasma_audio_played(uint64_t h) {
    return atomic_load(&((Output *)h)->tail);
}

uint64_t plasma_audio_room(uint64_t h) {
    Output *o = (Output *)h;
    uint64_t head = atomic_load(&o->head);
    return UNREAD - (head - atomic_load(&o->tail));
}

void plasma_audio_push(uint64_t h, const float *lr, size_t samples, const uint8_t *meter, size_t frames, float ceiling) {
    Output *o = (Output *)h;
    if (samples != frames * 2 || frames > plasma_audio_room(h)) abort();
    o->ceiling = ceiling;
    uint64_t head = atomic_load(&o->head);
    for (size_t i = 0; i < samples; i += 2) {
        uint64_t frame;
        o->meter[head % CAPACITY] = meter[i / 2];
        memcpy(&frame, lr + i, 8);
        atomic_store_explicit(&o->samples[head++ % CAPACITY], frame, memory_order_release);
    }
    atomic_store(&o->head, head);
}

static void sample(Output *o, uint64_t at, float *lr) {
    uint64_t frame = atomic_load_explicit(&o->samples[at % CAPACITY], memory_order_acquire);
    memcpy(lr, &frame, 8);
}

bool plasma_audio_limiting(uint64_t h) {
    Output *o = (Output *)h;
    uint64_t limited = atomic_load(&o->limited);
    return limited && atomic_load(&o->tail) < limited + HOLD;
}

bool plasma_audio_copy_heard(uint64_t h, float *lr, size_t samples) {
    if (samples != HISTORY * 2) return false;
    Output *o = (Output *)h;
    uint64_t tail = atomic_load(&o->tail);
    size_t count = tail < HISTORY ? tail : HISTORY;
    float snapshot[HISTORY * 2];
    memset(snapshot, 0, (HISTORY - count) * 8);
    for (size_t i = 0; i < count; ++i)
        sample(o, tail - count + i, snapshot + 2 * (HISTORY - count + i));
    if (atomic_load(&o->tail) - tail > CAPACITY - UNREAD - HISTORY) return false;
    memcpy(lr, snapshot, sizeof(snapshot));
    return true;
}

void plasma_audio_volume(uint64_t h, float volume) {
    atomic_store(&((Output *)h)->volume, (uint32_t)(fminf(1, fmaxf(0, volume)) * 1000000));
}

void plasma_audio_play(uint64_t h, bool play) {
    Output *o = (Output *)h;
    if (play && !o->started) {
        o->level = RAMP;
        o->gain = o->target = o->volume / 1000000.0f;
    }
    o->playing = play;
    if (play) {
        o->started = true;
        o->check = 0;
    }
}

static void edit(Output *o) {
    o->editing = true;
    while (o->reading) usleep(20);
}

uint64_t plasma_audio_cut(uint64_t h) {
    Output *o = (Output *)h;
    edit(o);
    uint64_t tail = o->tail;
    uint64_t pending = o->head - tail;
    if (o->level && pending && o->playing) {
        o->old = pending < CUT ? (unsigned)pending : CUT;
        for (unsigned i = 0; i < o->old; ++i) sample(o, tail + i, o->overlap + i * 2);
        o->fade = CUT;
    }
    o->head = tail;
    o->level = 0;
    o->playing = false;
    o->editing = false;
    return tail;
}

bool plasma_audio_retract(uint64_t h, uint64_t join) {
    Output *o = (Output *)h;
    edit(o);
    bool ok = o->tail <= join && join <= o->head;
    if (ok) o->head = join;
    o->editing = false;
    return ok;
}

static OSStatus render(void *context, AudioUnitRenderActionFlags *flags, const AudioTimeStamp *time,
                       UInt32 bus, UInt32 frames, AudioBufferList *data) {
    (void)flags; (void)time; (void)bus;
    if (!data || data->mNumberBuffers != 1 || !data->mBuffers[0].mData ||
        data->mBuffers[0].mDataByteSize < (size_t)frames * 8) return kAudio_ParamError;
    Output *o = context;
    float *lr = data->mBuffers[0].mData;
    memset(lr, 0, (size_t)frames * 8);
    o->reading = true;
    if (!o->editing) {
        bool playing = o->playing;
        uint64_t tail = o->tail, head = o->head;
        float ceiling = o->ceiling;
        uint64_t limited = o->limited;
        float target = o->volume / 1000000.0f;
        if (!o->level && !o->fade) {
            o->gain = o->target = target;
            o->remaining = 0;
        } else if (target != o->target) {
            o->target = target;
            o->remaining = RAMP;
        }
        for (unsigned i = 0; i < frames; ++i, lr += 2) {
            if (o->remaining) {
                o->gain += (o->target - o->gain) / o->remaining;
                --o->remaining;
            }
            if (tail < head && (playing || o->level)) {
                if (o->meter[tail % CAPACITY]) limited = tail + 1;
                sample(o, tail++, lr);
                if (!playing) --o->level;
                else if (o->level < RAMP) ++o->level;
                float gain = (float)o->level / RAMP;
                lr[0] *= gain;
                lr[1] *= gain;
            }
            if (o->fade) {
                unsigned at = CUT - o->fade--;
                if (at < o->old) {
                    float gain = (float)(o->old - at) / o->old;
                    lr[0] += gain * o->overlap[at * 2];
                    lr[1] += gain * o->overlap[at * 2 + 1];
                    float peak = fmaxf(fabsf(lr[0]), fabsf(lr[1]));
                    if (ceiling > 0 && peak > ceiling) {
                        double scale = (double)ceiling / peak;
                        lr[0] *= scale;
                        lr[1] *= scale;
                        limited = tail;
                    }
                }
            }
            lr[0] *= o->gain;
            lr[1] *= o->gain;
        }
        if (!playing && tail == head) o->level = 0;
        o->limited = limited;
        o->tail = tail;
        atomic_fetch_add_explicit(&o->callbacks, 1, memory_order_relaxed);
    }
    o->reading = false;
    data->mBuffers[0].mDataByteSize = frames * 8;
    return noErr;
}

static void stop_unit(Output *o) {
    if (!o->unit) return;
    AudioOutputUnitStop(o->unit);
    AudioUnitUninitialize(o->unit);
    AudioComponentInstanceDispose(o->unit);
    o->unit = NULL;
}

static bool start_unit(Output *o) {
    AudioComponentDescription desc = {
        kAudioUnitType_Output, kAudioUnitSubType_HALOutput, kAudioUnitManufacturer_Apple, 0, 0
    };
    AudioComponent component = AudioComponentFindNext(NULL, &desc);
    if (!component || AudioComponentInstanceNew(component, &o->unit)) return false;
    AURenderCallbackStruct callback = {render, o};
    AudioStreamBasicDescription format = {
        .mSampleRate = 48000, .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kAudioFormatFlagsNativeFloatPacked,
        .mBytesPerPacket = 8, .mFramesPerPacket = 1, .mBytesPerFrame = 8,
        .mChannelsPerFrame = 2, .mBitsPerChannel = 32,
    };
    if (AudioUnitSetProperty(o->unit, kAudioOutputUnitProperty_CurrentDevice,
            kAudioUnitScope_Global, 0, &o->route.id, sizeof(o->route.id)) ||
        AudioUnitSetProperty(o->unit, kAudioUnitProperty_StreamFormat,
            kAudioUnitScope_Input, 0, &format, sizeof(format)) ||
        AudioUnitSetProperty(o->unit, kAudioUnitProperty_SetRenderCallback,
            kAudioUnitScope_Input, 0, &callback, sizeof(callback)) ||
        AudioUnitInitialize(o->unit) || AudioOutputUnitStart(o->unit)) {
        stop_unit(o);
        return false;
    }
    return true;
}

static void property(AudioObjectID id, AudioObjectPropertySelector selector,
                     AudioObjectPropertyScope scope, void *out, UInt32 size) {
    AudioObjectPropertyAddress address = {selector, scope, kAudioObjectPropertyElementMain};
    AudioObjectGetPropertyData(id, &address, 0, NULL, &size, out);
}

static Route current_route(void) {
    Route r = {0};
    property(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice,
             kAudioObjectPropertyScopeGlobal, &r.id, sizeof(r.id));
    if (r.id) {
        property(r.id, kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, &r.rate, sizeof(r.rate));
        property(r.id, kAudioDevicePropertyDataSource, kAudioDevicePropertyScopeOutput, &r.source, sizeof(r.source));
        property(r.id, kAudioDevicePropertyTransportType, kAudioObjectPropertyScopeGlobal, &r.transport, sizeof(r.transport));
        AudioStreamID stream = 0;
        property(r.id, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeOutput, &stream, sizeof(stream));
        if (stream) {
            UInt32 type = 0;
            property(stream, kAudioStreamPropertyTerminalType, kAudioObjectPropertyScopeGlobal, &type, sizeof(type));
            if (type == kAudioStreamTerminalTypeHeadphones) r.source = type;
        }
    }
    return r;
}

static bool headphones(Route r) {
    return r.source == 'hdpn' || r.source == kAudioStreamTerminalTypeHeadphones ||
           r.transport == kAudioDeviceTransportTypeBluetooth ||
           r.transport == kAudioDeviceTransportTypeBluetoothLE;
}

static void change_route(Output *o, Route next) {
    stop_unit(o);
    if (headphones(o->route) && !headphones(next)) {
        o->playing = false;
        o->level = 0;
        o->fade = 0;
        o->unplugged = true;
    }
    o->route = next;
}

bool plasma_audio_unplugged(uint64_t h) {
    return atomic_exchange(&((Output *)h)->unplugged, false);
}

static void service_device(Output *o, uint64_t now) {
    if (now < o->check) return;
    o->check = now + 100000000;
    Route next = current_route();
    uint64_t callbacks = o->callbacks;
    if (callbacks != o->last_callbacks) {
        o->last_callbacks = callbacks;
        o->last_tick = now;
    }
    if (o->route.id != next.id || o->route.source != next.source || o->route.rate != next.rate ||
        (o->unit && now - o->last_tick > 1000000000)) change_route(o, next);
    if (o->playing) o->last_active = now;
    else if (o->unit && now - o->last_active > IDLE) stop_unit(o);
    if (!o->unit && o->playing && next.id && next.rate > 0 && start_unit(o)) o->last_tick = now;
}

void plasma_audio_pull(uint64_t h, float *lr, size_t samples) {
    Output *o = (Output *)h;
    AudioBufferList list = {1, {{2, (UInt32)samples * 4, lr}}};
    render(o, NULL, NULL, 0, (UInt32)(samples / 2), &list);
}

bool plasma_audio_tick(uint64_t h) {
    Output *o = (Output *)h;
    if (!o->started) return false;
    uint64_t now = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW);
    if (o->mode == DEVICE) {
        service_device(o, now);
        return false;
    }
    if (o->mode == SILENT && now < o->deadline) return false;
    if (!o->playing && !o->fade && !o->level) {
        o->deadline = 0;
        return false;
    }
    if (now > o->deadline + 50000000) o->deadline = now;
    o->deadline += 5000000;
    float lr[480];
    plasma_audio_pull(h, lr, 480);
    return o->mode == FAST && (o->head > o->tail || o->fade);
}

void plasma_audio_dispose(uint64_t h) {
    Output *o = (Output *)h;
    stop_unit(o);
    free(o);
}
