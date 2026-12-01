//! What a stack groups.

use serde::{Deserialize, Serialize};

/// What a stack groups ([Stack Types](/design/organization/#stack-types)).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[serde(rename_all = "snake_case")]
pub enum StackType {
    /// A RAW file and the JPEG shot with it.
    RawJpeg,
    /// A burst of frames.
    Burst,
    /// A still and its motion clip.
    LivePhoto,
    /// A portrait and its depth or source frames.
    Portrait,
    /// A set grouped by smart selection.
    SmartSelection,
    /// An exposure bracket.
    HdrBracket,
    /// A focus bracket.
    FocusStack,
    /// A pixel-shift sequence.
    PixelShift,
    /// The frames of a panorama.
    Panorama,
    /// An original and its proxy.
    Proxy,
    /// A recording split into chapters.
    Chaptered,
    /// A recording and its separately recorded audio.
    DualAudio,
    /// A grouping the user made.
    Custom,
}

#[cfg(test)]
mod tests;
