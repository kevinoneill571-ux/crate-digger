// Keeps the app filling the Crate-Digger window in Live, whatever size the window is.
// (When Live is full screen, the window opens full screen too.) Lives in the window's
// own patcher and resizes the web view, named "web", to the window's inside size.

autowatch = 0;
outlets = 0;

var task = new Task(fit, this);
task.interval = 250;

function bang() { fit(); task.repeat(); }

function fit() {
  var wind = this.patcher.wind;
  if (!wind || !wind.visible) return;
  var size = wind.size; // inside width and height of the window
  var web = this.patcher.getnamed('web');
  if (!web || !size || size[0] < 50 || size[1] < 50) return;
  var r = web.rect;
  if (r[0] === 0 && r[1] === 0 && r[2] === size[0] && r[3] === size[1]) return;
  web.message('presentation_rect', 0, 0, size[0], size[1]);
  web.message('patching_rect', 0, 0, size[0], size[1]);
}

function notifydeleted() { task.cancel(); }
