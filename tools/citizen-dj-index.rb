# Builds js/citizen-dj-index.js: a list of every record in the Library of Congress's
# Citizen DJ sample packs (citizen-dj.labs.loc.gov), so Crate-Digger can search them
# without asking Citizen DJ each time. Citizen DJ has no search API, but each
# collection has a "use" page listing its records and their excerpt WAVs.
#
# Run it again if Citizen DJ adds collections:  ruby tools/citizen-dj-index.rb
require 'net/http'
require 'json'
require 'cgi'

SITE = 'https://citizen-dj.labs.loc.gov'
OUT = File.expand_path('../js/citizen-dj-index.js', __dir__)

def get(url)
  uri = URI(url)
  4.times do |i|
    res = Net::HTTP.get_response(uri)
    return res.body.force_encoding('UTF-8') if res.is_a?(Net::HTTPSuccess)
    sleep 1 + i
  end
  raise "Couldn't load #{url}"
end

text = ->(html) { CGI.unescapeHTML(html.gsub(/<[^>]*>/, ' ')).gsub(/\s+/, ' ').strip }

home = get(SITE + '/')
uids = home.scan(%r{href="/([a-z0-9-]+)/use/"}).flatten.uniq
abort 'No collections found on the Citizen DJ home page' if uids.empty?

collections = []
items = []
uids.each do |uid|
  page = get("#{SITE}/#{uid}/use/")
  name = text.call(page[%r{<title>(.*?)</title>}m, 1].to_s).sub(/\ACitizen DJ \/ /, '')
  rights = text.call(page[/Rights &amp; access(.*?)<\/p>/m, 1].to_s)
  # Free-to-use wording only: a collection without it is skipped.
  unless rights =~ /public domain|free to use|no known (copyright|restrictions)/i
    warn "Skipping #{uid}: its rights note doesn't say it's free to use (#{rights[0, 120]})"
    next
  end

  # Year, people and subjects come from the collection's metadata file.
  meta = JSON.parse(get("#{SITE}/data/metadata/#{uid}.json")) rescue nil
  by_url = {}
  if meta
    # Names and subjects are stored once, in lists; records point at them by number.
    groups = meta['groups'].is_a?(Hash) ? meta['groups'] : {}
    named = ->(list, idx) { idx.is_a?(Integer) && groups[list].is_a?(Array) ? groups[list][idx] : (idx.is_a?(String) ? idx : nil) }
    meta['items'].each do |row|
      title, _file, year, people, subjects, url = row
      words = (Array(people).map { |i| named.call('contributors', i) } + Array(subjects).map { |i| named.call('subjects', i) }).compact.select { |w| w.is_a?(String) }
      by_url[url.to_s.sub(/\Ahttps?:/, '').chomp('/')] = { year: year, words: words, title: title }
    end
  end

  c = collections.size
  collections << { uid: uid, name: name, rights: rights[/\A[^.]*\./] || rights }
  # Each record: <h4>Title</h4> <a href="http://www.loc.gov/item/ID/"> then its excerpts.
  page.split(/<h4>/).drop(1).each do |block|
    title = text.call(block[%r{\A(.*?)</h4>}m, 1].to_s)
    url = block[%r{href="(https?://www\.loc\.gov/item/[^"]+)"}, 1]
    excerpts = block.scan(%r{Excerpt starting at ([\d:]+).*?href="https://s3\.amazonaws\.com/citizen-dj-assets\.labs\.loc\.gov/audio/samplepacks/#{Regexp.escape(uid)}/([^"]+)\.wav"}m)
    next if title.empty? || excerpts.empty?
    m = url && by_url[url.sub(/\Ahttps?:/, '').chomp('/')] || {}
    items << {
      c: c, t: title, u: url.to_s.sub(%r{\Ahttps?://www\.loc\.gov/item/}, '').chomp('/'),
      y: m[:year].to_s[/\d{4}/] || '', w: (m[:words] || []).join('; ')[0, 300],
      x: excerpts.map { |at, stem| [stem, at] }
    }
  end
  warn "#{uid}: #{items.count { |i| i[:c] == c }} records"
end

File.write(OUT, <<~JS)
  // Every record in the Library of Congress's Citizen DJ sample packs, for searching.
  // Made by tools/citizen-dj-index.rb (#{Time.now.strftime('%Y-%m-%d')}). Don't edit by hand.
  // Items: c = collection, t = title, u = loc.gov item id, y = year, w = people and
  // subjects, x = excerpts [file name, start time].
  const CITIZEN_DJ = #{JSON.generate({ collections: collections, items: items })};
JS
warn "Wrote #{OUT} (#{items.size} records, #{(File.size(OUT) / 1024.0).round} KB)"
