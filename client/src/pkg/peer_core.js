let wasm;

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

const CLOSURE_DTORS = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(state => state.dtor(state.a, state.b));

function debugString(val) {
    // primitive types
    const type = typeof val;
    if (type == 'number' || type == 'boolean' || val == null) {
        return  `${val}`;
    }
    if (type == 'string') {
        return `"${val}"`;
    }
    if (type == 'symbol') {
        const description = val.description;
        if (description == null) {
            return 'Symbol';
        } else {
            return `Symbol(${description})`;
        }
    }
    if (type == 'function') {
        const name = val.name;
        if (typeof name == 'string' && name.length > 0) {
            return `Function(${name})`;
        } else {
            return 'Function';
        }
    }
    // objects
    if (Array.isArray(val)) {
        const length = val.length;
        let debug = '[';
        if (length > 0) {
            debug += debugString(val[0]);
        }
        for(let i = 1; i < length; i++) {
            debug += ', ' + debugString(val[i]);
        }
        debug += ']';
        return debug;
    }
    // Test for built-in
    const builtInMatches = /\[object ([^\]]+)\]/.exec(toString.call(val));
    let className;
    if (builtInMatches && builtInMatches.length > 1) {
        className = builtInMatches[1];
    } else {
        // Failed to match the standard '[object ClassName]'
        return toString.call(val);
    }
    if (className == 'Object') {
        // we're a user defined class or Object
        // JSON.stringify avoids problems with cycles, and is generally much
        // easier than looping through ownProperties of `val`.
        try {
            return 'Object(' + JSON.stringify(val) + ')';
        } catch (_) {
            return 'Object';
        }
    }
    // errors
    if (val instanceof Error) {
        return `${val.name}: ${val.message}\n${val.stack}`;
    }
    // TODO we could test for more things here, like `Set`s and `Map`s.
    return className;
}

function getArrayJsValueFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    const mem = getDataViewMemory0();
    const result = [];
    for (let i = ptr; i < ptr + 4 * len; i += 4) {
        result.push(wasm.__wbindgen_externrefs.get(mem.getUint32(i, true)));
    }
    wasm.__externref_drop_slice(ptr, len);
    return result;
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getBigUint64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedBigUint64ArrayMemory0 = null;
function getBigUint64ArrayMemory0() {
    if (cachedBigUint64ArrayMemory0 === null || cachedBigUint64ArrayMemory0.byteLength === 0) {
        cachedBigUint64ArrayMemory0 = new BigUint64Array(wasm.memory.buffer);
    }
    return cachedBigUint64ArrayMemory0;
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(ptr, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function makeMutClosure(arg0, arg1, dtor, f) {
    const state = { a: arg0, b: arg1, cnt: 1, dtor };
    const real = (...args) => {

        // First up with a closure we increment the internal reference
        // count. This ensures that the Rust closure environment won't
        // be deallocated while we're invoking it.
        state.cnt++;
        const a = state.a;
        state.a = 0;
        try {
            return f(a, state.b, ...args);
        } finally {
            state.a = a;
            real._wbg_cb_unref();
        }
    };
    real._wbg_cb_unref = () => {
        if (--state.cnt === 0) {
            state.dtor(state.a, state.b);
            state.a = 0;
            CLOSURE_DTORS.unregister(state);
        }
    };
    CLOSURE_DTORS.register(real, state, state);
    return real;
}

function passArray32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getUint32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    }
}

let WASM_VECTOR_LEN = 0;

function wasm_bindgen__convert__closures_____invoke__haf54ff06aa1b143b(arg0, arg1, arg2) {
    wasm.wasm_bindgen__convert__closures_____invoke__haf54ff06aa1b143b(arg0, arg1, arg2);
}

function wasm_bindgen__convert__closures_____invoke__h8459e0aff50dc61f(arg0, arg1, arg2) {
    wasm.wasm_bindgen__convert__closures_____invoke__h8459e0aff50dc61f(arg0, arg1, arg2);
}

function wasm_bindgen__convert__closures_____invoke__h6128b64d922feb96(arg0, arg1, arg2, arg3) {
    wasm.wasm_bindgen__convert__closures_____invoke__h6128b64d922feb96(arg0, arg1, arg2, arg3);
}

const __wbindgen_enum_IdbTransactionMode = ["readonly", "readwrite", "versionchange", "readwriteflush", "cleanup"];

const BatchConfigFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_batchconfig_free(ptr >>> 0, 1));

const BatchStorageFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_batchstorage_free(ptr >>> 0, 1));

const BufferManagerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_buffermanager_free(ptr >>> 0, 1));

const Mp4AnalyzerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_mp4analyzer_free(ptr >>> 0, 1));

const NetworkBridgeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_networkbridge_free(ptr >>> 0, 1));

const PriorityPieceFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_prioritypiece_free(ptr >>> 0, 1));

const StorageFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_storage_free(ptr >>> 0, 1));

const StreamEngineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_streamengine_free(ptr >>> 0, 1));

const TorrentEngineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_torrentengine_free(ptr >>> 0, 1));

/**
 * Configuration for batch storage
 */
export class BatchConfig {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        BatchConfigFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_batchconfig_free(ptr, 0);
    }
    /**
     * Maximum number of items to batch before auto-flush
     * @returns {number}
     */
    get max_batch_size() {
        const ret = wasm.__wbg_get_batchconfig_max_batch_size(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Maximum number of items to batch before auto-flush
     * @param {number} arg0
     */
    set max_batch_size(arg0) {
        wasm.__wbg_set_batchconfig_max_batch_size(this.__wbg_ptr, arg0);
    }
    /**
     * Maximum time to wait before flush (ms)
     * @returns {number}
     */
    get max_wait_ms() {
        const ret = wasm.__wbg_get_batchconfig_max_wait_ms(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Maximum time to wait before flush (ms)
     * @param {number} arg0
     */
    set max_wait_ms(arg0) {
        wasm.__wbg_set_batchconfig_max_wait_ms(this.__wbg_ptr, arg0);
    }
    /**
     * Maximum total bytes to batch before flush
     * @returns {number}
     */
    get max_batch_bytes() {
        const ret = wasm.__wbg_get_batchconfig_max_batch_bytes(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Maximum total bytes to batch before flush
     * @param {number} arg0
     */
    set max_batch_bytes(arg0) {
        wasm.__wbg_set_batchconfig_max_batch_bytes(this.__wbg_ptr, arg0);
    }
}
if (Symbol.dispose) BatchConfig.prototype[Symbol.dispose] = BatchConfig.prototype.free;

/**
 * Batch storage manager for optimized IndexedDB operations
 */
export class BatchStorage {
    static __wrap(ptr) {
        ptr = ptr >>> 0;
        const obj = Object.create(BatchStorage.prototype);
        obj.__wbg_ptr = ptr;
        BatchStorageFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        BatchStorageFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_batchstorage_free(ptr, 0);
    }
    /**
     * Add a chunk to the write batch
     * Returns true if auto-flush threshold reached
     * @param {number} index
     * @param {Uint8Array} data
     * @returns {boolean}
     */
    queue_write(index, data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.batchstorage_queue_write(this.__wbg_ptr, index, ptr0, len0);
        return ret !== 0;
    }
    /**
     * Create with custom configuration
     * @param {number} max_batch_size
     * @param {number} max_wait_ms
     * @param {number} max_batch_bytes
     * @returns {BatchStorage}
     */
    static with_config(max_batch_size, max_wait_ms, max_batch_bytes) {
        const ret = wasm.batchstorage_with_config(max_batch_size, max_wait_ms, max_batch_bytes);
        return BatchStorage.__wrap(ret);
    }
    /**
     * Flush all pending writes in a single transaction
     * @returns {Promise<number>}
     */
    flush_writes() {
        const ret = wasm.batchstorage_flush_writes(this.__wbg_ptr);
        return ret;
    }
    /**
     * Add a chunk index to the delete batch
     * @param {number} index
     */
    queue_delete(index) {
        wasm.batchstorage_queue_delete(this.__wbg_ptr, index);
    }
    /**
     * Flush all pending deletes in a single transaction
     * @returns {Promise<number>}
     */
    flush_deletes() {
        const ret = wasm.batchstorage_flush_deletes(this.__wbg_ptr);
        return ret;
    }
    /**
     * Get pending bytes to write
     * @returns {number}
     */
    pending_write_bytes() {
        const ret = wasm.batchstorage_pending_write_bytes(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Get number of pending writes
     * @returns {number}
     */
    pending_write_count() {
        const ret = wasm.batchstorage_pending_write_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Create a new BatchStorage with default config
     */
    constructor() {
        const ret = wasm.batchstorage_new();
        this.__wbg_ptr = ret >>> 0;
        BatchStorageFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Initialize the database
     * @returns {Promise<void>}
     */
    init() {
        const ret = wasm.batchstorage_init(this.__wbg_ptr);
        return ret;
    }
    /**
     * Read a chunk by index
     * @param {number} index
     * @returns {Promise<Uint8Array>}
     */
    read(index) {
        const ret = wasm.batchstorage_read(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * Clear all data
     * @returns {Promise<void>}
     */
    clear_all() {
        const ret = wasm.batchstorage_clear_all(this.__wbg_ptr);
        return ret;
    }
    /**
     * Flush both writes and deletes
     * @returns {Promise<any>}
     */
    flush_all() {
        const ret = wasm.batchstorage_flush_all(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) BatchStorage.prototype[Symbol.dispose] = BatchStorage.prototype.free;

/**
 * The Buffer Manager - controls the sliding window
 */
export class BufferManager {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        BufferManagerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_buffermanager_free(ptr, 0);
    }
    /**
     * Convert byte offset to piece index
     * @param {bigint} byte_offset
     * @returns {number}
     */
    byte_to_piece(byte_offset) {
        const ret = wasm.buffermanager_byte_to_piece(this.__wbg_ptr, byte_offset);
        return ret >>> 0;
    }
    /**
     * Convert piece index to byte offset
     * @param {number} piece_index
     * @returns {bigint}
     */
    piece_to_byte(piece_index) {
        const ret = wasm.buffermanager_piece_to_byte(this.__wbg_ptr, piece_index);
        return BigInt.asUintN(64, ret);
    }
    /**
     * Update the playback cursor position (byte offset)
     * Returns array of chunk indices to delete
     * @param {bigint} byte_offset
     * @returns {Uint32Array}
     */
    update_cursor(byte_offset) {
        const ret = wasm.buffermanager_update_cursor(this.__wbg_ptr, byte_offset);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Get the safe range as [start, end]
     * @returns {Uint32Array}
     */
    get_safe_range() {
        const ret = wasm.buffermanager_get_safe_range(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Configure the buffer window size
     * @param {number} behind
     * @param {number} ahead
     */
    configure_window(behind, ahead) {
        wasm.buffermanager_configure_window(this.__wbg_ptr, behind, ahead);
    }
    /**
     * Get current piece index
     * @returns {number}
     */
    get_current_piece() {
        const ret = wasm.buffermanager_get_current_piece(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Mark a piece as downloaded and stored
     * @param {number} index
     */
    mark_piece_stored(index) {
        wasm.buffermanager_mark_piece_stored(this.__wbg_ptr, index);
    }
    /**
     * Check if a piece is available for playback
     * @param {number} index
     * @returns {boolean}
     */
    is_piece_available(index) {
        const ret = wasm.buffermanager_is_piece_available(this.__wbg_ptr, index);
        return ret !== 0;
    }
    /**
     * Mark a piece as deleted from storage
     * @param {number} index
     */
    mark_piece_deleted(index) {
        wasm.buffermanager_mark_piece_deleted(this.__wbg_ptr, index);
    }
    /**
     * Get critical pieces (immediately needed for playback)
     * @returns {Uint32Array}
     */
    get_critical_pieces() {
        const ret = wasm.buffermanager_get_critical_pieces(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Get high priority pieces that need to be downloaded
     * @returns {Uint32Array}
     */
    get_priority_pieces() {
        const ret = wasm.buffermanager_get_priority_pieces(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Create a new BufferManager
     * @param {number} total_pieces
     * @param {number} piece_length
     * @param {bigint} file_size
     */
    constructor(total_pieces, piece_length, file_size) {
        const ret = wasm.buffermanager_new(total_pieces, piece_length, file_size);
        this.__wbg_ptr = ret >>> 0;
        BufferManagerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Reset the buffer manager
     */
    reset() {
        wasm.buffermanager_reset(this.__wbg_ptr);
    }
    /**
     * Get buffer statistics
     * @returns {any}
     */
    get_stats() {
        const ret = wasm.buffermanager_get_stats(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) BufferManager.prototype[Symbol.dispose] = BufferManager.prototype.free;

/**
 * Engine state enum
 * @enum {0 | 1 | 2 | 3 | 4}
 */
export const EngineState = Object.freeze({
    Uninitialized: 0, "0": "Uninitialized",
    Ready: 1, "1": "Ready",
    Streaming: 2, "2": "Streaming",
    Paused: 3, "3": "Paused",
    Error: 4, "4": "Error",
});

/**
 * MP4 Analyzer for checking video streaming compatibility
 */
export class Mp4Analyzer {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        Mp4AnalyzerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_mp4analyzer_free(ptr, 0);
    }
    /**
     * Quick check if video is streamable (fast start)
     * @param {Uint8Array} data
     * @returns {boolean}
     */
    is_streamable(data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.mp4analyzer_is_streamable(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * Analyze MP4 file header to detect moov atom position
     * Only needs the first few KB of the file to determine structure
     * @param {Uint8Array} data
     * @returns {any}
     */
    analyze_header(data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.mp4analyzer_analyze_header(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * Check if we need to download the end of file first
     * @param {Uint8Array} data
     * @param {bigint} file_size
     * @returns {boolean}
     */
    needs_end_first(data, file_size) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.mp4analyzer_needs_end_first(this.__wbg_ptr, ptr0, len0, file_size);
        return ret !== 0;
    }
    /**
     * Get the moov atom position (None if not found in header)
     * @param {Uint8Array} data
     * @returns {bigint | undefined}
     */
    get_moov_position(data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.mp4analyzer_get_moov_position(this.__wbg_ptr, ptr0, len0);
        return ret[0] === 0 ? undefined : BigInt.asUintN(64, ret[1]);
    }
    /**
     * Create a new MP4 Analyzer
     */
    constructor() {
        const ret = wasm.mp4analyzer_new();
        this.__wbg_ptr = ret >>> 0;
        Mp4AnalyzerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) Mp4Analyzer.prototype[Symbol.dispose] = Mp4Analyzer.prototype.free;

/**
 * Bridge for receiving piece data from JavaScript network layer
 */
export class NetworkBridge {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        NetworkBridgeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_networkbridge_free(ptr, 0);
    }
    /**
     * Clear a piece request (after download complete)
     * @param {number} piece_index
     */
    clear_request(piece_index) {
        wasm.networkbridge_clear_request(this.__wbg_ptr, piece_index);
    }
    /**
     * Request pieces to be downloaded
     * @param {Uint32Array} pieces
     */
    request_pieces(pieces) {
        const ptr0 = passArray32ToWasm0(pieces, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.networkbridge_request_pieces(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * Set priority file (for multi-file torrents)
     * @param {number} file_index
     */
    set_priority_file(file_index) {
        wasm.networkbridge_set_priority_file(this.__wbg_ptr, file_index);
    }
    /**
     * Clear all requests
     */
    clear_all_requests() {
        wasm.networkbridge_clear_all_requests(this.__wbg_ptr);
    }
    /**
     * Get pending piece requests
     * @returns {Uint32Array}
     */
    get_pending_requests() {
        const ret = wasm.networkbridge_get_pending_requests(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    constructor() {
        const ret = wasm.networkbridge_new();
        this.__wbg_ptr = ret >>> 0;
        NetworkBridgeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) NetworkBridge.prototype[Symbol.dispose] = NetworkBridge.prototype.free;

/**
 * Priority levels for piece downloads
 * @enum {0 | 1 | 2 | 3}
 */
export const Priority = Object.freeze({
    Critical: 0, "0": "Critical",
    High: 1, "1": "High",
    Normal: 2, "2": "Normal",
    Low: 3, "3": "Low",
});

/**
 * Represents a piece that needs to be downloaded
 */
export class PriorityPiece {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        PriorityPieceFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_prioritypiece_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Priority} priority
     */
    constructor(index, priority) {
        const ret = wasm.prioritypiece_new(index, priority);
        this.__wbg_ptr = ret >>> 0;
        PriorityPieceFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    get index() {
        const ret = wasm.__wbg_get_prioritypiece_index(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} arg0
     */
    set index(arg0) {
        wasm.__wbg_set_prioritypiece_index(this.__wbg_ptr, arg0);
    }
    /**
     * @returns {Priority}
     */
    get priority() {
        const ret = wasm.__wbg_get_prioritypiece_priority(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Priority} arg0
     */
    set priority(arg0) {
        wasm.__wbg_set_prioritypiece_priority(this.__wbg_ptr, arg0);
    }
}
if (Symbol.dispose) PriorityPiece.prototype[Symbol.dispose] = PriorityPiece.prototype.free;

/**
 * Storage wrapper for IndexedDB operations
 */
export class Storage {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        StorageFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_storage_free(ptr, 0);
    }
    /**
     * Read a chunk from IndexedDB
     * @param {number} index
     * @returns {Promise<Uint8Array>}
     */
    read_chunk(index) {
        const ret = wasm.storage_read_chunk(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * Write a chunk to IndexedDB
     * @param {number} index
     * @param {Uint8Array} data
     * @returns {Promise<void>}
     */
    write_chunk(index, data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.storage_write_chunk(this.__wbg_ptr, index, ptr0, len0);
        return ret;
    }
    /**
     * Delete a chunk from IndexedDB
     * @param {number} index
     * @returns {Promise<void>}
     */
    delete_chunk(index) {
        const ret = wasm.storage_delete_chunk(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * Create a new Storage instance
     */
    constructor() {
        const ret = wasm.storage_new();
        this.__wbg_ptr = ret >>> 0;
        StorageFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Initialize the database connection
     * @returns {Promise<void>}
     */
    init_db() {
        const ret = wasm.storage_init_db(this.__wbg_ptr);
        return ret;
    }
    /**
     * Clear all chunks from the database
     * @returns {Promise<void>}
     */
    clear_all() {
        const ret = wasm.storage_clear_all(this.__wbg_ptr);
        return ret;
    }
    /**
     * Check if a chunk exists
     * @param {number} index
     * @returns {Promise<boolean>}
     */
    has_chunk(index) {
        const ret = wasm.storage_has_chunk(this.__wbg_ptr, index);
        return ret;
    }
}
if (Symbol.dispose) Storage.prototype[Symbol.dispose] = Storage.prototype.free;

/**
 * Stream Engine - Coordinates all streaming operations
 */
export class StreamEngine {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        StreamEngineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_streamengine_free(ptr, 0);
    }
    /**
     * Initialize the engine with torrent metadata
     * @param {bigint} file_size
     * @param {number} piece_length
     * @param {string} name
     * @returns {Promise<void>}
     */
    initialize(file_size, piece_length, name) {
        const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.streamengine_initialize(this.__wbg_ptr, file_size, piece_length, ptr0, len0);
        return ret;
    }
    /**
     * Get metadata
     * @returns {any}
     */
    get_metadata() {
        const ret = wasm.streamengine_get_metadata(this.__wbg_ptr);
        return ret;
    }
    /**
     * Get download progress (0.0 to 1.0)
     * @returns {number}
     */
    get_progress() {
        const ret = wasm.streamengine_get_progress(this.__wbg_ptr);
        return ret;
    }
    /**
     * Update playback cursor position (ASYNC - also deletes from IndexedDB)
     * @param {bigint} byte_offset
     * @returns {Promise<Uint32Array>}
     */
    update_cursor(byte_offset) {
        const ret = wasm.streamengine_update_cursor(this.__wbg_ptr, byte_offset);
        return ret;
    }
    /**
     * Get debug info
     * @returns {string}
     */
    get_debug_info() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.streamengine_get_debug_info(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * Set engine state to streaming
     */
    start_streaming() {
        wasm.streamengine_start_streaming(this.__wbg_ptr);
    }
    /**
     * Configure buffer window
     * @param {number} behind
     * @param {number} ahead
     */
    configure_buffer(behind, ahead) {
        wasm.streamengine_configure_buffer(this.__wbg_ptr, behind, ahead);
    }
    /**
     * Get buffer statistics
     * @returns {any}
     */
    get_buffer_stats() {
        const ret = wasm.streamengine_get_buffer_stats(this.__wbg_ptr);
        return ret;
    }
    /**
     * Get buffered amount in bytes
     * @returns {bigint}
     */
    get_buffered_bytes() {
        const ret = wasm.streamengine_get_buffered_bytes(this.__wbg_ptr);
        return BigInt.asUintN(64, ret);
    }
    /**
     * Check if chunk is available
     * @param {number} index
     * @returns {boolean}
     */
    is_chunk_available(index) {
        const ret = wasm.streamengine_is_chunk_available(this.__wbg_ptr, index);
        return ret !== 0;
    }
    /**
     * Receive piece data from the network layer
     * @param {number} index
     * @param {Uint8Array} data
     * @returns {Promise<void>}
     */
    receive_piece_data(index, data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.streamengine_receive_piece_data(this.__wbg_ptr, index, ptr0, len0);
        return ret;
    }
    /**
     * Update playback cursor position (SYNC VERSION - no storage operations)
     * This version only updates internal state without deleting from IndexedDB
     * @param {bigint} byte_offset
     * @returns {Uint32Array}
     */
    update_cursor_sync(byte_offset) {
        const ret = wasm.streamengine_update_cursor_sync(this.__wbg_ptr, byte_offset);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Get critical pieces
     * @returns {Uint32Array}
     */
    get_critical_pieces() {
        const ret = wasm.streamengine_get_critical_pieces(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Get priority pieces for download
     * @returns {Uint32Array}
     */
    get_priority_pieces() {
        const ret = wasm.streamengine_get_priority_pieces(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Get the next playable chunk
     * @returns {Promise<Uint8Array>}
     */
    get_next_playable_chunk() {
        const ret = wasm.streamengine_get_next_playable_chunk(this.__wbg_ptr);
        return ret;
    }
    /**
     * Create a new StreamEngine instance
     */
    constructor() {
        const ret = wasm.streamengine_new();
        this.__wbg_ptr = ret >>> 0;
        StreamEngineFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Pause streaming
     */
    pause() {
        wasm.streamengine_pause(this.__wbg_ptr);
    }
    /**
     * Clear all data and reset
     * @returns {Promise<void>}
     */
    reset() {
        const ret = wasm.streamengine_reset(this.__wbg_ptr);
        return ret;
    }
    /**
     * Get chunk by index
     * @param {number} index
     * @returns {Promise<Uint8Array>}
     */
    get_chunk(index) {
        const ret = wasm.streamengine_get_chunk(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * Get current engine state
     * @returns {EngineState}
     */
    get_state() {
        const ret = wasm.streamengine_get_state(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) StreamEngine.prototype[Symbol.dispose] = StreamEngine.prototype.free;

/**
 * Torrent Engine for handling torrent protocol
 * Uses interior mutability to avoid WASM aliasing issues
 */
export class TorrentEngine {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        TorrentEngineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_torrentengine_free(ptr, 0);
    }
    /**
     * Select a file to stream (for multi-file torrents)
     * @param {number} file_index
     * @returns {any}
     */
    select_file(file_index) {
        const ret = wasm.torrentengine_select_file(this.__wbg_ptr, file_index);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Check if torrent is multi-file
     * @returns {boolean}
     */
    is_multi_file() {
        const ret = wasm.torrentengine_is_multi_file(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * Get file count
     * @returns {number}
     */
    get_file_count() {
        const ret = wasm.torrentengine_get_file_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Get file names only
     * @returns {string[]}
     */
    get_file_names() {
        const ret = wasm.torrentengine_get_file_names(this.__wbg_ptr);
        var v1 = getArrayJsValueFromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Load a multi-file torrent from metadata
     * files_json should be an array of {path, name, length} objects
     * Returns torrent info as JSON
     * @param {string} torrent_name
     * @param {number} piece_length
     * @param {string} info_hash
     * @param {any} files_json
     * @returns {any}
     */
    load_multi_file(torrent_name, piece_length, info_hash, files_json) {
        const ptr0 = passStringToWasm0(torrent_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(info_hash, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.torrentengine_load_multi_file(this.__wbg_ptr, ptr0, len0, piece_length, ptr1, len1, files_json);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Get piece length
     * @returns {number}
     */
    get_piece_length() {
        const ret = wasm.torrentengine_get_piece_length(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Get pieces count
     * @returns {number}
     */
    get_pieces_count() {
        const ret = wasm.torrentengine_get_pieces_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Get total length
     * @returns {bigint}
     */
    get_total_length() {
        const ret = wasm.torrentengine_get_total_length(this.__wbg_ptr);
        return BigInt.asUintN(64, ret);
    }
    /**
     * Load a single-file torrent from metadata
     * Returns torrent info as JSON
     * @param {string} name
     * @param {bigint} length
     * @param {number} piece_length
     * @param {string} info_hash
     * @returns {any}
     */
    load_single_file(name, length, piece_length, info_hash) {
        const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(info_hash, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.torrentengine_load_single_file(this.__wbg_ptr, ptr0, len0, length, piece_length, ptr1, len1);
        return ret;
    }
    /**
     * Find which file contains a given byte offset (returns file as JSON)
     * @param {bigint} byte_offset
     * @returns {any}
     */
    get_file_for_byte(byte_offset) {
        const ret = wasm.torrentengine_get_file_for_byte(this.__wbg_ptr, byte_offset);
        return ret;
    }
    /**
     * Get currently selected file as JSON
     * @returns {any}
     */
    get_selected_file() {
        const ret = wasm.torrentengine_get_selected_file(this.__wbg_ptr);
        return ret;
    }
    /**
     * Find which file contains a given piece (returns file as JSON)
     * @param {number} piece_index
     * @returns {any}
     */
    get_file_for_piece(piece_index) {
        const ret = wasm.torrentengine_get_file_for_piece(this.__wbg_ptr, piece_index);
        return ret;
    }
    /**
     * Calculate which piece contains a byte offset
     * @param {bigint} byte_offset
     * @returns {number | undefined}
     */
    get_piece_for_byte(byte_offset) {
        const ret = wasm.torrentengine_get_piece_for_byte(this.__wbg_ptr, byte_offset);
        return ret === 0x100000001 ? undefined : ret;
    }
    /**
     * Parse a .torrent file from raw bytes
     * Returns torrent info as JSON with all files
     * @param {Uint8Array} data
     * @returns {any}
     */
    parse_torrent_file(data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.torrentengine_parse_torrent_file(this.__wbg_ptr, ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Get byte range for a piece [start, end]
     * @param {number} piece_index
     * @returns {BigUint64Array}
     */
    get_piece_byte_range(piece_index) {
        const ret = wasm.torrentengine_get_piece_byte_range(this.__wbg_ptr, piece_index);
        var v1 = getArrayU64FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
        return v1;
    }
    /**
     * Get piece range for selected file [start, end]
     * @returns {Uint32Array}
     */
    get_selected_file_pieces() {
        const ret = wasm.torrentengine_get_selected_file_pieces(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Convert file-relative byte offset to torrent-absolute byte offset
     * @param {number} file_index
     * @param {bigint} file_offset
     * @returns {bigint | undefined}
     */
    file_offset_to_torrent_offset(file_index, file_offset) {
        const ret = wasm.torrentengine_file_offset_to_torrent_offset(this.__wbg_ptr, file_index, file_offset);
        return ret[0] === 0 ? undefined : BigInt.asUintN(64, ret[1]);
    }
    /**
     * Convert torrent-absolute byte offset to file-relative offset (returns JSON)
     * @param {bigint} torrent_offset
     * @returns {any}
     */
    torrent_offset_to_file_offset(torrent_offset) {
        const ret = wasm.torrentengine_torrent_offset_to_file_offset(this.__wbg_ptr, torrent_offset);
        return ret;
    }
    constructor() {
        const ret = wasm.torrentengine_new();
        this.__wbg_ptr = ret >>> 0;
        TorrentEngineFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Get file by index as JSON
     * @param {number} index
     * @returns {any}
     */
    get_file(index) {
        const ret = wasm.torrentengine_get_file(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * Get current torrent info as JSON
     * @returns {any}
     */
    get_info() {
        const ret = wasm.torrentengine_get_info(this.__wbg_ptr);
        return ret;
    }
    /**
     * Get torrent name
     * @returns {string | undefined}
     */
    get_name() {
        const ret = wasm.torrentengine_get_name(this.__wbg_ptr);
        let v1;
        if (ret[0] !== 0) {
            v1 = getStringFromWasm0(ret[0], ret[1]).slice();
            wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        }
        return v1;
    }
    /**
     * Get all files as JSON array
     * @returns {any}
     */
    get_files() {
        const ret = wasm.torrentengine_get_files(this.__wbg_ptr);
        return ret;
    }
    /**
     * Check if a torrent is loaded
     * @returns {boolean}
     */
    is_loaded() {
        const ret = wasm.torrentengine_is_loaded(this.__wbg_ptr);
        return ret !== 0;
    }
}
if (Symbol.dispose) TorrentEngine.prototype[Symbol.dispose] = TorrentEngine.prototype.free;

/**
 * Initialize panic hook for better error messages in browser
 */
export function init() {
    wasm.init();
}

/**
 * Check if format is natively supported by browsers
 * @param {string} filename
 * @returns {boolean}
 */
export function is_browser_supported_format(filename) {
    const ptr0 = passStringToWasm0(filename, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.is_browser_supported_format(ptr0, len0);
    return ret !== 0;
}

/**
 * Quick utility function to check if data looks like an MP4
 * @param {Uint8Array} data
 * @returns {boolean}
 */
export function is_mp4_file(data) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.is_mp4_file(ptr0, len0);
    return ret !== 0;
}

/**
 * Quick utility function to check if file extension suggests video
 * @param {string} filename
 * @returns {boolean}
 */
export function is_video_extension(filename) {
    const ptr0 = passStringToWasm0(filename, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.is_video_extension(ptr0, len0);
    return ret !== 0;
}

/**
 * Log a message to the browser console
 * @param {string} message
 */
export function log(message) {
    const ptr0 = passStringToWasm0(message, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    wasm.log(ptr0, len0);
}

const EXPECTED_RESPONSE_TYPES = new Set(['basic', 'cors', 'default']);

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && EXPECTED_RESPONSE_TYPES.has(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else {
                    throw e;
                }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }
}

function __wbg_get_imports() {
    const imports = {};
    imports.wbg = {};
    imports.wbg.__wbg_Error_52673b7de5a0ca89 = function(arg0, arg1) {
        const ret = Error(getStringFromWasm0(arg0, arg1));
        return ret;
    };
    imports.wbg.__wbg_Number_2d1dcfcf4ec51736 = function(arg0) {
        const ret = Number(arg0);
        return ret;
    };
    imports.wbg.__wbg_String_8f0eb39a4a4c2f66 = function(arg0, arg1) {
        const ret = String(arg1);
        const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg___wbindgen_bigint_get_as_i64_6e32f5e6aff02e1d = function(arg0, arg1) {
        const v = arg1;
        const ret = typeof(v) === 'bigint' ? v : undefined;
        getDataViewMemory0().setBigInt64(arg0 + 8 * 1, isLikeNone(ret) ? BigInt(0) : ret, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
    };
    imports.wbg.__wbg___wbindgen_boolean_get_dea25b33882b895b = function(arg0) {
        const v = arg0;
        const ret = typeof(v) === 'boolean' ? v : undefined;
        return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
    };
    imports.wbg.__wbg___wbindgen_debug_string_adfb662ae34724b6 = function(arg0, arg1) {
        const ret = debugString(arg1);
        const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg___wbindgen_in_0d3e1e8f0c669317 = function(arg0, arg1) {
        const ret = arg0 in arg1;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_is_bigint_0e1a2e3f55cfae27 = function(arg0) {
        const ret = typeof(arg0) === 'bigint';
        return ret;
    };
    imports.wbg.__wbg___wbindgen_is_function_8d400b8b1af978cd = function(arg0) {
        const ret = typeof(arg0) === 'function';
        return ret;
    };
    imports.wbg.__wbg___wbindgen_is_null_dfda7d66506c95b5 = function(arg0) {
        const ret = arg0 === null;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_is_object_ce774f3490692386 = function(arg0) {
        const val = arg0;
        const ret = typeof(val) === 'object' && val !== null;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_is_undefined_f6b95eab589e0269 = function(arg0) {
        const ret = arg0 === undefined;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_jsval_eq_b6101cc9cef1fe36 = function(arg0, arg1) {
        const ret = arg0 === arg1;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_jsval_loose_eq_766057600fdd1b0d = function(arg0, arg1) {
        const ret = arg0 == arg1;
        return ret;
    };
    imports.wbg.__wbg___wbindgen_number_get_9619185a74197f95 = function(arg0, arg1) {
        const obj = arg1;
        const ret = typeof(obj) === 'number' ? obj : undefined;
        getDataViewMemory0().setFloat64(arg0 + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
    };
    imports.wbg.__wbg___wbindgen_string_get_a2a31e16edf96e42 = function(arg0, arg1) {
        const obj = arg1;
        const ret = typeof(obj) === 'string' ? obj : undefined;
        var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg___wbindgen_throw_dd24417ed36fc46e = function(arg0, arg1) {
        throw new Error(getStringFromWasm0(arg0, arg1));
    };
    imports.wbg.__wbg__wbg_cb_unref_87dfb5aaa0cbcea7 = function(arg0) {
        arg0._wbg_cb_unref();
    };
    imports.wbg.__wbg_call_3020136f7a2d6e44 = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = arg0.call(arg1, arg2);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_call_abb4ff46ce38be40 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.call(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_clear_0e6ff4790cdabf11 = function() { return handleError(function (arg0) {
        const ret = arg0.clear();
        return ret;
    }, arguments) };
    imports.wbg.__wbg_createObjectStore_cbdcc26f3aae8530 = function() { return handleError(function (arg0, arg1, arg2, arg3) {
        const ret = arg0.createObjectStore(getStringFromWasm0(arg1, arg2), arg3);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_delete_a8cf58aab29e18d2 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.delete(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_done_62ea16af4ce34b24 = function(arg0) {
        const ret = arg0.done;
        return ret;
    };
    imports.wbg.__wbg_error_7534b8e9a36f1ab4 = function(arg0, arg1) {
        let deferred0_0;
        let deferred0_1;
        try {
            deferred0_0 = arg0;
            deferred0_1 = arg1;
            console.error(getStringFromWasm0(arg0, arg1));
        } finally {
            wasm.__wbindgen_free(deferred0_0, deferred0_1, 1);
        }
    };
    imports.wbg.__wbg_get_6b7bd52aca3f9671 = function(arg0, arg1) {
        const ret = arg0[arg1 >>> 0];
        return ret;
    };
    imports.wbg.__wbg_get_7d8b665fa88606d5 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.get(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_get_985f6dca0ce6b776 = function(arg0, arg1, arg2) {
        const ret = arg1[arg2 >>> 0];
        var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg_get_af9dab7e9603ea93 = function() { return handleError(function (arg0, arg1) {
        const ret = Reflect.get(arg0, arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_get_with_ref_key_1dc361bd10053bfe = function(arg0, arg1) {
        const ret = arg0[arg1];
        return ret;
    };
    imports.wbg.__wbg_indexedDB_23c232e00a1e28ad = function() { return handleError(function (arg0) {
        const ret = arg0.indexedDB;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    }, arguments) };
    imports.wbg.__wbg_instanceof_ArrayBuffer_f3320d2419cd0355 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof ArrayBuffer;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_IdbDatabase_f4e157055e32c479 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof IDBDatabase;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_IdbOpenDbRequest_e4a587961e53201e = function(arg0) {
        let result;
        try {
            result = arg0 instanceof IDBOpenDBRequest;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_IdbRequest_9000a361b4bf0dc6 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof IDBRequest;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_Uint8Array_da54ccc9d3e09434 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof Uint8Array;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_Window_b5cf7783caa68180 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof Window;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_isArray_51fd9e6422c0a395 = function(arg0) {
        const ret = Array.isArray(arg0);
        return ret;
    };
    imports.wbg.__wbg_isSafeInteger_ae7d3f054d55fa16 = function(arg0) {
        const ret = Number.isSafeInteger(arg0);
        return ret;
    };
    imports.wbg.__wbg_iterator_27b7c8b35ab3e86b = function() {
        const ret = Symbol.iterator;
        return ret;
    };
    imports.wbg.__wbg_length_22ac23eaec9d8053 = function(arg0) {
        const ret = arg0.length;
        return ret;
    };
    imports.wbg.__wbg_length_9f7c82a979890e31 = function(arg0) {
        const ret = arg0.length;
        return ret;
    };
    imports.wbg.__wbg_length_d45040a40c570362 = function(arg0) {
        const ret = arg0.length;
        return ret;
    };
    imports.wbg.__wbg_log_1d990106d99dacb7 = function(arg0) {
        console.log(arg0);
    };
    imports.wbg.__wbg_new_1ba21ce319a06297 = function() {
        const ret = new Object();
        return ret;
    };
    imports.wbg.__wbg_new_25f239778d6112b9 = function() {
        const ret = new Array();
        return ret;
    };
    imports.wbg.__wbg_new_6421f6084cc5bc5a = function(arg0) {
        const ret = new Uint8Array(arg0);
        return ret;
    };
    imports.wbg.__wbg_new_8a6f238a6ece86ea = function() {
        const ret = new Error();
        return ret;
    };
    imports.wbg.__wbg_new_ff12d2b041fb48f1 = function(arg0, arg1) {
        try {
            var state0 = {a: arg0, b: arg1};
            var cb0 = (arg0, arg1) => {
                const a = state0.a;
                state0.a = 0;
                try {
                    return wasm_bindgen__convert__closures_____invoke__h6128b64d922feb96(a, state0.b, arg0, arg1);
                } finally {
                    state0.a = a;
                }
            };
            const ret = new Promise(cb0);
            return ret;
        } finally {
            state0.a = state0.b = 0;
        }
    };
    imports.wbg.__wbg_new_no_args_cb138f77cf6151ee = function(arg0, arg1) {
        const ret = new Function(getStringFromWasm0(arg0, arg1));
        return ret;
    };
    imports.wbg.__wbg_new_with_length_aa5eaf41d35235e5 = function(arg0) {
        const ret = new Uint8Array(arg0 >>> 0);
        return ret;
    };
    imports.wbg.__wbg_next_138a17bbf04e926c = function(arg0) {
        const ret = arg0.next;
        return ret;
    };
    imports.wbg.__wbg_next_3cfe5c0fe2a4cc53 = function() { return handleError(function (arg0) {
        const ret = arg0.next();
        return ret;
    }, arguments) };
    imports.wbg.__wbg_now_69d776cd24f5215b = function() {
        const ret = Date.now();
        return ret;
    };
    imports.wbg.__wbg_objectStoreNames_90900f9a531513ac = function(arg0) {
        const ret = arg0.objectStoreNames;
        return ret;
    };
    imports.wbg.__wbg_objectStore_da9a077b8849dbe9 = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = arg0.objectStore(getStringFromWasm0(arg1, arg2));
        return ret;
    }, arguments) };
    imports.wbg.__wbg_open_0d7b85f4c0a38ffe = function() { return handleError(function (arg0, arg1, arg2, arg3) {
        const ret = arg0.open(getStringFromWasm0(arg1, arg2), arg3 >>> 0);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_prototypesetcall_dfe9b766cdc1f1fd = function(arg0, arg1, arg2) {
        Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
    };
    imports.wbg.__wbg_put_d3ad5a2a0698e185 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.put(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_put_d40a68e5a8902a46 = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = arg0.put(arg1, arg2);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_queueMicrotask_9b549dfce8865860 = function(arg0) {
        const ret = arg0.queueMicrotask;
        return ret;
    };
    imports.wbg.__wbg_queueMicrotask_fca69f5bfad613a5 = function(arg0) {
        queueMicrotask(arg0);
    };
    imports.wbg.__wbg_resolve_fd5bfbaa4ce36e1e = function(arg0) {
        const ret = Promise.resolve(arg0);
        return ret;
    };
    imports.wbg.__wbg_result_084f962aedb54250 = function() { return handleError(function (arg0) {
        const ret = arg0.result;
        return ret;
    }, arguments) };
    imports.wbg.__wbg_set_169e13b608078b7b = function(arg0, arg1, arg2) {
        arg0.set(getArrayU8FromWasm0(arg1, arg2));
    };
    imports.wbg.__wbg_set_3f1d0b984ed272ed = function(arg0, arg1, arg2) {
        arg0[arg1] = arg2;
    };
    imports.wbg.__wbg_set_781438a03c0c3c81 = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = Reflect.set(arg0, arg1, arg2);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_set_7df433eea03a5c14 = function(arg0, arg1, arg2) {
        arg0[arg1 >>> 0] = arg2;
    };
    imports.wbg.__wbg_set_oncomplete_e4a04a9244826e8b = function(arg0, arg1) {
        arg0.oncomplete = arg1;
    };
    imports.wbg.__wbg_set_onerror_08fecec3bdc9d24d = function(arg0, arg1) {
        arg0.onerror = arg1;
    };
    imports.wbg.__wbg_set_onerror_e6509e1998f7da91 = function(arg0, arg1) {
        arg0.onerror = arg1;
    };
    imports.wbg.__wbg_set_onsuccess_94332a00452de699 = function(arg0, arg1) {
        arg0.onsuccess = arg1;
    };
    imports.wbg.__wbg_set_onupgradeneeded_3dc6e233a6d13fe2 = function(arg0, arg1) {
        arg0.onupgradeneeded = arg1;
    };
    imports.wbg.__wbg_stack_0ed75d68575b0f3c = function(arg0, arg1) {
        const ret = arg1.stack;
        const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg_static_accessor_GLOBAL_769e6b65d6557335 = function() {
        const ret = typeof global === 'undefined' ? null : global;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_GLOBAL_THIS_60cf02db4de8e1c1 = function() {
        const ret = typeof globalThis === 'undefined' ? null : globalThis;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_SELF_08f5a74c69739274 = function() {
        const ret = typeof self === 'undefined' ? null : self;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_WINDOW_a8924b26aa92d024 = function() {
        const ret = typeof window === 'undefined' ? null : window;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_target_0e3e05a6263c37a0 = function(arg0) {
        const ret = arg0.target;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_then_429f7caf1026411d = function(arg0, arg1, arg2) {
        const ret = arg0.then(arg1, arg2);
        return ret;
    };
    imports.wbg.__wbg_then_4f95312d68691235 = function(arg0, arg1) {
        const ret = arg0.then(arg1);
        return ret;
    };
    imports.wbg.__wbg_transaction_790ec170b8fbc74b = function() { return handleError(function (arg0, arg1, arg2, arg3) {
        const ret = arg0.transaction(getStringFromWasm0(arg1, arg2), __wbindgen_enum_IdbTransactionMode[arg3]);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_value_57b7b035e117f7ee = function(arg0) {
        const ret = arg0.value;
        return ret;
    };
    imports.wbg.__wbindgen_cast_2241b6af4c4b2941 = function(arg0, arg1) {
        // Cast intrinsic for `Ref(String) -> Externref`.
        const ret = getStringFromWasm0(arg0, arg1);
        return ret;
    };
    imports.wbg.__wbindgen_cast_2c84fe870c020635 = function(arg0, arg1) {
        // Cast intrinsic for `Closure(Closure { dtor_idx: 94, function: Function { arguments: [NamedExternref("Event")], shim_idx: 95, ret: Unit, inner_ret: Some(Unit) }, mutable: true }) -> Externref`.
        const ret = makeMutClosure(arg0, arg1, wasm.wasm_bindgen__closure__destroy__h00d533e628d77f7a, wasm_bindgen__convert__closures_____invoke__haf54ff06aa1b143b);
        return ret;
    };
    imports.wbg.__wbindgen_cast_4625c577ab2ec9ee = function(arg0) {
        // Cast intrinsic for `U64 -> Externref`.
        const ret = BigInt.asUintN(64, arg0);
        return ret;
    };
    imports.wbg.__wbindgen_cast_5166db94ed7f6a6c = function(arg0, arg1) {
        // Cast intrinsic for `Closure(Closure { dtor_idx: 215, function: Function { arguments: [Externref], shim_idx: 226, ret: Unit, inner_ret: Some(Unit) }, mutable: true }) -> Externref`.
        const ret = makeMutClosure(arg0, arg1, wasm.wasm_bindgen__closure__destroy__h6c469a952dbbab3c, wasm_bindgen__convert__closures_____invoke__h8459e0aff50dc61f);
        return ret;
    };
    imports.wbg.__wbindgen_cast_57067ee8154e169f = function(arg0, arg1) {
        var v0 = getArrayU32FromWasm0(arg0, arg1).slice();
        wasm.__wbindgen_free(arg0, arg1 * 4, 4);
        // Cast intrinsic for `Vector(U32) -> Externref`.
        const ret = v0;
        return ret;
    };
    imports.wbg.__wbindgen_cast_d1aa51f819f0a496 = function(arg0, arg1) {
        // Cast intrinsic for `Closure(Closure { dtor_idx: 94, function: Function { arguments: [NamedExternref("IDBVersionChangeEvent")], shim_idx: 95, ret: Unit, inner_ret: Some(Unit) }, mutable: true }) -> Externref`.
        const ret = makeMutClosure(arg0, arg1, wasm.wasm_bindgen__closure__destroy__h00d533e628d77f7a, wasm_bindgen__convert__closures_____invoke__haf54ff06aa1b143b);
        return ret;
    };
    imports.wbg.__wbindgen_cast_d6cd19b81560fd6e = function(arg0) {
        // Cast intrinsic for `F64 -> Externref`.
        const ret = arg0;
        return ret;
    };
    imports.wbg.__wbindgen_init_externref_table = function() {
        const table = wasm.__wbindgen_externrefs;
        const offset = table.grow(4);
        table.set(0, undefined);
        table.set(offset + 0, undefined);
        table.set(offset + 1, null);
        table.set(offset + 2, true);
        table.set(offset + 3, false);
    };

    return imports;
}

function __wbg_finalize_init(instance, module) {
    wasm = instance.exports;
    __wbg_init.__wbindgen_wasm_module = module;
    cachedBigUint64ArrayMemory0 = null;
    cachedDataViewMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;


    wasm.__wbindgen_start();
    return wasm;
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (typeof module !== 'undefined') {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (typeof module_or_path !== 'undefined') {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (typeof module_or_path === 'undefined') {
        module_or_path = new URL('peer_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync };
export default __wbg_init;
