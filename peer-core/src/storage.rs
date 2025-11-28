//! IndexedDB Storage Module - DEBUG VERSION
//! High-performance wrapper around web-sys::IdbDatabase for chunk storage

use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{
    IdbDatabase, IdbFactory, IdbOpenDbRequest, IdbRequest,
    IdbTransactionMode, IdbVersionChangeEvent,
};
use js_sys::{Promise, Uint8Array};
use std::cell::RefCell;
use std::sync::atomic::{AtomicU32, Ordering};

const DB_NAME: &str = "PeerStreamDB";
const DB_VERSION: u32 = 3;
const STORE_NAME: &str = "chunks";

/// Global call counter for debugging
static STORAGE_CALL_ID: AtomicU32 = AtomicU32::new(0);

fn next_call_id() -> u32 {
    STORAGE_CALL_ID.fetch_add(1, Ordering::SeqCst)
}

/// Log helper macro
macro_rules! storage_log {
    ($($arg:tt)*) => {
        web_sys::console::log_1(&format!("[STORAGE DEBUG] {}", format!($($arg)*)).into());
    };
}

/// Storage wrapper for IndexedDB operations
#[wasm_bindgen]
pub struct Storage {
    db: RefCell<Option<IdbDatabase>>,
    borrow_count: std::cell::Cell<u32>,
}

#[wasm_bindgen]
impl Storage {
    /// Create a new Storage instance
    #[wasm_bindgen(constructor)]
    pub fn new() -> Storage {
        storage_log!("Storage::new() called");
        Storage { 
            db: RefCell::new(None),
            borrow_count: std::cell::Cell::new(0),
        }
    }

    fn debug_borrow_start(&self, method: &str) {
        let count = self.borrow_count.get();
        if count > 0 {
            storage_log!("⚠️ Storage {} - already borrowed (count: {})", method, count);
        }
        self.borrow_count.set(count + 1);
        storage_log!("📥 Storage {} - borrow start (count: {})", method, count + 1);
    }

    fn debug_borrow_end(&self, method: &str) {
        let count = self.borrow_count.get();
        self.borrow_count.set(count.saturating_sub(1));
        storage_log!("📤 Storage {} - borrow end (count: {})", method, count - 1);
    }

    /// Initialize the database connection
    #[wasm_bindgen]
    pub async fn init_db(&self) -> Result<(), JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] init_db() START", call_id);

        // Check if already initialized
        {
            storage_log!("[CALL {}] init_db() - checking if already initialized", call_id);
            self.debug_borrow_start("init_db:check");
            let db = self.db.borrow();
            if db.is_some() {
                drop(db);
                self.debug_borrow_end("init_db:check");
                storage_log!("[CALL {}] init_db() - already initialized, returning", call_id);
                return Ok(());
            }
            drop(db);
            self.debug_borrow_end("init_db:check");
        }

        storage_log!("[CALL {}] init_db() - getting window", call_id);
        let window = web_sys::window().ok_or_else(|| JsValue::from_str("No window object"))?;
        let idb_factory: IdbFactory = window
            .indexed_db()?
            .ok_or_else(|| JsValue::from_str("IndexedDB not supported"))?;

        storage_log!("[CALL {}] init_db() - opening database", call_id);
        let open_request: IdbOpenDbRequest = idb_factory.open_with_u32(DB_NAME, DB_VERSION)?;

        // Set up upgrade handler
        let upgrade_closure = Closure::once(Box::new(move |event: IdbVersionChangeEvent| {
            web_sys::console::log_1(&"[STORAGE DEBUG] onupgradeneeded triggered".into());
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
                web_sys::console::log_1(&"[STORAGE DEBUG] Creating object store".into());
                let params = web_sys::IdbObjectStoreParameters::new();
                db.create_object_store_with_optional_parameters(STORE_NAME, &params)
                    .expect("Failed to create object store");
            }
        }));

        open_request.set_onupgradeneeded(Some(upgrade_closure.as_ref().unchecked_ref()));
        upgrade_closure.forget();

        // Wait for the database to open
        storage_log!("[CALL {}] init_db() - waiting for database to open...", call_id);
        let db_result = JsFuture::from(Promise::new(&mut |resolve, reject| {
            let resolve_clone = resolve.clone();
            let reject_clone = reject.clone();

            let success_closure = Closure::once(Box::new(move |event: web_sys::Event| {
                web_sys::console::log_1(&"[STORAGE DEBUG] onsuccess triggered".into());
                let target = event.target().unwrap();
                let request: IdbOpenDbRequest = target.dyn_into().unwrap();
                let db = request.result().unwrap();
                resolve_clone.call1(&JsValue::NULL, &db).unwrap();
            }));

            let error_closure = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&"[STORAGE DEBUG] onerror triggered".into());
                reject_clone.call1(&JsValue::NULL, &JsValue::from_str("Failed to open database")).unwrap();
            }));

            open_request.set_onsuccess(Some(success_closure.as_ref().unchecked_ref()));
            open_request.set_onerror(Some(error_closure.as_ref().unchecked_ref()));
            
            success_closure.forget();
            error_closure.forget();
        })).await?;

        // Store the database
        storage_log!("[CALL {}] init_db() - storing database reference", call_id);
        self.debug_borrow_start("init_db:store");
        {
            let mut db = self.db.borrow_mut();
            *db = Some(db_result.dyn_into()?);
        }
        self.debug_borrow_end("init_db:store");
        
        storage_log!("[CALL {}] init_db() END - success", call_id);
        Ok(())
    }

    /// Write a chunk to IndexedDB
    #[wasm_bindgen]
    pub async fn write_chunk(&self, index: u32, data: &[u8]) -> Result<(), JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] write_chunk({}) START - {} bytes", call_id, index, data.len());

        // Get transaction
        storage_log!("[CALL {}] write_chunk({}) - getting db reference", call_id, index);
        self.debug_borrow_start("write_chunk:get_db");
        let (store,) = {
            let db_ref = self.db.borrow();
            let db = db_ref.as_ref().ok_or_else(|| JsValue::from_str("Database not initialized"))?;
            let transaction = db.transaction_with_str_and_mode(STORE_NAME, IdbTransactionMode::Readwrite)?;
            let store = transaction.object_store(STORE_NAME)?;
            (store,)
        };
        self.debug_borrow_end("write_chunk:get_db");

        storage_log!("[CALL {}] write_chunk({}) - creating chunk object", call_id, index);
        let chunk_obj = js_sys::Object::new();
        // Use "id" as the key property since we're using put without explicit key
        js_sys::Reflect::set(&chunk_obj, &JsValue::from_str("id"), &JsValue::from(index))?;
        js_sys::Reflect::set(&chunk_obj, &JsValue::from_str("index"), &JsValue::from(index))?;
        
        let uint8_array = Uint8Array::new_with_length(data.len() as u32);
        uint8_array.copy_from(data);
        js_sys::Reflect::set(&chunk_obj, &JsValue::from_str("data"), &uint8_array)?;
        js_sys::Reflect::set(&chunk_obj, &JsValue::from_str("timestamp"), &JsValue::from(js_sys::Date::now()))?;

        storage_log!("[CALL {}] write_chunk({}) - calling store.put()", call_id, index);
        // Use put WITHOUT explicit key - the key will be auto-generated or use object path
        let request = store.put(&chunk_obj)?;

        storage_log!("[CALL {}] write_chunk({}) - waiting for put to complete...", call_id, index);
        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let idx = index;
            let success = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] write_chunk({}) - put success", idx).into());
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] write_chunk({}) - put error", idx).into());
                reject.call1(&JsValue::NULL, &JsValue::from_str("Write failed")).unwrap();
            }));
            
            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        storage_log!("[CALL {}] write_chunk({}) END - success", call_id, index);
        Ok(())
    }

    /// Read a chunk from IndexedDB
    #[wasm_bindgen]
    pub async fn read_chunk(&self, index: u32) -> Result<Uint8Array, JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] read_chunk({}) START", call_id, index);

        self.debug_borrow_start("read_chunk:get_db");
        let request = {
            let db_ref = self.db.borrow();
            let db = db_ref.as_ref().ok_or_else(|| JsValue::from_str("Database not initialized"))?;
            let transaction = db.transaction_with_str_and_mode(STORE_NAME, IdbTransactionMode::Readonly)?;
            let store = transaction.object_store(STORE_NAME)?;
            store.get(&JsValue::from(index))?
        };
        self.debug_borrow_end("read_chunk:get_db");

        storage_log!("[CALL {}] read_chunk({}) - waiting for get...", call_id, index);
        let result = JsFuture::from(Promise::new(&mut |resolve, reject| {
            let idx = index;
            let success = Closure::once(Box::new(move |event: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] read_chunk({}) - get success", idx).into());
                let target = event.target().unwrap();
                let request: IdbRequest = target.dyn_into().unwrap();
                let result = request.result().unwrap();
                resolve.call1(&JsValue::NULL, &result).unwrap();
            }));
            let error = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] read_chunk({}) - get error", idx).into());
                reject.call1(&JsValue::NULL, &JsValue::from_str("Read failed")).unwrap();
            }));
            
            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        if result.is_undefined() || result.is_null() {
            storage_log!("[CALL {}] read_chunk({}) END - not found", call_id, index);
            return Err(JsValue::from_str(&format!("Chunk {} not found", index)));
        }

        let data = js_sys::Reflect::get(&result, &JsValue::from_str("data"))?;
        storage_log!("[CALL {}] read_chunk({}) END - success", call_id, index);
        Ok(data.dyn_into()?)
    }

    /// Delete a chunk from IndexedDB
    #[wasm_bindgen]
    pub async fn delete_chunk(&self, index: u32) -> Result<(), JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] delete_chunk({}) START", call_id, index);

        self.debug_borrow_start("delete_chunk:get_db");
        let request = {
            let db_ref = self.db.borrow();
            let db = db_ref.as_ref().ok_or_else(|| JsValue::from_str("Database not initialized"))?;
            let transaction = db.transaction_with_str_and_mode(STORE_NAME, IdbTransactionMode::Readwrite)?;
            let store = transaction.object_store(STORE_NAME)?;
            store.delete(&JsValue::from(index))?
        };
        self.debug_borrow_end("delete_chunk:get_db");

        storage_log!("[CALL {}] delete_chunk({}) - waiting for delete...", call_id, index);
        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let idx = index;
            let success = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] delete_chunk({}) - success", idx).into());
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&format!("[STORAGE DEBUG] delete_chunk({}) - error", idx).into());
                reject.call1(&JsValue::NULL, &JsValue::from_str("Delete failed")).unwrap();
            }));
            
            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        storage_log!("[CALL {}] delete_chunk({}) END - success", call_id, index);
        Ok(())
    }

    /// Clear all chunks from the database
    #[wasm_bindgen]
    pub async fn clear_all(&self) -> Result<(), JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] clear_all() START", call_id);

        self.debug_borrow_start("clear_all:get_db");
        let request = {
            let db_ref = self.db.borrow();
            let db = db_ref.as_ref().ok_or_else(|| JsValue::from_str("Database not initialized"))?;
            let transaction = db.transaction_with_str_and_mode(STORE_NAME, IdbTransactionMode::Readwrite)?;
            let store = transaction.object_store(STORE_NAME)?;
            store.clear()?
        };
        self.debug_borrow_end("clear_all:get_db");

        JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = Closure::once(Box::new(move |_: web_sys::Event| {
                web_sys::console::log_1(&"[STORAGE DEBUG] clear_all() - success".into());
                resolve.call0(&JsValue::NULL).unwrap();
            }));
            let error = Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Clear failed")).unwrap();
            }));
            
            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        storage_log!("[CALL {}] clear_all() END - success", call_id);
        Ok(())
    }

    /// Check if a chunk exists
    #[wasm_bindgen]
    pub async fn has_chunk(&self, index: u32) -> Result<bool, JsValue> {
        let call_id = next_call_id();
        storage_log!("[CALL {}] has_chunk({}) START", call_id, index);

        self.debug_borrow_start("has_chunk:get_db");
        let request = {
            let db_ref = self.db.borrow();
            let db = db_ref.as_ref().ok_or_else(|| JsValue::from_str("Database not initialized"))?;
            let transaction = db.transaction_with_str_and_mode(STORE_NAME, IdbTransactionMode::Readonly)?;
            let store = transaction.object_store(STORE_NAME)?;
            store.get(&JsValue::from(index))?
        };
        self.debug_borrow_end("has_chunk:get_db");

        let result = JsFuture::from(Promise::new(&mut |resolve, reject| {
            let success = Closure::once(Box::new(move |event: web_sys::Event| {
                let target = event.target().unwrap();
                let request: IdbRequest = target.dyn_into().unwrap();
                let result = request.result().unwrap();
                resolve.call1(&JsValue::NULL, &result).unwrap();
            }));
            let error = Closure::once(Box::new(move |_: web_sys::Event| {
                reject.call1(&JsValue::NULL, &JsValue::from_str("Check failed")).unwrap();
            }));
            
            request.set_onsuccess(Some(success.as_ref().unchecked_ref()));
            request.set_onerror(Some(error.as_ref().unchecked_ref()));
            success.forget();
            error.forget();
        })).await?;

        let exists = !result.is_undefined() && !result.is_null();
        storage_log!("[CALL {}] has_chunk({}) END - exists: {}", call_id, index, exists);
        Ok(exists)
    }
}

impl Default for Storage {
    fn default() -> Self {
        Self::new()
    }
}
