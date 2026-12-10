# Crate-Digger

Search free sound archives, listen to what turns up, grab the parts you like, and export them as WAV files ready for your MPC, SD card or DAW.

**[Download the Mac app and the VST3/AU plugins](https://github.com/kevinoneill571-ux/crate-digger/releases/latest)** (Macs with Apple chips, M1 or newer).

## Starting it

1. Double-click **Start Crate-Digger.command**.
   - The first time, macOS may say it can't check the file. If so, right-click it, choose **Open**, then **Open** again.
2. A small Terminal window opens and Crate-Digger opens in Google Chrome.
3. Leave the Terminal window open while you dig. Close it when you're done.

Exports are plain WAV files, saved straight into your **export folder**, with no new folder made each time. The first time you export, you pick that folder (the window starts in your Music folder). After that, every export goes there without asking, in every version of Crate-Digger (browser, Mac app and Live device). Press **Change…** in the Export window to pick a different one. The folder is remembered in `~/Library/Application Support/Crate-Digger/settings.json`. A file that's already there is never overwritten: the new one gets `-2`, `-3`... added to its name. `credits.txt` is added to with each export, not replaced. Crate-Digger's background helper does the saving (`saving.rb` for the browser version, `live/save-host.js` for the Mac app and Live device).

## Using it

1. **Search** in plain words, like `dusty 1970s jazz piano chords`.
2. Every result shows its title, source, a small waveform and its length. A small tag says whether you can use it in a beat you release: **OK to release**, **OK with credit**, **Non-commercial** (fine for practice, ask the artist before releasing) or **License unclear**. Hover over the tag for details. Press **play** to hear it, or click the small waveform to play from that spot. Results with no playable audio are left out.
3. **Click a result** to open its trim panel underneath. Short sounds start with the whole clip selected.
4. The trim panel works like trimming on an MPC. You see the whole waveform. Drag the **start bar** (tab at the top) and **end bar** (tab at the bottom), or fine-tune with the « ‹ › » buttons (0.1 s and 0.01 s steps). **Zoom** in on the start or end for precision, and click anywhere on the waveform to listen from there. **Play from start** plays the selection, and **Play end** plays just the last second up to the end point. The **space bar** works like Ableton's: press it to play from the start bar, press it again to stop, and double-press it to jump back and play from the start bar again. With no result open, it plays the last sound you heard from its beginning. Scroll up or down over the waveform to zoom, or sideways (or Shift + scroll) to move along it. Then **Add section to crate**, or **Export section** to save just that one right away. Exports are cut exactly at your points.
   - Under the buttons, Crate-Digger shows the **key and scale** of your selection (major, natural minor, harmonic minor, melodic minor, the modes like Dorian or Mixolydian, pentatonic or blues), the notes in it, and the **BPM** at the original speed (with half and double time). A badge says how sure it is. On busy or jazzy music it can be off, so treat it as a strong hint and trust your ears. If there is no steady beat, it says so.
5. **Stem separation**: sounds in your crate can go straight to stem separation, with nothing exported first. Open **Stem separation** in the sidebar (or **Separate stems…** under your crate). The **From your crate** list has a **Separate** button for each sound, plus **Add all**. **Separate all** runs them one after another, and **Export all stems** saves every ticked stem in one go. You can also press **Separate stems** in the trim panel to send just your selection. For each section, pick a model, press **Separate**, then play each stem and tick the ones you want. **Export** them, or add them to your crate. Stem files keep the section's usual name with a stem tag after the title, like `01_jazz-piano_STEM-drums_0m10s-0m14s.wav`. See [Stem separation](#stem-separation) below.
6. **Your own samples**: press **Add your own files…** (under your crate, on the Stem separation screen, or **Or add your own files** on Home), or drag audio files from Finder onto the window. They're listed under **Your files**, above the search results, and work like any result: play them, click one to open the trim panel, grab sections (with key and BPM), **Add whole file**, export, send to Live or **Separate stems**. Files added on the Stem separation screen go straight into it as whole files. WAV, MP3, FLAC, OGG and M4A work; AIFF doesn't (convert it to WAV first). Nothing is uploaded: the files are read where they are, and they stay listed until you close Crate-Digger. In `credits.txt` they're listed as your own file.
7. **Your sample folders**: under **Sources** in the sidebar, press **+ Add a folder…** and pick a folder of your own samples, on this Mac or an external drive. It stays in the sidebar every time you open Crate-Digger, in every version (browser, Mac app, Live device and plugin), until you remove it: hover over it and press **×** (your files stay where they are). Add as many folders as you like. Click a folder to see every sound in it and the folders inside it, with a box to filter them by name (like `kick` or `808`). When you search, your folders' file names are searched too, and their matches come first in the results; untick a folder in the sidebar to hide its matches. Every sound works like any result: play, trim, key and BPM, crate, export, Send to Live or DAW, Separate stems. Press **Refresh** after adding files to a folder. If a drive is unplugged, its folder says "not found" until you plug it back in. WAV, AIFF, MP3, FLAC, OGG and M4A all work (AIFF files are turned into WAV as they load, so they play everywhere; compressed AIFF-C doesn't). Nothing is copied or uploaded, and only audio files inside the folders you added can be read. The list is kept in `~/Library/Application Support/Crate-Digger/settings.json`.
8. **Spoken word & speeches**: tick this next to the search box to dig for talking instead of music: speeches, interviews, sermons, lectures, poetry and old radio. Ticking or unticking it re-runs the current search. Each source searches differently: Internet Archive looks at things tagged as spoken (and its old-time radio and poetry collections, leaving out hour-long station recordings, podcasts and audiobooks); Wikimedia Commons looks in its speeches category first (presidential addresses and the like), then files named as speeches or interviews; Openverse looks only in Freesound (Jamendo is all music); Freesound (with a key) keeps sounds tagged speech, voice or interview.
6. **Export**: pick the format and press **Export**. The files go straight into your export folder (see above). A single file has no number in front of its name. Exporting several at once numbers them `01_`, `02_`...

## As a Mac app

Crate-Digger also comes as a normal Mac app, `dist/Crate-Digger.app`. It has its own window and icon, and needs no Chrome, Terminal or Live.

- **Install it:** drag `Crate-Digger.app` into your Applications folder.
- **Share it:** send `dist/Crate-Digger-mac.zip` (about 130 MB, so use AirDrop, Google Drive or Dropbox). It includes `Read me first.txt`, with install steps. This build is for Macs with Apple chips (M1 or newer).
- **First launch on another Mac:** the Mac will say it can't verify the app, because it isn't from the App Store or a paid Apple developer account. Go to **System Settings › Privacy & Security** and click **Open Anyway**. This is only needed once.
- **After changing the app:** double-click **Build Mac App.command** to rebuild the app, install it in Applications (the Desktop shortcut opens it) and remake the zip for sharing.

The app is built with Electron (v45.6.1, downloaded once into `desktop/vendor`). `desktop/main.js` opens the window, and `desktop/build-app.sh` does the packaging.

## In Ableton Live (Max for Live)

Crate-Digger also runs as a Max for Live audio effect, so you can dig without leaving Live.

1. Double-click **Install in Live.command**. It puts the device in your User Library. Run it again whenever Crate-Digger changes.
2. In Live's browser, go to **User Library › Presets › Audio Effects › Max Audio Effect › Crate-Digger** and drag **Crate-Digger** onto an **audio track**. Audio passes through it unchanged.
3. Click **Open Crate-Digger** on the device. A big window with the app opens. The app fills the window at any size: full screen when Live is full screen, or drag the window's corner to resize it. (**Open in Chrome** opens the same app in Chrome, still connected to Live.)
4. Dig as usual. You'll now see **→ Live** on short sounds, **Send to Live** under Grab section, and **Send N to Live** in the crate. Each one puts the sound on the device's track:
   - **Session**: in the next empty clip slot. A new scene is added if they're all full.
   - **Arrangement**: at the playhead.
   You choose between the two in the crate column.
5. Sent files are saved in **Music › Crate-Digger › Sent to Live**, in a folder named after your search. Use **File › Collect All and Save** in Live to copy them into your project.

To send one trimmed selection or one separated stem to **SliceLab**, click **Open in SliceLab**.
On SliceLab's Edit page, choose **Crate-Digger → Receive Sample**. Choose this before sending
to receive the sample automatically in that instance. The transfer includes the WAV, detected
BPM and key when available, and source credit. This works in the Max for Live device, VST3/AU,
and the Mac app.

You need Live 12.0.5 or newer: older versions can't make clips from a device. Use one Crate-Digger device per Set. Max's window for the device is **Max Console**: if something goes wrong, the messages show up there.

## As a VST3 or Audio Unit plugin (any DAW)

Crate-Digger also comes as a plugin, for Live, Logic, FL Studio, Bitwig, Reaper, Studio One and other DAWs. It's an audio effect that leaves the sound untouched. Everything happens in its window.

1. It needs the Mac app installed in Applications, because the plugin runs on it behind the scenes.
2. Put Crate-Digger on any audio track and open its window. Drag the window's corner to resize it.
3. Dig as usual. **Send to DAW** puts the sound in the gold strip at the bottom of the window. Drag it from there into any track. Sounds you send within a few seconds of each other are dragged together.
4. Sent files are saved in **Music › Crate-Digger › Sent to DAW**, in a folder named after your search.

- **Install it:** run `plugin/build-plugin.sh`. It builds both plugins and installs them in `~/Library/Audio/Plug-Ins` (VST3 and Components). Then restart your DAW.
- **Share it:** send `dist/Crate-Digger-plugins.zip`. It includes `Read me first.txt`, with install steps. Other Macs also need the Crate-Digger Mac app.
- **Building it** needs Apple's command line tools (`xcode-select --install`), plus CMake and JUCE 9.0.6 in `.tools/`. The script says how to get them if they're missing. The first build takes a few minutes.

The plugin is built with [JUCE](https://juce.com) under the AGPLv3 license, so Crate-Digger is AGPLv3 too (see `LICENSE.md`). If you share it, share the source with it, for example by linking this GitHub repo.

## Stem separation

Stem separation uses the **mix[flow]** app's engine (Demucs), so mix[flow] must be installed on the Mac and have separated at least one track (that sets its engine up). Crate-Digger runs that engine in the background. mix[flow] itself doesn't need to be open. On a Mac without mix[flow], the Stem separation screen says so and the rest of Crate-Digger works as usual.

The models are the same three mix[flow] offers:
- **Best quality · 4 stems** (vocals, drums, bass, other): about 3× faster than real time.
- **Fast · 4 stems**: about 9× faster.
- **6 stems** (adds guitar and piano).

The first time you use a model it downloads it (a few hundred MB). Stems that come out almost silent start unticked. Stem files are kept in a temporary folder only until you remove them or quit, so export the ones you want to keep.

## Community packs

**Community** (in the sidebar) is free packs made by producers, shared through Crate-Digger's own small online service. Anyone can dig them, with no account: the Community screen lists the packs, a pack's page lists its sounds (each one works like any search result: play, trim, crate, export, send to your DAW), and your searches look inside them too. Only the sound you play is downloaded. **Download whole pack** gets the ZIP, and **Report this pack** tells the person who runs Community about sounds that look taken from somewhere else.

Every pack is **CC0** (use it in anything, no credit needed) or **CC BY** (use it in anything, credit the maker; Crate-Digger puts the credit in `credits.txt`). Both allow music you sell.

**Uploading is invite-only for now.** Uploaders don't make an account: the person who runs Community gives each one an **invite code**, which they type on the Upload screen. A pack is a folder or ZIP of WAV, AIFF or FLAC sounds (field recordings are fine if you recorded them), up to 500 MB. Crate-Digger checks the files, then the pack waits for a person to listen before it goes live. Uploaders see their packs' status on the Upload screen and can remove them.

**Running it** (only the owner needs this). The online part is in `community/` and runs on Cloudflare, with Resend sending you an email for each new pack and each report. Setting it up is in `community/README.md`. Type your **reviewer key** into **Settings** and Community gets a **Review** screen: listen to new packs and approve or reject them, see reports and pause packs, and make invite codes. Until the service is online, the Community parts of Crate-Digger stay hidden.

## Where samples came from

Any sound can be added and exported. If you tick **Include credits.txt** when exporting, the file lists each sample's source page and the license the uploader gave (if any). That's handy if you ever need to clear a sample before releasing a beat.

## Sources

Crate-Digger searches **Internet Archive**, **Wikimedia Commons** and **Openverse** without any account. Openverse brings in full songs by independent artists from **Jamendo**, plus sounds from **Freesound**. You can switch each source on or off in the sidebar after a search.

It also searches these, with no account needed:

- **Citizen DJ** (Library of Congress): the Library's free-to-use sample packs. Edison and vaudeville records, National Jukebox records from before 1923 (now public domain), interviews, dialect recordings, music boxes and more. Each record comes as excerpts of about 30 seconds, as WAVs. Most are **OK to release**. The Joe Smith interviews ask you to credit the copyright owner. Citizen DJ has no search of its own, so Crate-Digger carries a list of every record (`js/citizen-dj-index.js`). If Citizen DJ adds collections, run `ruby tools/citizen-dj-index.rb` to update it.
- **UCSB Cylinders**: wax cylinder records from the 1890s to the 1920s, from UC Santa Barbara's Cylinder Audio Archive. Cylinders released before 1923 are free for any use, as long as you credit the UCSB Library (Crate-Digger puts that in `credits.txt`). For later cylinders, or ones dated only as a span reaching past 1922 ("between 1902 and 1928"), UCSB's transfers are CC BY-NC, so they're marked **Non-commercial**. Not every cylinder has been digitized, so results without audio drop out of the list as they're checked.
- **NASA**: launches, mission audio and space sounds from NASA's media library. NASA's own work isn't copyrighted in the US. Don't use NASA's logo or suggest NASA endorses your track. Recordings credited to someone outside NASA are marked **License unclear**.

**Sample packs.** Crate-Digger also searches the free packs from **SampleRadar** (MusicRadar, about 310 packs and 97,000 sounds made by Computer Music and Future Music) and **Goldbaby** (about 40 packs of vintage drum machines and tape-processed sounds). Both are royalty-free: use the sounds in your music however you like, releases included. The one rule is that you can't share the samples themselves. A search finds packs by name and by the names of the sounds inside, so "rimshot" finds packs with rimshots in them. Open a pack and pick a sound from the **Sound** list, grouped by folder. It opens on the sound that best matches your search. Each pack is one big ZIP file, but Crate-Digger only downloads the sound you play or grab, not the whole pack (`js/zip.js`). The list of packs is in `js/packs-index.js`. To pick up new packs, run `ruby tools/packs-index.rb` (it takes about 10 minutes).

Not included from that list: **LANDR Samples**, **Splice** and **SampleSwap**, which need you to sign in to download, and **Bedroom Producers Blog**, **Sample Focus** and **Looperman**, which put "are you a robot?" checks in front of their sites. You can download their packs yourself and drag the files onto Crate-Digger.

**Europeana** (optional) has openly licensed recordings from Europe's libraries, archives and radio stations. It needs a free API key: ask for one at pro.europeana.eu/page/get-api (it's emailed to you) and paste it into **Settings**. It only brings in sound you're free to reuse (CC BY, CC BY-SA, CC0 or public domain). The files live on each museum's own website, and some of those block other sites from playing them, so those results are left out.

Not included: the Library of Congress's **National Jukebox** site, whose recordings stream under a license from Sony and can't be downloaded (Citizen DJ's public-domain jukebox packs are fine). UCSB's **Discography of American Historical Recordings** (DAHR) is also out, because it asks every visitor to solve a "not a robot" puzzle. For **NOAA**, the **National Park Service** and **USGS** recordings, search Wikimedia Commons, which carries many of them.

Jamendo, the UCSB Cylinder Archive and the sample pack ZIPs (SampleRadar's, and Goldbaby's on MediaFire) don't let web pages read their files directly, so Crate-Digger fetches them through itself on your Mac (the `/proxy` address). It only does this for those. Most Jamendo songs are **Non-commercial**, so check the tag before you release a beat that uses one.

## Freesound (optional)

Openverse already includes Freesound sounds. A free Freesound key gets you Freesound's own search, which finds more. To add it, make a free account at freesound.org, get an API key at freesound.org/apiv2/apply, and paste it into **Settings**. Freesound gives apps a good-quality MP3 copy of each sound, not the original file.

## Where things live (for your friend)

- `index.html` is the page.
- `img/logo.svg` is the logo on the home page (a drawing you can edit in any SVG editor).
- `style.css` holds the colors and layout.
- `js/sources.js` searches Internet Archive, Wikimedia Commons, Openverse, Citizen DJ, the UCSB Cylinder Archive, NASA, SampleRadar, Goldbaby, Europeana and Freesound.
- `js/citizen-dj-index.js` lists every Citizen DJ record, for searching. `tools/citizen-dj-index.rb` makes it.
- `js/packs-index.js` lists the SampleRadar and Goldbaby packs, for searching. `tools/packs-index.rb` makes it.
- `js/zip.js` pulls single sounds out of a pack's ZIP without downloading the whole pack, and turns AIFF files (in your folders or in packs) into WAV.
- `js/community.js` is Community packs: browsing, a pack's page, uploading and reviewing. `community/` is the online service it talks to (a Cloudflare Worker, see `community/README.md`).
- `js/folders.js` is your sample folders in the sidebar. `folders.rb` (browser version) and `live/folders-host.js` (Mac app, Live device and plugin) list and read them.
- `js/waveform.js` loads and draws waveforms, and lines up exact cuts on long MP3s.
- `js/analysis.js` works out the key, scale and BPM.
- `js/stems.js` draws the Stem separation screen. `stems.rb` (browser version) and `live/stems-host.js` (Live device and Mac app) run mix[flow]'s engine.
- `js/export.js` cuts sections and writes WAV files.
- `js/app.js` draws the screens and handles the buttons.
- `live/build-device.rb` writes the Max for Live device (`Crate-Digger.amxd`) and installs it with a copy of the app.
- `live/crate-digger-helper.js` runs inside the device (Node for Max). It serves the app on `127.0.0.1:8418` and saves the WAVs you send.
- `live/crate-digger-live.js` runs in the device's `[js]` object and uses the Live API (`create_audio_clip`) to place clips.
- `plugin/` is the VST3/AU plugin. `Source/` is its C++ (JUCE): a window holding the app in a web view, plus the drag strip. `plugin-helper.js` serves the app to it and saves the WAVs you send. `build-plugin.sh` builds, installs and zips it.

It's plain HTML and JavaScript, with no build step and nothing to install. The launcher runs `server.rb` with the Ruby that comes with macOS, serving the files on `localhost:8417` with caching turned off, so a normal reload always picks up code changes.

## No sound?

1. Open **Settings** and press **Play test beep**. No beep means it's your Mac's volume, the output device, or a muted Chrome tab (right-click the tab and choose **Unmute site**).
2. A beep but no music: look at the small message under the result's title. It says whether the sound is loading, blocked, or broken at the source.
