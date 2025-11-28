/* tslint:disable */
/* eslint-disable */

export class BatchConfig {
  private constructor();
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Maximum number of items to batch before auto-flush
   */
  max_batch_size: number;
  /**
   * Maximum time to wait before flush (ms)
   */
  max_wait_ms: number;
  /**
   * Maximum total bytes to batch before flush
   */
  max_batch_bytes: number;
}

export class BatchStorage {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Add a chunk to the write batch
   * Returns true if auto-flush threshold reached
   */
  queue_write(index: number, data: Uint8Array): boolean;
  /**
   * Create with custom configuration
   */
  static with_config(max_batch_size: number, max_wait_ms: number, max_batch_bytes: number): BatchStorage;
  /**
   * Flush all pending writes in a single transaction
   */
  flush_writes(): Promise<number>;
  /**
   * Add a chunk index to the delete batch
   */
  queue_delete(index: number): void;
  /**
   * Flush all pending deletes in a single transaction
   */
  flush_deletes(): Promise<number>;
  /**
   * Get pending bytes to write
   */
  pending_write_bytes(): number;
  /**
   * Get number of pending writes
   */
  pending_write_count(): number;
  /**
   * Create a new BatchStorage with default config
   */
  constructor();
  /**
   * Initialize the database
   */
  init(): Promise<void>;
  /**
   * Read a chunk by index
   */
  read(index: number): Promise<Uint8Array>;
  /**
   * Clear all data
   */
  clear_all(): Promise<void>;
  /**
   * Flush both writes and deletes
   */
  flush_all(): Promise<any>;
}

export class BufferManager {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Convert byte offset to piece index
   */
  byte_to_piece(byte_offset: bigint): number;
  /**
   * Convert piece index to byte offset
   */
  piece_to_byte(piece_index: number): bigint;
  /**
   * Update the playback cursor position (byte offset)
   * Returns array of chunk indices to delete
   */
  update_cursor(byte_offset: bigint): Uint32Array;
  /**
   * Get the safe range as [start, end]
   */
  get_safe_range(): Uint32Array;
  /**
   * Configure the buffer window size
   */
  configure_window(behind: number, ahead: number): void;
  /**
   * Get current piece index
   */
  get_current_piece(): number;
  /**
   * Mark a piece as downloaded and stored
   */
  mark_piece_stored(index: number): void;
  /**
   * Check if a piece is available for playback
   */
  is_piece_available(index: number): boolean;
  /**
   * Mark a piece as deleted from storage
   */
  mark_piece_deleted(index: number): void;
  /**
   * Get critical pieces (immediately needed for playback)
   */
  get_critical_pieces(): Uint32Array;
  /**
   * Get high priority pieces that need to be downloaded
   */
  get_priority_pieces(): Uint32Array;
  /**
   * Create a new BufferManager
   */
  constructor(total_pieces: number, piece_length: number, file_size: bigint);
  /**
   * Reset the buffer manager
   */
  reset(): void;
  /**
   * Get buffer statistics
   */
  get_stats(): any;
}

/**
 * Engine state enum
 */
export enum EngineState {
  Uninitialized = 0,
  Ready = 1,
  Streaming = 2,
  Paused = 3,
  Error = 4,
}

export class Mp4Analyzer {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Quick check if video is streamable (fast start)
   */
  is_streamable(data: Uint8Array): boolean;
  /**
   * Analyze MP4 file header to detect moov atom position
   * Only needs the first few KB of the file to determine structure
   */
  analyze_header(data: Uint8Array): any;
  /**
   * Check if we need to download the end of file first
   */
  needs_end_first(data: Uint8Array, file_size: bigint): boolean;
  /**
   * Get the moov atom position (None if not found in header)
   */
  get_moov_position(data: Uint8Array): bigint | undefined;
  /**
   * Create a new MP4 Analyzer
   */
  constructor();
}

export class NetworkBridge {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Clear a piece request (after download complete)
   */
  clear_request(piece_index: number): void;
  /**
   * Request pieces to be downloaded
   */
  request_pieces(pieces: Uint32Array): void;
  /**
   * Set priority file (for multi-file torrents)
   */
  set_priority_file(file_index: number): void;
  /**
   * Clear all requests
   */
  clear_all_requests(): void;
  /**
   * Get pending piece requests
   */
  get_pending_requests(): Uint32Array;
  constructor();
}

/**
 * Priority levels for piece downloads
 */
export enum Priority {
  Critical = 0,
  High = 1,
  Normal = 2,
  Low = 3,
}

export class PriorityPiece {
  free(): void;
  [Symbol.dispose](): void;
  constructor(index: number, priority: Priority);
  index: number;
  priority: Priority;
}

export class Storage {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Read a chunk from IndexedDB
   */
  read_chunk(index: number): Promise<Uint8Array>;
  /**
   * Write a chunk to IndexedDB
   */
  write_chunk(index: number, data: Uint8Array): Promise<void>;
  /**
   * Delete a chunk from IndexedDB
   */
  delete_chunk(index: number): Promise<void>;
  /**
   * Create a new Storage instance
   */
  constructor();
  /**
   * Initialize the database connection
   */
  init_db(): Promise<void>;
  /**
   * Clear all chunks from the database
   */
  clear_all(): Promise<void>;
  /**
   * Check if a chunk exists
   */
  has_chunk(index: number): Promise<boolean>;
}

export class StreamEngine {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Initialize the engine with torrent metadata
   */
  initialize(file_size: bigint, piece_length: number, name: string): Promise<void>;
  /**
   * Get metadata
   */
  get_metadata(): any;
  /**
   * Get download progress (0.0 to 1.0)
   */
  get_progress(): number;
  /**
   * Update playback cursor position (ASYNC - also deletes from IndexedDB)
   */
  update_cursor(byte_offset: bigint): Promise<Uint32Array>;
  /**
   * Get debug info
   */
  get_debug_info(): string;
  /**
   * Set engine state to streaming
   */
  start_streaming(): void;
  /**
   * Configure buffer window
   */
  configure_buffer(behind: number, ahead: number): void;
  /**
   * Get buffer statistics
   */
  get_buffer_stats(): any;
  /**
   * Get buffered amount in bytes
   */
  get_buffered_bytes(): bigint;
  /**
   * Check if chunk is available
   */
  is_chunk_available(index: number): boolean;
  /**
   * Receive piece data from the network layer
   */
  receive_piece_data(index: number, data: Uint8Array): Promise<void>;
  /**
   * Update playback cursor position (SYNC VERSION - no storage operations)
   * This version only updates internal state without deleting from IndexedDB
   */
  update_cursor_sync(byte_offset: bigint): Uint32Array;
  /**
   * Get critical pieces
   */
  get_critical_pieces(): Uint32Array;
  /**
   * Get priority pieces for download
   */
  get_priority_pieces(): Uint32Array;
  /**
   * Get the next playable chunk
   */
  get_next_playable_chunk(): Promise<Uint8Array>;
  /**
   * Create a new StreamEngine instance
   */
  constructor();
  /**
   * Pause streaming
   */
  pause(): void;
  /**
   * Clear all data and reset
   */
  reset(): Promise<void>;
  /**
   * Get chunk by index
   */
  get_chunk(index: number): Promise<Uint8Array>;
  /**
   * Get current engine state
   */
  get_state(): EngineState;
}

export class TorrentEngine {
  free(): void;
  [Symbol.dispose](): void;
  /**
   * Select a file to stream (for multi-file torrents)
   */
  select_file(file_index: number): any;
  /**
   * Check if torrent is multi-file
   */
  is_multi_file(): boolean;
  /**
   * Get file count
   */
  get_file_count(): number;
  /**
   * Get file names only
   */
  get_file_names(): string[];
  /**
   * Load a multi-file torrent from metadata
   * files_json should be an array of {path, name, length} objects
   * Returns torrent info as JSON
   */
  load_multi_file(torrent_name: string, piece_length: number, info_hash: string, files_json: any): any;
  /**
   * Get piece length
   */
  get_piece_length(): number;
  /**
   * Get pieces count
   */
  get_pieces_count(): number;
  /**
   * Get total length
   */
  get_total_length(): bigint;
  /**
   * Load a single-file torrent from metadata
   * Returns torrent info as JSON
   */
  load_single_file(name: string, length: bigint, piece_length: number, info_hash: string): any;
  /**
   * Find which file contains a given byte offset (returns file as JSON)
   */
  get_file_for_byte(byte_offset: bigint): any;
  /**
   * Get currently selected file as JSON
   */
  get_selected_file(): any;
  /**
   * Find which file contains a given piece (returns file as JSON)
   */
  get_file_for_piece(piece_index: number): any;
  /**
   * Calculate which piece contains a byte offset
   */
  get_piece_for_byte(byte_offset: bigint): number | undefined;
  /**
   * Parse a .torrent file from raw bytes
   * Returns torrent info as JSON with all files
   */
  parse_torrent_file(data: Uint8Array): any;
  /**
   * Get byte range for a piece [start, end]
   */
  get_piece_byte_range(piece_index: number): BigUint64Array;
  /**
   * Get piece range for selected file [start, end]
   */
  get_selected_file_pieces(): Uint32Array;
  /**
   * Convert file-relative byte offset to torrent-absolute byte offset
   */
  file_offset_to_torrent_offset(file_index: number, file_offset: bigint): bigint | undefined;
  /**
   * Convert torrent-absolute byte offset to file-relative offset (returns JSON)
   */
  torrent_offset_to_file_offset(torrent_offset: bigint): any;
  constructor();
  /**
   * Get file by index as JSON
   */
  get_file(index: number): any;
  /**
   * Get current torrent info as JSON
   */
  get_info(): any;
  /**
   * Get torrent name
   */
  get_name(): string | undefined;
  /**
   * Get all files as JSON array
   */
  get_files(): any;
  /**
   * Check if a torrent is loaded
   */
  is_loaded(): boolean;
}

/**
 * Initialize panic hook for better error messages in browser
 */
export function init(): void;

/**
 * Check if format is natively supported by browsers
 */
export function is_browser_supported_format(filename: string): boolean;

/**
 * Quick utility function to check if data looks like an MP4
 */
export function is_mp4_file(data: Uint8Array): boolean;

/**
 * Quick utility function to check if file extension suggests video
 */
export function is_video_extension(filename: string): boolean;

/**
 * Log a message to the browser console
 */
export function log(message: string): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
  readonly memory: WebAssembly.Memory;
  readonly __wbg_networkbridge_free: (a: number, b: number) => void;
  readonly __wbg_torrentengine_free: (a: number, b: number) => void;
  readonly networkbridge_clear_all_requests: (a: number) => void;
  readonly networkbridge_clear_request: (a: number, b: number) => void;
  readonly networkbridge_get_pending_requests: (a: number) => [number, number];
  readonly networkbridge_new: () => number;
  readonly networkbridge_request_pieces: (a: number, b: number, c: number) => void;
  readonly networkbridge_set_priority_file: (a: number, b: number) => void;
  readonly torrentengine_file_offset_to_torrent_offset: (a: number, b: number, c: bigint) => [number, bigint];
  readonly torrentengine_get_file: (a: number, b: number) => any;
  readonly torrentengine_get_file_count: (a: number) => number;
  readonly torrentengine_get_file_for_byte: (a: number, b: bigint) => any;
  readonly torrentengine_get_file_for_piece: (a: number, b: number) => any;
  readonly torrentengine_get_file_names: (a: number) => [number, number];
  readonly torrentengine_get_files: (a: number) => any;
  readonly torrentengine_get_info: (a: number) => any;
  readonly torrentengine_get_name: (a: number) => [number, number];
  readonly torrentengine_get_piece_byte_range: (a: number, b: number) => [number, number];
  readonly torrentengine_get_piece_for_byte: (a: number, b: bigint) => number;
  readonly torrentengine_get_piece_length: (a: number) => number;
  readonly torrentengine_get_pieces_count: (a: number) => number;
  readonly torrentengine_get_selected_file: (a: number) => any;
  readonly torrentengine_get_selected_file_pieces: (a: number) => [number, number];
  readonly torrentengine_get_total_length: (a: number) => bigint;
  readonly torrentengine_is_loaded: (a: number) => number;
  readonly torrentengine_is_multi_file: (a: number) => number;
  readonly torrentengine_load_multi_file: (a: number, b: number, c: number, d: number, e: number, f: number, g: any) => [number, number, number];
  readonly torrentengine_load_single_file: (a: number, b: number, c: number, d: bigint, e: number, f: number, g: number) => any;
  readonly torrentengine_new: () => number;
  readonly torrentengine_parse_torrent_file: (a: number, b: number, c: number) => [number, number, number];
  readonly torrentengine_select_file: (a: number, b: number) => [number, number, number];
  readonly torrentengine_torrent_offset_to_file_offset: (a: number, b: bigint) => any;
  readonly __wbg_buffermanager_free: (a: number, b: number) => void;
  readonly __wbg_get_prioritypiece_index: (a: number) => number;
  readonly __wbg_get_prioritypiece_priority: (a: number) => number;
  readonly __wbg_prioritypiece_free: (a: number, b: number) => void;
  readonly __wbg_set_prioritypiece_index: (a: number, b: number) => void;
  readonly __wbg_set_prioritypiece_priority: (a: number, b: number) => void;
  readonly buffermanager_byte_to_piece: (a: number, b: bigint) => number;
  readonly buffermanager_configure_window: (a: number, b: number, c: number) => void;
  readonly buffermanager_get_critical_pieces: (a: number) => [number, number];
  readonly buffermanager_get_current_piece: (a: number) => number;
  readonly buffermanager_get_priority_pieces: (a: number) => [number, number];
  readonly buffermanager_get_safe_range: (a: number) => [number, number];
  readonly buffermanager_get_stats: (a: number) => any;
  readonly buffermanager_is_piece_available: (a: number, b: number) => number;
  readonly buffermanager_mark_piece_deleted: (a: number, b: number) => void;
  readonly buffermanager_mark_piece_stored: (a: number, b: number) => void;
  readonly buffermanager_new: (a: number, b: number, c: bigint) => number;
  readonly buffermanager_piece_to_byte: (a: number, b: number) => bigint;
  readonly buffermanager_reset: (a: number) => void;
  readonly buffermanager_update_cursor: (a: number, b: bigint) => [number, number];
  readonly prioritypiece_new: (a: number, b: number) => number;
  readonly __wbg_mp4analyzer_free: (a: number, b: number) => void;
  readonly __wbg_storage_free: (a: number, b: number) => void;
  readonly is_browser_supported_format: (a: number, b: number) => number;
  readonly is_mp4_file: (a: number, b: number) => number;
  readonly is_video_extension: (a: number, b: number) => number;
  readonly mp4analyzer_analyze_header: (a: number, b: number, c: number) => any;
  readonly mp4analyzer_get_moov_position: (a: number, b: number, c: number) => [number, bigint];
  readonly mp4analyzer_is_streamable: (a: number, b: number, c: number) => number;
  readonly mp4analyzer_needs_end_first: (a: number, b: number, c: number, d: bigint) => number;
  readonly mp4analyzer_new: () => number;
  readonly storage_clear_all: (a: number) => any;
  readonly storage_delete_chunk: (a: number, b: number) => any;
  readonly storage_has_chunk: (a: number, b: number) => any;
  readonly storage_init_db: (a: number) => any;
  readonly storage_new: () => number;
  readonly storage_read_chunk: (a: number, b: number) => any;
  readonly storage_write_chunk: (a: number, b: number, c: number, d: number) => any;
  readonly __wbg_batchconfig_free: (a: number, b: number) => void;
  readonly __wbg_batchstorage_free: (a: number, b: number) => void;
  readonly __wbg_get_batchconfig_max_batch_bytes: (a: number) => number;
  readonly __wbg_get_batchconfig_max_batch_size: (a: number) => number;
  readonly __wbg_get_batchconfig_max_wait_ms: (a: number) => number;
  readonly __wbg_set_batchconfig_max_batch_bytes: (a: number, b: number) => void;
  readonly __wbg_set_batchconfig_max_batch_size: (a: number, b: number) => void;
  readonly __wbg_set_batchconfig_max_wait_ms: (a: number, b: number) => void;
  readonly batchstorage_clear_all: (a: number) => any;
  readonly batchstorage_flush_all: (a: number) => any;
  readonly batchstorage_flush_deletes: (a: number) => any;
  readonly batchstorage_flush_writes: (a: number) => any;
  readonly batchstorage_init: (a: number) => any;
  readonly batchstorage_new: () => number;
  readonly batchstorage_pending_write_bytes: (a: number) => number;
  readonly batchstorage_pending_write_count: (a: number) => number;
  readonly batchstorage_queue_delete: (a: number, b: number) => void;
  readonly batchstorage_queue_write: (a: number, b: number, c: number, d: number) => number;
  readonly batchstorage_read: (a: number, b: number) => any;
  readonly batchstorage_with_config: (a: number, b: number, c: number) => number;
  readonly init: () => void;
  readonly log: (a: number, b: number) => void;
  readonly __wbg_streamengine_free: (a: number, b: number) => void;
  readonly streamengine_configure_buffer: (a: number, b: number, c: number) => void;
  readonly streamengine_get_buffer_stats: (a: number) => any;
  readonly streamengine_get_buffered_bytes: (a: number) => bigint;
  readonly streamengine_get_chunk: (a: number, b: number) => any;
  readonly streamengine_get_critical_pieces: (a: number) => [number, number];
  readonly streamengine_get_debug_info: (a: number) => [number, number];
  readonly streamengine_get_metadata: (a: number) => any;
  readonly streamengine_get_next_playable_chunk: (a: number) => any;
  readonly streamengine_get_priority_pieces: (a: number) => [number, number];
  readonly streamengine_get_progress: (a: number) => number;
  readonly streamengine_get_state: (a: number) => number;
  readonly streamengine_initialize: (a: number, b: bigint, c: number, d: number, e: number) => any;
  readonly streamengine_is_chunk_available: (a: number, b: number) => number;
  readonly streamengine_new: () => number;
  readonly streamengine_pause: (a: number) => void;
  readonly streamengine_receive_piece_data: (a: number, b: number, c: number, d: number) => any;
  readonly streamengine_reset: (a: number) => any;
  readonly streamengine_start_streaming: (a: number) => void;
  readonly streamengine_update_cursor: (a: number, b: bigint) => any;
  readonly streamengine_update_cursor_sync: (a: number, b: bigint) => [number, number];
  readonly wasm_bindgen__convert__closures_____invoke__haf54ff06aa1b143b: (a: number, b: number, c: any) => void;
  readonly wasm_bindgen__closure__destroy__h00d533e628d77f7a: (a: number, b: number) => void;
  readonly wasm_bindgen__convert__closures_____invoke__h8459e0aff50dc61f: (a: number, b: number, c: any) => void;
  readonly wasm_bindgen__closure__destroy__h6c469a952dbbab3c: (a: number, b: number) => void;
  readonly wasm_bindgen__convert__closures_____invoke__h6128b64d922feb96: (a: number, b: number, c: any, d: any) => void;
  readonly __wbindgen_malloc: (a: number, b: number) => number;
  readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
  readonly __wbindgen_exn_store: (a: number) => void;
  readonly __externref_table_alloc: () => number;
  readonly __wbindgen_externrefs: WebAssembly.Table;
  readonly __wbindgen_free: (a: number, b: number, c: number) => void;
  readonly __externref_table_dealloc: (a: number) => void;
  readonly __externref_drop_slice: (a: number, b: number) => void;
  readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
* Instantiates the given `module`, which can either be bytes or
* a precompiled `WebAssembly.Module`.
*
* @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
*
* @returns {InitOutput}
*/
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
* If `module_or_path` is {RequestInfo} or {URL}, makes a request and
* for everything else, calls `WebAssembly.instantiate` directly.
*
* @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
*
* @returns {Promise<InitOutput>}
*/
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
