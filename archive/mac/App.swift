import AppKit
import ScreenCaptureKit
import SwiftUI

@main @MainActor
struct ArchiveApp {
    static let library = Library()
    static var window: NSWindow!
    static let delegate = Lifecycle()

    @MainActor final class Lifecycle: NSObject, NSApplicationDelegate {
        func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    }

    static func main() {
        let app = NSApplication.shared
        let args = Array(CommandLine.arguments.dropFirst())
        let proof = args.first == "--proof"
        app.setActivationPolicy(proof ? .prohibited : .regular)
        app.delegate = delegate
        app.appearance = NSAppearance(named: .darkAqua)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Archive"
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 990, height: 660)
        window.contentView = NSHostingView(rootView: Explorer(library: library))
        installMenu(app)
        if proof {
            Task {
                do {
                    guard args.count == 2, ProcessInfo.processInfo.environment["ARCHIVE_HOME"]?.hasPrefix("/") == true else {
                        throw Engine.Failure("Proof needs a fixture store and destination")
                    }
                    window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
                    window.ignoresMouseEvents = true
                    window.orderBack(nil)
                    try await verify(URL(fileURLWithPath: args[1], isDirectory: true))
                    exit(0)
                } catch {
                    FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
                    exit(1)
                }
            }
        } else {
            window.center()
            window.makeKeyAndOrderFront(nil)
            app.activate()
            Task { await library.load(["catalog"]) }
        }
        app.run()
    }

    static func installMenu(_ app: NSApplication) {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let menu = NSMenu(title: title)
            bar.addItem(item)
            item.submenu = menu
            return menu
        }
        menu("Archive").addItem(withTitle: "Quit Archive", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = menu("Edit")
        for (title, key, action) in [("Cut", "x", "cut:"), ("Copy", "c", "copy:"), ("Paste", "v", "paste:"), ("Select All", "a", "selectAll:")] {
            edit.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
        }
        let view = menu("View")
        for (i, mode) in SectionMode.allCases.enumerated() {
            let item = view.addItem(withTitle: mode.rawValue, action: #selector(Lifecycle.browse(_:)), keyEquivalent: "\(i + 1)")
            item.target = delegate
            item.tag = i
        }
        view.addItem(withTitle: "Find", action: #selector(Lifecycle.find), keyEquivalent: "f").target = delegate
        view.addItem(withTitle: "Find Sample…", action: #selector(Lifecycle.sample), keyEquivalent: "p").target = delegate
        menu("Window").addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        app.mainMenu = bar
        NSEvent.addLocalMonitorForEvents(matching: .keyDown, handler: key)
    }

    static func key(_ event: NSEvent) -> NSEvent? {
        guard event.window === window, !(window.firstResponder is NSTextView), !library.busy,
              event.modifierFlags.intersection([.command, .control, .option]).isEmpty else { return event }
        switch event.keyCode {
        case 125: library.step(1)
        case 126: library.step(-1)
        case 53: library.changes = nil
        default: return event
        }
        return nil
    }

    static func capture(_ url: URL) async throws {
        try await Task.sleep(for: .milliseconds(150))
        let content = try await SCShareableContent.currentProcess
        guard !NSApp.isActive, let own = content.windows.first(where: { $0.windowID == window.windowNumber }) else {
            throw Engine.Failure("Background window unavailable")
        }
        let config = SCStreamConfiguration()
        config.showsCursor = false
        config.ignoreShadowsSingleWindow = true
        config.width = Int(own.frame.width)
        config.height = Int(own.frame.height)
        let frame = try await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(desktopIndependentWindow: own), configuration: config)
        guard let data = NSBitmapImageRep(cgImage: frame).representation(using: .png, properties: [:]) else {
            throw Engine.Failure("No window pixels")
        }
        try data.write(to: url)
    }

    static func switchView(_ digit: String) throws {
        guard let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command,
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, characters: digit, charactersIgnoringModifiers: digit, isARepeat: false, keyCode: digit == "1" ? 18 : 19),
              NSApp.mainMenu?.performKeyEquivalent(with: event) == true else {
            throw Engine.Failure("View shortcut unavailable")
        }
    }

    static func verify(_ folder: URL) async throws {
        func shot(_ name: String) async throws { try await capture(folder.appendingPathComponent(name + ".png")) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try await shot("empty")
        await library.load(["catalog"])
        let first = "Glasshouse Project/Tide 01.als"
        let second = "Glasshouse Project/Tide 02.als"
        if let db = library.catalog, db.sets.map(\.path) == [first, second], !db.report.issues.isEmpty {
            library.browse(.issues)
            try await shot("partial")
            library.browse(.samples)
            library.pick("Library/Felt Kick.wav")
            try JSONEncoder().encode(library.uses).write(to: folder.appendingPathComponent("uses.json"))
            try JSONEncoder().encode(db.report.issues.map(\.path)).write(to: folder.appendingPathComponent("skipped.json"))
            return
        }
        guard library.catalog?.sets.map(\.path) == [first, second, "Relay Project/Signal.als"] else {
            throw Engine.Failure(library.error ?? "Expected the demonstration fixture")
        }
        guard library.selected == first else { throw Engine.Failure("Startup selection") }
        try await shot("startup")
        guard let down = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
                                           windowNumber: window.windowNumber, context: nil, characters: "\u{f701}",
                                           charactersIgnoringModifiers: "\u{f701}", isARepeat: false, keyCode: 125) else {
            throw Engine.Failure("Down arrow unavailable")
        }
        NSApp.sendEvent(down)
        guard library.selected == second, library.document?.song.tempo == 118 else { throw Engine.Failure("Set navigation") }
        try await shot("set")
        try switchView("2")
        guard library.mode == .samples else { throw Engine.Failure("Samples shortcut failed") }
        try switchView("1")
        try await shot("haze")
        guard library.mode == .sets, library.currentTrack?.name == "Haze" else { throw Engine.Failure("Menu navigation failed") }
        await library.load(["scan"])
        try await shot("rescanned")
        guard library.catalog?.report.reused == 3, library.currentTrack?.name == "Haze" else {
            throw Engine.Failure("Rescan lost the selected track")
        }
        library.browse(.samples)
        library.query = "Felt Kick"
        guard library.paths.count == 2 else { throw Engine.Failure("Sample search") }
        library.pick("Library/Felt Kick.wav")
        let hits = library.uses
        guard hits.count == 3, library.currentTrack?.name == "Pulse" else { throw Engine.Failure("Sample attribution") }
        try await shot("sample")
        library.pick("Relay Project/Samples/Felt Kick.wav")
        guard library.track == 1, library.currentTrack?.name == "Counterpoint", library.references == library.uses else {
            throw Engine.Failure("Same-name sample on another track")
        }
        library.browse(.sets)
        library.select(second)
        await library.compare()
        guard let changes = library.changes, changes.contains(where: { $0.after == "118 BPM" }) else {
            throw Engine.Failure(library.error ?? "Comparison")
        }
        try await shot("comparison")
        library.browse(.samples)
        library.pick("Library/Dust.wav")
        guard library.uses.isEmpty, library.possible.count == 1 else { throw Engine.Failure("Unverified candidates") }
        try await shot("possible")
        try JSONEncoder().encode(library.possible).write(to: folder.appendingPathComponent("possible.json"))
        library.browse(.sets)
        guard library.document != nil else { throw Engine.Failure("Lost set selection") }
        library.browse(.issues)
        try JSONEncoder().encode(library.issues).write(to: folder.appendingPathComponent("issues.json"))
        guard let ambiguous = library.issues.first(where: { $0.state == "ambiguous" }) else { throw Engine.Failure("No ambiguous reference") }
        library.select(ambiguous.setPath, hit: ambiguous)
        try await shot("issues")
        window.setContentSize(NSSize(width: 990, height: 660))
        window.contentView = NSHostingView(rootView: Explorer(library: library, staticDisplay: true))
        library.browse(.samples)
        library.pick("Library/Felt Kick.wav")
        try await shot("compact")
        await library.load(["scan"])
        guard library.catalog?.report.reused == 3, library.uses == hits else { throw Engine.Failure("Native rescan") }
        library.query = "absent.wav"
        guard library.paths.isEmpty else { throw Engine.Failure("Empty search") }
        await library.load(["inspect", "Missing.als"])
        guard library.error != nil else { throw Engine.Failure("Engine error was swallowed") }
        try await shot("error")
        try JSONEncoder().encode(hits).write(to: folder.appendingPathComponent("uses.json"))
        try JSONEncoder().encode(changes).write(to: folder.appendingPathComponent("changes.json"))
    }
}

extension ArchiveApp.Lifecycle {
    @objc func browse(_ item: NSMenuItem) { ArchiveApp.library.browse(SectionMode.allCases[item.tag]) }
    @objc func sample() { ArchiveApp.library.choose(folder: false) }
    @objc func find() {
        if ArchiveApp.library.mode == .issues { ArchiveApp.library.browse(.sets) }
        ArchiveApp.library.searchID += 1
    }
}
