#include "../native/ring.h"
#include <assert.h>
#include <pthread.h>
#include <stdio.h>

static Ring ring;

static void wrap_and_overflow(void) {
    assert(ring_open(&ring, 3, 2));
    float src[] = {1, 2, 3, 4, 5, 6, 7, 8};
    float out[8];
    assert(ring_write(&ring, src, 4) == 3);
    assert(ring_write(&ring, src, 1) == 0);
    assert(ring_read(&ring, out, 2) == 2);
    assert(!memcmp(out, src, 4 * sizeof(float)));
    assert(ring_write(&ring, src, 3) == 2);
    assert(ring_read(&ring, out, 4) == 3);
    assert(!memcmp(out, (float[]){5, 6, 1, 2, 3, 4}, 6 * sizeof(float)));
    assert(ring_read(&ring, out, 1) == 0);
    assert(ring_write(&ring, src, 3) == 3);
    assert(ring_read(&ring, out, 3) == 3);
    assert(!memcmp(out, src, 6 * sizeof(float)));
    free(ring.samples);
}

enum { frames = 8000000 };

static void *produce(void *unused) {
    float block[127 * 2];
    for (int i = 0; i < frames;) {
        int n = frames - i < 127 ? frames - i : 127;
        for (int j = 0; j < n; j++) {
            block[2*j] = i + j;
            block[2*j + 1] = -i - j;
        }
        i += ring_write(&ring, block, n);
    }
    return NULL;
}

int main(void) {
    wrap_and_overflow();
    assert(ring_open(&ring, 1024, 2));
    pthread_t thread;
    assert(!pthread_create(&thread, NULL, produce, NULL));
    float out[109 * 2];
    for (int i = 0; i < frames;) {
        size_t n = ring_read(&ring, out, 109);
        for (size_t j = 0; j < n; j++, i++) {
            assert(out[2*j] == i);
            assert(out[2*j+1] == -i);
        }
    }
    assert(!pthread_join(thread, NULL));
    free(ring.samples);
    puts("Wraparound, overflow and 8 million concurrent stereo frames passed.");
}
