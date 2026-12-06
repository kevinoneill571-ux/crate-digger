# Builds js/packs-index.js: the free sample packs from SampleRadar (MusicRadar) and
# Goldbaby, so Crate-Digger can search them. Neither site has a search API, and each
# pack is one ZIP file. For every pack this reads the ZIP's list of files (from the end
# of the ZIP, a few KB, not the whole download) and keeps the words in the file names,
# so a search for "rhodes" or "rimshot" finds the packs that have them.
#
# Run it again to pick up new packs (takes a few minutes):  ruby tools/packs-index.rb
require 'net/http'
require 'json'
require 'cgi'
require 'set'

OUT = File.expand_path('../js/packs-index.js', __dir__)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36'
SAMPLERADAR = 'https://www.musicradar.com/news/tech/sampleradar-free-sample-downloads-217833/1'
GOLDBABY = 'https://www.goldbaby.co.nz/freestuff.html'
AUDIO = /\.(wav|mp3|flac|ogg)\z/i
# Words that say nothing about the sound.
SKIP_WORDS = %w[wav mp3 flac ogg aif aiff bpm samples sample loops loop one shot shots the and for with
                free pack sampleradar musicradar goldbaby stereo mono version take bit khz].to_set

def get(url, range: nil, limit: 5)
  uri = URI(url)
  limit.times do
    req = Net::HTTP::Get.new(uri)
    req['User-Agent'] = UA
    req['Range'] = range if range
    res = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https', open_timeout: 20, read_timeout: 60) { |h| h.request(req) }
    if res.is_a?(Net::HTTPRedirection)
      uri = URI.join(uri.to_s, res['location'])
      next
    end
    raise "HTTP #{res.code} for #{url}" unless res.is_a?(Net::HTTPSuccess)
    return [res.body, res]
  end
  raise "Too many redirects for #{url}"
end

def page(url)
  get(url).first.force_encoding('UTF-8').scrub
end

def text(html)
  CGI.unescapeHTML(html.to_s.gsub(/<[^>]*>/, ' ').gsub('&nbsp;', ' ')).gsub(/[\s\u00a0]+/, ' ').strip
end

# The names of the files in a ZIP, read from its last few KB (the "central directory").
def zip_names(url)
  tail, res = get(url, range: 'bytes=-65558')
  raise 'no ranges' unless res.code == '206'
  total = res['content-range'].to_s[%r{/(\d+)}, 1].to_i
  tail = tail.b
  e = tail.rindex("PK\x05\x06".b) or raise 'not a ZIP'
  count, size, offset = tail[e + 10, 10].unpack('vVV')
  raise 'ZIP64 not supported' if offset == 0xFFFFFFFF
  dir = if size <= e then tail[e - size, size]
        else get(url, range: "bytes=#{offset}-#{offset + size - 1}").first.b end
  names = []
  p = 0
  count.times do
    break unless dir[p, 4] == "PK\x01\x02".b
    nlen, xlen, clen = dir[p + 28, 6].unpack('vvv')
    names << dir[p + 46, nlen].force_encoding('UTF-8').scrub
    p += 46 + nlen + xlen + clen
  end
  [names, total]
end

def audio_files(names)
  names.reject { |n| n.include?('__MACOSX') || File.basename(n).start_with?('._') }.grep(AUDIO)
end

def keywords(files, title)
  have = title.downcase.scan(/[a-z]+/).to_set
  counts = Hash.new(0)
  files.each { |f| f.downcase.gsub(/([a-z])([0-9])|([0-9])([a-z])/, '\1\3 \2\4').scan(/[a-z]{3,}/).uniq.each { |w| counts[w] += 1 } }
  counts.reject { |w, _| SKIP_WORDS.include?(w) || have.include?(w) }.sort_by { |w, n| [-n, w] }.first(120).map(&:first).join(' ')
end

packs = []

# ---- SampleRadar: the A to Z list in MusicRadar's SampleRadar article ----
html = page(SAMPLERADAR)
az = html[/free-sample-downloads-a-to-z.*?id="w-x-y-z.*?(?=<h2|<\/article)/m] or abort 'SampleRadar A to Z list not found'
links = az.scan(%r{<a[^>]+href="(https://www\.musicradar\.com/[^"]+)"[^>]*>(.*?)</a>}m).map { |u, t| [u, text(t)] }
links = links.uniq(&:first).select { |_, t| t =~ /free|sample|pack|loop/i }
warn "SampleRadar: #{links.size} pack pages"
links.each_with_index do |(url, name), i|
  sleep 0.3
  begin
    p = page(url)
    zips = p.scan(%r{https://cdn\.mos\.musicradar\.com/[^"'\s<>]+?\.zip}).uniq
    next warn("  no ZIP: #{name}") if zips.empty?
    desc = text(p[/<meta name="description" content="([^"]*)"/, 1])
    zips.each_with_index do |zip, n|
      names, size = zip_names(zip)
      files = audio_files(names)
      next if files.empty?
      title = name.sub(/\A(SampleRadar:|Samples)\s+/i, '') + (zips.size > 1 ? " (part #{n + 1})" : '')
      packs << { s: 'sr', t: title, d: desc[0, 200], p: url, z: zip, n: files.size, b: size, k: keywords(files, title) }
    end
  rescue => e
    warn "  skipped #{name}: #{e.message}"
  end
  warn "  #{i + 1}/#{links.size}" if (i + 1) % 25 == 0
end

# ---- Goldbaby: the free packs page (each pack is a ZIP on MediaFire) ----
gb = page(GOLDBABY)
# Each pack is a block: its download link, then its name and description.
gb.split(/<div class='spgrItem'>/).drop(1).each do |item|
  url = item[%r{href="(https://www\.mediafire\.com/file/[^"]+)"}, 1] or next
  file = URI.decode_www_form_component(url[%r{/file/[^/]+/([^/]+)}, 1].to_s)
  title = text(item[%r{<h3[^>]*>(.*?)</h3>}m, 1])
  title = file.sub(/\.zip\z/i, '').tr('_', ' ') if title.empty?
  desc = item[%r{class='spgrDescription'>(.*)}m, 1].to_s.split(%r{</p>}).map { |b| text(b) }
             .reject { |b| b.empty? || b =~ /click (the )?image|check out the full version/i }.join(' ')
  sleep 0.5
  begin
    names, size = zip_names(url)
    files = audio_files(names)
    next warn("  no audio in #{title}") if files.empty?
    packs << { s: 'gb', t: title, d: desc[0, 200], p: GOLDBABY, z: url, n: files.size, b: size, k: keywords(files, title) }
  rescue => e
    warn "  skipped Goldbaby #{title}: #{e.message}"
  end
end
warn "Goldbaby: #{packs.count { |x| x[:s] == 'gb' }} packs"

File.write(OUT, <<~JS)
  // Free sample packs from SampleRadar (MusicRadar) and Goldbaby, for searching.
  // Made by tools/packs-index.rb (#{Time.now.strftime('%Y-%m-%d')}). Don't edit by hand.
  // s = site, t = title, d = description, p = page, z = ZIP, n = sounds, b = ZIP size,
  // k = words from the pack's file names.
  const SAMPLE_PACKS = #{JSON.generate(packs)};
JS
warn "Wrote #{OUT} (#{packs.size} packs, #{packs.sum { |x| x[:n] }} sounds, #{(File.size(OUT) / 1024.0).round} KB)"
