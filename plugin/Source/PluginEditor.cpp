#include "PluginEditor.h"

using namespace juce;

namespace
{
    const Colour background (0xff0a0a0a), panel (0xff161616), line (0xff2a2a2a),
                 gold (0xffe2b13c), text (0xffededed), muted (0xff9a9a9a);
    constexpr int stripHeight = 52;
    constexpr uint32 batchMs = 4000; // sounds sent this close together are dragged together
}

// ---------- The drag strip ----------

void DragStrip::add (const String& file, const String& name)
{
    const auto now = Time::getMillisecondCounter();
    if (now - lastAdded > batchMs)
    {
        files.clear();
        names.clear();
    }
    lastAdded = now;
    if (! files.contains (file))
    {
        files.add (file);
        names.add (name.isNotEmpty() ? name : File (file).getFileNameWithoutExtension());
    }
    setTooltip (files.joinIntoString ("\n"));
    repaint();
}

void DragStrip::paint (Graphics& g)
{
    g.fillAll (panel);
    g.setColour (line);
    g.fillRect (0, 0, getWidth(), 1);

    auto area = getLocalBounds().reduced (16, 9);
    if (files.isEmpty())
    {
        g.setColour (muted);
        g.setFont (FontOptions (13.0f));
        g.drawText ("Press Send to DAW on a sound, then drag it from here into any track.", area, Justification::centredLeft);
        return;
    }

    // A gold tile you grab, with what's in it.
    auto tile = area.removeFromLeft (jmin (area.getWidth(), 520));
    const bool hot = isMouseOver() || dragging;
    g.setColour (hot ? gold : gold.withAlpha (0.85f));
    g.fillRoundedRectangle (tile.toFloat(), 6.0f);

    auto inner = tile.reduced (12, 0);
    g.setColour (Colours::black);
    // Grip dots
    auto grip = inner.removeFromLeft (14);
    for (int r = 0; r < 3; ++r)
        for (int c = 0; c < 2; ++c)
            g.fillEllipse ((float) grip.getX() + (float) c * 6.0f, (float) grip.getCentreY() - 7.0f + (float) r * 6.0f, 3.0f, 3.0f);
    inner.removeFromLeft (8);

    const String what = files.size() == 1 ? String (CharPointer_UTF8 ("\xe2\x80\x9c")) + names[0] + String (CharPointer_UTF8 ("\xe2\x80\x9d")) : String (files.size()) + " sounds (" + names.joinIntoString (", ") + ")";
    g.setFont (FontOptions (13.0f, Font::bold));
    g.drawText ("Drag " + what + " into a track", inner, Justification::centredLeft, true);

    g.setColour (muted);
    g.setFont (FontOptions (12.0f));
    g.drawText (String (CharPointer_UTF8 ("Saved in Music \xe2\x80\xba Crate-Digger \xe2\x80\xba Sent to DAW")), area.withTrimmedLeft (14), Justification::centredLeft, true);
}

void DragStrip::mouseDrag (const MouseEvent& e)
{
    if (dragging || files.isEmpty() || e.getDistanceFromDragStart() < 4)
        return;
    StringArray existing;
    for (auto& f : files)
        if (File (f).existsAsFile())
            existing.add (f);
    if (existing.isEmpty())
        return;
    dragging = true;
    repaint();
    Component::SafePointer<DragStrip> self (this);
    DragAndDropContainer::performExternalDragDropOfFiles (existing, false, this, [self]
    {
        if (self != nullptr) { self->dragging = false; self->repaint(); }
    });
}

void DragStrip::mouseUp (const MouseEvent&)
{
    dragging = false;
    repaint();
}

// ---------- The web view ----------

// Only Crate-Digger's own pages load in the window; anything else (an archive's page)
// opens in your web browser.
bool AppView::pageAboutToLoad (const String& newURL)
{
    if (newURL.startsWith (homeUrl) || newURL.startsWith ("about:"))
        return true;
    if (newURL.startsWith ("https://") || newURL.startsWith ("http://"))
        URL (newURL).launchInDefaultBrowser();
    return false;
}

void AppView::newWindowAttemptingToLoad (const String& newURL)
{
    if (newURL.startsWith ("https://") || newURL.startsWith ("http://"))
        URL (newURL).launchInDefaultBrowser();
}

// ---------- The window ----------

CrateDiggerEditor::CrateDiggerEditor (CrateDiggerProcessor& p)
    : AudioProcessorEditor (p), owner (p)
{
    // Read the saved size first: setting the limits resizes the window (to the
    // minimum), and resized() would overwrite it.
    const int width = owner.windowWidth, height = owner.windowHeight;
    addAndMakeVisible (strip);
    setResizable (true, true);
    setResizeLimits (760, 520, 4000, 3000);
    setSize (width, height);

    owner.helper.start();
    startTimer (100);
}

CrateDiggerEditor::~CrateDiggerEditor() { stopTimer(); }

// Wait for the helper, then load the app.
void CrateDiggerEditor::timerCallback()
{
    if (web != nullptr)
        return stopTimer();

    const auto url = owner.helper.getUrl();
    if (url.isEmpty())
    {
        const auto error = owner.helper.getError();
        if (error.isNotEmpty() && error != message)
        {
            message = error;
            repaint();
        }
        return;
    }

    Component::SafePointer<CrateDiggerEditor> self (this);
    auto options = WebBrowserComponent::Options {}
                       .withNativeIntegrationEnabled()
                       .withKeepPageLoadedWhenBrowserIsHidden()
                       .withEventListener ("crateDiggerDrag", [self] (var v)
                       {
                           if (self != nullptr)
                               self->strip.add (v.getProperty ("file", {}).toString(), v.getProperty ("name", {}).toString());
                       });
    web = std::make_unique<AppView> (options, url);
    addAndMakeVisible (*web);
    resized();
    web->goToURL (url);
    stopTimer();
}

void CrateDiggerEditor::paint (Graphics& g)
{
    g.fillAll (background);
    if (web == nullptr)
    {
        g.setColour (text);
        g.setFont (FontOptions (15.0f));
        g.drawFittedText (message, getLocalBounds().withTrimmedBottom (stripHeight).reduced (60), Justification::centred, 4);
    }
}

void CrateDiggerEditor::resized()
{
    auto area = getLocalBounds();
    strip.setBounds (area.removeFromBottom (stripHeight));
    if (web != nullptr)
        web->setBounds (area);
    owner.windowWidth = getWidth();
    owner.windowHeight = getHeight();
}
