#include "PluginProcessor.h"
#include "PluginEditor.h"

using namespace juce;

CrateDiggerProcessor::CrateDiggerProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput ("Input", AudioChannelSet::stereo(), true)
                          .withOutput ("Output", AudioChannelSet::stereo(), true))
{
}

// Mono or stereo, as long as in and out match.
bool CrateDiggerProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto out = layouts.getMainOutputChannelSet();
    if (out != AudioChannelSet::mono() && out != AudioChannelSet::stereo())
        return false;
    return out == layouts.getMainInputChannelSet();
}

// Sound passes through untouched.
void CrateDiggerProcessor::processBlock (AudioBuffer<float>& buffer, MidiBuffer&)
{
    for (int ch = getTotalNumInputChannels(); ch < getTotalNumOutputChannels(); ++ch)
        buffer.clear (ch, 0, buffer.getNumSamples());
}

AudioProcessorEditor* CrateDiggerProcessor::createEditor() { return new CrateDiggerEditor (*this); }

void CrateDiggerProcessor::getStateInformation (MemoryBlock& destData)
{
    ValueTree state ("CrateDigger");
    state.setProperty ("width", windowWidth, nullptr);
    state.setProperty ("height", windowHeight, nullptr);
    MemoryOutputStream out (destData, false);
    state.writeToStream (out);
}

void CrateDiggerProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    const auto state = ValueTree::readFromData (data, (size_t) sizeInBytes);
    if (state.hasType ("CrateDigger"))
    {
        windowWidth = jlimit (760, 4000, (int) state.getProperty ("width", windowWidth));
        windowHeight = jlimit (520, 3000, (int) state.getProperty ("height", windowHeight));
    }
}

AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new CrateDiggerProcessor(); }
