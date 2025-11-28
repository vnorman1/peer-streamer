//! Torrent Protocol Module
//! Handles torrent file parsing and protocol interface
//! Supports multi-file torrents (TV series, seasons, etc.)

use wasm_bindgen::prelude::*;
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use sha1::{Sha1, Digest};

/// Sanitize a string by removing invalid/null bytes and ensuring valid UTF-8
/// This prevents memory allocation issues in WASM when dealing with
/// torrent files that may have invalid encoding
fn sanitize_string(s: &str) -> String {
    // First, check if the string contains any problematic characters
    // Torrent files often use Latin-1 or Windows-1252 encoding
    let mut result = String::new();
    
    for c in s.chars() {
        // Skip null bytes and control characters (except newline, carriage return, tab)
        if c == '\0' {
            continue;
        }
        if c.is_control() && c != '\n' && c != '\r' && c != '\t' {
            continue;
        }
        // Replace replacement character with empty (indicates encoding issue)
        if c == '\u{FFFD}' {
            continue;
        }
        result.push(c);
    }
    
    result
}

/// Try to decode bytes that might be Latin-1 encoded as UTF-8
/// This handles the common case of torrent files using Latin-1 encoding
fn decode_possibly_latin1(bytes: &[u8]) -> String {
    // First try UTF-8
    if let Ok(s) = std::str::from_utf8(bytes) {
        return sanitize_string(s);
    }
    
    // Fall back to treating as Latin-1 (ISO-8859-1)
    // Every byte 0-255 is valid in Latin-1, so this always succeeds
    bytes.iter().map(|&b| b as char).collect::<String>()
}

/// Raw bencode structures for parsing .torrent files
/// Using ByteBuf for strings to handle non-UTF-8 encodings (Latin-1, Windows-1252)
mod bencode {
    use serde::Deserialize;
    use serde_bytes::ByteBuf;

    #[derive(Debug, Deserialize)]
    pub struct TorrentFile {
        pub announce: Option<ByteBuf>,
        #[serde(rename = "announce-list")]
        pub announce_list: Option<Vec<Vec<ByteBuf>>>,
        pub info: Info,
        pub comment: Option<ByteBuf>,
        #[serde(rename = "created by")]
        pub created_by: Option<ByteBuf>,
        #[serde(rename = "creation date")]
        pub creation_date: Option<i64>,
    }

    #[derive(Debug, Deserialize)]
    pub struct Info {
        pub name: ByteBuf,
        #[serde(rename = "piece length")]
        pub piece_length: u64,
        pub pieces: ByteBuf,
        // Single file mode
        pub length: Option<u64>,
        // Multi-file mode
        pub files: Option<Vec<FileInfo>>,
    }

    #[derive(Debug, Deserialize)]
    pub struct FileInfo {
        pub length: u64,
        pub path: Vec<ByteBuf>,
    }
}

/// A single file within a torrent
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TorrentFile {
    /// File path (can include directories like "Season 1/Episode 01.mkv")
    pub path: String,
    /// File name only
    pub name: String,
    /// File size in bytes
    pub length: u64,
    /// Starting byte offset within the torrent
    pub offset: u64,
    /// Starting piece index
    pub start_piece: u32,
    /// Ending piece index (inclusive)
    pub end_piece: u32,
    /// File index in the torrent
    pub index: u32,
}

/// Parsed torrent file information - supports both single and multi-file torrents
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TorrentInfo {
    /// Torrent name (usually folder name for multi-file)
    pub name: String,
    /// Total size of all files
    pub total_length: u64,
    /// Piece length in bytes
    pub piece_length: u32,
    /// Total number of pieces
    pub pieces_count: u32,
    /// Info hash (hex string)
    pub info_hash: String,
    /// List of all files in the torrent
    pub files: Vec<TorrentFile>,
    /// Is this a multi-file torrent?
    pub is_multi_file: bool,
    /// Comment from torrent
    pub comment: Option<String>,
    /// Created by
    pub created_by: Option<String>,
}

/// Internal mutable state for TorrentEngine
struct TorrentEngineState {
    info: Option<TorrentInfo>,
    selected_file_index: Option<u32>,
}

/// Torrent Engine for handling torrent protocol
/// Uses interior mutability to avoid WASM aliasing issues
#[wasm_bindgen]
pub struct TorrentEngine {
    state: RefCell<TorrentEngineState>,
}

#[wasm_bindgen]
impl TorrentEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> TorrentEngine {
        TorrentEngine { 
            state: RefCell::new(TorrentEngineState {
                info: None,
                selected_file_index: None,
            }),
        }
    }

    /// Load a single-file torrent from metadata
    /// Returns torrent info as JSON
    #[wasm_bindgen]
    pub fn load_single_file(
        &self,
        name: String,
        length: u64,
        piece_length: u32,
        info_hash: String,
    ) -> JsValue {
        let pieces_count = ((length + piece_length as u64 - 1) / piece_length as u64) as u32;
        
        let file = TorrentFile {
            path: name.clone(),
            name: name.clone(),
            length,
            offset: 0,
            start_piece: 0,
            end_piece: pieces_count.saturating_sub(1),
            index: 0,
        };

        let info = TorrentInfo {
            name: name.clone(),
            total_length: length,
            piece_length,
            pieces_count,
            info_hash,
            files: vec![file],
            is_multi_file: false,
            comment: None,
            created_by: None,
        };
        
        let result = serde_wasm_bindgen::to_value(&info).unwrap_or(JsValue::NULL);
        
        {
            let mut state = self.state.borrow_mut();
            state.info = Some(info);
            state.selected_file_index = Some(0);
        }
        
        web_sys::console::log_1(&format!(
            "Single-file torrent loaded: {} ({} bytes, {} pieces)",
            name, length, pieces_count
        ).into());
        
        result
    }

    /// Load a multi-file torrent from metadata
    /// files_json should be an array of {path, name, length} objects
    /// Returns torrent info as JSON
    #[wasm_bindgen]
    pub fn load_multi_file(
        &self,
        torrent_name: String,
        piece_length: u32,
        info_hash: String,
        files_json: JsValue,
    ) -> Result<JsValue, JsValue> {
        // Parse files from JSON
        #[derive(Deserialize)]
        struct FileInput {
            path: String,
            name: String,
            length: u64,
        }

        let file_inputs: Vec<FileInput> = serde_wasm_bindgen::from_value(files_json)
            .map_err(|e| JsValue::from_str(&format!("Failed to parse files: {}", e)))?;

        if file_inputs.is_empty() {
            return Err(JsValue::from_str("No files provided"));
        }

        let mut files = Vec::new();
        let mut current_offset: u64 = 0;

        for (idx, input) in file_inputs.into_iter().enumerate() {
            let start_piece = (current_offset / piece_length as u64) as u32;
            let end_offset = current_offset + input.length;
            let end_piece = ((end_offset.saturating_sub(1)) / piece_length as u64) as u32;

            files.push(TorrentFile {
                path: input.path,
                name: input.name,
                length: input.length,
                offset: current_offset,
                start_piece,
                end_piece,
                index: idx as u32,
            });

            current_offset = end_offset;
        }

        let total_length = current_offset;
        let pieces_count = ((total_length + piece_length as u64 - 1) / piece_length as u64) as u32;

        let info = TorrentInfo {
            name: torrent_name.clone(),
            total_length,
            piece_length,
            pieces_count,
            info_hash,
            files,
            is_multi_file: true,
            comment: None,
            created_by: None,
        };

        let file_count = info.files.len();
        let result = serde_wasm_bindgen::to_value(&info)
            .map_err(|e| JsValue::from_str(&format!("Failed to serialize: {}", e)))?;
        
        {
            let mut state = self.state.borrow_mut();
            state.info = Some(info);
        }
        
        web_sys::console::log_1(&format!(
            "Multi-file torrent loaded: {} ({} files, {} bytes total, {} pieces)",
            torrent_name, file_count, total_length, pieces_count
        ).into());
        
        Ok(result)
    }

    /// Parse a .torrent file from raw bytes
    /// Returns torrent info as JSON with all files
    #[wasm_bindgen]
    pub fn parse_torrent_file(&self, data: &[u8]) -> Result<JsValue, JsValue> {
        // Parse the bencode data
        let torrent: bencode::TorrentFile = serde_bencode::from_bytes(data)
            .map_err(|e| JsValue::from_str(&format!("Failed to parse torrent: {}", e)))?;
        
        let piece_length = torrent.info.piece_length as u32;
        
        // Calculate info hash (SHA1 of the bencoded info dict)
        // For simplicity, we'll compute it from the raw bytes
        let info_hash = self.compute_info_hash(data)?;
        
        // Decode torrent name (may be Latin-1 encoded)
        let torrent_name = decode_possibly_latin1(&torrent.info.name);
        
        let mut files = Vec::new();
        let mut current_offset: u64 = 0;
        let is_multi_file: bool;
        let total_length: u64;
        
        if let Some(ref file_list) = torrent.info.files {
            // Multi-file torrent
            is_multi_file = true;
            
            for (idx, file_info) in file_list.iter().enumerate() {
                // Decode path components - torrent files may use Latin-1 encoding
                let file_path = file_info.path.iter()
                    .map(|bytes| decode_possibly_latin1(bytes))
                    .collect::<Vec<_>>()
                    .join("/");
                let file_name = file_info.path.last()
                    .map(|bytes| decode_possibly_latin1(bytes))
                    .unwrap_or_else(|| file_path.clone());
                
                let start_piece = (current_offset / piece_length as u64) as u32;
                let end_offset = current_offset + file_info.length;
                let end_piece = if end_offset > 0 {
                    ((end_offset.saturating_sub(1)) / piece_length as u64) as u32
                } else {
                    0
                };
                
                files.push(TorrentFile {
                    path: file_path,
                    name: file_name,
                    length: file_info.length,
                    offset: current_offset,
                    start_piece,
                    end_piece,
                    index: idx as u32,
                });
                
                current_offset = end_offset;
            }
            total_length = current_offset;
        } else if let Some(length) = torrent.info.length {
            // Single-file torrent
            is_multi_file = false;
            total_length = length;
            
            files.push(TorrentFile {
                path: torrent_name.clone(),
                name: torrent_name.clone(),
                length,
                offset: 0,
                start_piece: 0,
                end_piece: ((length.saturating_sub(1)) / piece_length as u64) as u32,
                index: 0,
            });
        } else {
            return Err(JsValue::from_str("Invalid torrent: no files found"));
        }
        
        let pieces_count = ((total_length + piece_length as u64 - 1) / piece_length as u64) as u32;
        
        // Decode optional comment and created_by fields
        let comment = torrent.comment.as_ref().map(|b| decode_possibly_latin1(b));
        let created_by = torrent.created_by.as_ref().map(|b| decode_possibly_latin1(b));
        
        let info = TorrentInfo {
            name: torrent_name.clone(),
            total_length,
            piece_length,
            pieces_count,
            info_hash,
            files,
            is_multi_file,
            comment,
            created_by,
        };
        
        let file_count = info.files.len();
        let result = serde_wasm_bindgen::to_value(&info)
            .map_err(|e| JsValue::from_str(&format!("Failed to serialize: {}", e)))?;
        
        {
            let mut state = self.state.borrow_mut();
            state.info = Some(info);
            state.selected_file_index = None; // Don't auto-select
        }
        
        web_sys::console::log_1(&format!(
            "Torrent parsed: {} ({} files, {} bytes total, {} pieces)",
            file_count, file_count, total_length, pieces_count
        ).into());
        
        Ok(result)
    }
    
    /// Helper to compute info hash from torrent data
    fn compute_info_hash(&self, data: &[u8]) -> Result<String, JsValue> {
        // Find the info dict in bencode - look for "4:info"
        let info_key = b"4:info";
        if let Some(info_start) = data.windows(info_key.len())
            .position(|w| w == info_key) 
        {
            let info_dict_start = info_start + info_key.len();
            
            // Find the end of the info dict by counting depth
            let mut depth = 0;
            let mut pos = info_dict_start;
            let mut started = false;
            
            while pos < data.len() {
                match data[pos] {
                    b'd' | b'l' => {
                        depth += 1;
                        started = true;
                    }
                    b'e' => {
                        depth -= 1;
                        if started && depth == 0 {
                            pos += 1;
                            break;
                        }
                    }
                    b'i' => {
                        // Skip integer: i<number>e
                        pos += 1;
                        while pos < data.len() && data[pos] != b'e' {
                            pos += 1;
                        }
                    }
                    b'0'..=b'9' => {
                        // String: <length>:<data>
                        let len_start = pos;
                        while pos < data.len() && data[pos] != b':' {
                            pos += 1;
                        }
                        let len_str = std::str::from_utf8(&data[len_start..pos])
                            .map_err(|_| JsValue::from_str("Invalid torrent encoding"))?;
                        let len: usize = len_str.parse()
                            .map_err(|_| JsValue::from_str("Invalid string length"))?;
                        pos += 1 + len; // Skip : and string data
                        continue;
                    }
                    _ => {}
                }
                pos += 1;
            }
            
            let info_dict = &data[info_dict_start..pos];
            let mut hasher = Sha1::new();
            hasher.update(info_dict);
            let result = hasher.finalize();
            Ok(hex::encode(result))
        } else {
            // Fallback: hash entire data
            let mut hasher = Sha1::new();
            hasher.update(data);
            let result = hasher.finalize();
            Ok(hex::encode(result))
        }
    }

    /// Select a file to stream (for multi-file torrents)
    #[wasm_bindgen]
    pub fn select_file(&self, file_index: u32) -> Result<JsValue, JsValue> {
        web_sys::console::log_1(&format!(
            "[TORRENT] select_file({}) called",
            file_index
        ).into());
        
        // Use try_borrow to avoid panic
        let state = match self.state.try_borrow() {
            Ok(s) => s,
            Err(e) => return Err(JsValue::from_str(&format!("State locked: {}", e))),
        };
        
        if let Some(ref info) = state.info {
            web_sys::console::log_1(&format!(
                "[TORRENT] Info available, files count: {}",
                info.files.len()
            ).into());
            
            if file_index < info.files.len() as u32 {
                let original_file = &info.files[file_index as usize];
                
                // Create a clean copy of the file with sanitized strings to avoid memory issues
                let file = TorrentFile {
                    path: sanitize_string(&original_file.path),
                    name: sanitize_string(&original_file.name),
                    length: original_file.length,
                    offset: original_file.offset,
                    start_piece: original_file.start_piece,
                    end_piece: original_file.end_piece,
                    index: original_file.index,
                };
                
                web_sys::console::log_1(&format!(
                    "[TORRENT] File cloned: {} ({} bytes), pieces {}-{}",
                    file.name, file.length, file.start_piece, file.end_piece
                ).into());
                
                drop(state); // Release borrow before mutating
                
                // Use try_borrow_mut to avoid panic
                match self.state.try_borrow_mut() {
                    Ok(mut s) => {
                        s.selected_file_index = Some(file_index);
                        web_sys::console::log_1(&"[TORRENT] selected_file_index updated".into());
                    }
                    Err(e) => return Err(JsValue::from_str(&format!("Cannot lock state: {}", e))),
                }
                
                web_sys::console::log_1(&format!(
                    "Selected file: {} (pieces {}-{})",
                    file.name, file.start_piece, file.end_piece
                ).into());
                
                web_sys::console::log_1(&"[TORRENT] About to serialize file...".into());
                
                let result = serde_wasm_bindgen::to_value(&file)
                    .map_err(|e| JsValue::from_str(&format!("Failed to serialize: {}", e)));
                
                web_sys::console::log_1(&"[TORRENT] Serialization done".into());
                
                result
            } else {
                Err(JsValue::from_str("File index out of range"))
            }
        } else {
            Err(JsValue::from_str("No torrent loaded"))
        }
    }

    /// Get currently selected file as JSON
    #[wasm_bindgen]
    pub fn get_selected_file(&self) -> JsValue {
        let state = self.state.borrow();
        if let (Some(ref info), Some(idx)) = (&state.info, state.selected_file_index) {
            if let Some(file) = info.files.get(idx as usize) {
                return serde_wasm_bindgen::to_value(file).unwrap_or(JsValue::NULL);
            }
        }
        JsValue::NULL
    }

    /// Get piece range for selected file [start, end]
    #[wasm_bindgen]
    pub fn get_selected_file_pieces(&self) -> Vec<u32> {
        let state = self.state.borrow();
        if let (Some(ref info), Some(idx)) = (&state.info, state.selected_file_index) {
            if let Some(file) = info.files.get(idx as usize) {
                return vec![file.start_piece, file.end_piece];
            }
        }
        vec![]
    }

    /// Get current torrent info as JSON
    #[wasm_bindgen]
    pub fn get_info(&self) -> JsValue {
        let state = self.state.borrow();
        match &state.info {
            Some(info) => serde_wasm_bindgen::to_value(info).unwrap_or(JsValue::NULL),
            None => JsValue::NULL,
        }
    }

    /// Get all files as JSON array
    #[wasm_bindgen]
    pub fn get_files(&self) -> JsValue {
        let state = self.state.borrow();
        match &state.info {
            Some(info) => serde_wasm_bindgen::to_value(&info.files).unwrap_or(JsValue::NULL),
            None => JsValue::NULL,
        }
    }

    /// Get file by index as JSON
    #[wasm_bindgen]
    pub fn get_file(&self, index: u32) -> JsValue {
        let state = self.state.borrow();
        if let Some(ref info) = state.info {
            if let Some(file) = info.files.get(index as usize) {
                return serde_wasm_bindgen::to_value(file).unwrap_or(JsValue::NULL);
            }
        }
        JsValue::NULL
    }

    /// Get file count
    #[wasm_bindgen]
    pub fn get_file_count(&self) -> u32 {
        self.state.borrow().info.as_ref().map(|i| i.files.len() as u32).unwrap_or(0)
    }

    /// Check if torrent is multi-file
    #[wasm_bindgen]
    pub fn is_multi_file(&self) -> bool {
        self.state.borrow().info.as_ref().map(|i| i.is_multi_file).unwrap_or(false)
    }

    /// Get file names only
    #[wasm_bindgen]
    pub fn get_file_names(&self) -> Vec<String> {
        self.state.borrow().info.as_ref()
            .map(|i| i.files.iter().map(|f| f.name.clone()).collect())
            .unwrap_or_default()
    }

    /// Check if a torrent is loaded
    #[wasm_bindgen]
    pub fn is_loaded(&self) -> bool {
        self.state.borrow().info.is_some()
    }

    /// Find which file contains a given byte offset (returns file as JSON)
    #[wasm_bindgen]
    pub fn get_file_for_byte(&self, byte_offset: u64) -> JsValue {
        let state = self.state.borrow();
        if let Some(ref info) = state.info {
            for file in &info.files {
                if byte_offset >= file.offset && byte_offset < file.offset + file.length {
                    return serde_wasm_bindgen::to_value(file).unwrap_or(JsValue::NULL);
                }
            }
        }
        JsValue::NULL
    }

    /// Find which file contains a given piece (returns file as JSON)
    #[wasm_bindgen]
    pub fn get_file_for_piece(&self, piece_index: u32) -> JsValue {
        let state = self.state.borrow();
        if let Some(ref info) = state.info {
            for file in &info.files {
                if piece_index >= file.start_piece && piece_index <= file.end_piece {
                    return serde_wasm_bindgen::to_value(file).unwrap_or(JsValue::NULL);
                }
            }
        }
        JsValue::NULL
    }

    /// Calculate which piece contains a byte offset
    #[wasm_bindgen]
    pub fn get_piece_for_byte(&self, byte_offset: u64) -> Option<u32> {
        self.state.borrow().info.as_ref().map(|info| {
            (byte_offset / info.piece_length as u64) as u32
        })
    }

    /// Get byte range for a piece [start, end]
    #[wasm_bindgen]
    pub fn get_piece_byte_range(&self, piece_index: u32) -> Vec<u64> {
        let state = self.state.borrow();
        match &state.info {
            Some(info) => {
                let start = piece_index as u64 * info.piece_length as u64;
                let end = ((piece_index + 1) as u64 * info.piece_length as u64).min(info.total_length);
                vec![start, end]
            }
            None => vec![0, 0],
        }
    }

    /// Convert file-relative byte offset to torrent-absolute byte offset
    #[wasm_bindgen]
    pub fn file_offset_to_torrent_offset(&self, file_index: u32, file_offset: u64) -> Option<u64> {
        let state = self.state.borrow();
        if let Some(ref info) = state.info {
            if let Some(file) = info.files.get(file_index as usize) {
                return Some(file.offset + file_offset);
            }
        }
        None
    }

    /// Convert torrent-absolute byte offset to file-relative offset (returns JSON)
    #[wasm_bindgen]
    pub fn torrent_offset_to_file_offset(&self, torrent_offset: u64) -> JsValue {
        let state = self.state.borrow();
        if let Some(ref info) = state.info {
            for file in &info.files {
                if torrent_offset >= file.offset && torrent_offset < file.offset + file.length {
                    #[derive(Serialize)]
                    struct FileOffset {
                        file_index: u32,
                        file_name: String,
                        offset: u64,
                    }
                    let result = FileOffset {
                        file_index: file.index,
                        file_name: file.name.clone(),
                        offset: torrent_offset - file.offset,
                    };
                    return serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL);
                }
            }
        }
        JsValue::NULL
    }

    /// Get torrent name
    #[wasm_bindgen]
    pub fn get_name(&self) -> Option<String> {
        self.state.borrow().info.as_ref().map(|i| i.name.clone())
    }

    /// Get total length
    #[wasm_bindgen]
    pub fn get_total_length(&self) -> u64 {
        self.state.borrow().info.as_ref().map(|i| i.total_length).unwrap_or(0)
    }

    /// Get piece length
    #[wasm_bindgen]
    pub fn get_piece_length(&self) -> u32 {
        self.state.borrow().info.as_ref().map(|i| i.piece_length).unwrap_or(0)
    }

    /// Get pieces count
    #[wasm_bindgen]
    pub fn get_pieces_count(&self) -> u32 {
        self.state.borrow().info.as_ref().map(|i| i.pieces_count).unwrap_or(0)
    }
}

impl Default for TorrentEngine {
    fn default() -> Self {
        Self::new()
    }
}

/// Bridge for receiving piece data from JavaScript network layer
#[wasm_bindgen]
pub struct NetworkBridge {
    pending_pieces: Vec<u32>,
    priority_file: Option<u32>,
}

#[wasm_bindgen]
impl NetworkBridge {
    #[wasm_bindgen(constructor)]
    pub fn new() -> NetworkBridge {
        NetworkBridge {
            pending_pieces: Vec::new(),
            priority_file: None,
        }
    }

    /// Set priority file (for multi-file torrents)
    #[wasm_bindgen]
    pub fn set_priority_file(&mut self, file_index: u32) {
        self.priority_file = Some(file_index);
        web_sys::console::log_1(&format!(
            "Priority file set to index {}",
            file_index
        ).into());
    }

    /// Request pieces to be downloaded
    #[wasm_bindgen]
    pub fn request_pieces(&mut self, pieces: Vec<u32>) {
        self.pending_pieces.extend(pieces);
        web_sys::console::log_1(&format!(
            "Requested {} pieces for download",
            self.pending_pieces.len()
        ).into());
    }

    /// Get pending piece requests
    #[wasm_bindgen]
    pub fn get_pending_requests(&self) -> Vec<u32> {
        self.pending_pieces.clone()
    }

    /// Clear a piece request (after download complete)
    #[wasm_bindgen]
    pub fn clear_request(&mut self, piece_index: u32) {
        self.pending_pieces.retain(|&x| x != piece_index);
    }

    /// Clear all requests
    #[wasm_bindgen]
    pub fn clear_all_requests(&mut self) {
        self.pending_pieces.clear();
    }
}

impl Default for NetworkBridge {
    fn default() -> Self {
        Self::new()
    }
}
