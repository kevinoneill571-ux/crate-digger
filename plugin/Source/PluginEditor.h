// The plugin window: the Crate-Digger app on top, and below it a strip holding the
// sounds you "Send to DAW", which you drag from there into any track.

#pragma once
#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"

// The strip at the bottom. Holds the last sound sent (or the last few, if you sent
// several in a row) and lets you drag them out into the DAW as WAV files.
class DragStrip : public juce::Component, public juce::SettableTooltipClient
{
public:
    void add (const juce::String& file, const juce::String& name);
    void paint (juce::Graphics&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;
    void mouseEnter (const juce::MouseEvent&) override { repaint(); }
    void mouseExit (const juce::MouseEvent&) override { repaint(); }

private:
    juce::StringArray files, names;
    juce::uint32 lastAdded = 0;
    bool dragging = false;
};

// The app runs in a web view; links to archive pages open in your web browser instead.
class AppView : public juce::WebBrowserComponent
{
public:
    AppView (const Options& options, juce::String home) : juce::WebBrowserComponent (options), homeUrl (std::move (home)) {}
    bool pageAboutToLoad (const juce::String& newURL) override;
    void newWindowAttemptingToLoad (const juce::String& newURL) override;

private:
    juce::String homeUrl;
};

class CrateDiggerEditor : public juce::AudioProcessorEditor, private juce::Timer
{
public:
    explicit CrateDiggerEditor (CrateDiggerProcessor&);
    ~CrateDiggerEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

private:
    void timerCallback() override;

    CrateDiggerProcessor& owner;
    std::unique_ptr<AppView> web;
    DragStrip strip;
    juce::String message { juce::CharPointer_UTF8 ("Starting Crate-Digger\xe2\x80\xa6") };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (CrateDiggerEditor)
};
