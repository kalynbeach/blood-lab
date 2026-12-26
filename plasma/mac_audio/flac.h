#include <AudioToolbox/AudioToolbox.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

enum { FLAC_BLOCK = 4096, FLAC_WINDOW = 32768, FLAC_POINT = 18, FLAC_PREROLL = 128 };

typedef struct {
    int fd;
    off_t size, origin;
    uint8_t head[42];
    AudioFileID audio;
    ExtAudioFileRef decoder;
} FlacStream;

static void flac_close(FlacStream *f) {
    if (!f) return;
    if (f->decoder) ExtAudioFileDispose(f->decoder);
    if (f->audio) AudioFileClose(f->audio);
    if (f->fd >= 0) close(f->fd);
    free(f);
}

static bool flac_bytes(FlacStream *f, off_t at, void *out, size_t bytes) {
    return at >= 0 && at <= f->size && bytes <= (uint64_t)(f->size - at) &&
           pread(f->fd, out, bytes, at) == (ssize_t)bytes;
}

static SInt64 flac_size(void *context) {
    FlacStream *f = context;
    return f->size - f->origin + (off_t)sizeof(f->head);
}

static OSStatus flac_read(void *context, SInt64 at, UInt32 count, void *out, UInt32 *got) {
    FlacStream *f = context;
    *got = 0;
    if (at < 0) return kAudioFilePositionError;
    if (!count || at >= flac_size(f)) return noErr;
    count = MIN(count, flac_size(f) - at);
    SInt64 header = sizeof(f->head);
    UInt32 prefix = at < header ? MIN(count, header - at) : 0;
    if (prefix) memcpy(out, f->head + at, prefix);
    if (count > prefix && !flac_bytes(f, f->origin - header + at + prefix,
                                     (uint8_t *)out + prefix, count - prefix)) return kAudioFileUnspecifiedError;
    *got = count;
    return noErr;
}

static bool flac_header(const uint8_t *p, size_t n, uint32_t number, unsigned block, uint64_t info) {
    if (n < 10 || p[0] != 0xff || p[1] != 0xf8) return false;
    unsigned rate = info >> 44, layout = p[3] >> 4, channels = ((info >> 41) & 7) + 1;
    unsigned depth = ((info >> 36) & 31) + 1;
    if ((p[2] & 15) != (rate == 44100 ? 9 : 10) || (p[3] & 15) != depth / 2) return false;
    if (channels == 1 ? layout != 0 : (layout != 1 && (layout < 8 || layout > 10))) return false;

    unsigned extra = number < 128 ? 0 : number < 2048 ? 1 : number < 65536 ? 2 : number < 2097152 ? 3 : 4;
    size_t end = 5 + extra;
    if (n < end + 5) return false;
    for (unsigned i = extra; i; --i) {
        if (p[4 + i] != (0x80 | (number & 63))) return false;
        number >>= 6;
    }
    if (p[4] != (number | (extra ? (0xff << (7 - extra)) & 255 : 0))) return false;
    unsigned code = p[2] >> 4;
    if (code == 6) {
        if (p[end++] + 1u != block) return false;
    } else if (code == 7) {
        if (OSReadBigInt16(p, end) + 1u != block) return false;
        end += 2;
    } else if (code < 8 || (1u << code) != block) return false;
    uint8_t crc = 0;
    for (size_t i = 0; i < end; ++i) {
        crc ^= p[i];
        for (int bit = 0; bit < 8; ++bit) crc = (crc << 1) ^ (crc & 128 ? 7 : 0);
    }
    return crc == p[end];
}

static size_t flac_frame(const uint8_t *p, size_t n, const uint16_t *table) {
    uint16_t crc = 0;
    for (size_t i = 0; i < n; ++i) {
        crc = (crc << 8) ^ table[(crc >> 8) ^ p[i]];
        if (!crc && (i + 1 == n || (i + 2 < n && p[i + 1] == 0xff && (p[i + 2] & 0xfe) == 0xf8))) return i + 1;
    }
    return 0;
}

static bool flac_point(FlacStream *f, uint64_t target, uint64_t frames, uint8_t *buf, uint64_t *base) {
    off_t first = sizeof(f->head);
    size_t table = 0;
    for (unsigned i = 0; ; ++i) {
        uint8_t h[4];
        if (i == 64 || !flac_bytes(f, first, h, sizeof(h))) return false;
        unsigned type = h[0] & 127, bytes = OSReadBigInt32(h, 0) & 0xffffff;
        first += sizeof(h);
        if (!type || type > 6 || bytes > f->size - first || first + bytes > 16 * 1024 * 1024) return false;
        if (type == 3) {
            if (table || !bytes || bytes % FLAC_POINT || bytes > FLAC_WINDOW || !flac_bytes(f, first, buf, bytes)) return false;
            table = bytes;
        }
        first += bytes;
        if (h[0] & 128) break;
    }

    uint64_t prev = 0, offset = 0;
    for (size_t i = 0; i < table; i += FLAC_POINT) {
        uint64_t sample = OSReadBigInt64(buf, i), byte = OSReadBigInt64(buf, i + 8);
        if (sample >= frames || frames - sample < FLAC_BLOCK || sample % FLAC_BLOCK ||
            byte >= (uint64_t)(f->size - first) ||
            OSReadBigInt16(buf, i + 16) != FLAC_BLOCK ||
            (i ? sample <= prev || byte <= offset : sample || byte)) return false;
        prev = sample;
        offset = byte;
        if (sample <= target) {
            *base = sample;
            f->origin = first + byte;
        }
    }
    return *base && target - *base < FLAC_PREROLL * FLAC_BLOCK && frames - *base >= 2 * FLAC_BLOCK &&
           flac_bytes(f, first, buf, 16) && flac_header(buf, 16, 0, FLAC_BLOCK, OSReadBigInt64(f->head, 18));
}

static bool flac_index(FlacStream *f, uint64_t target, uint64_t frames, AudioStreamBasicDescription src,
                       uint8_t *buf, SInt64 *skip) {
    if (!flac_bytes(f, 0, f->head, sizeof(f->head)) || memcmp(f->head, "fLaC", 4) ||
        OSReadBigInt32(f->head, 4) != 34) return false;
    uint64_t info = OSReadBigInt64(f->head, 18);
    unsigned rate = info >> 44, channels = ((info >> 41) & 7) + 1, depth = ((info >> 36) & 31) + 1;
    if ((rate != 44100 && rate != 48000) || rate != src.mSampleRate || channels > 2 ||
        channels != src.mChannelsPerFrame || (depth != 16 && depth != 24) ||
        (info & 0xfffffffffULL) != frames || target >= frames ||
        OSReadBigInt16(f->head, 8) != FLAC_BLOCK || OSReadBigInt16(f->head, 10) != FLAC_BLOCK) return false;

    unsigned smallest = OSReadBigInt32(f->head, 11) & 0xffffff;
    unsigned largest = OSReadBigInt32(f->head, 14) & 0xffffff;
    if (smallest < 10 || smallest > largest || largest > FLAC_WINDOW - 16 || frames <= FLAC_BLOCK) return false;
    unsigned aligned = FLAC_BLOCK * (rate == 44100 ? 147 : 1);
    uint64_t origin = MIN(target, frames - FLAC_BLOCK - 1) / aligned * aligned;
    uint64_t base = 0;
    if (!origin || !flac_point(f, origin, frames, buf, &base)) return false;
    uint16_t table[256];
    for (unsigned i = 0; i < 256; ++i) {
        uint16_t crc = i << 8;
        for (int bit = 0; bit < 8; ++bit) crc = (crc << 1) ^ (crc & 0x8000 ? 0x8005 : 0);
        table[i] = crc;
    }
    size_t n = MIN(largest, f->size - f->origin);
    if (!flac_bytes(f, f->size - n, buf, n)) return false;
    uint32_t last = (frames - 1) / FLAC_BLOCK;
    size_t end = 0;
    while (end < n && !flac_header(buf + end, n - end, last, (frames - 1) % FLAC_BLOCK + 1, info)) ++end;
    if (n - end < smallest || flac_frame(buf + end, n - end, table) != n - end) return false;
    off_t final = f->size - (n - end);

    off_t cursor = f->origin;
    for (;;) {
        n = MIN(largest + 16, f->size - cursor);
        uint32_t number = base / FLAC_BLOCK;
        if (!flac_bytes(f, cursor, buf, n) || !flac_header(buf, n, number, FLAC_BLOCK, info)) return false;
        unsigned block = MIN(FLAC_BLOCK, frames - base - FLAC_BLOCK);
        size_t next = flac_frame(buf, n, table);
        if (next < smallest || next > largest || !flac_header(buf + next, n - next, number + 1, block, info)) return false;
        if (number + 1 == last && cursor + (off_t)next != final) return false;
        if (base == origin) f->origin = cursor;
        if (base + FLAC_BLOCK > target || number + 1 == last) break;
        base += FLAC_BLOCK;
        cursor += next;
    }

    f->head[4] = 0x80;
    memset(f->head + 12, 0, 6);
    OSWriteBigInt64(f->head, 18, info - origin);
    memset(f->head + 26, 0, 16);
    *skip = target - origin;
    return true;
}

static FlacStream *flac_open(const char *path, const struct stat *original, AudioStreamBasicDescription src,
                             SInt64 frames, SInt64 target, AudioStreamBasicDescription format) {
    FlacStream *f = calloc(1, sizeof(*f));
    if (!f) return NULL;
    f->fd = open(path, O_RDONLY | O_CLOEXEC | O_NONBLOCK);
    struct stat st;
    SInt64 skip, length, position;
    f->size = original->st_size;
    UInt32 bytes = sizeof(length);
    uint8_t buf[FLAC_WINDOW];
    if (f->fd < 0 || fstat(f->fd, &st) || !S_ISREG(st.st_mode) || st.st_dev != original->st_dev ||
        st.st_ino != original->st_ino || st.st_size != original->st_size ||
        st.st_mtime != original->st_mtime || st.st_mtimespec.tv_nsec != original->st_mtimespec.tv_nsec ||
        !flac_index(f, target, frames, src, buf, &skip) ||
        AudioFileOpenWithCallbacks(f, flac_read, NULL, flac_size, NULL, kAudioFileFLACType, &f->audio) ||
        ExtAudioFileWrapAudioFileID(f->audio, false, &f->decoder) ||
        ExtAudioFileGetProperty(f->decoder, kExtAudioFileProperty_FileLengthFrames, &bytes, &length) ||
        length != frames - target + skip ||
        ExtAudioFileSetProperty(f->decoder, kExtAudioFileProperty_ClientDataFormat, sizeof(format), &format) ||
        ExtAudioFileSeek(f->decoder, skip) ||
        ExtAudioFileTell(f->decoder, &position) || position != skip) {
        flac_close(f);
        return NULL;
    }
    return f;
}
