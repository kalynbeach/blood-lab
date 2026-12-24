#import "mac.h"
#import <objc/runtime.h>

typedef NS_ENUM(int64_t, PlasmaItem) {
    PlasmaItemAddFolder = 1,
    PlasmaItemAddFiles,
    PlasmaItemNewPlaylist,
    PlasmaItemNewSmart,
    PlasmaItemTrackInfo,
    PlasmaItemFind,
    PlasmaItemPlay,
    PlasmaItemStop,
    PlasmaItemStopAfter,
    PlasmaItemNext,
    PlasmaItemPrevious,
    PlasmaItemShuffle,
    PlasmaItemRepeatOff,
    PlasmaItemRepeatAll,
    PlasmaItemRepeatOne,
    PlasmaItemCrossfade,
    PlasmaItemLouder,
    PlasmaItemQuieter,
    PlasmaItemMute,
    PlasmaItemLibrary,
    PlasmaItemCompact,
    PlasmaItemStage,
    PlasmaItemBrowser,
    PlasmaItemQueue,
    PlasmaItemEqualizer,
    PlasmaItemPlaying,
    PlasmaItemFullScreen,
};

typedef struct PlasmaRow {
    PlasmaItem item;
    const char *title;
    const char *key;
    NSEventModifierFlags mods;
} PlasmaRow;

static const NSEventModifierFlags CMD = NSEventModifierFlagCommand;
static const NSEventModifierFlags CMD_OPT = NSEventModifierFlagCommand | NSEventModifierFlagOption;
static const NSEventModifierFlags CMD_CTRL = NSEventModifierFlagCommand | NSEventModifierFlagControl;

static NSMutableDictionary<NSNumber *, NSMenuItem *> *items;
static uint64_t shell;
static bool fullscreen;

@interface PlasmaChrome : NSView <NSMenuItemValidation>
@end

static PlasmaChrome *chrome;
static id pointer;

static int64_t look(void) {
    NSAppearanceName name = [NSApp.effectiveAppearance bestMatchFromAppearancesWithNames:@[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]];
    int64_t dark = [name isEqualToString:NSAppearanceNameDarkAqua];
    int64_t reduced = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
    return dark | (reduced << 1);
}

static NSArray<NSURL *> *dragged(id<NSDraggingInfo> sender) {
    return [sender.draggingPasteboard readObjectsForClasses:@[NSURL.class] options:@{NSPasteboardURLReadingFileURLsOnlyKey : @YES}];
}

static NSArray<NSString *> *paths(NSArray<NSURL *> *urls) {
    NSMutableArray<NSString *> *list = [NSMutableArray new];
    for (NSURL *url in urls)
        if (url.isFileURL && url.path.length) [list addObject:url.path];
    return list;
}

void plasma_open_urls(NSArray<NSURL *> *urls) {
    NSArray<NSString *> *list = paths(urls);
    if (list.count) plasma_post(PlasmaMailOpened, 0, list);
}

@implementation PlasmaChrome
- (NSView *)hitTest:(NSPoint)point { return nil; }
- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender { return dragged(sender).count ? NSDragOperationCopy : NSDragOperationNone; }
- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
    NSArray<NSString *> *list = paths(dragged(sender));
    if (list.count) plasma_post(PlasmaMailDropped, 0, list);
    return list.count > 0;
}
- (void)choose:(NSMenuItem *)sender { plasma_post(PlasmaMailMenu, sender.tag, @[]); }
- (BOOL)validateMenuItem:(NSMenuItem *)item { return item.representedObject == nil || [item.representedObject boolValue]; }
- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context { plasma_post(PlasmaMailLook, look(), @[]); }
- (void)motionChanged:(NSNotification *)note { plasma_post(PlasmaMailLook, look(), @[]); }
- (void)shownChanged:(NSNotification *)note {
    NSWindow *window = note.object;
    plasma_post(PlasmaMailShown, (window.occlusionState & NSWindowOcclusionStateVisible) != 0, @[]);
}
- (void)fullChanged:(NSNotification *)note {
    fullscreen = [note.name isEqualToString:NSWindowDidEnterFullScreenNotification];
    plasma_post(PlasmaMailFull, fullscreen, @[]);
}
- (void)volumeMounted:(NSNotification *)note { plasma_post(PlasmaMailVolumes, 0, @[]); }
@end

static void add(NSMenu *menu, PlasmaRow row) {
    NSString *title = @(row.title);
    if (!title.length) {
        [menu addItem:NSMenuItem.separatorItem];
        return;
    }
    NSMenuItem *item = [menu addItemWithTitle:title action:@selector(choose:) keyEquivalent:row.key ? @(row.key) : @""];
    if (row.key) item.keyEquivalentModifierMask = row.mods;
    item.target = chrome;
    item.tag = row.item;
    items[@(row.item)] = item;
}

static NSMenu *insert(NSMenu *bar, NSString *title, NSInteger at) {
    NSMenuItem *top = [NSMenuItem new];
    top.submenu = [[NSMenu alloc] initWithTitle:title];
    [bar insertItem:top atIndex:at];
    return top.submenu;
}

static NSMenu *submenu(NSMenu *bar, NSString *title) {
    for (NSMenuItem *top in bar.itemArray)
        if ([top.submenu.title isEqualToString:title]) return top.submenu;
    return insert(bar, title, bar.numberOfItems);
}

static const PlasmaRow FILE_ROWS[] = {
    {PlasmaItemAddFolder, "Add Folder to Library…", "o", CMD},
    {PlasmaItemAddFiles, "Add Files to Library…", "O", CMD},
    {0, "", NULL, 0},
    {PlasmaItemNewPlaylist, "New Playlist", "n", CMD},
    {PlasmaItemNewSmart, "New Smart Playlist…", "n", CMD_OPT},
    {0, "", NULL, 0},
};

static const PlasmaRow EDIT_ROWS[] = {
    {0, "", NULL, 0},
    {PlasmaItemTrackInfo, "Track Info…", "i", CMD},
    {PlasmaItemFind, "Find", "f", CMD},
};

static const PlasmaRow CONTROL_ROWS[] = {
    {PlasmaItemPlay, "Play", NULL, 0},
    {PlasmaItemStop, "Stop", ".", CMD},
    {PlasmaItemStopAfter, "Stop After Current", NULL, 0},
    {PlasmaItemNext, "Next Track", NULL, 0},
    {PlasmaItemPrevious, "Previous Track", NULL, 0},
    {0, "", NULL, 0},
    {PlasmaItemShuffle, "Shuffle", NULL, 0},
    {PlasmaItemRepeatOff, "Repeat Off", NULL, 0},
    {PlasmaItemRepeatAll, "Repeat All", NULL, 0},
    {PlasmaItemRepeatOne, "Repeat One", NULL, 0},
    {PlasmaItemCrossfade, "Crossfade", NULL, 0},
    {0, "", NULL, 0},
    {PlasmaItemLouder, "Increase Volume", "\uF700", CMD},
    {PlasmaItemQuieter, "Decrease Volume", "\uF701", CMD},
    {PlasmaItemMute, "Mute", NULL, 0},
};

static const PlasmaRow VIEW_ROWS[] = {
    {PlasmaItemLibrary, "Library", "1", CMD},
    {PlasmaItemCompact, "Compact", "2", CMD},
    {PlasmaItemStage, "Stage", "3", CMD},
    {0, "", NULL, 0},
    {PlasmaItemBrowser, "Hide Column Browser", "b", CMD},
    {PlasmaItemQueue, "Show Queue", "u", CMD_OPT},
    {PlasmaItemEqualizer, "Show Equalizer", "e", CMD_OPT},
    {PlasmaItemPlaying, "Show Playing Track", "l", CMD},
    {0, "", NULL, 0},
    {PlasmaItemFullScreen, "Enter Full Screen", "f", CMD_CTRL},
};

#define ADD_ROWS(menu, rows) for (size_t i = 0; i < sizeof(rows) / sizeof(rows[0]); i++) add(menu, rows[i])

static void build_menus(NSMenu *bar) {
    items = [NSMutableDictionary new];
    NSMenu *app = bar.itemArray.firstObject.submenu;
    [app insertItemWithTitle:@"About Plasma" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@"" atIndex:0];
    [app insertItem:NSMenuItem.separatorItem atIndex:1];
    NSMenu *file = insert(bar, @"File", 1);
    ADD_ROWS(file, FILE_ROWS);
    NSMenu *window = submenu(bar, @"Window");
    NSInteger close = [window indexOfItemWithTarget:nil andAction:@selector(performClose:)];
    if (close >= 0) {
        NSMenuItem *item = [window itemAtIndex:close];
        [window removeItemAtIndex:close];
        item.title = @"Close Window";
        [file addItem:item];
    }
    NSMenu *edit = submenu(bar, @"Edit");
    ADD_ROWS(edit, EDIT_ROWS);
    NSMenu *controls = insert(bar, @"Controls", [bar indexOfItemWithSubmenu:edit] + 1);
    ADD_ROWS(controls, CONTROL_ROWS);
    NSMenu *view = submenu(bar, @"View");
    [view removeAllItems];
    ADD_ROWS(view, VIEW_ROWS);
}

static void open_urls(id self, SEL command, NSApplication *app, NSArray<NSURL *> *urls) { plasma_open_urls(urls); }

bool plasma_mac_prepare(void) {
    Class delegate = NSClassFromString(@"UiAppDelegate");
    return delegate && class_addMethod(delegate, @selector(application:openURLs:), (IMP)open_urls, "v@:@@");
}

static void watch_pointer(void) {
    pointer = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskRightMouseDown handler:^NSEvent *(NSEvent *event) {
        if (!chrome || event.window != chrome.window) return event;
        NSPoint at = [chrome convertPoint:event.locationInWindow fromView:nil];
        plasma_post(PlasmaMailPoint, ((int64_t)lround(at.x) << 32) | (uint32_t)lround(chrome.bounds.size.height - at.y), @[]);
        return nil;
    }];
}

bool plasma_mac_right_click(uint64_t host, float x, float y) {
    NSWindow *window = plasma_window(host);
    if (!window) return false;
    NSPoint at = NSMakePoint(x, window.contentView.bounds.size.height - y);
    NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
    [NSApp sendEvent:event];
    return true;
}

int64_t plasma_mac_attach(uint64_t host) {
    @autoreleasepool {
        NSWindow *window = plasma_window(host);
        if (!window) return -1;
        shell = host;
        chrome = [[PlasmaChrome alloc] initWithFrame:window.contentView.bounds];
        chrome.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        [chrome registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
        [window.contentView addSubview:chrome];
        build_menus(NSApp.mainMenu);
        watch_pointer();
        [NSApp addObserver:chrome forKeyPath:@"effectiveAppearance" options:0 context:NULL];
        NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
        [center addObserver:chrome selector:@selector(shownChanged:) name:NSWindowDidChangeOcclusionStateNotification object:window];
        [center addObserver:chrome selector:@selector(fullChanged:) name:NSWindowDidEnterFullScreenNotification object:window];
        [center addObserver:chrome selector:@selector(fullChanged:) name:NSWindowDidExitFullScreenNotification object:window];
        NSNotificationCenter *workspace = NSWorkspace.sharedWorkspace.notificationCenter;
        [workspace addObserver:chrome selector:@selector(motionChanged:) name:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil];
        [workspace addObserver:chrome selector:@selector(volumeMounted:) name:NSWorkspaceDidMountNotification object:nil];
        return look();
    }
}

void plasma_mac_detach(void) {
    if (!chrome) return;
    [NSEvent removeMonitor:pointer];
    pointer = nil;
    [NSApp removeObserver:chrome forKeyPath:@"effectiveAppearance"];
    [NSNotificationCenter.defaultCenter removeObserver:chrome];
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:chrome];
    [chrome removeFromSuperview];
    chrome = nil;
    shell = 0;
}

static void title(PlasmaItem item, NSString *text) {
    if (![items[@(item)].title isEqualToString:text]) items[@(item)].title = text;
}

static void check(PlasmaItem item, bool on) { items[@(item)].state = on ? NSControlStateValueOn : NSControlStateValueOff; }

void plasma_mac_menu(uint64_t bits) {
    bool playing = bits & 1, loaded = bits & 2, browser = bits & 256, queue = bits & 512, equalizer = bits & 1024, library = ((bits >> 6) & 3) == 0;
    title(PlasmaItemPlay, playing ? @"Pause" : @"Play");
    check(PlasmaItemStopAfter, bits & 4);
    check(PlasmaItemShuffle, bits & 8);
    for (int i = 0; i < 3; i++) check(PlasmaItemRepeatOff + i, ((bits >> 4) & 3) == (uint64_t)i);
    for (int i = 0; i < 3; i++) check(PlasmaItemLibrary + i, ((bits >> 6) & 3) == (uint64_t)i);
    title(PlasmaItemBrowser, browser ? @"Hide Column Browser" : @"Show Column Browser");
    title(PlasmaItemQueue, queue ? @"Hide Queue" : @"Show Queue");
    title(PlasmaItemEqualizer, equalizer ? @"Hide Equalizer" : @"Show Equalizer");
    check(PlasmaItemCrossfade, bits & 2048);
    title(PlasmaItemMute, bits & 4096 ? @"Unmute" : @"Mute");
    title(PlasmaItemFullScreen, fullscreen ? @"Exit Full Screen" : @"Enter Full Screen");
    items[@(PlasmaItemBrowser)].representedObject = @(library);
    for (NSNumber *item in @[@(PlasmaItemStop), @(PlasmaItemStopAfter), @(PlasmaItemNext), @(PlasmaItemPrevious), @(PlasmaItemPlaying)])
        items[item].representedObject = @(loaded);
}

bool plasma_mac_choose(int64_t item) {
    NSMenuItem *entry = items[@(item)];
    if (!entry) return false;
    [entry.menu update];
    if (!entry.enabled) return false;
    [entry.menu performActionForItemAtIndex:[entry.menu indexOfItem:entry]];
    return true;
}

size_t plasma_mac_menu_text(uint8_t *out, size_t capacity) {
    NSMutableString *text = [NSMutableString new];
    for (NSMenuItem *top in NSApp.mainMenu.itemArray) {
        [text appendFormat:@"%@\n", top.submenu.title];
        for (NSMenuItem *item in top.submenu.itemArray)
            if (!item.separatorItem) [text appendFormat:@"  %@\n", item.title];
    }
    return plasma_fill([text dataUsingEncoding:NSUTF8StringEncoding], out, capacity);
}

bool plasma_mac_frame(uint64_t host, float *out, size_t count) {
    NSWindow *window = plasma_window(host);
    if (!window || count < 4 || (window.styleMask & NSWindowStyleMaskFullScreen) || window.zoomed) return false;
    NSRect f = window.frame;
    out[0] = f.origin.x;
    out[1] = f.origin.y;
    out[2] = f.size.width;
    out[3] = f.size.height;
    return true;
}

void plasma_mac_limit(uint64_t host, float width) {
    NSWindow *window = plasma_window(host);
    window.contentMaxSize = NSMakeSize(width > 0 ? width : CGFLOAT_MAX, CGFLOAT_MAX);
    window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
}

void plasma_mac_fit(uint64_t host, float *frame, size_t count, bool placed) {
    NSWindow *window = plasma_window(host);
    NSScreen *screen = window.screen ?: NSScreen.mainScreen;
    if (!screen || count < 4) return;
    NSRect want = NSMakeRect(frame[0], frame[1], frame[2], frame[3]);
    if (placed) {
        CGFloat best = 0;
        for (NSScreen *each in NSScreen.screens) {
            NSRect seen = NSIntersectionRect(each.visibleFrame, want);
            CGFloat area = seen.size.width * seen.size.height;
            if (area > best) {
                best = area;
                screen = each;
            }
        }
    }
    NSRect room = screen.visibleFrame;
    want.size.width = MIN(want.size.width, room.size.width);
    want.size.height = MIN(want.size.height, room.size.height);
    if (!placed) {
        want.origin.x = NSMidX(room) - want.size.width / 2;
        want.origin.y = NSMidY(room) - want.size.height / 2;
    }
    want.origin.x = MAX(NSMinX(room), MIN(want.origin.x, NSMaxX(room) - want.size.width));
    want.origin.y = MAX(NSMinY(room), MIN(want.origin.y, NSMaxY(room) - want.size.height));
    frame[0] = want.origin.x;
    frame[1] = want.origin.y;
    frame[2] = want.size.width;
    frame[3] = want.size.height;
}

void plasma_mac_origin(uint64_t host, float x, float y) { [plasma_window(host) setFrameOrigin:NSMakePoint(x, y)]; }

bool plasma_mac_full(uint64_t host) { return (plasma_window(host).styleMask & NSWindowStyleMaskFullScreen) != 0; }

void plasma_mac_breathe(uint32_t ms) {
    CFAbsoluteTime end = CFAbsoluteTimeGetCurrent() + ms / 1000.0;
    for (CFAbsoluteTime left = ms / 1000.0; left > 0; left = end - CFAbsoluteTimeGetCurrent())
        if (CFRunLoopRunInMode(kCFRunLoopDefaultMode, left, false) == kCFRunLoopRunFinished) {
            [NSThread sleepForTimeInterval:MAX(end - CFAbsoluteTimeGetCurrent(), 0)];
            return;
        }
}

bool plasma_mac_open(const uint8_t *path, size_t length) {
    id<NSApplicationDelegate> delegate = NSApp.delegate;
    if (![delegate respondsToSelector:@selector(application:openURLs:)]) return false;
    [delegate application:NSApp openURLs:@[[NSURL fileURLWithPath:plasma_text(path, length)]]];
    return true;
}
