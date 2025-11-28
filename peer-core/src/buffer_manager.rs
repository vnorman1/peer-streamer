//! Buffer Manager Module
//! Implements the "Sliding Window" logic for ephemeral storage

use wasm_bindgen::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Default buffer window size in pieces (before current position)
const DEFAULT_BUFFER_BEHIND: u32 = 5;
/// Default buffer window size in pieces (after current position)  
const DEFAULT_BUFFER_AHEAD: u32 = 20;
/// Maximum buffer size in bytes (50MB default)
const MAX_BUFFER_SIZE: u64 = 50 * 1024 * 1024;

/// Priority levels for piece downloads
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Priority {
    Critical = 0,  // Immediately needed for playback
    High = 1,      // Within current buffer window
    Normal = 2,    // Sequential download
    Low = 3,       // Background fill
}

/// Represents a piece that needs to be downloaded
#[wasm_bindgen]
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PriorityPiece {
    pub index: u32,
    pub priority: Priority,
}

#[wasm_bindgen]
impl PriorityPiece {
    #[wasm_bindgen(constructor)]
    pub fn new(index: u32, priority: Priority) -> PriorityPiece {
        PriorityPiece { index, priority }
    }
}

/// The Buffer Manager - controls the sliding window
#[wasm_bindgen]
pub struct BufferManager {
    /// Total number of pieces in the torrent
    total_pieces: u32,
    /// Size of each piece in bytes
    piece_length: u32,
    /// Total file size in bytes
    file_size: u64,
    /// Current playback position (piece index)
    current_piece_index: u32,
    /// Number of pieces to keep behind current position
    buffer_behind: u32,
    /// Number of pieces to keep ahead of current position
    buffer_ahead: u32,
    /// Set of pieces currently stored in IndexedDB
    stored_pieces: HashSet<u32>,
    /// Set of pieces that have been downloaded
    downloaded_pieces: HashSet<u32>,
}

#[wasm_bindgen]
impl BufferManager {
    /// Create a new BufferManager
    #[wasm_bindgen(constructor)]
    pub fn new(total_pieces: u32, piece_length: u32, file_size: u64) -> BufferManager {
        BufferManager {
            total_pieces,
            piece_length,
            file_size,
            current_piece_index: 0,
            buffer_behind: DEFAULT_BUFFER_BEHIND,
            buffer_ahead: DEFAULT_BUFFER_AHEAD,
            stored_pieces: HashSet::new(),
            downloaded_pieces: HashSet::new(),
        }
    }

    /// Configure the buffer window size
    #[wasm_bindgen]
    pub fn configure_window(&mut self, behind: u32, ahead: u32) {
        self.buffer_behind = behind;
        self.buffer_ahead = ahead;
        web_sys::console::log_1(&format!(
            "Buffer window configured: -{} / +{} pieces",
            behind, ahead
        ).into());
    }

    /// Update the playback cursor position (byte offset)
    /// Returns array of chunk indices to delete
    #[wasm_bindgen]
    pub fn update_cursor(&mut self, byte_offset: u64) -> Vec<u32> {
        // Calculate piece index from byte offset
        let new_piece_index = (byte_offset / self.piece_length as u64) as u32;
        
        // Only process if we've moved to a new piece
        if new_piece_index == self.current_piece_index && self.current_piece_index != 0 {
            return Vec::new();
        }

        self.current_piece_index = new_piece_index;
        
        // Calculate safe range
        let safe_start = new_piece_index.saturating_sub(self.buffer_behind);
        let safe_end = (new_piece_index + self.buffer_ahead).min(self.total_pieces - 1);

        // Find chunks outside safe range that need to be deleted
        let chunks_to_delete: Vec<u32> = self.stored_pieces
            .iter()
            .filter(|&&idx| idx < safe_start || idx > safe_end)
            .copied()
            .collect();

        // Remove from stored set
        for idx in &chunks_to_delete {
            self.stored_pieces.remove(idx);
        }

        if !chunks_to_delete.is_empty() {
            web_sys::console::log_1(&format!(
                "Sliding window: deleting {} chunks outside range [{}, {}]",
                chunks_to_delete.len(), safe_start, safe_end
            ).into());
        }

        chunks_to_delete
    }

    /// Get high priority pieces that need to be downloaded
    #[wasm_bindgen]
    pub fn get_priority_pieces(&self) -> Vec<u32> {
        let mut priority_pieces = Vec::new();
        
        let start = self.current_piece_index.saturating_sub(self.buffer_behind);
        let end = (self.current_piece_index + self.buffer_ahead).min(self.total_pieces - 1);

        // Add pieces in order of priority (closest to cursor first)
        for i in self.current_piece_index..=end {
            if !self.downloaded_pieces.contains(&i) {
                priority_pieces.push(i);
            }
        }

        // Add pieces behind cursor (for seeking backwards)
        for i in (start..self.current_piece_index).rev() {
            if !self.downloaded_pieces.contains(&i) {
                priority_pieces.push(i);
            }
        }

        priority_pieces
    }

    /// Get critical pieces (immediately needed for playback)
    #[wasm_bindgen]
    pub fn get_critical_pieces(&self) -> Vec<u32> {
        let mut critical = Vec::new();
        
        // Next 3 pieces are critical
        for i in 0..3 {
            let idx = self.current_piece_index + i;
            if idx < self.total_pieces && !self.stored_pieces.contains(&idx) {
                critical.push(idx);
            }
        }

        critical
    }

    /// Mark a piece as downloaded and stored
    #[wasm_bindgen]
    pub fn mark_piece_stored(&mut self, index: u32) {
        self.downloaded_pieces.insert(index);
        self.stored_pieces.insert(index);
    }

    /// Mark a piece as deleted from storage
    #[wasm_bindgen]
    pub fn mark_piece_deleted(&mut self, index: u32) {
        self.stored_pieces.remove(&index);
    }

    /// Check if a piece is available for playback
    #[wasm_bindgen]
    pub fn is_piece_available(&self, index: u32) -> bool {
        self.stored_pieces.contains(&index)
    }

    /// Get current piece index
    #[wasm_bindgen]
    pub fn get_current_piece(&self) -> u32 {
        self.current_piece_index
    }

    /// Get the safe range as [start, end]
    #[wasm_bindgen]
    pub fn get_safe_range(&self) -> Vec<u32> {
        let start = self.current_piece_index.saturating_sub(self.buffer_behind);
        let end = (self.current_piece_index + self.buffer_ahead).min(self.total_pieces - 1);
        vec![start, end]
    }

    /// Get buffer statistics
    #[wasm_bindgen]
    pub fn get_stats(&self) -> JsValue {
        let stats = BufferStats {
            current_piece: self.current_piece_index,
            total_pieces: self.total_pieces,
            stored_count: self.stored_pieces.len() as u32,
            downloaded_count: self.downloaded_pieces.len() as u32,
            buffer_size_bytes: self.stored_pieces.len() as u64 * self.piece_length as u64,
        };
        serde_wasm_bindgen::to_value(&stats).unwrap_or(JsValue::NULL)
    }

    /// Reset the buffer manager
    #[wasm_bindgen]
    pub fn reset(&mut self) {
        self.current_piece_index = 0;
        self.stored_pieces.clear();
        self.downloaded_pieces.clear();
        web_sys::console::log_1(&"Buffer manager reset".into());
    }

    /// Convert byte offset to piece index
    #[wasm_bindgen]
    pub fn byte_to_piece(&self, byte_offset: u64) -> u32 {
        (byte_offset / self.piece_length as u64) as u32
    }

    /// Convert piece index to byte offset
    #[wasm_bindgen]
    pub fn piece_to_byte(&self, piece_index: u32) -> u64 {
        piece_index as u64 * self.piece_length as u64
    }
}

/// Statistics about the buffer state
#[derive(Serialize, Deserialize)]
struct BufferStats {
    current_piece: u32,
    total_pieces: u32,
    stored_count: u32,
    downloaded_count: u32,
    buffer_size_bytes: u64,
}
