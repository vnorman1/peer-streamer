//! Batch Storage Module
//! Optimized IndexedDB writes using batching to reduce transaction overhead
//!
//! Problem: IndexedDB writes are slow when done individually at high frequency
//! Solution: Batch multiple writes into single transactions

use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{IdbDatabase, IdbFactory, IdbOpenDbRequest, IdbTransactionMode};
use js_sys::{Promise, Uint8Array};
use std::collections::VecDeque;
use std::cell::RefCell;

const DB_NAME: &str = "PeerStreamDB";
const DB_VERSION: u32 = 3;
const STORE_NAME: &str = "chunks";

/// Configuration for batch storage
#[wasm_bindgen]
#[derive(Clone, Debug)]
pub struct BatchConfig {
    /// Maximum number of items to batch before auto-flush
    pub max_batch_size: usize,
    /// Maximum time to wait before flush (ms)
    pub max_wait_ms: u32,
    /// Maximum total bytes to batch before flush
    pub max_batch_bytes: usize,
}

impl Default for BatchConfig {
    fn default() -> Self {
        BatchConfig {
            max_batch_size: 10,      // Flush after 10 pieces
            max_wait_ms: 500,        // Or after 500ms
            max_batch_bytes: 5 * 1024 * 1024, // Or after 5MB
        }
    }
}

/// Pending chunk to be written
struct PendingChunk {
    index: u32,
    data: Vec<u8>,
}

/// Batch storage manager for optimized IndexedDB operations
#[wasm_bindgen]
pub struct BatchStorage {
    db: RefCell<Option<IdbDatabase>>,
    pending_writes: RefCell<VecDeque<PendingChunk>>,
    pending_deletes: RefCell<VecDeque<u32>>,
    config: BatchConfig,
    pending_bytes: RefCell<usize>,
}

#[wasm_bindgen]
impl BatchStorage {
    /// Create a new BatchStorage with default config
    #[wasm_bindgen(constructor)]
    pub fn new() -> BatchStorage {
        BatchStorage {
            db: RefCell::new(None),
            pending_writes: RefCell::new(VecDeque::new()),
            pending_deletes: RefCell::new(VecDeque::new()),
            config: BatchConfig::default(),
            pending_bytes: RefCell::new(0),
        }
    }

    /// Create with custom configuration
    #[wasm_bindgen]
    pub fn with_config(max_batch_size: usize, max_wait_ms: u32, max_batch_bytes: usize) -> BatchStorage {
        BatchStorage {
            db: RefCell::new(None),
            pending_writes: RefCell::new(VecDeque::new()),
            pending_deletes: RefCell::new(VecDeque::new()),
            config: BatchConfig {
                max_batch_size,
                max_wait_ms,
                max_batch_bytes,
            },
            pending_bytes: RefCell::new(0),
        }
    }

    /// Initialize the database
    #[wasm_bindgen]
    pub async fn init(&self) -> Result<(), JsValue> {
        let window = web_sys::window().ok_or_else(|| JsValue::from_str("No window"))?;
        let idb_factory: IdbFactory = window
            .indexed_db()?
            .ok_or_else(|| JsValue::from_str("IndexedDB not supported"))?;

        let open_request: IdbOpenDbRequest = idb_factory.open_with_u32(DB_NAME, DB_VERSION)?;

        // Set up upgrade handler
        let upgrade_closure = wasm_bindgen::closure::Closure::once(Box::new(
            move |event: web_sys::IdbVersionChangeEvent| {
                let target = event.target().unwrap();
                let request: IdbOpenDbRequest = target.dyn_into().unwrap();
                let db: IdbDatabase = request.result().unwrap().dyn_into().unwrap();

                let store_names = db.object_store_names();
                let mut found = false;
                for i in 0..store_names.length() {
                    if let Some(name) = store_names.get(i) {
                        if name == STORE_NAME {
                            found = true;
                            break;
                        }
                    }
                }

                if !found {
                    let params = web_sys::IdbObjectStoreParameters::new();
                    // Note: Not setting key_path, using out-of-line keys
                    db.create_object_store_with_optional_parameters(STORE_NAME, &params)
                        .expect("Failed to create store");
                }
            },
        ));

        open_request.set_onupgradeneeded(Some(upgrade_closure.as_ref().unchecked_ref()));
        upgrade_closure.forget();

        // Wait for database to open
        let db_result = JsFuture::from(Promise::new(&mut |resolve, reject| {
            let resolve_clone = resolve.clone();
            let reject_clone = reject.clone();

            let success = wasm_bindgen::closure::Closure::once(Box::new(
                move |event: web_sys::Event| {
                    let target = event.target().unwrap();
                    let request: IdbOpenDbRequest = target.dyn_into().unwrap();
                    let db = request.result().unwrap();
                    resolve_clone.call1(&JsValue::NULL, &db).unwrap();
                },
            ));

            let error = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                reject_clone
                    .call1(&JsValue::NULL, &JsValue::from_str("Failed to open DB"))
                    .unwrap();
            }));

            open_request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            open_request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        }))
        .await?;

        *self.db.borrow_mut() = Some(db_result.dyn_into()?);
        web_sys::console::log_1(&"BatchStorage initialized".into());
        Ok(())
    }

    /// Add a chunk to the write batch
    /// Returns true if auto-flush threshold reached
    #[wasm_bindgen]
    pub fn queue_write(&self, index: u32, data: &[u8]) -> bool {
        let data_len = data.len();
        
        self.pending_writes.borrow_mut().push_back(PendingChunk {
            index,
            data: data.to_vec(),
        });
        
        *self.pending_bytes.borrow_mut() += data_len;
        
        // Check if we should auto-flush
        let pending_count = self.pending_writes.borrow().len();
        let pending_bytes = *self.pending_bytes.borrow();
        
        pending_count >= self.config.max_batch_size || 
        pending_bytes >= self.config.max_batch_bytes
    }

    /// Add a chunk index to the delete batch
    #[wasm_bindgen]
    pub fn queue_delete(&self, index: u32) {
        self.pending_deletes.borrow_mut().push_back(index);
    }

    /// Get number of pending writes
    #[wasm_bindgen]
    pub fn pending_write_count(&self) -> usize {
        self.pending_writes.borrow().len()
    }

    /// Get pending bytes to write
    #[wasm_bindgen]
    pub fn pending_write_bytes(&self) -> usize {
        *self.pending_bytes.borrow()
    }

    /// Flush all pending writes in a single transaction
    #[wasm_bindgen]
    pub async fn flush_writes(&self) -> Result<u32, JsValue> {
        let db = self.db.borrow();
        let db = db.as_ref().ok_or_else(|| JsValue::from_str("DB not initialized"))?;
        
        let mut writes = self.pending_writes.borrow_mut();
        if writes.is_empty() {
            return Ok(0);
        }

        let count = writes.len() as u32;
        
        // Create single transaction for all writes
        let transaction = db.transaction_with_str_and_mode(
            STORE_NAME, 
            IdbTransactionMode::Readwrite
        )?;
        let store = transaction.object_store(STORE_NAME)?;

        // Process all pending writes
        while let Some(chunk) = writes.pop_front() {
            let chunk_obj = js_sys::Object::new();
            js_sys::Reflect::set(
                &chunk_obj, 
                &JsValue::from_str("index"), 
                &JsValue::from(chunk.index)
            )?;
            
            let uint8_array = Uint8Array::new_with_length(chunk.data.len() as u32);
            uint8_array.copy_from(&chunk.data);
            js_sys::Reflect::set(
                &chunk_obj, 
                &JsValue::from_str("data"), 
                &uint8_array
            )?;
            js_sys::Reflect::set(
                &chunk_obj,
                &JsValue::from_str("timestamp"),
                &JsValue::from(js_sys::Date::now())
            )?;

            // Use index as key
            store.put_with_key(&chunk_obj, &JsValue::from(chunk.index))?;
        }

        // Wait for transaction to complete
        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Batch write failed")).unwrap();
            }));
            
            transaction.set_oncomplete(Some(success.as_ref().unchecked_ref()));
            transaction.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        // Reset pending bytes
        *self.pending_bytes.borrow_mut() = 0;

        web_sys::console::log_1(&format!("Batch wrote {} chunks", count).into());
        Ok(count)
    }

    /// Flush all pending deletes in a single transaction
    #[wasm_bindgen]
    pub async fn flush_deletes(&self) -> Result<u32, JsValue> {
        let db = self.db.borrow();
        let db = db.as_ref().ok_or_else(|| JsValue::from_str("DB not initialized"))?;
        
        let mut deletes = self.pending_deletes.borrow_mut();
        if deletes.is_empty() {
            return Ok(0);
        }

        let count = deletes.len() as u32;
        
        let transaction = db.transaction_with_str_and_mode(
            STORE_NAME, 
            IdbTransactionMode::Readwrite
        )?;
        let store = transaction.object_store(STORE_NAME)?;

        while let Some(index) = deletes.pop_front() {
            store.delete(&JsValue::from(index))?;
        }

        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Batch delete failed")).unwrap();
            }));
            
            transaction.set_oncomplete(Some(success.as_ref().unchecked_ref()));
            transaction.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        web_sys::console::log_1(&format!("Batch deleted {} chunks", count).into());
        Ok(count)
    }

    /// Flush both writes and deletes
    #[wasm_bindgen]
    pub async fn flush_all(&self) -> Result<JsValue, JsValue> {
        let writes = self.flush_writes().await?;
        let deletes = self.flush_deletes().await?;
        
        #[derive(serde::Serialize)]
        struct FlushResult {
            writes: u32,
            deletes: u32,
        }
        
        serde_wasm_bindgen::to_value(&FlushResult { writes, deletes })
            .map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Read a chunk by index
    #[wasm_bindgen]
    pub async fn read(&self, index: u32) -> Result<Uint8Array, JsValue> {
        let db = self.db.borrow();
        let db = db.as_ref().ok_or_else(|| JsValue::from_str("DB not initialized"))?;
        
        let transaction = db.transaction_with_str_and_mode(
            STORE_NAME, 
            IdbTransactionMode::Readonly
        )?;
        let store = transaction.object_store(STORE_NAME)?;
        let request = store.get(&JsValue::from(index))?;

        let result = JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = wasm_bindgen::closure::Closure::once(Box::new(
                move |event: web_sys::Event| {
                    let target = event.target().unwrap();
                    let request: web_sys::IdbRequest = target.dyn_into().unwrap();
                    let result = request.result().unwrap();
                    resolve.call1(&JsValue::NULL, &result).unwrap();
                },
            ));
            let error = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Read failed")).unwrap();
            }));

            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        }))
        .await?;

        if result.is_undefined() || result.is_null() {
            return Err(JsValue::from_str(&format!("Chunk {} not found", index)));
        }

        let data = js_sys::Reflect::get(&result, &JsValue::from_str("data"))?;
        Ok(data.dyn_into()?)
    }

    /// Clear all data
    #[wasm_bindgen]
    pub async fn clear_all(&self) -> Result<(), JsValue> {
        let db = self.db.borrow();
        let db = db.as_ref().ok_or_else(|| JsValue::from_str("DB not initialized"))?;
        
        // Also clear pending operations
        self.pending_writes.borrow_mut().clear();
        self.pending_deletes.borrow_mut().clear();
        *self.pending_bytes.borrow_mut() = 0;

        let transaction = db.transaction_with_str_and_mode(
            STORE_NAME, 
            IdbTransactionMode::Readwrite
        )?;
        let store = transaction.object_store(STORE_NAME)?;
        let request = store.clear()?;

        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = wasm_bindgen::closure::Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Clear failed")).unwrap();
            }));

            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        }))
        .await?;

        web_sys::console::log_1(&"BatchStorage cleared".into());
        Ok(())
    }
}

impl Default for BatchStorage {
    fn default() -> Self {
        Self::new()
    }
}
