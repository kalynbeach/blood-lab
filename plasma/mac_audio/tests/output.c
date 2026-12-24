#include "../output.c"
#include <assert.h>
#include <pthread.h>
#include <stdio.h>

enum { FRAMES = 10000000 };
static _Atomic bool done;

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
        plasma_audio_push(h, lr, n * 2);
    }
    return NULL;
}

static void stress(void) {
    uint64_t h = plasma_audio_create(FAST);
    plasma_audio_play(h, true);
    pthread_t reader, writer;
    assert(!pthread_create(&writer, NULL, produce, (void *)h));
    assert(!pthread_create(&reader, NULL, consume, (void *)h));
    size_t snapshots = 0;
    do {
        float lr[4096];
        if (!plasma_audio_copy_heard(h, lr, 4096)) continue;
        for (unsigned i = 0; i < 4096; i += 2) {
            assert(lr[i] == -lr[i + 1]);
            if (i && lr[i]) assert(lr[i] == lr[i - 2] + 1);
        }
        ++snapshots;
    } while (!done);
    assert(!pthread_join(writer, NULL));
    assert(!pthread_join(reader, NULL));
    assert(snapshots > 0);
    printf("%zu coherent snapshots across %d frames\n", snapshots, FRAMES);
    plasma_audio_dispose(h);
}

static void controls(void) {
    uint64_t h = plasma_audio_create(SILENT);
    Output *o = (Output *)h;
    float in[UNREAD * 2], out[1024];
    for (unsigned i = 0; i < UNREAD * 2; ++i) in[i] = 1;
    plasma_audio_push(h, in, UNREAD * 2);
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
    plasma_audio_push(h, in, 1920);
    plasma_audio_pull(h, out, 1920);
    assert(out[1919] == 1 && plasma_audio_room(h) == UNREAD);
    plasma_audio_play(h, false);
    plasma_audio_pull(h, out, 1920);
    plasma_audio_volume(h, 0);
    plasma_audio_push(h, in, 1920);
    plasma_audio_play(h, true);
    plasma_audio_pull(h, out, 1920);
    for (unsigned i = 0; i < 1920; ++i) assert(out[i] == 0);
    plasma_audio_dispose(h);
}

int main(void) {
    controls();
    muted_resume();
    stress();
}
