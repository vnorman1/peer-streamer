use wasm_bindgen::prelude::*;

mod storage;
mod engine;
mod buffer_manager;
mod torrent;
mod mp4_analyzer;
mod batch_storage;

pub use engine::StreamEngine;
pub use storage::Storage;
pub use buffer_manager::BufferManager;
pub use torrent::{TorrentEngine, NetworkBridge};
pub use mp4_analyzer::{Mp4Analyzer, is_mp4_file, is_video_extension, is_browser_supported_format};
pub use batch_storage::BatchStorage;

/// Initialize panic hook for better error messages in browser
#[wasm_bindgen(start)]
pub fn init() {
    console_error_panic_hook::set_once();
    web_sys::console::log_1(&"Peer Core WASM initialized!".into());
}

/// Log a message to the browser console
#[wasm_bindgen]
pub fn log(message: &str) {
    web_sys::console::log_1(&message.into());
}
