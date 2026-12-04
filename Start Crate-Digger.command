#!/bin/bash
# Double-click this file to start Crate-Digger.
# It runs a tiny web server on this Mac only, then opens the app in Google Chrome.
# Leave this window open while you dig. Close it (or press Ctrl+C) to stop.
cd "$(dirname "$0")"
PORT=8417
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Crate-Digger is already running. Opening it in Chrome."
  open -a "Google Chrome" "http://localhost:$PORT" 2>/dev/null || open "http://localhost:$PORT"
  exit 0
fi
( sleep 1; open -a "Google Chrome" "http://localhost:$PORT" 2>/dev/null || open "http://localhost:$PORT" ) &
exec /usr/bin/ruby server.rb $PORT
