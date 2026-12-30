#pragma once
#include <stdbool.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

_Static_assert(ATOMIC_LLONG_LOCK_FREE == 2, "The microphone requires lock-free counters");

typedef struct {
    _Atomic uint64_t read, written;
    size_t frames, stride;
    float *samples;
} Ring;

static bool ring_open(Ring *r, size_t frames, size_t channels) {
    *r = (Ring){.frames = frames, .stride = channels * sizeof(float)};
    r->samples = calloc(frames, r->stride);
    return r->samples != NULL;
}

static size_t ring_write(Ring *r, const float *src, size_t frames) {
    uint64_t start = atomic_load_explicit(&r->written, memory_order_relaxed);
    size_t room = r->frames - (start - atomic_load_explicit(&r->read, memory_order_acquire));
    if (frames > room) frames = room;
    size_t offset = start % r->frames;
    size_t first = frames < r->frames - offset ? frames : r->frames - offset;
    memcpy((char *)r->samples + offset * r->stride, src, first * r->stride);
    memcpy(r->samples, (const char *)src + first * r->stride, (frames - first) * r->stride);
    atomic_store_explicit(&r->written, start + frames, memory_order_release);
    return frames;
}

static size_t ring_read(Ring *r, float *dst, size_t frames) {
    uint64_t start = atomic_load_explicit(&r->read, memory_order_relaxed);
    size_t ready = atomic_load_explicit(&r->written, memory_order_acquire) - start;
    if (frames > ready) frames = ready;
    size_t offset = start % r->frames;
    size_t first = frames < r->frames - offset ? frames : r->frames - offset;
    memcpy(dst, (const char *)r->samples + offset * r->stride, first * r->stride);
    memcpy((char *)dst + first * r->stride, r->samples, (frames - first) * r->stride);
    atomic_store_explicit(&r->read, start + frames, memory_order_release);
    return frames;
}
