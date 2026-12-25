#import "../decode.m"
#include <assert.h>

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

enum { INTACT, EXTRA_FRAME, NO_INDEX = 42, WRONG_SAMPLE = 70, HUGE_OFFSET = 72, WRONG_OFFSET = 79 };

static uint64_t open_recording(uint64_t start, size_t damage) {
    NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:@"seek.XXXXXX.flac"];
    char name[PATH_MAX];
    assert(strlcpy(name, path.fileSystemRepresentation, sizeof(name)) < sizeof(name));
    int fd = mkstemps(name, 5);
    assert(fd >= 0);
    uint8_t data[sizeof(recording)];
    memcpy(data, recording, sizeof(data));
    if (damage == EXTRA_FRAME) {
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
    assert(h > 1 && plasma_audio_length(h) == 24576);
    return h;
}

static void compare(uint64_t start, size_t damage, SInt64 retry) {
    uint64_t a = open_recording(start, NO_INDEX);
    uint64_t b = open_recording(start, damage);
    PlasmaSource *source = (__bridge PlasmaSource *)(void *)b;
    assert(!((__bridge PlasmaSource *)(void *)a).flac);
    assert(!!source.flac == (!damage && start >= 8192));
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
    assert(at == 24576);
    assert(!!source.flac == (!damage && start >= 8192 && !retry));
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
    }
    return 0;
}
