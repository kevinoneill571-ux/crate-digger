# Builds the Crate-Digger Max for Live device and installs it, with the app files,
# into Live's User Library. Run by "Install in Live.command"; safe to run again
# after changing the app (it replaces the installed copy).
#
#   ruby build-device.rb [destination folder]

require 'json'
require 'fileutils'

HERE = File.expand_path(__dir__)
PROJECT = File.expand_path('..', HERE)
DEST = ARGV[0] || File.join(Dir.home, 'Music', 'Ableton', 'User Library', 'Presets', 'Audio Effects', 'Max Audio Effect', 'Crate-Digger')
URL = 'http://127.0.0.1:8418/'

def box(id, cls, rect, extra = {})
  { 'box' => { 'id' => id, 'maxclass' => cls, 'patching_rect' => rect }.merge(extra) }
end
def obj(id, text, ins, outs, rect, extra = {})
  box(id, 'newobj', rect, { 'text' => text, 'numinlets' => ins, 'numoutlets' => outs,
    'outlettype' => Array.new(outs, ''), 'fontname' => 'Arial Bold', 'fontsize' => 10.0 }.merge(extra))
end
def msg(id, text, rect)
  box(id, 'message', rect, { 'text' => text, 'numinlets' => 2, 'numoutlets' => 1, 'outlettype' => [''], 'fontname' => 'Arial Bold', 'fontsize' => 10.0 })
end
def line(from, out, to, inl)
  { 'patchline' => { 'source' => [from, out], 'destination' => [to, inl] } }
end
def patcher(rect, boxes, lines, extra = {})
  { 'fileversion' => 1,
    'appversion' => { 'major' => 9, 'minor' => 1, 'revision' => 5, 'architecture' => 'x64', 'modernui' => 1 },
    'classnamespace' => 'box', 'rect' => rect, 'bglocked' => 0, 'openinpresentation' => 0,
    'default_fontsize' => 10.0, 'default_fontface' => 0, 'default_fontname' => 'Arial Bold',
    'gridonopen' => 1, 'gridsize' => [8.0, 8.0], 'gridsnaponopen' => 1, 'objectsnaponopen' => 1,
    'statusbarvisible' => 2, 'toolbarvisible' => 1, 'boxanimatetime' => 500,
    'enablehscroll' => 1, 'enablevscroll' => 1, 'description' => '', 'digest' => '', 'tags' => '', 'style' => '',
    'subpatcher_template' => '', 'boxes' => boxes, 'lines' => lines }.merge(extra)
end

# The big floating window with the app in it. crate-digger-window.js keeps the app
# filling the window at any size (Live's full screen mode opens it full screen).
window = patcher([60.0, 60.0, 1280.0, 820.0], [
  obj('w-in1', 'inlet', 0, 1, [20.0, 20.0, 30.0, 30.0], { 'comment' => 'open' }),
  obj('w-in2', 'inlet', 0, 1, [200.0, 20.0, 30.0, 30.0], { 'comment' => 'url' }),
  obj('w-t', 't b b', 1, 2, [20.0, 50.0, 40.0, 20.0]),
  msg('w-front', 'front', [20.0, 80.0, 40.0, 20.0]),
  obj('w-fit', 'js crate-digger-window.js', 1, 0, [120.0, 80.0, 150.0, 20.0]),
  obj('w-this', 'thispatcher', 1, 2, [20.0, 110.0, 70.0, 20.0], { 'save' => ['#N', 'thispatcher', ';', '#Q', 'end', ';'] }),
  box('w-web', 'jweb', [0.0, 0.0, 1280.0, 820.0], { 'numinlets' => 1, 'numoutlets' => 1, 'outlettype' => [''],
    'presentation' => 1, 'presentation_rect' => [0.0, 0.0, 1280.0, 820.0], 'rendermode' => 0, 'url' => '', 'varname' => 'web' })
], [line('w-in1', 0, 'w-t', 0), line('w-t', 1, 'w-front', 0), line('w-t', 0, 'w-fit', 0),
    line('w-front', 0, 'w-this', 0), line('w-in2', 0, 'w-web', 0)],
  { 'openinpresentation' => 1, 'toolbarvisible' => 0, 'statusbarvisible' => 0, 'enablehscroll' => 0, 'enablevscroll' => 0 })

live_text = lambda do |id, label, rect, prect|
  box(id, 'live.text', rect, { 'numinlets' => 1, 'numoutlets' => 2, 'outlettype' => ['', ''], 'mode' => 0,
    'text' => label, 'texton' => label, 'parameter_enable' => 0, 'presentation' => 1, 'presentation_rect' => prect })
end

boxes = [
  obj('in', 'plugin~', 2, 2, [20.0, 20.0, 53.0, 20.0], { 'outlettype' => %w[signal signal] }),
  obj('out', 'plugout~', 2, 2, [20.0, 60.0, 53.0, 20.0], { 'outlettype' => %w[signal signal] }),
  box('title', 'live.comment', [120.0, 20.0, 160.0, 18.0], { 'numinlets' => 1, 'numoutlets' => 0, 'text' => 'Crate-Digger',
    'fontsize' => 14.0, 'textjustification' => 0, 'presentation' => 1, 'presentation_rect' => [8.0, 6.0, 200.0, 22.0] }),
  live_text.call('btn-open', 'Open Crate-Digger', [120.0, 60.0, 120.0, 22.0], [8.0, 36.0, 150.0, 26.0]),
  live_text.call('btn-chrome', 'Open in Chrome', [260.0, 60.0, 100.0, 22.0], [166.0, 36.0, 120.0, 26.0]),
  obj('t-open', 't b', 1, 1, [120.0, 100.0, 30.0, 20.0]),
  obj('lim-open', 'speedlim 500', 2, 1, [120.0, 130.0, 70.0, 20.0]),
  obj('t-chrome', 't b', 1, 1, [260.0, 100.0, 30.0, 20.0]),
  obj('lim-chrome', 'speedlim 1000', 2, 1, [260.0, 130.0, 76.0, 20.0]),
  msg('m-chrome', ";\rmax launchbrowser #{URL}", [260.0, 160.0, 200.0, 33.0]),
  obj('win', 'p window', 2, 0, [120.0, 220.0, 60.0, 20.0], { 'patcher' => window }),
  obj('node', 'node.script crate-digger-helper.js @autostart 1 @watch 0', 1, 2, [20.0, 260.0, 300.0, 20.0]),
  obj('route', 'route ready busy', 3, 3, [20.0, 300.0, 100.0, 20.0]),
  obj('prepend', 'prepend url', 1, 1, [20.0, 340.0, 70.0, 20.0]),
  msg('m-busy', 'set Another Crate-Digger is already open. Use that one.', [140.0, 340.0, 280.0, 20.0]),
  obj('livejs', 'js crate-digger-live.js', 1, 1, [260.0, 380.0, 130.0, 20.0]),
  box('status', 'comment', [20.0, 420.0, 280.0, 34.0], { 'numinlets' => 1, 'numoutlets' => 0, 'linecount' => 2,
    'text' => 'Put me on an audio track. Sounds you send land on this track.', 'fontname' => 'Arial', 'fontsize' => 10.0,
    'textcolor' => [0.7, 0.7, 0.7, 1.0], 'presentation' => 1, 'presentation_linecount' => 2, 'presentation_rect' => [8.0, 72.0, 280.0, 34.0] })
]
lines = [
  line('in', 0, 'out', 0), line('in', 1, 'out', 1),
  line('btn-open', 0, 't-open', 0), line('t-open', 0, 'lim-open', 0), line('lim-open', 0, 'win', 0),
  line('btn-chrome', 0, 't-chrome', 0), line('t-chrome', 0, 'lim-chrome', 0), line('lim-chrome', 0, 'm-chrome', 0),
  line('node', 0, 'route', 0),
  line('route', 0, 'prepend', 0), line('prepend', 0, 'win', 1),
  line('route', 1, 'm-busy', 0), line('m-busy', 0, 'status', 0),
  line('route', 2, 'livejs', 0), line('livejs', 0, 'node', 0)
]

device = { 'patcher' => patcher([100.0, 100.0, 640.0, 520.0], boxes, lines, {
  'openrect' => [0.0, 0.0, 0.0, 169.0], 'openinpresentation' => 1, 'devicewidth' => 300.0,
  'dependency_cache' => [], 'latency' => 0,
  'project' => { 'version' => 1, 'creationdate' => 3590052493, 'modificationdate' => 3590052493,
    'viewrect' => [0.0, 0.0, 300.0, 500.0], 'autoorganize' => 1, 'hideprojectwindow' => 1, 'showdependencies' => 1,
    'autolocalize' => 0, 'contents' => { 'patchers' => {} }, 'layout' => {}, 'searchpath' => {}, 'detailsvisible' => 0,
    'amxdtype' => 1633771873, 'readonly' => 0, 'devpathtype' => 0, 'devpath' => '.', 'sortmode' => 0, 'viewmode' => 0 },
  'autosave' => 0 }) }

json = JSON.pretty_generate(device) + "\n\0"
amxd = 'ampf'.b + [4].pack('V') + 'aaaa'.b + 'meta'.b + [4].pack('V') + [0].pack('V') + 'ptch'.b + [json.bytesize].pack('V') + json.b

# Assemble the installed folder: the device, its two scripts, and the app.
FileUtils.rm_rf(DEST)
FileUtils.mkdir_p(File.join(DEST, 'app', 'js'))
File.binwrite(File.join(DEST, 'Crate-Digger.amxd'), amxd)
%w[crate-digger-helper.js crate-digger-live.js crate-digger-window.js stems-host.js save-host.js folders-host.js].each { |f| FileUtils.cp(File.join(HERE, f), DEST) }
%w[index.html style.css].each { |f| FileUtils.cp(File.join(PROJECT, f), File.join(DEST, 'app')) }
Dir[File.join(PROJECT, 'js', '*.js')].each { |f| FileUtils.cp(f, File.join(DEST, 'app', 'js')) }
FileUtils.mkdir_p(File.join(DEST, 'app', 'img'))
Dir[File.join(PROJECT, 'img', '*')].each { |f| FileUtils.cp(f, File.join(DEST, 'app', 'img')) }
FileUtils.cp(File.join(DEST, 'Crate-Digger.amxd'), File.join(HERE, 'Crate-Digger.amxd')) unless ARGV[0]
puts 'Installed Crate-Digger in: ' + DEST
