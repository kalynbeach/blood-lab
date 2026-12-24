import AppKit

final class FeedbackWindow: NSWindow {
    override func sendEvent(_ event: NSEvent) {
        if event.type == .keyDown, event.modifierFlags.intersection([.command, .option, .control]).isEmpty,
           let key = event.charactersIgnoringModifiers?.lowercased(), let console = contentView as? Console {
            if event.isARepeat && [" ", "r", "s", "c", "p", "f", "b", "d"].contains(key) { return }
            if key != " " || !(firstResponder is NSButton) {
                if console.shortcut(key) { return }
            }
        }
        super.sendEvent(event)
    }
}

@MainActor
func makeWindow(_ console: Console) -> FeedbackWindow {
    let window = FeedbackWindow(contentRect: console.bounds, styleMask: [.titled, .closable, .resizable, .miniaturizable],
                                backing: .buffered, defer: false)
    window.title = "Feedback"
    window.appearance = NSAppearance(named: .darkAqua)
    window.contentMinSize = NSSize(width: 1060, height: 600)
    window.isReleasedWhenClosed = false
    window.contentView = console
    window.makeFirstResponder(console.stage)
    return window
}

final class App: NSObject, NSApplicationDelegate {
    var window: FeedbackWindow?
    func applicationDidFinishLaunching(_ note: Notification) {
        do {
            let console = try Console(offscreen: false, reduceMotion: NSWorkspace.shared.accessibilityDisplayShouldReduceMotion)
            let window = makeWindow(console)
            self.window = window
            let menu = NSMenu(), appItem = NSMenuItem(), app = NSMenu()
            app.addItem(withTitle: "Quit Feedback", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
            menu.addItem(appItem)
            menu.setSubmenu(app, for: appItem)
            let fileItem = NSMenuItem(), file = NSMenu(title: "File")
            for (title, action, key) in [
                ("Open media…", #selector(Console.openMedia), "o"), ("Recall patch…", #selector(Console.openPatch), "l"),
                ("Save patch…", #selector(Console.savePatch), "s"), ("Export PNG…", #selector(Console.saveFrame), "e")
            ] {
                file.addItem(withTitle: title, action: action, keyEquivalent: key).target = console
            }
            file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
            menu.addItem(fileItem)
            menu.setSubmenu(file, for: fileItem)
            NSApp.mainMenu = menu
            NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(motion), name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate()
            console.start()
        } catch {
            NSAlert(error: error).runModal()
            NSApp.terminate(nil)
        }
    }
    @objc func motion() {
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, let console = window?.contentView as? Console, !console.paused { console.command(1) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ note: Notification) { (window?.contentView as? Console)?.stop() }
}

let application = NSApplication.shared
let delegate = App()
if CommandLine.arguments.contains("--proof") {
    application.setActivationPolicy(.prohibited)
    Task { @MainActor in
        do {
            try await proof()
            exit(0)
        } catch {
            FileHandle.standardError.write(Data("Feedback proof failed: \(error)\n".utf8))
            exit(1)
        }
    }
    RunLoop.main.run()
} else {
    application.setActivationPolicy(.regular)
    application.delegate = delegate
    application.run()
}
