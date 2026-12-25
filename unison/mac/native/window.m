#import "host.h"

extern void *blood_mac_nswindow(uint64_t host);
extern uint64_t blood_ui_post_event(uint64_t host, uint64_t kind, uint64_t mods, int64_t a, int64_t b);

static uint64_t shell;

void unison_wake(void) {
    if (shell) blood_ui_post_event(shell, 11, 0, 0, 0);
}

size_t unison_copy(NSString *text, uint8_t *out, size_t capacity) {
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
    if (!data.length || data.length > capacity) return 0;
    memcpy(out, data.bytes, data.length);
    return data.length;
}

size_t unison_font(uint8_t *out, size_t capacity) {
    @autoreleasepool {
        return unison_copy([NSBundle.mainBundle pathForResource:@"DepartureMono-Regular" ofType:@"otf"], out, capacity);
    }
}

void unison_privacy(void) {
    @autoreleasepool {
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"]];
    }
}

@interface UnisonObserver : NSObject
@end

@implementation UnisonObserver
- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)obj change:(NSDictionary *)change context:(void *)context {
    unison_wake();
}
- (void)changed:(NSNotification *)note { unison_wake(); }
- (void)sleep:(NSNotification *)note { unison_sleep(true); }
- (void)wake:(NSNotification *)note { unison_sleep(false); }
@end

static UnisonObserver *observer;

void unison_attach(uint64_t host) {
    @autoreleasepool {
        shell = host;
        NSWindow *window = (__bridge NSWindow *)blood_mac_nswindow(host);
        NSSize size = window.contentView.bounds.size;
        window.styleMask &= ~NSWindowStyleMaskFullSizeContentView;
        window.titleVisibility = NSWindowTitleVisible;
        window.titlebarAppearsTransparent = NO;
        [window setContentSize:size];
        [window center];
        NSMenu *menu = NSApp.mainMenu.itemArray.firstObject.submenu;
        [menu insertItem:NSMenuItem.separatorItem atIndex:0];
        [menu insertItemWithTitle:@"About Unison" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@"" atIndex:0].target = NSApp;
        for (NSMenuItem *item in NSApp.mainMenu.itemArray)
            if ([item.submenu.title isEqualToString:@"Edit"]) [NSApp.mainMenu removeItem:item];
        observer = [UnisonObserver new];
        [NSApp addObserver:observer forKeyPath:@"effectiveAppearance" options:0 context:NULL];
        NSNotificationCenter *center = NSWorkspace.sharedWorkspace.notificationCenter;
        [center addObserver:observer selector:@selector(changed:) name:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil];
        [center addObserver:observer selector:@selector(sleep:) name:NSWorkspaceWillSleepNotification object:nil];
        [center addObserver:observer selector:@selector(wake:) name:NSWorkspaceDidWakeNotification object:nil];
        unison_watch(true);
    }
}

uint32_t unison_look(void) {
    @autoreleasepool {
        NSAppearanceName name = [NSApp.effectiveAppearance bestMatchFromAppearancesWithNames:@[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]];
        return [name isEqualToString:NSAppearanceNameDarkAqua] | (NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion << 1);
    }
}

void unison_detach(void) {
    shell = 0;
    unison_watch(false);
    unison_rest();
    unison_stop_tone();
    [NSApp removeObserver:observer forKeyPath:@"effectiveAppearance"];
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:observer];
    observer = nil;
}
