#import <AudioToolbox/AudioToolbox.h>
#include <assert.h>

static bool report_wrong_position;

static OSStatus test_tell(ExtAudioFileRef file, SInt64 *position) {
    OSStatus status = ExtAudioFileTell(file, position);
    if (!status && report_wrong_position) ++*position;
    return status;
}

#define ExtAudioFileTell test_tell
#import "../decode.m"
#undef ExtAudioFileTell

static const uint8_t recording[] = {
    'f', 'L', 'a', 'C', 0, 0, 0, 34,
    16, 0, 16, 0, 0, 0, 11, 0, 0, 11,
    11, 184, 0, 240, 0, 0, 96, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    131, 0, 0, 36,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16, 0,
    0, 0, 0, 0, 0, 0, 32, 0, 0, 0, 0, 0, 0, 0, 0, 22, 16, 0,
    255, 248, 202, 8, 0, 40, 0, 1, 0, 128, 184,
    255, 248, 202, 8, 1, 47, 0, 2, 0, 230, 192,
    255, 248, 202, 8, 2, 38, 0, 3, 0, 212, 75,
    255, 248, 202, 8, 3, 33, 0, 4, 0, 42, 48,
    255, 248, 202, 8, 4, 52, 0, 5, 0, 41, 94,
    255, 248, 202, 8, 5, 51, 0, 6, 0, 79, 38,
};

enum { INTACT, EXTRA_FRAME, RESAMPLED, RESAMPLED_REFERENCE, NO_INDEX = 42, WRONG_SAMPLE = 70, HUGE_OFFSET = 72, WRONG_OFFSET = 79 };

static uint16_t checksum(const uint8_t *p, size_t n, uint16_t polynomial) {
    uint16_t crc = 0;
    for (size_t i = 0; i < n; ++i) {
        crc ^= p[i] << 8;
        for (int j = 0; j < 8; ++j) crc = (crc << 1) ^ (crc & 0x8000 ? polynomial : 0);
    }
    return crc;
}

static void resampled_recording(int fd, bool indexed) {
    uint8_t data[4096];
    size_t n = 82;
    memcpy(data, recording, n);
    data[17] = 14;
    OSWriteBigInt64(data, 18, (44100ULL << 44) | (15ULL << 36) | (273 * 4096 + 580));
    if (!indexed) data[42] = 0x81;
    for (unsigned i = 0; i <= 273; ++i) {
        if (i == 147) {
            OSWriteBigInt64(data, 64, i * 4096);
            OSWriteBigInt64(data, 72, n - 82);
        }
        uint8_t *p = data + n;
        OSWriteBigInt32(p, 0, i == 273 ? 0xfff87908 : 0xfff8c908);
        size_t k = 4;
        if (i >= 128) p[k++] = 0xc0 | (i >> 6);
        p[k++] = i < 128 ? i : 0x80 | (i & 63);
        if (i == 273) {
            OSWriteBigInt16(p, k, 579);
            k += 2;
        }
        p[k] = checksum(p, k, 0x0700) >> 8;
        p[k + 1] = 0;
        OSWriteBigInt16(p, k + 2, i * 97);
        OSWriteBigInt16(p, k + 4, checksum(p, k + 4, 0x8005));
        n += k + 6;
    }
    assert(write(fd, data, n) == (ssize_t)n);
}

static uint64_t open_recording(uint64_t start, size_t damage) {
    NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:@"seek.XXXXXX.flac"];
    char name[PATH_MAX];
    assert(strlcpy(name, path.fileSystemRepresentation, sizeof(name)) < sizeof(name));
    int fd = mkstemps(name, 5);
    assert(fd >= 0);
    uint8_t data[sizeof(recording)];
    memcpy(data, recording, sizeof(data));
    bool convert = damage == RESAMPLED || damage == RESAMPLED_REFERENCE;
    if (convert) {
        resampled_recording(fd, damage == RESAMPLED);
    } else if (damage == EXTRA_FRAME) {
        data[17] = 22;
        size_t third = sizeof(recording) - 3 * 11;
        assert(write(fd, data, third) == (ssize_t)third);
        assert(write(fd, data + third + 11, 11) == 11);
        assert(write(fd, data + third, 33) == 33);
    } else {
        if (damage == NO_INDEX) data[damage] = 0x81;
        else if (damage) data[damage] ^= 1;
        assert(write(fd, data, sizeof(data)) == sizeof(data));
    }
    close(fd);
    uint64_t h = plasma_audio_open((uint8_t *)name, strlen(name), start, false);
    assert(!unlink(name));
    assert(h > 1 && plasma_audio_length(h) == (convert ? 1217728 : 24576));
    return h;
}

static void compare(uint64_t start, size_t damage, SInt64 retry) {
    uint64_t a = open_recording(start, damage == RESAMPLED ? RESAMPLED_REFERENCE : NO_INDEX);
    uint64_t b = open_recording(start, damage);
    PlasmaSource *source = (__bridge PlasmaSource *)(void *)b;
    assert(!((__bridge PlasmaSource *)(void *)a).flac);
    bool indexed = (damage == RESAMPLED || !damage) && start >= 8192 && !report_wrong_position;
    assert(!!source.flac == indexed);
    if (retry) assert(!ExtAudioFileSeek(source.flac->decoder, retry));
    float x[1026], y[1026];
    assert(!plasma_audio_read(b, y, 0));
    uint64_t at = start;
    for (;;) {
        int64_t n = plasma_audio_read(a, x, 1026);
        assert(n >= 0 && n == plasma_audio_read(b, y, 1026));
        if (!n) break;
        assert(!memcmp(x, y, n * 8));
        at += n;
    }
    assert(at == plasma_audio_length(a));
    assert(!!source.flac == (indexed && !retry));
    plasma_audio_close(a);
    plasma_audio_close(b);
}

int main(void) {
    @autoreleasepool {
        compare(8191, INTACT, 0);
        compare(8192, INTACT, 0);
        compare(8193, INTACT, 0);
        compare(24575, INTACT, 0);
        compare(12000, INTACT, 16384);
        compare(24574, INTACT, 16383);
        uint64_t h = open_recording(12288, EXTRA_FRAME);
        assert(!((__bridge PlasmaSource *)(void *)h).flac);
        plasma_audio_close(h);
        compare(12000, WRONG_OFFSET, 0);
        compare(12000, HUGE_OFFSET, 0);
        compare(12000, WRONG_SAMPLE, 0);
        compare(1182961, RESAMPLED, 0);
        report_wrong_position = true;
        compare(12000, INTACT, 0);
    }
    return 0;
}
