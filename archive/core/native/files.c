#include <CoreFoundation/CoreFoundation.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include <zlib.h>

static bool path_copy(char *out, const char *bytes, size_t n, bool absolute) {
    if (!n || n >= PATH_MAX || (bytes[0] == '/') != absolute || memchr(bytes, 0, n)) return false;
    memcpy(out, bytes, n);
    out[n] = 0;
    const char *part = out + absolute;
    while (true) {
        size_t len = strcspn(part, "/");
        if (!len || (len == 1 && part[0] == '.') || (len == 2 && !memcmp(part, "..", 2))) return false;
        if (!part[len]) return true;
        part += len + 1;
    }
}

int32_t archive_files_root(const char *bytes, size_t n) {
    char path[PATH_MAX];
    if (!path_copy(path, bytes, n, true)) return -1;
    return open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW_ANY);
}

bool archive_files_insensitive(const char *bytes, size_t n) {
    int fd = archive_files_root(bytes, n);
    if (fd < 0) return false;
    long sensitive = fpathconf(fd, _PC_CASE_SENSITIVE);
    close(fd);
    return sensitive == 0;
}

uint64_t archive_files_normalize(const UInt8 *bytes, size_t n, bool insensitive, UInt8 *out, size_t cap) {
    if (n > PATH_MAX) return 0;
    CFStringRef text = CFStringCreateWithBytes(NULL, bytes, n, kCFStringEncodingUTF8, false);
    if (!text) return 0;
    CFMutableStringRef key = CFStringCreateMutableCopy(NULL, 0, text);
    CFRelease(text);
    if (!key) return 0;
    if (insensitive) CFStringFold(key, kCFCompareCaseInsensitive, NULL);
    CFStringNormalize(key, kCFStringNormalizationFormC);
    CFIndex used = 0, length = CFStringGetLength(key);
    CFIndex converted = CFStringGetBytes(key, CFRangeMake(0, length), kCFStringEncodingUTF8, 0, false, out, cap, &used);
    CFRelease(key);
    return converted == length ? (uint64_t)used : 0;
}

void archive_files_close(int32_t fd) {
    close(fd);
}

uintptr_t archive_files_directory(int32_t root, const char *bytes, size_t n) {
    char path[PATH_MAX] = ".";
    if (n && !path_copy(path, bytes, n, false)) return 0;
    int fd = openat(root, path, O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW_ANY);
    if (fd < 0) return 0;
    DIR *dir = fdopendir(fd);
    if (!dir) close(fd);
    return (uintptr_t)dir;
}

void archive_files_finish(uintptr_t handle) {
    closedir((DIR *)handle);
}

static int stamp(const struct stat *st, char *out, size_t cap) {
    return snprintf(out, cap, "%llu:%llu:%lld:%lld.%09ld:%lld.%09ld",
                    (unsigned long long)st->st_dev, (unsigned long long)st->st_ino,
                    (long long)st->st_size, (long long)st->st_mtimespec.tv_sec,
                    st->st_mtimespec.tv_nsec, (long long)st->st_ctimespec.tv_sec,
                    st->st_ctimespec.tv_nsec);
}

int32_t archive_files_next(uintptr_t handle, char *name, size_t capacity, char *info, size_t info_cap, int64_t *modified, size_t count) {
    if (count != 1) return -1;
    DIR *dir = (DIR *)handle;
    struct dirent *entry;
    do {
        errno = 0;
        entry = readdir(dir);
        if (!entry) return errno ? -1 : 0;
    } while (!strcmp(entry->d_name, ".") || !strcmp(entry->d_name, ".."));
    if (entry->d_namlen >= capacity) return -2;
    memcpy(name, entry->d_name, entry->d_namlen + 1);
    struct stat st;
    if (fstatat(dirfd(dir), name, &st, AT_SYMLINK_NOFOLLOW)) return -3;
    if (S_ISLNK(st.st_mode)) return -4;
    if (!S_ISDIR(st.st_mode) && !S_ISREG(st.st_mode)) return -5;
    *modified = st.st_mtimespec.tv_sec;
    int len = stamp(&st, info, info_cap);
    if (len < 0 || (size_t)len >= info_cap) return -3;
    return S_ISDIR(st.st_mode) ? 1 : 2;
}

static bool matches(int fd, const char *expected, size_t n, uint64_t *size) {
    struct stat st;
    char actual[160];
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_size <= 0) return false;
    int len = stamp(&st, actual, sizeof(actual));
    if (len < 0 || (size_t)len != n || n >= sizeof(actual) || memcmp(actual, expected, n)) return false;
    *size = st.st_size;
    return true;
}

int32_t archive_files_set(int32_t root, const char *bytes, size_t n,
                          const char *expected, size_t len, uint64_t *size, size_t count) {
    char path[PATH_MAX];
    if (!count || !path_copy(path, bytes, n, false) || n < 4 || strcasecmp(path + n - 4, ".als")) return -1;
    int fd = openat(root, path, O_RDONLY | O_NONBLOCK | O_CLOEXEC | O_NOFOLLOW_ANY);
    if (fd < 0) return -1;
    if (matches(fd, expected, len, size)) return fd;
    close(fd);
    return -1;
}

bool archive_files_read(int32_t fd, const char *expected, size_t len, uint8_t *out, size_t n) {
    for (size_t at = 0; at < n;) {
        ssize_t got = read(fd, out + at, n - at);
        if (got < 0 && errno == EINTR) continue;
        if (got <= 0) return false;
        at += (size_t)got;
    }
    uint64_t size;
    return matches(fd, expected, len, &size) && size == n;
}

bool archive_files_inflate(const uint8_t *bytes, size_t n, uint8_t *out, size_t size) {
    if (n > UINT_MAX || size > UINT_MAX) return false;
    z_stream stream = {0};
    if (inflateInit2(&stream, MAX_WBITS + 16) != Z_OK) return false;
    stream.next_in = (Bytef *)bytes;
    stream.avail_in = (uInt)n;
    stream.next_out = out;
    stream.avail_out = (uInt)size;
    int status = inflate(&stream, Z_FINISH);
    bool valid = status == Z_STREAM_END && !stream.avail_in && !stream.avail_out;
    inflateEnd(&stream);
    return valid;
}
