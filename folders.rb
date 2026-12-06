# Your sample folders, for the browser version (server.rb). The same as
# live/folders-host.js, which the Live device, the plugin and the Mac app use; see that
# file for the addresses. The list is kept in
# ~/Library/Application Support/Crate-Digger/settings.json ("sampleFolders"), shared by
# every version. Files are read where they are; only audio files inside a listed folder
# can be read.
require 'json'
require 'digest'
require 'open3'
require 'webrick'
require_relative 'saving'

module Folders
  AUDIO = /\.(wav|wave|aif|aiff|mp3|flac|ogg|m4a|aac)\z/i
  TYPES = { 'wav' => 'audio/wav', 'wave' => 'audio/wav', 'aif' => 'audio/aiff', 'aiff' => 'audio/aiff', 'mp3' => 'audio/mpeg',
            'flac' => 'audio/flac', 'ogg' => 'audio/ogg', 'm4a' => 'audio/mp4', 'aac' => 'audio/aac' }.freeze
  MAX_FILES = 50_000
  MAX_FOLDERS = 20_000

  def self.id_of(dir)
    Digest::SHA1.hexdigest(dir)[0, 12]
  end

  def self.saved
    list = Saving.read_settings['sampleFolders']
    list.is_a?(Array) ? list.grep(String) : []
  end

  def self.describe(dir)
    { id: id_of(dir), name: File.basename(dir), path: dir, found: File.directory?(dir) }
  end

  def self.by_id(id)
    saved.find { |d| id_of(d) == id }
  end

  def self.list_audio(root)
    files = []
    queue = ['']
    dirs = 0
    more = false
    until queue.empty?
      rel = queue.shift
      dirs += 1
      if dirs > MAX_FOLDERS then more = true; break end
      names = (Dir.children(File.join(root, rel)).sort rescue [])
      names.each do |name|
        next if name.start_with?('.') || name == '__MACOSX'
        p = rel.empty? ? name : "#{rel}/#{name}"
        full = File.join(root, p)
        next if File.symlink?(full) && File.directory?(full)
        if File.directory?(full) then queue << p
        elsif name =~ AUDIO && File.file?(full) then files << { p: p, s: File.size(full) }
        end
      end
      if files.size >= MAX_FILES then files = files.first(MAX_FILES); more = true; break end
    end
    { files: files, more: more }
  end

  def self.file_for(id, rel)
    root = by_id(id)
    return nil unless root && rel.to_s =~ AUDIO
    real_root = File.realpath(root)
    real = File.realpath(File.expand_path(rel, root))
    return nil unless real.start_with?(real_root + '/') && File.file?(real)
    real
  rescue SystemCallError
    nil
  end

  def self.json(res, status, body)
    res.status = status
    res['Content-Type'] = 'application/json'
    res['Cache-Control'] = 'no-store'
    res.body = JSON.generate(body)
  end

  def self.serve(server, req, res)
    q = WEBrick::HTTPUtils.parse_query(req.query_string.to_s) # the ?id=, also for POSTs
    path = req.path
    if path == '/api/folders' && req.request_method == 'GET'
      return json(res, 200, ok: true, folders: saved.map { |d| describe(d) })
    end
    if path == '/api/folders/list'
      root = by_id(q['id'].to_s)
      return json(res, 404, ok: false, says: "That folder isn't in the sidebar any more.") unless root
      return json(res, 200, ok: true, missing: true, files: []) unless File.directory?(root)
      return json(res, 200, { ok: true }.merge(list_audio(root)))
    end
    if path == '/api/folders/file'
      file = file_for(q['id'].to_s, q['p'].to_s)
      return json(res, 404, ok: false, says: "That sound isn't there any more.") unless file
      # WEBrick's own file sender handles Range requests (seeking in long files).
      begin
        WEBrick::HTTPServlet::DefaultFileHandler.new(server, file).service(req, res)
      rescue WEBrick::HTTPStatus::Status => e # how WEBrick says "206 Partial Content"
        res.status = e.code
      end
      res['Content-Type'] = TYPES[File.extname(file).delete('.').downcase] || 'application/octet-stream' unless res['Content-Type'].to_s.start_with?('multipart')
      res['Cache-Control'] = 'no-store'
      return
    end
    return json(res, 405, ok: false) unless req.request_method == 'POST'
    if path == '/api/folders/add'
      list = saved
      dir = choose(list.empty? ? File.join(Dir.home, 'Music') : File.dirname(list.last))
      return json(res, 200, cancelled: true) unless dir
      Saving.write_settings('sampleFolders' => list + [dir]) unless list.include?(dir)
      return json(res, 200, ok: true, folder: describe(dir), already: list.include?(dir), folders: saved.map { |d| describe(d) })
    end
    if path == '/api/folders/remove'
      id = q['id'].to_s
      Saving.write_settings('sampleFolders' => saved.reject { |d| id_of(d) == id })
      return json(res, 200, ok: true, folders: saved.map { |d| describe(d) })
    end
    json(res, 404, ok: false)
  rescue => e
    json(res, 500, ok: false, says: e.message)
  end

  # The Mac's "choose folder" window (the start folder is passed as an argument, never
  # pasted into the script).
  def self.choose(start)
    script = ['on run argv', 'activate',
              'POSIX path of (choose folder with prompt "Choose a folder of your samples" default location (POSIX file (item 1 of argv)))',
              'end run']
    out, st = Open3.capture2('/usr/bin/osascript', *script.flat_map { |l| ['-e', l] }, start)
    dir = out.to_s.strip.chomp('/')
    st.success? && !dir.empty? ? File.expand_path(dir) : nil
  end
end
