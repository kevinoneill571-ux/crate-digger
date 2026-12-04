// Crate-Digger: puts saved WAVs into Live as clips on the track this device is on.
// Runs in Max's [js] object, which can talk to Live (LiveAPI).
// Receives:  clip <id> <file path> <clip name> <session|arrangement>
// Replies:   done <id> <1 or 0> <message>

autowatch = 0;
inlets = 1;
outlets = 1;

function clip(id, file, name, where) {
  try {
    var msg = where === 'arrangement' ? toArrangement(file, name) : toSession(file, name);
    outlet(0, 'done', id, 1, msg);
  } catch (e) {
    outlet(0, 'done', id, 0, String(e.message || e));
  }
}

// The track holding this device. Clips can only go on audio tracks.
function thisTrack() {
  var t = new LiveAPI('this_device canonical_parent');
  if (!t || Number(t.id) === 0 || t.unquotedpath.indexOf('live_set tracks') !== 0)
    throw new Error('Put Crate-Digger on an audio track (not a return or main track).');
  if (Number(t.get('has_audio_input')) !== 1)
    throw new Error('This is a MIDI track. Put Crate-Digger on an audio track.');
  return t;
}

// Session view: the first empty clip slot on this track (adds a scene if all are full).
function toSession(file, name) {
  var t = thisTrack();
  var n = t.getcount('clip_slots'), slot = null, i;
  for (i = 0; i < n; i++) {
    var s = new LiveAPI(t.unquotedpath + ' clip_slots ' + i);
    if (Number(s.get('has_clip')) === 0) { slot = s; break; }
  }
  if (!slot) {
    new LiveAPI('live_set').call('create_scene', -1);
    i = n;
    slot = new LiveAPI(t.unquotedpath + ' clip_slots ' + i);
  }
  slot.call('create_audio_clip', file);
  if (Number(slot.get('has_clip')) !== 1)
    throw new Error('Live couldn\'t make the clip. This needs Live 12.0.5 or newer, and the track can\'t be frozen.');
  var c = new LiveAPI(slot.unquotedpath + ' clip');
  c.set('name', name);
  return 'In clip slot ' + (i + 1);
}

// Arrangement view: at the song position (where the playhead is).
function toArrangement(file, name) {
  var t = thisTrack();
  var before = t.getcount('arrangement_clips');
  var pos = Number(new LiveAPI('live_set').get('current_song_time'));
  t.call('create_audio_clip', file, pos);
  var after = t.getcount('arrangement_clips');
  if (after <= before)
    throw new Error('Live couldn\'t place the clip. This needs Live 12.0.5 or newer, and the track can\'t be frozen or recording.');
  // Name the clip that starts at the playhead.
  for (var i = 0; i < after; i++) {
    var c = new LiveAPI(t.unquotedpath + ' arrangement_clips ' + i);
    if (Math.abs(Number(c.get('start_time')) - pos) < 0.001) { c.set('name', name); break; }
  }
  return 'In the Arrangement at beat ' + (Math.round(pos * 100) / 100 + 1);
}

// Ignore anything else the helper sends (like "ready").
function anything() {}
