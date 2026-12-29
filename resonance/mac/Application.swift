import AppKit

@main
@MainActor
enum Resonance {
    static func main() {
        let args = CommandLine.arguments.dropFirst()
        let app = NSApplication.shared
        app.setActivationPolicy(args.first?.hasPrefix("--") == true ? .prohibited : .regular)
        do {
            guard blood_thread_enter() == 0 else { throw Failure("Cannot initialize the Blood runtime.") }
            defer { blood_thread_leave() }
            switch args.first {
            case "--proof":
                guard args.count <= 2 else { throw Failure("Usage: Resonance --proof [folder]") }
                try proof(URL(fileURLWithPath: args.dropFirst().first ?? "build/proof/mac"))
            case "--render":
                guard args.count == 3 else { throw Failure("Usage: Resonance --render experiment.json still.png") }
                try render(URL(fileURLWithPath: args[2]), to: URL(fileURLWithPath: args[3]))
            default:
                let testing = args.first == "--window-proof"
                guard app.activationPolicy() == .regular || (testing && args.count == 1)
                else { throw Failure("Expected --proof, --window-proof or --render.") }
                let delegate = try Application(size: CGSize(width: 1300, height: 860), testing: testing)
                app.delegate = delegate
                withExtendedLifetime(delegate) { app.run() }
                if testing { throw Failure("Window closed before verification completed.") }
            }
        } catch {
            if app.activationPolicy() == .regular { NSAlert(error: error).runModal() }
            fputs("Resonance: \(error.localizedDescription)\n", stderr)
            exit(1)
        }
    }
}

private final class Application: NSObject, NSApplicationDelegate, NSWindowDelegate {
    let instrument: Instrument
    let window: NSWindow
    let testing: Bool

    init(size: CGSize, testing: Bool) throws {
        self.testing = testing
        let screen = NSScreen.main?.visibleFrame.size ?? size
        let minimum = CGSize(width: 960, height: 680)
        let initial = CGSize(width: max(minimum.width, min(screen.width, size.width)),
                             height: max(minimum.height, min(screen.height - 32, size.height)))
        instrument = try Instrument(size: initial, reduced: testing || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion)
        window = NSWindow(contentRect: instrument.bounds, styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        super.init()
        window.title = "Resonance"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 9 / 255, green: 11 / 255, blue: 14 / 255, alpha: 1)
        window.contentMinSize = minimum
        window.contentView = instrument
        window.setContentSize(initial)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.acceptsMouseMovedEvents = true
        window.center()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if testing {
            Task {
                do {
                    try await windowProof(window, instrument)
                    exit(0)
                } catch {
                    fputs("Resonance: \(error.localizedDescription)\n", stderr)
                    exit(1)
                }
            }
            return
        }
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let result = NSMenu(title: title)
            bar.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = result
            return result
        }
        let app = menu("Resonance")
        app.addItem(withTitle: "About Resonance", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Resonance", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Resonance", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("File")
        file.addItem(withTitle: "Open Experiment…", action: #selector(Instrument.openFile(_:)), keyEquivalent: "o")
        file.addItem(withTitle: "Save Experiment…", action: #selector(Instrument.saveFile(_:)), keyEquivalent: "s")
        file.addItem(withTitle: "Export PNG…", action: #selector(Instrument.exportPNG(_:)), keyEquivalent: "e")
        file.addItem(.separator())
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let windows = menu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        let fullscreen = windows.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullscreen.keyEquivalentModifierMask = [.control, .command]
        menu("Help").addItem(withTitle: "Keyboard Guide", action: #selector(Instrument.guide(_:)), keyEquivalent: "?")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(instrument)
        NSApp.activate()
    }

    func windowDidResignKey(_ notification: Notification) { instrument.send(9) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
