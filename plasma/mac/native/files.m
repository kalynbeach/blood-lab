#import "mac.h"
#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

void plasma_mac_pick(uint64_t host, bool folder, int64_t root) {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.canChooseDirectories = folder;
    panel.canChooseFiles = !folder;
    panel.allowsMultipleSelection = root == 0;
    panel.prompt = folder ? @"Choose" : @"Add";
    if (!folder) panel.allowedContentTypes = @[UTTypeAudio, UTTypeMovie];
    void (^done)(NSModalResponse) = ^(NSModalResponse response) {
        if (response != NSModalResponseOK) return;
        NSMutableArray<NSString *> *list = [NSMutableArray new];
        for (NSURL *url in panel.URLs) [list addObject:url.path];
        plasma_post(PlasmaMailPicked, root, list);
    };
    [panel beginSheetModalForWindow:plasma_window(host) completionHandler:done];
}

size_t plasma_mac_font(uint8_t *out, size_t capacity) {
    NSString *path = [NSBundle.mainBundle pathForResource:@"DepartureMono-Regular" ofType:@"otf"];
    return plasma_fill([path dataUsingEncoding:NSUTF8StringEncoding], out, capacity);
}

void plasma_mac_reveal(const uint8_t *path, size_t length) {
    [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:plasma_text(path, length)]]];
}

size_t plasma_mac_mark(const uint8_t *path, size_t length, uint8_t *out, size_t capacity) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:plasma_text(path, length)];
        NSData *mark = [url bookmarkDataWithOptions:0 includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
        return plasma_fill([mark base64EncodedDataWithOptions:0], out, capacity);
    }
}

size_t plasma_mac_find(const uint8_t *key, size_t length, uint8_t *out, size_t capacity) {
    @autoreleasepool {
        NSData *mark = [[NSData alloc] initWithBase64EncodedString:plasma_text(key, length) options:0];
        if (!mark) return 0;
        BOOL stale = NO;
        NSURL *url = [NSURL URLByResolvingBookmarkData:mark options:NSURLBookmarkResolutionWithoutUI | NSURLBookmarkResolutionWithoutMounting relativeToURL:nil bookmarkDataIsStale:&stale error:nil];
        if (![url checkResourceIsReachableAndReturnError:nil]) return 0;
        return plasma_fill([url.path dataUsingEncoding:NSUTF8StringEncoding], out, capacity);
    }
}

size_t plasma_mac_picture(const uint8_t *bytes, size_t length, uint32_t side, uint8_t *out, size_t capacity, uint32_t *size, size_t sizes) {
    @autoreleasepool {
        if (sizes < 2) return 0;
        NSData *data = [NSData dataWithBytesNoCopy:(void *)bytes length:length freeWhenDone:NO];
        CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
        if (!source) return 0;
        NSDictionary *options = @{
            (id)kCGImageSourceCreateThumbnailFromImageAlways : @YES,
            (id)kCGImageSourceCreateThumbnailWithTransform : @YES,
            (id)kCGImageSourceThumbnailMaxPixelSize : @(side),
        };
        CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
        CFRelease(source);
        if (!image) return 0;
        size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image), need = w * h * 4;
        CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        CGContextRef context = need <= capacity ? CGBitmapContextCreate(out, w, h, 8, w * 4, space, (uint32_t)kCGImageAlphaPremultipliedLast | (uint32_t)kCGBitmapByteOrder32Big) : NULL;
        CGColorSpaceRelease(space);
        if (context) {
            CGContextSetRGBFillColor(context, 0, 0, 0, 1);
            CGContextFillRect(context, CGRectMake(0, 0, w, h));
            CGContextDrawImage(context, CGRectMake(0, 0, w, h), image);
            CGContextRelease(context);
            size[0] = (uint32_t)w;
            size[1] = (uint32_t)h;
        }
        CGImageRelease(image);
        return context ? need : 0;
    }
}

void plasma_mac_tell(uint64_t host, const uint8_t *title, size_t titleLength, const uint8_t *body, size_t bodyLength) {
    NSAlert *alert = [NSAlert new];
    alert.messageText = plasma_text(title, titleLength);
    alert.informativeText = plasma_text(body, bodyLength);
    [alert beginSheetModalForWindow:plasma_window(host) completionHandler:nil];
}

bool plasma_mac_ask(const uint8_t *title, size_t titleLength, const uint8_t *body, size_t bodyLength, const uint8_t *yes, size_t yesLength, const uint8_t *no, size_t noLength) {
    @autoreleasepool {
        NSApplication.sharedApplication.activationPolicy = NSApplicationActivationPolicyRegular;
        NSAlert *alert = [NSAlert new];
        alert.messageText = plasma_text(title, titleLength);
        alert.informativeText = plasma_text(body, bodyLength);
        [alert addButtonWithTitle:plasma_text(yes, yesLength)];
        if (noLength) [alert addButtonWithTitle:plasma_text(no, noLength)];
        [NSApp activate];
        return [alert runModal] == NSAlertFirstButtonReturn;
    }
}

void plasma_mac_forward(void) {
    NSString *name = NSBundle.mainBundle.bundleIdentifier;
    if (!name) return;
    NSRunningApplication *self = NSRunningApplication.currentApplication;
    for (NSRunningApplication *app in [NSRunningApplication runningApplicationsWithBundleIdentifier:name]) {
        if ([app isEqual:self]) continue;
        [NSApp yieldActivationToApplication:app];
        [app activateFromApplication:self options:0];
        return;
    }
}

bool plasma_mac_png(const uint8_t *bgra, size_t length, uint32_t w, uint32_t h, const uint8_t *path, size_t pathLength) {
    @autoreleasepool {
        if (!w || !h || length < (size_t)w * h * 4) return false;
        CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        CGContextRef context = CGBitmapContextCreate((void *)bgra, w, h, 8, (size_t)w * 4, space, (uint32_t)kCGImageAlphaNoneSkipFirst | (uint32_t)kCGBitmapByteOrder32Little);
        CGColorSpaceRelease(space);
        if (!context) return false;
        CGImageRef image = CGBitmapContextCreateImage(context);
        CGContextRelease(context);
        NSURL *url = [NSURL fileURLWithPath:plasma_text(path, pathLength)];
        CGImageDestinationRef file = CGImageDestinationCreateWithURL((__bridge CFURLRef)url, (__bridge CFStringRef)UTTypePNG.identifier, 1, NULL);
        bool saved = false;
        if (file) {
            CGImageDestinationAddImage(file, image, NULL);
            saved = CGImageDestinationFinalize(file);
            CFRelease(file);
        }
        CGImageRelease(image);
        return saved;
    }
}
