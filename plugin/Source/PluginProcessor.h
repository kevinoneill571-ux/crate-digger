// The Crate-Digger plugin (VST3 and Audio Unit). On the audio side it does nothing:
// sound passes through unchanged, like the Max for Live device. Everything happens in
// its window, which shows the Crate-Digger app (see PluginEditor).

#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include "Helper.h"

class CrateDiggerProcessor : public juce::AudioProcessor
{
public:
    CrateDiggerProcessor();

    void prepareToPlay (double, int) override {}
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Crate-Digger"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    // Only the window size is saved with your project.
    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    HelperProcess helper;
    int windowWidth = 1200, windowHeight = 820;

private:
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (CrateDiggerProcessor)
};
