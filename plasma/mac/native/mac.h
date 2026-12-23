#pragma once
#import <AppKit/AppKit.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef NS_ENUM(int32_t, PlasmaMail) {
    PlasmaMailNone = 0,
    PlasmaMailMenu = 1,
    PlasmaMailPicked = 2,
    PlasmaMailDropped = 3,
    PlasmaMailOpened = 4,
    PlasmaMailLook = 5,
    PlasmaMailShown = 6,
    PlasmaMailMedia = 7,
    PlasmaMailScrub = 8,
    PlasmaMailVolumes = 9,
    PlasmaMailFull = 10,
    PlasmaMailPoint = 11,
};

void plasma_post(PlasmaMail kind, int64_t number, NSArray<NSString *> *texts);
void plasma_ring(void);
NSString *plasma_text(const uint8_t *bytes, size_t length);
size_t plasma_fill(NSData *data, uint8_t *out, size_t capacity);
NSWindow *plasma_window(uint64_t host);
void plasma_open_urls(NSArray<NSURL *> *urls);

extern void *blood_mac_nswindow(uint64_t host);
extern uint64_t blood_ui_post_event(uint64_t host, uint64_t kind, uint64_t mods, int64_t a, int64_t b);
