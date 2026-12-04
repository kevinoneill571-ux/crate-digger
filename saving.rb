# Saving exports for the browser version (server.rb). The same as live/save-host.js, which
# the Live device and the Mac app use; see that file for the addresses. Files go straight
# into the folder you picked (no new folder), and the folder is remembered in
# ~/Library/Application Support/Crate-Digger/settings.json, shared by every version.
require 'json'
require 'open3'
require 'fileutils'
require 'securerandom'

module Saving
  SETTINGS_DIR = File.join(Dir.home, 'Library/Application Support/Crate-Digger')
  SETTINGS = File.join(SETTINGS_DIR, 'settings.json')
  MUSIC = File.join(Dir.home, 'Music')
  @tokens = {}

  def self.read_settings
    JSON.parse(File.read(SETTINGS)) rescue {}
  end

  def self.write_settings(patch)
    FileUtils.mkdir_p(SETTINGS_DIR)
    File.write(SETTINGS, JSON.pretty_generate(read_settings.merge(patch)) + "\n")
  end

  def self.last_folder
    f = read_settings['exportFolder']
    f && File.directory?(f) ? f : nil
  end

  def self.clean(s)
    s.to_s.gsub(/[\/\\:\x00-\x1f]+/, '-').sub(/\A[.\s-]+/, '').strip[0, 150].to_s
  end

  def self.free_name(dir, name)
    ext = File.extname(name); base = name[0, name.length - ext.length]
    n = name; i = 2
    while File.exist?(File.join(dir, n)) do n = "#{base}-#{i}#{ext}"; i += 1 end
    n
  end

  def self.grant(dir)
    token = SecureRandom.hex(12)
    @tokens[token] = dir
    { token: token, path: dir, name: File.basename(dir) }
  end

  # The Mac's "choose folder" window, starting at the remembered folder (passed as an
  # argument, never pasted into the script).
  def self.choose
    script = ['on run argv', 'activate',
              'POSIX path of (choose folder with prompt "Choose where to save your WAV files" default location (POSIX file (item 1 of argv)))',
              'end run']
    out, st = Open3.capture2('/usr/bin/osascript', *script.flat_map { |l| ['-e', l] }, last_folder || MUSIC)
    dir = out.to_s.strip.chomp('/')
    return { cancelled: true } unless st.success? && !dir.empty?
    write_settings('exportFolder' => dir)
    grant(dir)
  end

  def self.save(token, name, append, data)
    dir = @tokens[token] or raise 'Choose a folder first.'
    name = clean(name)
    raise 'Missing file name.' if name.empty?
    FileUtils.mkdir_p(dir)
    if append
      File.open(File.join(dir, name), 'ab') { |f| f.write(data.to_s) }
      return name
    end
    final = free_name(dir, name)
    File.binwrite(File.join(dir, final), data.to_s)
    final
  end

  def self.serve(req, res)
    res['Cache-Control'] = 'no-store'
    res['Content-Type'] = 'application/json'
    q = WEBrick::HTTPUtils.parse_query(req.query_string.to_s)
    post = req.request_method == 'POST'
    body = if req.path == '/api/export/status'
             f = last_folder
             { ok: true, folder: f, name: f && File.basename(f) }
           elsif !post then res.status = 405; { says: 'POST only' }
           elsif req.path == '/api/export/choose' then choose
           elsif req.path == '/api/export/use' then (f = last_folder) ? grant(f) : { missing: true }
           elsif req.path == '/api/export/save' then { ok: true, name: save(q['token'].to_s, q['name'], q['append'] == '1', req.body) }
           else res.status = 404; { says: 'Not found' }
           end
    res.body = JSON.generate(body)
  rescue StandardError => e
    res.status = 400
    res.body = JSON.generate(ok: false, says: e.message)
  end
end
