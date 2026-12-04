#!/bin/bash
# Puts the Crate-Digger device (and the app it shows) into Live's User Library.
# Run it again any time the app changes.
cd "$(dirname "$0")/live" || exit 1
/usr/bin/ruby build-device.rb && echo && echo "Done. In Live, open the browser, go to User Library > Presets > Audio Effects > Max Audio Effect > Crate-Digger, and drag Crate-Digger onto an audio track."
echo; read -n 1 -s -r -p "Press any key to close this window."
