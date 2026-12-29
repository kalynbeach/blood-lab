#include "../output.c"
#include <assert.h>
#include <pthread.h>
#include <stdio.h>

enum { FRAMES = 128 * CAPACITY + 257 };
static _Atomic bool done;
static const uint8_t quiet[UNREAD];
static const float ceiling = 0.9660508632659912f;

static void *consume(void *context) {
    uint64_t h = (uint64_t)context;
    float lr[514];
    while (plasma_audio_played(h) < FRAMES) plasma_audio_pull(h, lr, 514);
    done = true;
    return NULL;
}

static void *produce(void *context) {
    uint64_t h = (uint64_t)context;
    float lr[1024];
    for (unsigned i = 0; i < FRAMES;) {
        size_t n = plasma_audio_room(h);
        if (n > 512) n = 512;
        if (n > FRAMES - i) n = FRAMES - i;
        for (size_t j = 0; j < n; ++j) {
            lr[2 * j] = ++i;
            lr[2 * j + 1] = -(float)i;
        }
        plasma_audio_push(h, lr, n * 2, quiet, n, ceiling);
    }
    return NULL;
}

static bool check_snapshot(uint64_t h) {
    float lr[2 * HISTORY];
    uint64_t before = plasma_audio_played(h);
    if (!plasma_audio_copy_heard(h, lr, 2 * HISTORY)) return false;
    float last = lr[2 * HISTORY - 2];
    assert(last >= before && last <= plasma_audio_played(h));
    for (unsigned i = 0; i < HISTORY; ++i) {
        float frame = fmaxf(0, last - (HISTORY - 1 - i));
        assert(lr[2 * i] == frame && lr[2 * i + 1] == -frame);
    }
    return true;
}

static void stress(void) {
    uint64_t h = plasma_audio_create(FAST);
    plasma_audio_play(h, true);
    pthread_t reader, writer;
    assert(!pthread_create(&writer, NULL, produce, (void *)h));
    assert(!pthread_create(&reader, NULL, consume, (void *)h));
    size_t snapshots = 0;
    do {
        if (check_snapshot(h)) ++snapshots;
    } while (!done);
    assert(!pthread_join(writer, NULL));
    assert(!pthread_join(reader, NULL));
    assert(snapshots > 0);
    assert(plasma_audio_played(h) == FRAMES && check_snapshot(h));
    printf("%zu coherent snapshots across %d frames\n", snapshots, FRAMES);
    plasma_audio_dispose(h);
}

static void controls(void) {
    uint64_t h = plasma_audio_create(SILENT);
    Output *o = (Output *)h;
    float in[UNREAD * 2], out[1024];
    for (unsigned i = 0; i < UNREAD * 2; ++i) in[i] = 1;
    plasma_audio_push(h, in, UNREAD * 2, quiet, UNREAD, ceiling);
    assert(plasma_audio_room(h) == 0);
    plasma_audio_pull(h, out, 1024);
    assert(!o->tail && !o->unit);
    plasma_audio_play(h, true);
    plasma_audio_volume(h, 0);
    plasma_audio_pull(h, out, 1024);
    assert(out[0] > .99f && out[478] == 0 && out[1023] == 0);
    plasma_audio_volume(h, 1);
    plasma_audio_pull(h, out, 1024);
    assert(out[0] < .01f && out[478] == 1);
    plasma_audio_play(h, false);
    plasma_audio_pull(h, out, 1024);
    assert(out[0] > .99f && out[478] == 0 && o->tail == 1024 + RAMP);
    plasma_audio_pull(h, out, 1024);
    assert(o->tail == 1024 + RAMP);
    plasma_audio_play(h, true);
    plasma_audio_pull(h, out, 1024);
    assert(out[0] < .01f && out[478] == 1);
    uint64_t tail = o->tail;
    change_route(o, (Route){1, 44100, 'hdpn', 0});
    change_route(o, (Route){1, 96000, 'hdpn', 0});
    assert(o->tail == tail && o->playing && !plasma_audio_unplugged(h));
    change_route(o, (Route){2, 48000, 'ispk', 0});
    plasma_audio_pull(h, out, 1024);
    assert(o->tail == tail && !o->playing && plasma_audio_unplugged(h) && !plasma_audio_unplugged(h));
    assert(!o->unit);
    plasma_audio_dispose(h);
}

static void muted_resume(void) {
    uint64_t h = plasma_audio_create(SILENT);
    float in[1920], out[1920];
    for (unsigned i = 0; i < 1920; ++i) in[i] = 1;
    plasma_audio_play(h, true);
    plasma_audio_push(h, in, 1920, quiet, 960, ceiling);
    plasma_audio_pull(h, out, 1920);
    assert(out[1919] == 1 && plasma_audio_room(h) == UNREAD);
    plasma_audio_play(h, false);
    plasma_audio_pull(h, out, 1920);
    plasma_audio_volume(h, 0);
    plasma_audio_push(h, in, 1920, quiet, 960, ceiling);
    plasma_audio_play(h, true);
    plasma_audio_pull(h, out, 1920);
    for (unsigned i = 0; i < 1920; ++i) assert(out[i] == 0);
    plasma_audio_dispose(h);
}

static void cuts(void) {
    uint64_t h = plasma_audio_create(SILENT);
    float in[UNREAD * 2], out[UNREAD * 2];
    uint8_t meter[UNREAD] = {0};
    for (unsigned i = 0; i < UNREAD; ++i) {
        in[2 * i] = ceiling;
        in[2 * i + 1] = -ceiling / 2;
    }
    meter[UNREAD - 1] = 1;
    plasma_audio_play(h, true);
    plasma_audio_push(h, in, UNREAD * 2, meter, UNREAD, ceiling);
    assert(!plasma_audio_limiting(h));
    assert(plasma_audio_retract(h, CUT));
    plasma_audio_cut(h);
    plasma_audio_play(h, true);
    plasma_audio_push(h, in, UNREAD * 2, meter, UNREAD, ceiling);
    assert(!plasma_audio_limiting(h));
    plasma_audio_pull(h, out, CUT * 2);
    for (unsigned i = 0; i < CUT; ++i) {
        assert(out[2 * i] <= ceiling && out[2 * i] > .95f);
        assert(out[2 * i + 1] == -out[2 * i] / 2);
    }
    assert(plasma_audio_limiting(h));
    plasma_audio_pull(h, out, (UNREAD - CUT - 1) * 2);
    assert(!plasma_audio_limiting(h));
    plasma_audio_pull(h, out, 2);
    assert(plasma_audio_limiting(h));
    plasma_audio_dispose(h);
}

int main(void) {
    cuts();
    controls();
    muted_resume();
    stress();
}
