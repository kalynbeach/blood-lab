import SwiftUI

extension Color {
    init(hex: Int) {
        self.init(red: Double(hex >> 16) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    static let ink = Color(hex: 0x111214)
    static let panel = Color(hex: 0x191a1d)
    static let line = Color.white.opacity(0.12)
    static let dust = Color(hex: 0xa6a8ad)
    static let signal = Color(hex: 0xc1f584)
    static let warning = Color(hex: 0xffab72)
    static let lanes = [signal, Color(hex: 0x80c6e5), Color(hex: 0xc3a4e9), Color(hex: 0xff996b), Color(hex: 0xf2d280)]
}

extension View {
    func code(_ size: CGFloat = 11) -> some View {
        font(.system(size: size, weight: .medium, design: .monospaced))
    }
}

struct Caption: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased()).code(10).tracking(1.2).foregroundStyle(Color.dust)
    }
}

struct Strip: View {
    let tracks: [Track]
    var mini = false
    var accent = false
    var body: some View {
        Canvas { ctx, size in
            let lanes = tracks.map { $0.clips.filter { $0.lane == "arrangement" } }
            let clips = lanes.flatMap { $0 }
            let origin = min(0, clips.map(\.start).min() ?? 0)
            let extent = max(1, (clips.map(\.end).max() ?? 0) - origin)
            guard extent.isFinite else { return }
            let row = mini ? size.height / CGFloat(max(1, tracks.count)) : 43
            let top: CGFloat = mini ? 0 : 26
            if !mini {
                for i in 0...8 {
                    let x = (size.width - 1) * CGFloat(i) / 8
                    ctx.fill(Path(CGRect(x: x, y: top, width: 1, height: size.height - top)), with: .color(.line))
                    let beat = origin + extent * (Double(i) / 8)
                    let label = Text(beat.formatted(.number.precision(.fractionLength(0...2))))
                        .font(.system(size: 10, design: .monospaced)).foregroundColor(.dust)
                    if size.width > 520 || i.isMultiple(of: 2) {
                        ctx.draw(label, at: CGPoint(x: x, y: 9), anchor: i == 8 ? .trailing : .leading)
                    }
                }
            }
            for (i, entries) in lanes.enumerated() {
                let y = top + CGFloat(i) * row
                let color = mini ? (accent ? Color.signal : .dust) : Color.lanes[i % Color.lanes.count]
                if !mini { ctx.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1)), with: .color(.line)) }
                for clip in entries where clip.end > clip.start {
                    let start = (clip.start - origin) / extent * size.width
                    let width = (clip.end - clip.start) / extent * size.width
                    let r = CGRect(x: start, y: y + (mini ? 0 : 6), width: max(1, width - (mini ? 1 : 2)), height: max(1, row - (mini ? 1 : 12)))
                    ctx.fill(Path(r), with: .color(color.opacity(mini ? 0.78 : 0.93)))
                    if !mini && r.width > 40 {
                        let label = Text(clip.name).font(.system(size: 11, weight: .medium)).foregroundColor(.ink)
                        ctx.drawLayer { layer in
                            layer.clip(to: Path(r.insetBy(dx: 4, dy: 0)))
                            layer.draw(label, at: CGPoint(x: start + 7, y: r.midY), anchor: .leading)
                        }
                    }
                }
            }
        }
        .accessibilityHidden(true)
    }
}

struct Arrangement: View {
    @ObservedObject var library: Library
    let tracks: [Track]
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Caption("Arrangement  /  beats")
                Spacer()
                Text("\(tracks.count) tracks").code().foregroundStyle(Color.dust)
            }
            HStack(alignment: .top, spacing: 12) {
                VStack(spacing: 0) {
                    ForEach(tracks.indices, id: \.self) { i in
                        let t = tracks[i]
                        Button {
                            library.track = i
                        } label: {
                            HStack(spacing: 10) {
                                Text(String(format: "%02d", i + 1)).code().foregroundStyle(Color.lanes[i % Color.lanes.count])
                                Text(t.name.isEmpty ? t.kind.capitalized : t.name).lineLimit(1)
                                Spacer(minLength: 0)
                                if library.track == i { Image(systemName: "chevron.right").font(.caption2) }
                            }
                            .padding(.horizontal, 9).frame(height: 43)
                            .background(library.track == i ? Color.white.opacity(0.11) : .clear)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(t.name), \(t.kind), \(t.clips.count) clips")
                        .accessibilityAddTraits(library.track == i ? .isSelected : [])
                    }
                }.frame(width: 150).padding(.top, 26)
                Strip(tracks: tracks).frame(height: 26 + 43 * CGFloat(tracks.count))
                    .overlay {
                        VStack(spacing: 0) {
                            ForEach(tracks.indices, id: \.self) { i in
                                Color.clear.frame(height: 43).contentShape(Rectangle()).onTapGesture { library.track = i }
                            }
                        }.padding(.top, 26)
                    }
            }
        }
    }
}

struct TrackDetails: View {
    @ObservedObject var library: Library
    let track: Track
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(track.name).font(.title2.weight(.medium))
                Caption(track.kind + (track.parent.isEmpty ? "" : "  /  group #\(track.parent)"))
            }
            HStack(alignment: .top, spacing: 24) {
                VStack(alignment: .leading, spacing: 9) {
                    Caption("Devices")
                    if track.devices.isEmpty { Text("No devices").foregroundStyle(Color.dust) }
                    ForEach(track.devices.indices, id: \.self) { i in
                        let d = track.devices[i]
                        HStack {
                            Text(String(format: "%02d", i + 1)).code().foregroundStyle(Color.dust)
                            Text(d.name).help(d.patch.isEmpty ? d.kind : "\(d.kind) · \(d.patch)")
                                .padding(.leading, CGFloat(min(d.depth, 6)) * 12)
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 9) {
                    Caption("Clips  /  beats")
                    if track.clips.isEmpty { Text("No clips").foregroundStyle(Color.dust) }
                    ForEach(track.clips.indices, id: \.self) { i in
                        let clip = track.clips[i]
                        HStack {
                            Text(clip.name.isEmpty ? clip.kind : clip.name)
                            Spacer()
                            Text(clip.lane == "session" ? "Scene \(clip.slot)" : "\(clip.start.formatted()) – \(clip.end.formatted())")
                                .code().foregroundStyle(Color.dust)
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
            Caption("Sample references")
            if library.references.isEmpty { Text("No sample references on this track").foregroundStyle(Color.dust) }
            ForEach(Array(library.references.enumerated()), id: \.offset) { _, hit in
                VStack(alignment: .leading, spacing: 5) {
                    if hit.path.isEmpty {
                        Text("\(hit.name) · \(hit.state)").foregroundStyle(Color.warning)
                    } else {
                        Button {
                            library.sample = hit.path
                            library.browse(.samples)
                        } label: {
                            Label(hit.path, systemImage: "arrow.up.left").foregroundStyle(Color.signal)
                        }.buttonStyle(.plain)
                    }
                    Text([hit.context, hit.evidence].filter { !$0.isEmpty }.joined(separator: "   /   ")).code().foregroundStyle(Color.dust)
                    ForEach([hit.relative, hit.absolute].filter { !$0.isEmpty } + hit.candidates, id: \.self) { path in
                        Text(path).code().foregroundStyle(Color.dust).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }
}
