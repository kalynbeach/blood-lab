#include <CoreGraphics/CoreGraphics.h>
#include <stdio.h>

int main(void) {
    CGDirectDisplayID display = CGMainDisplayID();
    CFArrayRef modes = CGDisplayCopyAllDisplayModes(display, NULL);
    CGDisplayModeRef best = NULL;
    size_t area = SIZE_MAX;
    for (CFIndex i = 0; modes && i < CFArrayGetCount(modes); i++) {
        CGDisplayModeRef mode = (CGDisplayModeRef)CFArrayGetValueAtIndex(modes, i);
        size_t w = CGDisplayModeGetWidth(mode), h = CGDisplayModeGetHeight(mode);
        if (w >= 1600 && h >= 900 && w * h < area) {
            best = mode;
            area = w * h;
        }
    }
    CGDisplayConfigRef change;
    if (!best || CGBeginDisplayConfiguration(&change) ||
        CGConfigureDisplayWithDisplayMode(change, display, best, NULL) ||
        CGCompleteDisplayConfiguration(change, kCGConfigureForSession)) {
        fputs("Could not set a screen mode large enough for Plasma\n", stderr);
        return 1;
    }
    printf("The screen is %zux%zu\n", CGDisplayPixelsWide(display), CGDisplayPixelsHigh(display));
}
