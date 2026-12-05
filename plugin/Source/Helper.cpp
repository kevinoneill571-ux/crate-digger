#include "Helper.h"
#include <unistd.h>

using namespace juce;

// The plugin's own Resources folder: .../Crate-Digger.vst3/Contents/Resources
// (the same layout for the .component Audio Unit).
static File resourcesFolder()
{
    return File::getSpecialLocation (File::currentExecutableFile)
               .getParentDirectory().getParentDirectory().getChildFile ("Resources");
}

// Where to find Node.js: the Crate-Digger Mac app first, then a Homebrew install.
static StringArray nodeCommand()
{
    const auto home = File::getSpecialLocation (File::userHomeDirectory);
    for (auto app : { File ("/Applications/Crate-Digger.app"), home.getChildFile ("Applications/Crate-Digger.app") })
    {
        auto electron = app.getChildFile ("Contents/MacOS/Electron");
        if (electron.existsAsFile())
            return { "/usr/bin/env", "ELECTRON_RUN_AS_NODE=1", electron.getFullPathName() };
    }
    for (auto node : { File ("/opt/homebrew/bin/node"), File ("/usr/local/bin/node") })
        if (node.existsAsFile())
            return { node.getFullPathName() };
    return {};
}

HelperProcess::HelperProcess() : Thread ("Crate-Digger helper") {}

HelperProcess::~HelperProcess() { stop(); }

void HelperProcess::start()
{
    if (isThreadRunning())
        return;

    auto script = resourcesFolder().getChildFile ("helper/plugin-helper.js");
    if (! script.existsAsFile())
        return fail ("This copy of the plugin is missing its helper files. Build it again with plugin/build-plugin.sh.");

    auto command = nodeCommand();
    if (command.isEmpty())
        return fail ("The Crate-Digger plugin uses the Crate-Digger Mac app to run. Install Crate-Digger.app in your Applications folder, then close and reopen this window.");

    command.add (script.getFullPathName());
    command.add (String ((int) getpid()));

    {
        const ScopedLock sl (lock);
        url = {};
        error = {};
    }

    if (! process.start (command, ChildProcess::wantStdOut))
        return fail ("The Crate-Digger helper couldn't start.");

    startThread();
}

void HelperProcess::stop()
{
    if (process.isRunning())
        process.kill();
    stopThread (3000);
}

void HelperProcess::fail (const String& message)
{
    const ScopedLock sl (lock);
    url = {};
    error = message;
}

String HelperProcess::getUrl() const   { const ScopedLock sl (lock); return url; }
String HelperProcess::getError() const { const ScopedLock sl (lock); return error; }

// Read what the helper prints. "READY <port>" means the app is being served.
void HelperProcess::run()
{
    String pending;

    // One byte at a time: JUCE reads the pipe with fread, which would otherwise wait
    // for a whole buffer's worth before returning the short "READY" line.
    while (! threadShouldExit())
    {
        char c = 0;
        if (process.readProcessOutput (&c, 1) <= 0)
            break;
        if (c != '\n')
        {
            pending += String::charToString ((juce_wchar) (uint8) c);
            continue;
        }
        pending += "\n";
        int newline;
        while ((newline = pending.indexOfChar ('\n')) >= 0)
        {
            const auto line = pending.substring (0, newline).trim();
            pending = pending.substring (newline + 1);

            if (line.startsWith ("READY "))
            {
                const ScopedLock sl (lock);
                url = "http://127.0.0.1:" + line.fromFirstOccurrenceOf (" ", false, false).trim() + "/";
            }
            else if (line.startsWith ("ERROR "))
            {
                fail ("The Crate-Digger helper stopped: " + line.fromFirstOccurrenceOf (" ", false, false));
            }
        }
    }

    if (! threadShouldExit() && getError().isEmpty())
        fail ("The Crate-Digger helper stopped. Close and reopen this window to start it again.");
}
