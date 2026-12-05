# The Crate-Digger plugin (VST3 and Audio Unit), built with JUCE.
# Don't run this by hand: plugin/build-plugin.sh builds it, adds the app files and
# installs it. JUCE lives in .tools/juce (downloaded once; see build-plugin.sh).

cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_ARCHITECTURES arm64 CACHE STRING "")
set(CMAKE_OSX_DEPLOYMENT_TARGET 12.0 CACHE STRING "")

project(CrateDigger VERSION 1.0.0)

set(JUCE_DIR "${CMAKE_CURRENT_LIST_DIR}/../.tools/juce" CACHE PATH "Where JUCE is")
add_subdirectory("${JUCE_DIR}" juce)

juce_add_plugin(CrateDigger
    COMPANY_NAME "Crate-Digger"
    PRODUCT_NAME "Crate-Digger"
    BUNDLE_ID "com.cratedigger.plugin"
    PLUGIN_MANUFACTURER_CODE Crdg
    PLUGIN_CODE Crdg
    DESCRIPTION "Dig free sound archives, grab sections, separate stems"
    FORMATS VST3 AU
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    NEEDS_WEB_BROWSER TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    VST3_CATEGORIES Fx Tools
    AU_MAIN_TYPE kAudioUnitType_Effect)

target_sources(CrateDigger PRIVATE
    Source/PluginProcessor.cpp
    Source/PluginEditor.cpp
    Source/Helper.cpp)

target_compile_definitions(CrateDigger PUBLIC
    JUCE_WEB_BROWSER=1
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
    JUCE_DISPLAY_SPLASH_SCREEN=0)

target_link_libraries(CrateDigger
    PRIVATE
        juce::juce_audio_utils
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_warning_flags)
