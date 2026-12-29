import SwiftUI

enum ProofMode: String {
    case view = "--proof"
    case window = "--window-proof"
}

@main @MainActor struct Eigen {
    static func main() {
        let app = NSApplication.shared
        let proof = CommandLine.arguments.dropFirst().first.flatMap(ProofMode.init(rawValue:))
        app.setActivationPolicy(proof == nil ? .regular : .prohibited)
        let delegate = Delegate(proof: proof)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}

@MainActor final class Delegate: NSObject, NSApplicationDelegate {
    let proof: ProofMode?
    var window: NSWindow?

    init(proof: ProofMode?) { self.proof = proof }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let directory = proof != nil
            ? FileManager.default.temporaryDirectory.appendingPathComponent("Eigen-\(UUID().uuidString)")
            : URL.applicationSupportDirectory.appendingPathComponent("lab.blood.eigen/Studies")
        let studio = Studio(directory: directory)
        let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 1190, height: 820),
                              styleMask: proof == .view ? .borderless : [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: true)
        window.isReleasedWhenClosed = false
        window.title = "Eigen"
        window.appearance = NSAppearance(named: .darkAqua)
        window.contentMinSize = CGSize(width: 845, height: 610)
        let desk = NSHostingView(rootView: Desk(studio: studio))
        desk.sizingOptions = []
        window.contentView = desk
        self.window = window
        studio.render()
        if let proof {
            Task {
                do {
                    let target = CommandLine.arguments.dropFirst(2).first ?? (proof == .window ? "proof/window" : "proof/mac")
                    let out = URL(filePath: target, directoryHint: .isDirectory)
                    if proof == .window {
                        try await exerciseWindow(studio, window, out)
                    } else {
                        try await exercise(studio, desk, out)
                    }
                    try FileManager.default.removeItem(at: directory)
                    exit(0)
                } catch {
                    try? FileManager.default.removeItem(at: directory)
                    FileHandle.standardError.write(Data("Native proof failed. \(error.localizedDescription)\n".utf8))
                    exit(1)
                }
            }
        } else {
            let menu = NSMenu()
            let application = NSMenu()
            menu.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = application
            application.addItem(withTitle: "Quit Eigen", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
            let edit = NSMenu(title: "Edit")
            menu.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = edit
            for (name, key) in [("Cut", "x"), ("Copy", "c"), ("Paste", "v"), ("Select All", "a")] {
                let action = NSSelectorFromString(key == "a" ? "selectAll:" : name.lowercased() + ":")
                edit.addItem(withTitle: name, action: action, keyEquivalent: key)
            }
            NSApp.mainMenu = menu
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate()
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
