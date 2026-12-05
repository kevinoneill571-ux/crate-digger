// Starts and stops the plugin's helper (plugin-helper.js), which serves the Crate-Digger
// app to the plugin window and does the saving, stem separation and Jamendo pass-through.
//
// The helper runs on the Node.js built into the Crate-Digger Mac app (its Electron, run
// as plain Node). If that isn't installed, a Node.js from Homebrew works too.

#pragma once
#include <juce_core/juce_core.h>

class HelperProcess : private juce::Thread
{
public:
    HelperProcess();
    ~HelperProcess() override;

    // Starts the helper if it isn't running (or has stopped). Safe to call often.
    void start();

    // The address of the app once the helper is ready, or empty while it starts.
    juce::String getUrl() const;
    // Why it couldn't start, or empty.
    juce::String getError() const;

private:
    void run() override;
    void stop();
    void fail (const juce::String& message);

    juce::ChildProcess process;
    mutable juce::CriticalSection lock;
    juce::String url, error;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (HelperProcess)
};
