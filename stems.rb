# Stem separation for Crate-Digger in the browser, using the engine of the mix[flow] app
# installed on this Mac. The same thing as live/stems-host.js (used by the Live device and
# the Mac app), written in Ruby for server.rb. See that file for the addresses it answers.
require 'json'
require 'fileutils'
require 'securerandom'
require 'tmpdir'

module Stems
  HOME = Dir.home
  APPS = ['/Applications/mix[flow].app', File.join(HOME, 'Applications/mix[flow].app')]
  RUNTIME = File.join(HOME, 'Library/Application Support/@openflow/mix/runtime')
  HUB = File.join(HOME, '.cache/huggingface/hub')
  WORK = File.join(Dir.tmpdir, 'crate-digger-stems')
  MODELS = [
    { id: 'htdemucs_ft', label: 'Best quality · 4 stems', stems: %w[vocals drums bass other], note: 'Slowest. About 3× faster than real time.', hub: 'htdemucs-ft' },
    { id: 'htdemucs', label: 'Fast · 4 stems', stems: %w[vocals drums bass other], note: 'About 9× faster than real time.', hub: 'htdemucs' },
    { id: 'htdemucs_6s', label: '6 stems (adds guitar and piano)', stems: %w[vocals drums bass guitar piano other], note: 'Guitar and piano are rougher than the others.', hub: 'htdemucs-6s' }
  ]
  @jobs = {}
  # Stems from an earlier run that wasn't closed normally: clear out anything over a day old.
  Dir.glob(File.join(WORK, '*')).each { |p| FileUtils.rm_rf(p) if Time.now - File.mtime(p) > 24 * 3600 }
  @lock = Mutex.new

  def self.engine
    app = APPS.find { |a| File.exist?(File.join(a, 'Contents/Resources/app/python/separate.py')) }
    return { ok: false, says: "Stem separation uses the mix[flow] app, and it isn't installed on this Mac." } unless app
    unless File.exist?(File.join(RUNTIME, 'built.json'))
      return { ok: false, says: "mix[flow] is installed but its engine isn't set up yet. Open mix[flow] and separate any track once, then come back." }
    end
    res = File.join(app, 'Contents/Resources/app')
    { ok: true, uv: File.join(res, 'bin/uv'), bin: File.join(res, 'bin'), script: File.join(res, 'python/separate.py'), project: File.join(RUNTIME, 'env') }
  end

  def self.downloaded?(name)
    Dir.exist?(HUB) && Dir.children(HUB).any? { |d| d.downcase.end_with?('--' + name) }
  end

  def self.status
    e = engine
    { ok: e[:ok], says: e[:says] || "Using mix[flow]'s engine.",
      models: MODELS.map { |m| { id: m[:id], label: m[:label], stems: m[:stems], note: m[:note], downloaded: downloaded?(m[:hub]) } } }
  end

  def self.start(model_id, wav)
    e = engine
    raise e[:says] unless e[:ok]
    model = MODELS.find { |m| m[:id] == model_id } or raise 'Unknown model'
    raise 'No audio was sent.' if wav.nil? || wav.bytesize < 100
    id = SecureRandom.hex(6)
    dir = File.join(WORK, id)
    FileUtils.mkdir_p(File.join(dir, 'out'))
    File.binwrite(File.join(dir, 'input.wav'), wav)
    job = { id: id, dir: dir, state: 'running', stage: 'starting', done: 0, stems: [], says: '' }
    job[:stage] = "downloading the #{model[:label]} model (first time only, a few hundred MB)" unless downloaded?(model[:hub])
    out_r, out_w = IO.pipe
    err_r, err_w = IO.pipe
    env = { 'PATH' => "#{e[:bin]}:#{ENV['PATH'] || '/usr/bin:/bin'}" }
    pid = Process.spawn(env, e[:uv], 'run', '--project', e[:project], '--quiet', 'python', e[:script],
                        '--input', File.join(dir, 'input.wav'), '--out', File.join(dir, 'out'), '--model', model[:id],
                        in: :close, out: out_w, err: err_w)
    out_w.close; err_w.close
    job[:pid] = pid
    @lock.synchronize { @jobs[id] = job }
    noise = +''
    Thread.new { err_r.each_line { |l| noise = (noise + l)[-2000..-1] || (noise + l) } rescue nil }
    Thread.new do
      out_r.each_line do |line|
        ev = (JSON.parse(line) rescue nil) or next
        case ev['event']
        when 'stage' then job[:stage] = ev['stage']
        when 'progress' then job[:done] = ev['done']
        when 'written' then job[:stems] << { name: ev['source'], rms: ev['rms'] }
        when 'failed' then job[:says] = ev['says']
        when 'done' then job[:done] = 1; job[:stage] = 'done'
        end
      end
      _, st = Process.wait2(pid)
      job[:pid] = nil
      unless job[:state] == 'removed'
        if st.success? && !job[:stems].empty?
          job[:state] = 'done'
        else
          job[:state] = 'failed'
          last = noise.split("\n").map(&:strip).reject(&:empty?).last
          job[:says] = job[:says].to_s.empty? ? (last || "The engine stopped (code #{st.exitstatus}).") : job[:says]
        end
      end
    end
    id
  end

  def self.view(id)
    j = @jobs[id] or return nil
    { id: j[:id], state: j[:state], stage: j[:stage], done: j[:done], stems: j[:state] == 'done' ? j[:stems] : [], says: j[:says] }
  end

  def self.file(id, stem)
    j = @jobs[id]
    return nil unless j && j[:state] == 'done' && j[:stems].any? { |s| s[:name] == stem }
    File.join(j[:dir], 'out', stem + '.wav')
  end

  def self.remove(id)
    j = @lock.synchronize { @jobs.delete(id) } or return
    j[:state] = 'removed'
    (Process.kill('INT', j[:pid]) rescue nil) if j[:pid]
    FileUtils.rm_rf(j[:dir])
  end

  def self.stop_all
    @jobs.keys.each { |id| remove(id) }
  end

  # Mounted at /api/stems in server.rb.
  def self.serve(req, res)
    res['Cache-Control'] = 'no-store'
    json = lambda { |status, obj| res.status = status; res['Content-Type'] = 'application/json'; res.body = JSON.generate(obj) }
    q = WEBrick::HTTPUtils.parse_query(req.query_string.to_s) # from the address, also for POSTs
    case req.path
    when '/api/stems/status' then json.call(200, status)
    when '/api/stems/start'
      return json.call(405, says: 'POST only') unless req.request_method == 'POST'
      json.call(200, id: start(q['model'].to_s, req.body))
    when '/api/stems/job'
      v = view(q['id'].to_s)
      v ? json.call(200, v) : json.call(404, says: 'That job is gone.')
    when '/api/stems/file'
      f = file(q['id'].to_s, q['stem'].to_s)
      if f && File.exist?(f)
        res.status = 200; res['Content-Type'] = 'audio/wav'; res.body = File.binread(f)
      else
        json.call(404, says: 'No such stem.')
      end
    when '/api/stems/remove' then remove(q['id'].to_s); json.call(200, ok: true)
    else json.call(404, says: 'Not found')
    end
  rescue StandardError => e
    json.call(400, says: e.message)
  end
end
