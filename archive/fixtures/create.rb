require "cgi"
require "fileutils"
require "open3"
require "tmpdir"
require "zlib"

def sample(relative: "", absolute: "", name: "")
  <<~XML
    <SampleRef><FileRef>
      <RelativePathType Value="#{relative.empty? ? 0 : 3}" />
      <RelativePath Value="#{CGI.escapeHTML(relative)}" />
      <Path Value="#{CGI.escapeHTML(absolute)}" />
      <Name Value="#{CGI.escapeHTML(name)}" />
      <Type Value="2" />
    </FileRef></SampleRef>
  XML
end

def clip(name, first, last, ref = nil)
  kind = ref ? "AudioClip" : "MidiClip"
  <<~XML
    <#{kind} Id="#{first.to_i}" Time="#{first}">
      <CurrentStart Value="#{first}" /><CurrentEnd Value="#{last}" />
      <Name Value="#{CGI.escapeHTML(name)}" />
      #{ref}
    </#{kind}>
  XML
end

def track(kind, id, name, devices, clips = [], session: "")
  lane = kind == "AudioTrack" ? "Sample" : "ClipTimeable"
  sequencer = unless clips.empty? && session.empty?
    <<~XML
      <MainSequencer>
        <ClipSlotsList><ClipSlot Id="0"><ClipSlot><Value>#{session}</Value></ClipSlot></ClipSlot></ClipSlotsList>
        <#{lane}><ArrangerAutomation><Events>#{clips.join}</Events></ArrangerAutomation></#{lane}>
      </MainSequencer>
    XML
  end
  <<~XML
    <#{kind} Id="#{id}">
      <Name><EffectiveName Value="#{name}" /><UserName Value="#{name}" /></Name>
      <TrackGroupId Value="-1" />
      <DeviceChain>
        #{sequencer}
        <DeviceChain><Devices>#{devices}</Devices></DeviceChain>
      </DeviceChain>
    </#{kind}>
  XML
end

def document(tempo, tracks)
  <<~XML
    <?xml version="1.0" encoding="UTF-8"?>
    <Ableton MajorVersion="5" MinorVersion="12.0_12203" Creator="Ableton Live 12.2.5" Revision="synthetic">
    <LiveSet>
      <Tracks>#{tracks.join}</Tracks>
      <MainTrack>
        <Name><EffectiveName Value="Main" /><UserName Value="" /></Name>
        <DeviceChain>
          <Mixer><Tempo><Manual Value="#{tempo}" /></Tempo><TimeSignature><Manual Value="201" /></TimeSignature></Mixer>
          <DeviceChain><Devices><Limiter Id="0" /></Devices></DeviceChain>
        </DeviceChain>
      </MainTrack>
    </LiveSet>
    </Ableton>
  XML
end

def tide(kick, revised:)
  sampler = <<~XML
    <OriginalSimpler Id="0">
      <Player><MultiSampleMap><SampleParts><MultiSamplePart Id="0">
        #{kick}
      </MultiSamplePart></SampleParts></MultiSampleMap></Player>
    </OriginalSimpler>
  XML
  sampler << '<Saturator Id="1" />' if revised
  pulse = [clip("Pickup", 0, 16), clip("Steady", 16, 48), clip("Double", 64, 96)]
  pulse << clip("Release", 96, 120) if revised
  haze = sample(relative: "Samples/Room & Air.wav")
  tracks = [
    track("MidiTrack", 1, "Pulse", sampler, pulse),
    track("AudioTrack", 2, "Haze", '<AutoFilter Id="0" /><Echo Id="1" />', [
      clip("Room & Air", revised ? 8.5 : 16, 48, haze), clip("Reverse", 80, 128, haze)
    ]),
    track("MidiTrack", 3, revised ? "Keys" : "Sketch", '<Drift Id="0" />', [
      clip("Suspension", 16, 32), clip("Resolve", 48, 80), clip("Reprise", 96, 128)
    ], session: clip("Alternate ending", 0, 8))
  ]
  tracks << track("MidiTrack", 4, "Undertow", '<Operator Id="0" />', [
    clip("Low", 24, 48), clip("Rise", 56, 88), clip("Hold", 88, 112)
  ]) if revised
  tracks << track("ReturnTrack", 5, "Return A", '<HybridReverb Id="0"><UserName Value="Hybrid Reverb" /></HybridReverb>')
  document(revised ? 118 : 114, tracks)
end

def signal(kick)
  document(126, [
    track("AudioTrack", 10, "Pulse", '<Compressor2 Id="0" />', [clip("Felt", 0, 32, kick)]),
    track("AudioTrack", 11, "Counterpoint", '<Echo Id="0" />', [
      clip("Resample", 32, 64, sample(relative: "Samples/Felt Kick.wav"))
    ]),
    track("AudioTrack", 12, "Fragments", '<Eq8 Id="0" />', [
      clip("Dust", 8, 16, sample(name: "Dust.wav")),
      clip("Torn", 48, 64, sample(relative: "Samples/Torn.wav")),
      clip("Outside", 80, 128, sample(absolute: "/Volumes/Offline/Outside.wav"))
    ])
  ])
end

def verify(path, root, context)
  xml = if File.binread(path, 2) == "\x1f\x8b".b
    Zlib::GzipReader.open(path, &:read)
  else
    File.binread(path)
  end
  tracks = "/Ableton/LiveSet/Tracks/*"
  ref = "SampleRef/FileRef[RelativePath/@Value='../Library/Felt Kick.wav']"
  usage = "#{tracks}[Name/UserName/@Value='Pulse']//#{context}//#{ref}"
  other = "#{tracks}[Name/UserName/@Value='Counterpoint']//SampleRef/FileRef[RelativePath/@Value='Samples/Felt Kick.wav']"
  query = "concat(count(#{tracks}//#{ref}), '|', count(#{usage}), '|', count(#{other}), '|', #{usage}/Path/@Value)"
  actual, error, status = Open3.capture3("/usr/bin/xmllint", "--nonet", "--xpath", query, "-", stdin_data: xml)
  abort error unless status.success?
  other_count = path == "Relay Project/Signal.als" ? 1 : 0
  abort "Unexpected sample references in #{path}" unless actual.chomp == "1|1|#{other_count}|#{root}/Library/Felt Kick.wav"
end

abort "Usage: ruby fixtures/create.rb" unless ARGV.empty?
root = File.realpath(Dir.mktmpdir("archive-fixture-"))
Dir.chdir(root) do
  ["Glasshouse Project", "Relay Project"].each do |project|
    FileUtils.mkdir_p("#{project}/Ableton Project Info")
    FileUtils.mkdir("#{project}/Samples")
  end
  Dir.mkdir("Library")
  FileUtils.touch([
    "Library/Felt Kick.wav", "Library/Dust.wav", "Relay Project/Samples/Felt Kick.wav",
    "Relay Project/Samples/Dust.wav", "Glasshouse Project/Samples/Room & Air.wav"
  ])
  kick = sample(relative: "../Library/Felt Kick.wav", absolute: "#{root}/Library/Felt Kick.wav")
  ["01", "02"].each do |version|
    path = "Glasshouse Project/Tide #{version}.als"
    Zlib::GzipWriter.open(path) { |gz| gz.write(tide(kick, revised: version == "02")) }
    verify(path, root, "Devices/OriginalSimpler")
  end
  path = "Relay Project/Signal.als"
  File.write(path, signal(kick))
  verify(path, root, "Events/AudioClip")
end
puts root
