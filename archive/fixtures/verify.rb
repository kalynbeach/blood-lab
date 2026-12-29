require "digest"
require "fileutils"
require "json"
require "open3"
require "tmpdir"

def check(condition, label)
  raise "Failed: #{label}" unless condition
end

def snapshot(root)
  Dir.glob("#{root}/**/*", File::FNM_DOTMATCH).map do |path|
    stat = File.lstat(path)
    digest = Digest::SHA256.file(path).hexdigest if stat.file? && path.end_with?(".als")
    [path, stat.ino, stat.mode, stat.size, stat.mtime, stat.ctime, digest]
  end
end

def cli(*args, code: 0)
  out, err, status = Open3.capture3(@env, @cli, "--json", *args)
  check(status.exitstatus == code, "#{args.inspect} returned #{status.exitstatus} #{err}")
  JSON.parse(out) if [0, 3].include?(code)
end

def scan(parsed, reused, removed, *args, errors: [])
  before = snapshot(@root)
  result = cli("scan", *args, code: errors.empty? ? 0 : 3)
  check(before == snapshot(@root), "source tree changed during scan")
  report = result.fetch("report")
  check(report.values_at("parsed", "reused", "removed") == [parsed, reused, removed], report.inspect)
  check(report.fetch("issues").map { |i| i.fetch("path") }.sort == errors.sort, report.inspect)
  result
end

Dir.mktmpdir("archive-proof-") do |tmp|
  work = File.realpath(tmp)
  proof = ARGV.empty? ? work : File.expand_path(ARGV.fetch(0))
  Dir.mkdir(proof, 0700) unless ARGV.empty?
  @env = { "ARCHIVE_HOME" => "#{work}/db", "TMPDIR" => work }
  @cli = "#{work}/archive"
  FileUtils.cp(File.expand_path("../build/archive", __dir__), @cli)
  path, error, status = Open3.capture3(@env, RbConfig.ruby, "#{__dir__}/create.rb")
  check(status.success?, error)
  @root = File.realpath(path.chomp)
  check(File.dirname(@root) == work, "fixture outside test directory")
  first, second = ["01", "02"].map { |n| "Glasshouse Project/Tide #{n}.als" }
  signal = "Relay Project/Signal.als"
  shared = "Library/Felt Kick.wav"
  other = "Relay Project/Samples/Felt Kick.wav"

  original = snapshot(@root)
  _, _, status = Open3.capture3(@env.merge("ARCHIVE_HOME" => "#{@root}/inside"), @cli, "scan", @root)
  check(status.exitstatus == 2 && original == snapshot(@root), "wrote an index into the source folder")
  accented = "#{work}/Cafe\u0301"
  Dir.mkdir(accented)
  composed = accented.unicode_normalize(:nfc)
  if File.identical?(accented, composed)
    _, _, status = Open3.capture3(@env.merge("ARCHIVE_HOME" => "#{composed}/db"), @cli, "scan", accented)
    check(status.exitstatus == 2 && Dir.empty?(accented), "wrote through a Unicode alias of the source")
  end
  db = scan(3, 0, 0, @root)
  File.symlink(@env["ARCHIVE_HOME"], "#{work}/alias")
  %w[catalog scan].each do |command|
    _, _, status = Open3.capture3(@env.merge("ARCHIVE_HOME" => "#{work}/alias"), @cli, command)
    check(status.exitstatus == 2, "#{command} followed an index directory link")
  end
  File.open(@env["ARCHIVE_HOME"], "r") do |writer|
    check(writer.flock(File::LOCK_EX | File::LOCK_NB), "could not reserve the writer lock")
    cli("scan", code: 1)
    check(cli("catalog") == db, "a second writer disturbed the snapshot")
  end
  check(cli("catalog") == db, "restart changed catalog")
  check(db.fetch("uses").size == 11, "reference multiplicity")
  hits = cli("sample", shared)
  check(hits.map { |u| u["setPath"] }.sort == [first, second, signal], "cross-project uses")
  check(hits.all? { |u| u["track"] == "Pulse" && u["state"] == "resolved" }, "track attribution")
  check(hits == cli("sample", "#{@root}/#{shared}"), "absolute lookup")
  check(cli("sample", other).map { |u| u["track"] } == ["Counterpoint"], "same-name lookup")
  check(cli("uses", "Felt Kick.wav").size == 4, "basename lookup")
  issues = cli("issues").fetch("references")
  check(issues.map { |i| i.values_at("name", "state") }.sort == [
    ["Dust.wav", "ambiguous"], ["Outside.wav", "unresolved"], ["Torn.wav", "missing"]
  ], "reference states")
  check(issues.find { |i| i["name"] == "Dust.wav" }.fetch("candidates").size == 2, "ambiguous paths")
  inspected = cli("inspect", second)
  check(inspected.fetch("modified") == File.mtime("#{@root}/#{second}").to_i, "set modification time")
  tracks = inspected.fetch("song").fetch("tracks")
  haze = tracks.find { |t| t["name"] == "Haze" }
  check(haze.fetch("clips").first.fetch("start") == 8.5, "fractional beat")
  check(haze.fetch("devices").map { |d| d["name"] } == ["Auto Filter", "Echo"], "device order")
  changes = cli("compare", first, second)
  stamps = [first, second].map { |path| db["sets"].find { |doc| doc["path"] == path }.fetch("stamp") }
  check(cli("compare", first, second, "--expect", *stamps) == changes, "guarded comparison")
  cli("compare", first, second, "--expect", "old", stamps.last, code: 2)
  cli("compare", first, second, "--expect", stamps.first, "old", code: 2)
  check(changes.any? { |c| c.values_at("before", "after") == ["114 BPM", "118 BPM"] }, "tempo delta")
  check(changes.any? { |c| c.values_at("before", "after") == ["Sketch", "Keys"] }, "renamed track")
  check((File.stat("#{@env["ARCHIVE_HOME"]}/catalog.json").mode & 077).zero?, "catalog permissions")
  app = File.expand_path("../build/Archive.app/Contents/MacOS/Archive", __dir__)
  2.times do |launch|
    captures = "#{proof}/proof-#{launch}"
    _, err, status = Open3.capture3(@env, app, "--proof", captures)
    check(status.success?, "background app #{launch} failed #{err}")
    if launch.zero?
      _, err, status = Open3.capture3(@env, "xcrun", "swift", "#{__dir__}/pixels.swift", captures)
      check(status.success?, "window check failed #{err}")
    end
    check(JSON.parse(File.read("#{captures}/uses.json")) == hits, "GUI sample results differ from CLI")
    check(JSON.parse(File.read("#{captures}/changes.json")) == changes, "GUI comparison differs from CLI")
    check(JSON.parse(File.read("#{captures}/possible.json")) == cli("possible", "Library/Dust.wav"), "GUI candidates differ")
    check(JSON.parse(File.read("#{captures}/issues.json")) == issues, "GUI reference issues differ")
    check(cli("catalog").fetch("report").fetch("reused") == 3, "CLI failed to reopen GUI rescan")
    %w[empty set sample possible comparison issues compact error].each do |screen|
      check(File.size("#{captures}/#{screen}.png") > 0, "missing #{screen} capture")
    end
  end
  puts "Window pixels passed. Two background app launches agreed with the CLI on sample and comparison rows."
  check(scan(0, 3, 0).fetch("uses") == db.fetch("uses"), "repeat scan")
  check(snapshot(@root) == original, "source tree changed after queries")

  file = "#{work}/db/catalog.json"
  cached = JSON.parse(File.read(file))
  [cached.reject { |k, _| k == "report" }, cached.merge("uses" => cached.fetch("uses").drop(1)),
   cached.merge("audio" => [])].each do |damaged|
    raw = JSON.generate(damaged)
    File.write(file, raw)
    cli("catalog", code: 2)
    cli("scan", code: 2)
    check(File.read(file) == raw, "incomplete catalog overwritten by implicit refresh")
  end
  cached["reader"] = 0
  cached["sets"].first["song"]["tempo"] = 99
  File.write(file, JSON.generate(cached))
  cli("catalog", code: 2)
  check(scan(3, 0, 0).fetch("sets").first.fetch("song").fetch("tempo") == 114, "reader upgrade")
  File.write(file, "{")
  cli("scan", code: 2)
  check(File.read(file) == "{", "damaged catalog overwritten by implicit refresh")
  scan(3, 0, 0, @root)
  extra = "Relay Project/Take.als"
  FileUtils.cp("#{@root}/#{signal}", "#{@root}/#{extra}")
  scan(1, 3, 0)
  check(cli("sample", shared).size == 4, "added set")
  file = "#{@root}/#{extra}"
  stamp = File.mtime(file)
  File.write(file, File.read(file).gsub("Pulse", "Drums"))
  File.utime(stamp, stamp, file)
  scan(1, 3, 0)
  check(cli("sample", shared).any? { |u| u["track"] == "Drums" }, "changed set")
  duplicate = File.read(file).gsub("Counterpoint", "Drums").sub('<AudioTrack Id="11">', '<AudioTrack Id="10">')
  File.write(file, duplicate)
  scan(1, 3, 0)
  [shared, other].each_with_index do |path, index|
    hit = cli("sample", path).find { |u| u["setPath"] == extra }
    check(hit.values_at("track", "trackId", "trackIndex") == ["Drums", "10", index], "duplicate track identity")
  end
  File.unlink(file)
  check(scan(0, 3, 1).fetch("uses") == db.fetch("uses"), "deleted set retained stale references")

  File.unlink("#{@root}/#{shared}")
  scan(0, 3, 0)
  check(cli("sample", shared).empty?, "missing sample still resolves")
  check(cli("uses", "Felt Kick.wav").count { |u| u["state"] == "missing" } == 3, "same-name fallback")
  FileUtils.touch("#{@root}/#{shared}")
  scan(0, 3, 0)
  check(cli("sample", shared) == hits, "sample-only recovery")

  File.rename(@root, "#{work}/moved")
  @root = "#{work}/moved"
  prior = cli("catalog")
  cli("scan", code: 2)
  check(cli("catalog") == prior, "failed rescan destroyed the previous catalog")
  scan(3, 0, 0, @root)
  check(cli("sample", shared).map { |u| u["setPath"] }.sort == [first, second, signal], "moved root")
  check(cli("sample", "#{prior.fetch("root")}/#{shared}").empty?, "stale absolute path")

  File.write("#{@root}/#{signal}", "<Ableton><LiveSet>")
  File.binwrite("#{@root}/broken.als", File.binread("#{@root}/#{first}")[0...-4])
  Dir.mkdir("#{work}/outside")
  FileUtils.cp("#{@root}/#{first}", "#{work}/outside/unselected.als")
  File.symlink("#{work}/outside", "#{@root}/linked")
  scan(0, 2, 0, errors: [signal, "broken.als", "linked"])
  check(cli("sets", code: 3).sort == [first, second], "invalid or linked sets in partial scan")
  check(cli("sample", shared, code: 3).size == 2, "partial scan retained malformed set")
  failures = cli("issues", code: 3).fetch("scan")
  check(failures.size == 3, "partial status after restart")
  captures = "#{proof}/partial"
  _, err, status = Open3.capture3(@env, app, "--proof", captures)
  check(status.success?, "background app failed to open partial index #{err}")
  check(JSON.parse(File.read("#{captures}/skipped.json")) == failures.map { |i| i.fetch("path") }, "GUI skipped files differ")
  check(JSON.parse(File.read("#{captures}/uses.json")) == cli("sample", shared, code: 3), "GUI partial uses differ")
  puts "Archive CLI passed lookup, inspection, comparison, incremental scans, relocation, partial scans and source integrity."
end
