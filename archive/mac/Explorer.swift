import SwiftUI

private struct Rail: View {
    @ObservedObject var library: Library
    @FocusState private var search: Bool

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(SectionMode.allCases, id: \.self) { mode in
                    Button {
                        library.browse(mode)
                    } label: {
                        Text(mode.rawValue).font(.system(size: 13, weight: .medium))
                            .frame(maxWidth: .infinity).frame(height: 34)
                            .foregroundStyle(library.mode == mode ? Color.signal : Color.dust)
                            .overlay(alignment: .bottom) {
                                if library.mode == mode { Color.signal.frame(height: 2) }
                            }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }.padding(.horizontal, 14)
            if library.mode != .issues {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundStyle(Color.dust)
                    TextField(library.mode == .sets ? "Set, track or device" : "Sample name or path", text: $library.query)
                        .textFieldStyle(.plain).focused($search)
                        .onSubmit {
                            if let path = library.paths.first {
                                if library.mode == .samples { library.pick(path) } else { library.select(path) }
                            }
                            search = false
                        }
                    if !library.query.isEmpty {
                        Button { library.query = "" } label: { Image(systemName: "xmark.circle.fill") }.buttonStyle(.plain)
                    } else { Text("⌘F").code().foregroundStyle(Color.dust) }
                }.padding(10).background(Color.ink)
                    .overlay(Rectangle().stroke(search ? Color.signal : Color.line))
                    .padding(16)
            }
            ScrollViewReader { scroll in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if library.mode == .issues {
                            issues
                        } else {
                            let paths = library.paths
                            if paths.isEmpty { Text("No matches").foregroundStyle(Color.dust).padding(18) }
                            ForEach(paths, id: \.self) { path in
                                let sample = library.mode == .samples
                                let current = sample ? library.sample == path : library.selected == path
                                Button {
                                    if sample { library.pick(path) } else { library.select(path) }
                                } label: {
                                    HStack(spacing: 10) {
                                        VStack(alignment: .leading, spacing: 5) {
                                            Text((path as NSString).lastPathComponent)
                                                .font(.system(size: 14, weight: .medium)).foregroundStyle(current ? Color.signal : .white)
                                            Text((path as NSString).deletingLastPathComponent).code(11).foregroundStyle(Color.dust)
                                        }.lineLimit(1).truncationMode(.middle)
                                        Spacer(minLength: 0)
                                        if sample {
                                            Text("\(library.byFile[path]?.count ?? 0)").code().foregroundStyle(Color.dust)
                                        } else if let doc = library.catalog?.sets.first(where: { $0.path == path }) {
                                            Strip(tracks: doc.song.tracks, mini: true, accent: current).frame(width: 68, height: 26)
                                        }
                                    }.padding(.horizontal, 18).frame(height: 62)
                                    .background(current ? Color.signal.opacity(0.075) : Color.clear)
                                    .overlay(alignment: .leading) { if current { Color.signal.frame(width: 3) } }
                                    .contentShape(Rectangle())
                                }.buttonStyle(.plain).help(path).id(path)
                            }
                        }
                    }
                }
                .onChange(of: library.mode == .samples ? library.sample : library.selected) { _, path in scroll.scrollTo(path) }
            }
            if let db = library.catalog {
                VStack(alignment: .leading, spacing: 8) {
                    if !db.report.issues.isEmpty {
                        Button("Partial scan · \(db.report.issues.count) skipped") { library.browse(.issues) }
                            .foregroundStyle(Color.warning).buttonStyle(.plain)
                    }
                    let open = library.issues.count
                    Text("\(db.sets.count) \(db.sets.count == 1 ? "set" : "sets")  /  \(db.audio.count) \(db.audio.count == 1 ? "file" : "files")  /  \(open) open \(open == 1 ? "ref" : "refs")").code()
                    Text("\(db.report.parsed) parsed  ·  \(db.report.reused) reused  ·  \(db.report.removed) removed").code()
                }.foregroundStyle(Color.dust).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(18).overlay(alignment: .top) { Color.line.frame(height: 1) }
            }
        }.frame(width: 304).background(Color.panel)
            .onChange(of: library.searchID) { _, _ in search = true }
    }

    @ViewBuilder private var issues: some View {
        let failures = library.catalog?.report.issues ?? []
        Caption("Scan issues  /  \(failures.count)").padding(16)
        ForEach(failures.indices, id: \.self) { i in
            VStack(alignment: .leading) {
                Text(failures[i].path).foregroundStyle(Color.warning)
                Text(failures[i].reason).code().foregroundStyle(Color.dust)
            }.padding(.horizontal, 16).padding(.bottom, 12)
        }
        Caption("References  /  \(library.issues.count)").padding(16)
        ForEach(Array(library.issues.enumerated()), id: \.offset) { _, hit in
            Button { library.select(hit.setPath, hit: hit) } label: {
                VStack(alignment: .leading, spacing: 5) {
                    Text(hit.name.isEmpty ? "Unnamed reference" : hit.name).fontWeight(.medium)
                    Text("\(hit.state)  /  \(hit.track)").code().foregroundStyle(Color.warning)
                    Text(hit.setPath).lineLimit(2).code().foregroundStyle(Color.dust)
                }.padding(16).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }
}

private struct Occurrences: View {
    @ObservedObject var library: Library
    var body: some View {
        LazyVStack(alignment: .leading, spacing: 12) {
            HStack {
                Caption("Exact file  /  \(library.uses.count) \(library.uses.count == 1 ? "reference" : "references")")
                Spacer()
                Button("Choose sample…") { library.choose(folder: false) }
            }
            Text(library.sample).font(.title3.weight(.medium)).textSelection(.enabled)
            if library.uses.isEmpty { Text("No verified uses in this index.").foregroundStyle(Color.dust) }
            if !library.possible.isEmpty {
                Caption("Possible uses  /  \(library.possible.count) unverified")
                ForEach(Array(library.possible.enumerated()), id: \.offset) { _, hit in
                    Button {
                        library.browse(.issues)
                        library.select(hit.setPath, hit: hit)
                    } label: {
                        Label("\(hit.setPath)   /   \(hit.track)   ·   \(hit.state)", systemImage: "questionmark.diamond")
                            .foregroundStyle(Color.warning)
                    }.buttonStyle(.plain)
                }
            }
            ForEach(Array(library.uses.enumerated()), id: \.offset) { _, hit in
                Button {
                    library.browse(.sets)
                    library.select(hit.setPath, hit: hit)
                } label: {
                    HStack {
                        let isCurrent = library.selected == hit.setPath && library.track == hit.trackIndex
                        Image(systemName: isCurrent ? "arrow.right" : "circle").imageScale(.small).frame(width: 16)
                        Text(hit.setPath).lineLimit(1).truncationMode(.middle)
                        Spacer()
                        let context = hit.context.isEmpty ? "" : "  /  " + hit.context
                        Text("\(hit.trackIndex + 1)  \(hit.track)\(context)").code().lineLimit(1)
                        Text(hit.evidence).code().foregroundStyle(Color.dust).frame(width: 152, alignment: .trailing)
                    }.foregroundStyle(library.selected == hit.setPath ? Color.signal : .white)
                        .contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }.padding(.bottom, 18).overlay(alignment: .bottom) { Color.line.frame(height: 1) }
    }
}

private struct Inspection: View {
    @ObservedObject var library: Library
    let doc: Document
    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            HStack(alignment: .bottom, spacing: 16) {
                VStack(alignment: .leading, spacing: 7) {
                    Caption(doc.project == "." ? "Root folder" : doc.project)
                    Text(doc.title).font(.system(size: 36, weight: .medium)).tracking(-1.2).lineLimit(2).help(doc.path)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 7) {
                    Caption(doc.song.creator)
                    Text("Modified " + doc.saved).code().foregroundStyle(Color.dust)
                    Text("\(doc.song.tempo.formatted()) BPM").code(16)
                }
            }
            if let docs = library.catalog?.sets, docs.count > 1 {
                HStack {
                    Caption("From")
                    Picker("Version", selection: $library.baseline) {
                        Text("Choose a set").tag("")
                        ForEach(docs.filter { $0.path != doc.path }, id: \.path) { alt in
                            Text(alt.path + "  ·  " + alt.saved).tag(alt.path)
                        }
                    }.labelsHidden().frame(maxWidth: 340).onChange(of: library.baseline) { _, _ in library.changes = nil }
                    if library.changes == nil {
                        Button("Compare") { Task { await library.compare() } }.disabled(library.baseline.isEmpty)
                    } else { Button("Show arrangement") { library.changes = nil } }
                }
            }
            if let changes = library.changes {
                if let prior = library.catalog?.sets.first(where: { $0.path == library.baseline }) {
                    HStack(spacing: 20) {
                        ForEach([prior, doc], id: \.path) { version in
                            VStack(alignment: .leading, spacing: 8) {
                                Caption(version.title)
                                Strip(tracks: version.song.tracks, mini: true, accent: version.path == doc.path)
                                    .frame(height: 54)
                            }
                        }
                    }
                    Text("Each overview fits its own beat range. Tracks match by unique Live ID or Main role.").code().foregroundStyle(Color.dust)
                }
                Caption("Changes  /  \(changes.count)")
                if changes.isEmpty { Text("No changes in indexed fields.") }
                ForEach(changes.indices, id: \.self) { i in
                    let change = changes[i]
                    VStack(alignment: .leading, spacing: 8) {
                        Text(change.track + "   /   " + change.field).code().foregroundStyle(Color.dust)
                        if !change.before.isEmpty { Text("−   " + change.before).foregroundStyle(Color.warning) }
                        if !change.after.isEmpty { Text("+   " + change.after).foregroundStyle(Color.signal) }
                    }.textSelection(.enabled)
                }
            } else {
                Arrangement(library: library, tracks: doc.song.tracks)
                Color.line.frame(height: 1)
                if let track = library.currentTrack { TrackDetails(library: library, track: track) }
            }
        }
    }
}

struct Explorer: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ObservedObject var library: Library
    var staticDisplay = false
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 16) {
                HStack(spacing: 3) {
                    ForEach(0..<5) { i in
                        Rectangle().fill(Color.signal).frame(width: 4, height: [12, 20, 26, 20, 12][i])
                    }
                }.rotationEffect(.degrees(18)).accessibilityHidden(true)
                Text("Archive").font(.system(size: 21, weight: .semibold)).tracking(-0.6)
                if let path = library.catalog?.root, !path.isEmpty {
                    Text("/").foregroundStyle(Color.dust)
                    Text((path as NSString).lastPathComponent).lineLimit(1).foregroundStyle(Color.dust).help(path)
                }
                Spacer()
                if library.busy { Text("Reading index…").code().foregroundStyle(Color.signal) }
                Button("Choose folder…") { library.choose(folder: true) }.keyboardShortcut("o")
                Button("Rescan") { Task { await library.load(["scan"]) } }
                    .keyboardShortcut("r").disabled(library.catalog?.root.isEmpty != false)
            }.padding(.horizontal, 24).frame(height: 62)
            if let error = library.error {
                HStack {
                    Text(error).foregroundStyle(Color.warning).textSelection(.enabled)
                    Spacer()
                    Button("Dismiss") { library.error = nil }
                }.padding(16).background(Color.panel)
            }
            Color.line.frame(height: 1)
            if let db = library.catalog, !db.root.isEmpty {
                HStack(spacing: 0) {
                    Rail(library: library)
                    Color.line.frame(width: 1)
                    ScrollView {
                        VStack(alignment: .leading, spacing: 22) {
                            if library.mode == .samples { Occurrences(library: library) }
                            if let doc = library.document { Inspection(library: library, doc: doc) }
                            else if library.mode != .samples {
                                Text("No readable sets").font(.title)
                                Text("Check Issues or choose a folder containing .als files.").foregroundStyle(Color.dust)
                            }
                        }.frame(maxWidth: .infinity, alignment: .leading).padding(30)
                    }.id(library.selected)
                }
            } else {
                VStack(alignment: .leading, spacing: 16) {
                    Caption("Ableton Live  /  Local index")
                    Text("Where did that sample go?").font(.system(size: 34, weight: .medium))
                    Text("Choose a folder of projects to explore saved sets, tracks and sample references.\nArchive reads Live Sets and lists sample paths. It never plays or changes them.")
                        .foregroundStyle(Color.dust).lineSpacing(5)
                    Button("Choose a folder…") { library.choose(folder: true) }.controlSize(.large)
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.frame(minWidth: 990, minHeight: 660).background(Color.ink).foregroundStyle(Color.white)
            .preferredColorScheme(.dark).tint(Color.signal).disabled(library.busy)
            .transaction { if reduceMotion || staticDisplay { $0.disablesAnimations = true } }
    }
}
