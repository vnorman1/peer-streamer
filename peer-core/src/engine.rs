//! Stream Engine - Core orchestration for torrent streaming
//! Manages piece prioritization, buffer state, and storage coordination
//! Uses RefCell for interior mutability to avoid WASM aliasing issues
//! 
//! DEBUG VERSION - extensive logging to find aliasing issues

use wasm_bindgen::prelude::*;
use js_sys::Uint8Array;
use serde::{Serialize, Deserialize};
use std::cell::{RefCell, Cell};
use std::sync::atomic::{AtomicU32, Ordering};

use crate::storage::Storage;
use crate::buffer_manager::BufferManager;

/// Global call counter for debugging
static CALL_ID: AtomicU32 = AtomicU32::new(0);

fn next_call_id() -> u32 {
    CALL_ID.fetch_add(1, Ordering::SeqCst)
}

/// Log helper macro
macro_rules! debug_log {
    ($($arg:tt)*) => {
        web_sys::console::log_1(&format!("[ENGINE DEBUG] {}", format!($($arg)*)).into());
    };
}

/// Engine state enum
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum EngineState {
    Uninitialized,
    Ready,
    Streaming,
    Paused,
    Error,
}

/// Torrent metadata
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TorrentMetadata {
    pub file_size: u64,
    pub piece_length: u32,
    pub total_pieces: u32,
    pub name: String,
}

/// Simple bitfield for tracking pieces
#[derive(Clone, Debug)]
pub struct BitField {
    bits: Vec<u8>,
    length: u32,
}

impl BitField {
    pub fn new(length: u32) -> Self {
        let byte_length = ((length + 7) / 8) as usize;
        BitField {
            bits: vec![0; byte_length],
            length,
        }
    }

    pub fn set(&mut self, index: u32) {
        if index < self.length {
            let byte_index = (index / 8) as usize;
            let bit_index = 7 - (index % 8);
            self.bits[byte_index] |= 1 << bit_index;
        }
    }

    pub fn get(&self, index: u32) -> bool {
        if index >= self.length {
            return false;
        }
        let byte_index = (index / 8) as usize;
        let bit_index = 7 - (index % 8);
        (self.bits[byte_index] >> bit_index) & 1 == 1
    }

    pub fn count_set(&self) -> u32 {
        self.bits.iter().map(|b| b.count_ones()).sum()
    }
}

/// Internal state that will be wrapped in RefCell
struct StreamEngineState {
    state: EngineState,
    buffer_manager: Option<BufferManager>,
    metadata: Option<TorrentMetadata>,
    downloaded_pieces: BitField,
    current_playback_position: u64,
}

/// Stream Engine - Coordinates all streaming operations
#[wasm_bindgen]
pub struct StreamEngine {
    inner: RefCell<StreamEngineState>,
    storage: Storage,
    /// Tracks active borrow count (for debugging)
    borrow_count: Cell<u32>,
    /// Tracks which method is borrowing (for debugging)
    current_borrower: RefCell<String>,
}

#[wasm_bindgen]
impl StreamEngine {
    /// Create a new StreamEngine instance
    #[wasm_bindgen(constructor)]
    pub fn new() -> StreamEngine {
        debug_log!("StreamEngine::new() called");
        StreamEngine {
            inner: RefCell::new(StreamEngineState {
                state: EngineState::Uninitialized,
                buffer_manager: None,
                metadata: None,
                downloaded_pieces: BitField::new(0),
                current_playback_position: 0,
            }),
            storage: Storage::new(),
            borrow_count: Cell::new(0),
            current_borrower: RefCell::new(String::new()),
        }
    }

    /// Debug helper - check borrow state
    fn debug_borrow_start(&self, method: &str) {
        let count = self.borrow_count.get();
        let current = self.current_borrower.borrow().clone();
        if count > 0 {
            debug_log!("⚠️ POTENTIAL ALIASING: {} trying to borrow while {} holds borrow (count: {})", 
                method, current, count);
        }
        self.borrow_count.set(count + 1);
        *self.current_borrower.borrow_mut() = method.to_string();
        debug_log!("📥 {} - borrow start (count: {})", method, count + 1);
    }

    fn debug_borrow_end(&self, method: &str) {
        let count = self.borrow_count.get();
        self.borrow_count.set(count.saturating_sub(1));
        debug_log!("📤 {} - borrow end (count: {})", method, count - 1);
    }

    /// Get debug info
    #[wasm_bindgen]
    pub fn get_debug_info(&self) -> String {
        format!(
            "borrow_count: {}, current_borrower: {}",
            self.borrow_count.get(),
            self.current_borrower.borrow()
        )
    }

    /// Initialize the engine with torrent metadata
    #[wasm_bindgen]
    pub async fn initialize(&self, file_size: u64, piece_length: u32, name: String) -> Result<(), JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] initialize() START - file_size: {}, piece_length: {}, name: {}", 
            call_id, file_size, piece_length, name);
        
        // Initialize storage first
        debug_log!("[CALL {}] initialize() - calling storage.init_db()...", call_id);
        self.storage.init_db().await?;
        debug_log!("[CALL {}] initialize() - storage.init_db() returned", call_id);

        // Now update our state
        debug_log!("[CALL {}] initialize() - about to borrow_mut inner", call_id);
        self.debug_borrow_start("initialize");
        {
            let mut state = self.inner.borrow_mut();
            debug_log!("[CALL {}] initialize() - got borrow_mut, updating state", call_id);
            
            let total_pieces = ((file_size + piece_length as u64 - 1) / piece_length as u64) as u32;
            state.metadata = Some(TorrentMetadata {
                file_size,
                piece_length,
                total_pieces,
                name: name.clone(),
            });
            state.downloaded_pieces = BitField::new(total_pieces);
            state.buffer_manager = Some(BufferManager::new(total_pieces, piece_length, file_size));
            state.state = EngineState::Ready;
            
            debug_log!("[CALL {}] initialize() - state updated, about to release borrow", call_id);
        }
        self.debug_borrow_end("initialize");
        
        debug_log!("[CALL {}] initialize() END - success", call_id);
        Ok(())
    }

    /// Receive piece data from the network layer
    #[wasm_bindgen]
    pub async fn receive_piece_data(&self, index: u32, data: &[u8]) -> Result<(), JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] receive_piece_data() START - index: {}, data_len: {}", 
            call_id, index, data.len());
        
        // Check state first
        debug_log!("[CALL {}] receive_piece_data() - checking state with borrow", call_id);
        self.debug_borrow_start("receive_piece_data:check");
        {
            let state = self.inner.borrow();
            if state.state == EngineState::Uninitialized {
                self.debug_borrow_end("receive_piece_data:check");
                debug_log!("[CALL {}] receive_piece_data() - ERROR: not initialized", call_id);
                return Err(JsValue::from_str("Engine not initialized"));
            }
            debug_log!("[CALL {}] receive_piece_data() - state check passed", call_id);
        }
        self.debug_borrow_end("receive_piece_data:check");

        // Write chunk to storage
        debug_log!("[CALL {}] receive_piece_data() - calling storage.write_chunk()...", call_id);
        self.storage.write_chunk(index, data).await?;
        debug_log!("[CALL {}] receive_piece_data() - storage.write_chunk() returned", call_id);

        // Update state
        debug_log!("[CALL {}] receive_piece_data() - about to borrow_mut for update", call_id);
        self.debug_borrow_start("receive_piece_data:update");
        {
            let mut state = self.inner.borrow_mut();
            debug_log!("[CALL {}] receive_piece_data() - got borrow_mut, updating", call_id);
            state.downloaded_pieces.set(index);
            if let Some(ref mut buffer_mgr) = state.buffer_manager {
                buffer_mgr.mark_piece_stored(index);
            }
        }
        self.debug_borrow_end("receive_piece_data:update");
        
        debug_log!("[CALL {}] receive_piece_data() END - success", call_id);
        Ok(())
    }

    /// Update playback cursor position (SYNC VERSION - no storage operations)
    /// This version only updates internal state without deleting from IndexedDB
    #[wasm_bindgen]
    pub fn update_cursor_sync(&self, byte_offset: u64) -> Vec<u32> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] update_cursor_sync() START - byte_offset: {}", call_id, byte_offset);
        
        match self.inner.try_borrow_mut() {
            Ok(mut state) => {
                self.debug_borrow_start("update_cursor_sync");
                debug_log!("[CALL {}] update_cursor_sync() - got try_borrow_mut OK", call_id);
                state.current_playback_position = byte_offset;
                let chunks_to_mark = if let Some(ref mut buffer_mgr) = state.buffer_manager {
                    buffer_mgr.update_cursor(byte_offset)
                } else {
                    Vec::new()
                };
                drop(state);
                self.debug_borrow_end("update_cursor_sync");
                debug_log!("[CALL {}] update_cursor_sync() END - chunks marked: {:?}", call_id, chunks_to_mark);
                chunks_to_mark
            }
            Err(e) => {
                debug_log!("[CALL {}] update_cursor_sync() - try_borrow_mut FAILED: {:?}", call_id, e);
                Vec::new()
            }
        }
    }

    /// Update playback cursor position (ASYNC - also deletes from IndexedDB)
    #[wasm_bindgen]
    pub async fn update_cursor(&self, byte_offset: u64) -> Result<Vec<u32>, JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] update_cursor() START - byte_offset: {}", call_id, byte_offset);
        
        // Get chunks to delete
        let chunks_to_delete: Vec<u32>;
        debug_log!("[CALL {}] update_cursor() - about to try_borrow_mut", call_id);
        
        match self.inner.try_borrow_mut() {
            Ok(mut state) => {
                self.debug_borrow_start("update_cursor:get_chunks");
                debug_log!("[CALL {}] update_cursor() - got try_borrow_mut OK", call_id);
                state.current_playback_position = byte_offset;
                chunks_to_delete = if let Some(ref mut buffer_mgr) = state.buffer_manager {
                    buffer_mgr.update_cursor(byte_offset)
                } else {
                    Vec::new()
                };
                drop(state);
                self.debug_borrow_end("update_cursor:get_chunks");
            }
            Err(e) => {
                debug_log!("[CALL {}] update_cursor() - try_borrow_mut FAILED: {:?}", call_id, e);
                return Ok(Vec::new());
            }
        }
        
        debug_log!("[CALL {}] update_cursor() - chunks to delete: {:?}", call_id, chunks_to_delete);
        
        // Delete chunks from storage
        for idx in &chunks_to_delete {
            debug_log!("[CALL {}] update_cursor() - deleting chunk {}", call_id, idx);
            if let Err(e) = self.storage.delete_chunk(*idx).await {
                debug_log!("[CALL {}] update_cursor() - delete failed: {:?}", call_id, e);
            }
            
            // Mark deleted
            debug_log!("[CALL {}] update_cursor() - marking chunk {} as deleted", call_id, idx);
            if let Ok(mut state) = self.inner.try_borrow_mut() {
                self.debug_borrow_start("update_cursor:mark_deleted");
                if let Some(ref mut buffer_mgr) = state.buffer_manager {
                    buffer_mgr.mark_piece_deleted(*idx);
                }
                drop(state);
                self.debug_borrow_end("update_cursor:mark_deleted");
            } else {
                debug_log!("[CALL {}] update_cursor() - could not mark deleted (locked)", call_id);
            }
        }

        debug_log!("[CALL {}] update_cursor() END - returning {:?}", call_id, chunks_to_delete);
        Ok(chunks_to_delete)
    }

    /// Get the next playable chunk
    #[wasm_bindgen]
    pub async fn get_next_playable_chunk(&self) -> Result<Uint8Array, JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_next_playable_chunk() START", call_id);
        
        let (current_piece, is_available) = match self.inner.try_borrow() {
            Ok(state) => {
                self.debug_borrow_start("get_next_playable_chunk");
                let result = if let Some(ref buffer_mgr) = state.buffer_manager {
                    let piece = buffer_mgr.get_current_piece();
                    (piece, buffer_mgr.is_piece_available(piece))
                } else {
                    (0, false)
                };
                drop(state);
                self.debug_borrow_end("get_next_playable_chunk");
                result
            }
            Err(e) => {
                debug_log!("[CALL {}] get_next_playable_chunk() - try_borrow FAILED: {:?}", call_id, e);
                return Err(JsValue::from_str("Engine busy"));
            }
        };
        
        debug_log!("[CALL {}] get_next_playable_chunk() - piece: {}, available: {}", 
            call_id, current_piece, is_available);
        
        if is_available {
            let result = self.storage.read_chunk(current_piece).await;
            debug_log!("[CALL {}] get_next_playable_chunk() END - returning chunk", call_id);
            return result;
        }
        
        debug_log!("[CALL {}] get_next_playable_chunk() END - no chunk available", call_id);
        Err(JsValue::from_str("No playable chunk available"))
    }

    /// Get chunk by index
    #[wasm_bindgen]
    pub async fn get_chunk(&self, index: u32) -> Result<Uint8Array, JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_chunk({}) called", call_id, index);
        self.storage.read_chunk(index).await
    }

    /// Check if chunk is available
    #[wasm_bindgen]
    pub fn is_chunk_available(&self, index: u32) -> bool {
        let call_id = next_call_id();
        debug_log!("[CALL {}] is_chunk_available({}) called", call_id, index);
        match self.inner.try_borrow() {
            Ok(state) => {
                let result = state.downloaded_pieces.get(index);
                debug_log!("[CALL {}] is_chunk_available({}) = {}", call_id, index, result);
                result
            }
            Err(e) => {
                debug_log!("[CALL {}] is_chunk_available({}) - try_borrow FAILED: {:?}", call_id, index, e);
                false
            }
        }
    }

    /// Get priority pieces for download
    #[wasm_bindgen]
    pub fn get_priority_pieces(&self) -> Vec<u32> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_priority_pieces() called", call_id);
        match self.inner.try_borrow() {
            Ok(state) => {
                let result = if let Some(ref buffer_mgr) = state.buffer_manager {
                    buffer_mgr.get_priority_pieces()
                } else {
                    Vec::new()
                };
                debug_log!("[CALL {}] get_priority_pieces() = {:?}", call_id, result);
                result
            }
            Err(e) => {
                debug_log!("[CALL {}] get_priority_pieces() - try_borrow FAILED: {:?}", call_id, e);
                Vec::new()
            }
        }
    }

    /// Get critical pieces
    #[wasm_bindgen]
    pub fn get_critical_pieces(&self) -> Vec<u32> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_critical_pieces() called", call_id);
        match self.inner.try_borrow() {
            Ok(state) => {
                if let Some(ref buffer_mgr) = state.buffer_manager {
                    buffer_mgr.get_critical_pieces()
                } else {
                    Vec::new()
                }
            }
            Err(e) => {
                debug_log!("[CALL {}] get_critical_pieces() - try_borrow FAILED: {:?}", call_id, e);
                Vec::new()
            }
        }
    }

    /// Get current engine state
    #[wasm_bindgen]
    pub fn get_state(&self) -> EngineState {
        match self.inner.try_borrow() {
            Ok(state) => state.state,
            Err(_) => EngineState::Error,
        }
    }

    /// Set engine state to streaming
    #[wasm_bindgen]
    pub fn start_streaming(&self) {
        let call_id = next_call_id();
        debug_log!("[CALL {}] start_streaming() called", call_id);
        if let Ok(mut state) = self.inner.try_borrow_mut() {
            if state.state == EngineState::Ready || state.state == EngineState::Paused {
                state.state = EngineState::Streaming;
                debug_log!("[CALL {}] start_streaming() - state changed to Streaming", call_id);
            }
        }
    }

    /// Pause streaming
    #[wasm_bindgen]
    pub fn pause(&self) {
        let call_id = next_call_id();
        debug_log!("[CALL {}] pause() called", call_id);
        if let Ok(mut state) = self.inner.try_borrow_mut() {
            if state.state == EngineState::Streaming {
                state.state = EngineState::Paused;
                debug_log!("[CALL {}] pause() - state changed to Paused", call_id);
            }
        }
    }

    /// Get metadata
    #[wasm_bindgen]
    pub fn get_metadata(&self) -> JsValue {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_metadata() called", call_id);
        match self.inner.try_borrow() {
            Ok(state) => {
                match &state.metadata {
                    Some(meta) => serde_wasm_bindgen::to_value(meta).unwrap_or(JsValue::NULL),
                    None => JsValue::NULL,
                }
            }
            Err(e) => {
                debug_log!("[CALL {}] get_metadata() - try_borrow FAILED: {:?}", call_id, e);
                JsValue::NULL
            }
        }
    }

    /// Get buffer statistics
    #[wasm_bindgen]
    pub fn get_buffer_stats(&self) -> JsValue {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_buffer_stats() called", call_id);
        match self.inner.try_borrow() {
            Ok(state) => {
                if let Some(ref buffer_mgr) = state.buffer_manager {
                    buffer_mgr.get_stats()
                } else {
                    JsValue::NULL
                }
            }
            Err(e) => {
                debug_log!("[CALL {}] get_buffer_stats() - try_borrow FAILED: {:?}", call_id, e);
                JsValue::NULL
            }
        }
    }

    /// Get download progress (0.0 to 1.0)
    #[wasm_bindgen]
    pub fn get_progress(&self) -> f64 {
        match self.inner.try_borrow() {
            Ok(state) => {
                if let Some(ref meta) = state.metadata {
                    state.downloaded_pieces.count_set() as f64 / meta.total_pieces as f64
                } else {
                    0.0
                }
            }
            Err(_) => 0.0,
        }
    }

    /// Get buffered amount in bytes
    #[wasm_bindgen]
    pub fn get_buffered_bytes(&self) -> u64 {
        let call_id = next_call_id();
        debug_log!("[CALL {}] get_buffered_bytes() called", call_id);
        match self.inner.try_borrow() {
            Ok(state) => {
                if let Some(ref meta) = state.metadata {
                    state.downloaded_pieces.count_set() as u64 * meta.piece_length as u64
                } else {
                    0
                }
            }
            Err(e) => {
                debug_log!("[CALL {}] get_buffered_bytes() - try_borrow FAILED: {:?}", call_id, e);
                0
            }
        }
    }

    /// Clear all data and reset
    #[wasm_bindgen]
    pub async fn reset(&self) -> Result<(), JsValue> {
        let call_id = next_call_id();
        debug_log!("[CALL {}] reset() START", call_id);
        
        // Clear storage first
        debug_log!("[CALL {}] reset() - calling storage.clear_all()", call_id);
        self.storage.clear_all().await?;
        debug_log!("[CALL {}] reset() - storage.clear_all() returned", call_id);
        
        // Reset state
        debug_log!("[CALL {}] reset() - about to borrow_mut", call_id);
        self.debug_borrow_start("reset");
        {
            let mut state = self.inner.borrow_mut();
            debug_log!("[CALL {}] reset() - got borrow_mut", call_id);
            
            if let Some(ref mut buffer_mgr) = state.buffer_manager {
                buffer_mgr.reset();
            }
            
            if let Some(ref meta) = state.metadata {
                state.downloaded_pieces = BitField::new(meta.total_pieces);
            }
            
            state.current_playback_position = 0;
            state.state = EngineState::Ready;
        }
        self.debug_borrow_end("reset");
        
        debug_log!("[CALL {}] reset() END - success", call_id);
        Ok(())
    }

    /// Configure buffer window
    #[wasm_bindgen]
    pub fn configure_buffer(&self, behind: u32, ahead: u32) {
        let call_id = next_call_id();
        debug_log!("[CALL {}] configure_buffer({}, {}) called", call_id, behind, ahead);
        if let Ok(mut state) = self.inner.try_borrow_mut() {
            if let Some(ref mut buffer_mgr) = state.buffer_manager {
                buffer_mgr.configure_window(behind, ahead);
            }
        }
    }
}

impl Default for StreamEngine {
    fn default() -> Self {
        Self::new()
    }
}

// =============================================================================
// UNIT TESTS
// =============================================================================
#[cfg(test)]
mod tests {
    use super::*;
    use wasm_bindgen_test::*;

    wasm_bindgen_test_configure!(run_in_browser);

    #[wasm_bindgen_test]
    fn test_engine_creation() {
        let engine = StreamEngine::new();
        assert_eq!(engine.get_state(), EngineState::Uninitialized);
    }

    #[wasm_bindgen_test]
    fn test_bitfield() {
        let mut bf = BitField::new(100);
        assert!(!bf.get(0));
        assert!(!bf.get(50));
        
        bf.set(0);
        bf.set(50);
        
        assert!(bf.get(0));
        assert!(bf.get(50));
        assert!(!bf.get(1));
        
        assert_eq!(bf.count_set(), 2);
    }

    #[wasm_bindgen_test]
    fn test_multiple_borrow() {
        // Test that try_borrow works correctly
        let engine = StreamEngine::new();
        
        // Should be able to get multiple immutable borrows
        let _borrow1 = engine.inner.try_borrow();
        assert!(_borrow1.is_ok());
        
        // Drop the first borrow
        drop(_borrow1);
        
        // Should be able to get mutable borrow now
        let _borrow_mut = engine.inner.try_borrow_mut();
        assert!(_borrow_mut.is_ok());
    }
}
