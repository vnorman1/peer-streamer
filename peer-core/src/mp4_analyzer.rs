//! MP4 Analyzer Module
//! Detects moov atom position and determines if video is web-optimized (fast start)

use wasm_bindgen::prelude::*;
use serde::Serialize;

/// MP4 box/atom types
const MOOV: [u8; 4] = *b"moov";
const MDAT: [u8; 4] = *b"mdat";
const FTYP: [u8; 4] = *b"ftyp";
const FREE: [u8; 4] = *b"free";
const SKIP: [u8; 4] = *b"skip";
const WIDE: [u8; 4] = *b"wide";

/// Result of MP4 analysis
#[derive(Debug, Clone, Serialize)]
pub struct Mp4Analysis {
    /// Is this a valid MP4 file?
    pub is_valid_mp4: bool,
    /// Is the video web-optimized (fast start)?
    pub is_fast_start: bool,
    /// Position of moov atom in bytes
    pub moov_position: Option<u64>,
    /// Size of moov atom in bytes
    pub moov_size: Option<u64>,
    /// Position of mdat atom in bytes
    pub mdat_position: Option<u64>,
    /// Size of mdat atom in bytes
    pub mdat_size: Option<u64>,
    /// File type brand
    pub brand: Option<String>,
    /// Recommended action
    pub recommendation: String,
}

/// MP4 Analyzer for checking video streaming compatibility
#[wasm_bindgen]
pub struct Mp4Analyzer;

#[wasm_bindgen]
impl Mp4Analyzer {
    /// Create a new MP4 Analyzer
    #[wasm_bindgen(constructor)]
    pub fn new() -> Mp4Analyzer {
        Mp4Analyzer
    }

    /// Analyze MP4 file header to detect moov atom position
    /// Only needs the first few KB of the file to determine structure
    #[wasm_bindgen]
    pub fn analyze_header(&self, data: &[u8]) -> JsValue {
        let analysis = self.analyze_mp4(data);
        serde_wasm_bindgen::to_value(&analysis).unwrap_or(JsValue::NULL)
    }

    /// Quick check if video is streamable (fast start)
    #[wasm_bindgen]
    pub fn is_streamable(&self, data: &[u8]) -> bool {
        let analysis = self.analyze_mp4(data);
        analysis.is_fast_start
    }

    /// Get the moov atom position (None if not found in header)
    #[wasm_bindgen]
    pub fn get_moov_position(&self, data: &[u8]) -> Option<u64> {
        let analysis = self.analyze_mp4(data);
        analysis.moov_position
    }

    /// Check if we need to download the end of file first
    #[wasm_bindgen]
    pub fn needs_end_first(&self, data: &[u8], file_size: u64) -> bool {
        let analysis = self.analyze_mp4(data);
        
        // If moov not found in header data and mdat is found first,
        // moov is likely at the end
        if !analysis.is_fast_start && analysis.mdat_position.is_some() {
            return true;
        }
        
        // If moov position is beyond our header sample
        if let Some(moov_pos) = analysis.moov_position {
            if moov_pos > data.len() as u64 {
                return true;
            }
        }
        
        false
    }
}

impl Mp4Analyzer {
    /// Internal analysis function
    fn analyze_mp4(&self, data: &[u8]) -> Mp4Analysis {
        let mut analysis = Mp4Analysis {
            is_valid_mp4: false,
            is_fast_start: false,
            moov_position: None,
            moov_size: None,
            mdat_position: None,
            mdat_size: None,
            brand: None,
            recommendation: String::new(),
        };

        if data.len() < 8 {
            analysis.recommendation = "File too small to analyze".to_string();
            return analysis;
        }

        let mut offset: usize = 0;
        let mut found_ftyp = false;
        let mut moov_before_mdat = false;

        // Parse boxes/atoms
        while offset + 8 <= data.len() {
            // Read box size (big endian u32)
            let size = u32::from_be_bytes([
                data[offset],
                data[offset + 1],
                data[offset + 2],
                data[offset + 3],
            ]) as u64;

            // Read box type
            let box_type = &data[offset + 4..offset + 8];

            // Handle extended size (size == 1 means 64-bit size follows)
            let actual_size = if size == 1 && offset + 16 <= data.len() {
                u64::from_be_bytes([
                    data[offset + 8],
                    data[offset + 9],
                    data[offset + 10],
                    data[offset + 11],
                    data[offset + 12],
                    data[offset + 13],
                    data[offset + 14],
                    data[offset + 15],
                ])
            } else if size == 0 {
                // Size 0 means box extends to end of file
                (data.len() - offset) as u64
            } else {
                size
            };

            // Check box type
            if box_type == &FTYP {
                found_ftyp = true;
                // Parse brand (4 bytes after type)
                if offset + 12 <= data.len() {
                    if let Ok(brand) = std::str::from_utf8(&data[offset + 8..offset + 12]) {
                        analysis.brand = Some(brand.to_string());
                    }
                }
            } else if box_type == &MOOV {
                analysis.moov_position = Some(offset as u64);
                analysis.moov_size = Some(actual_size);
                
                // If we haven't found mdat yet, this is fast start
                if analysis.mdat_position.is_none() {
                    moov_before_mdat = true;
                }
            } else if box_type == &MDAT {
                analysis.mdat_position = Some(offset as u64);
                analysis.mdat_size = Some(actual_size);
            }

            // Move to next box
            if actual_size == 0 || actual_size > (data.len() - offset) as u64 {
                break;
            }
            offset += actual_size as usize;
        }

        // Determine validity and streaming compatibility
        analysis.is_valid_mp4 = found_ftyp;
        analysis.is_fast_start = moov_before_mdat && analysis.moov_position.is_some();

        // Set recommendation
        if !analysis.is_valid_mp4 {
            analysis.recommendation = "Not a valid MP4 file".to_string();
        } else if analysis.is_fast_start {
            analysis.recommendation = "✅ Web-optimized! Can stream immediately.".to_string();
        } else if analysis.mdat_position.is_some() && analysis.moov_position.is_none() {
            analysis.recommendation = "⚠️ Moov at end. Need to download file end first for metadata.".to_string();
        } else {
            analysis.recommendation = "⚠️ May not be streamable. Consider re-encoding with fast start.".to_string();
        }

        analysis
    }
}

impl Default for Mp4Analyzer {
    fn default() -> Self {
        Self::new()
    }
}

/// Quick utility function to check if data looks like an MP4
#[wasm_bindgen]
pub fn is_mp4_file(data: &[u8]) -> bool {
    if data.len() < 12 {
        return false;
    }
    
    // Check for ftyp box
    &data[4..8] == &FTYP
}

/// Quick utility function to check if file extension suggests video
#[wasm_bindgen]
pub fn is_video_extension(filename: &str) -> bool {
    let lower = filename.to_lowercase();
    lower.ends_with(".mp4") ||
    lower.ends_with(".m4v") ||
    lower.ends_with(".mov") ||
    lower.ends_with(".mkv") ||
    lower.ends_with(".webm") ||
    lower.ends_with(".avi") ||
    lower.ends_with(".wmv") ||
    lower.ends_with(".flv")
}

/// Check if format is natively supported by browsers
#[wasm_bindgen]
pub fn is_browser_supported_format(filename: &str) -> bool {
    let lower = filename.to_lowercase();
    // MP4 (H.264/AAC) and WebM are the most widely supported
    lower.ends_with(".mp4") ||
    lower.ends_with(".m4v") ||
    lower.ends_with(".webm")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_mp4_file() {
        // Valid ftyp box
        let valid = vec![0, 0, 0, 20, b'f', b't', b'y', b'p', b'i', b's', b'o', b'm'];
        assert!(is_mp4_file(&valid));
        
        // Invalid
        let invalid = vec![0, 0, 0, 0, 0, 0, 0, 0];
        assert!(!is_mp4_file(&invalid));
    }
}
