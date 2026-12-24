#import "mac.h"
#include <stdatomic.h>

@interface PlasmaLetter : NSObject
@property(nonatomic) PlasmaMail kind;
@property(nonatomic) int64_t number;
@property(nonatomic) NSData *text;
@end
@implementation PlasmaLetter
@end

static _Atomic uint64_t bell;
static NSMutableArray<PlasmaLetter *> *box;
static NSLock *lock;

static void ready(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        box = [NSMutableArray new];
        lock = [NSLock new];
    });
}

NSString *plasma_text(const uint8_t *bytes, size_t length) {
    return [[NSString alloc] initWithBytes:bytes length:length encoding:NSUTF8StringEncoding] ?: @"";
}

size_t plasma_fill(NSData *data, uint8_t *out, size_t capacity) {
    if (!data || data.length > capacity) return 0;
    memcpy(out, data.bytes, data.length);
    return data.length;
}

NSWindow *plasma_window(uint64_t host) {
    return (__bridge NSWindow *)blood_mac_nswindow(host);
}

void plasma_ring(void) {
    uint64_t host = atomic_load(&bell);
    if (host) blood_ui_post_event(host, 11, 0, 0, 0);
}

void plasma_post(PlasmaMail kind, int64_t number, NSArray<NSString *> *texts) {
    ready();
    PlasmaLetter *letter = [PlasmaLetter new];
    letter.kind = kind;
    letter.number = number;
    letter.text = [[texts componentsJoinedByString:@"\0"] dataUsingEncoding:NSUTF8StringEncoding] ?: [NSData data];
    [lock lock];
    [box addObject:letter];
    [lock unlock];
    plasma_ring();
}

void plasma_mac_bell(uint64_t host) { atomic_store(&bell, host); }

void plasma_mac_ring(void) { plasma_ring(); }

int32_t plasma_mac_peek(int64_t *number, size_t numbers) {
    ready();
    [lock lock];
    PlasmaLetter *letter = box.firstObject;
    [lock unlock];
    if (!letter || numbers < 2) return PlasmaMailNone;
    number[0] = letter.number;
    number[1] = (int64_t)letter.text.length;
    return letter.kind;
}

size_t plasma_mac_take(uint8_t *out, size_t capacity) {
    ready();
    [lock lock];
    PlasmaLetter *letter = box.firstObject;
    if (letter) [box removeObjectAtIndex:0];
    [lock unlock];
    return plasma_fill(letter.text, out, capacity);
}
