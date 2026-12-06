# A tiny web server for Crate-Digger that only this Mac can reach.
# It tells the browser never to keep old copies of the app, so updates show up on reload.
require 'webrick'
require 'net/http'
require_relative 'stems'
require_relative 'saving'
require_relative 'folders'

port = (ARGV[0] || 8417).to_i
root = File.expand_path(File.dirname(__FILE__))

server = WEBrick::HTTPServer.new(
  Port: port, BindAddress: '127.0.0.1', DocumentRoot: root,
  AccessLog: [], Logger: WEBrick::Log.new($stderr, WEBrick::Log::WARN)
)
server.mount_proc('/') do |req, res|
  WEBrick::HTTPServlet::FileHandler.new(server, root).service(req, res)
  res['Cache-Control'] = 'no-store'
end
# Jamendo files, the UCSB Cylinder Archive (its search pages and its audio) and the sample
# pack ZIPs (SampleRadar's, and Goldbaby's on MediaFire) can't be read by a web page
# directly, so the app asks for them here. Only those addresses pass.
PROXY_HOSTS = /(\A|\.)jamendo\.com\z|\Acylinders\.library\.ucsb\.edu\z|\Acylinders\.s3-us-west-2\.amazonaws\.com\z|\Acdn\.mos\.musicradar\.com\z|\A(www|download\d+)\.mediafire\.com\z/
server.mount_proc('/proxy') do |req, res|
  res['Cache-Control'] = 'no-store'
  target = (URI(req.query['url'].to_s) rescue nil)
  3.times do
    unless target.is_a?(URI::HTTPS) && target.host =~ PROXY_HOSTS
      res.status = 403; res.body = 'Not allowed'; break
    end
    http = Net::HTTP.new(target.host, 443)
    http.use_ssl = true; http.open_timeout = 15; http.read_timeout = 120
    get = Net::HTTP::Get.new(target)
    get['Range'] = req['Range'] if req['Range']
    answer = http.request(get)
    if answer.is_a?(Net::HTTPRedirection)
      target = (URI.join(target, answer['location']) rescue nil)
      res.status = 502; res.body = 'Too many redirects'
      next
    end
    res.status = answer.code.to_i
    %w[Content-Type Content-Range Accept-Ranges].each { |h| res[h] = answer[h] if answer[h] }
    res.body = answer.body || ''
    break
  end
end
# Stem separation with mix[flow]'s engine (see stems.rb).
# Saving exports for pages that can't pick a folder themselves (see saving.rb).
server.mount_proc('/api/export') { |req, res| Saving.serve(req, res) }
# Your sample folders in the sidebar (see folders.rb).
server.mount_proc('/api/folders') { |req, res| Folders.serve(server, req, res) }
server.mount_proc('/api/stems') { |req, res| Stems.serve(req, res) }
at_exit { Stems.stop_all }
trap('INT') { server.shutdown }
trap('TERM') { server.shutdown }
puts "Crate-Digger is running at http://localhost:#{port}  (close this window to stop it)"
server.start
