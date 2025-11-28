/**
 * WebTorrent Bridge
 * Connects the WebTorrent JS library to our Rust WASM engine
 * 
 * WebTorrent handles: WebRTC peers, WSS trackers, network protocol
 * Our Rust WASM handles: Sliding buffer, piece management, storage
 */

import WebTorrent from 'webtorrent';
import type { Torrent, TorrentFile } from 'webtorrent';
import type { StreamEngine, TorrentEngine } from './pkg/peer_core';

// Default WebSocket trackers that work in browsers
// These are WSS trackers that support WebRTC peer discovery
// ONLY WSS (wss://) trackers work in browser - HTTP trackers don't work!
const DEFAULT_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.fastcast.nz',
];

export interface PieceData {
  index: number;
  offset: number;
  length: number;
  buffer: Uint8Array;
}

export interface TorrentStats {
  numPeers: number;
  downloaded: number;
  downloadSpeed: number;
  uploadSpeed: number;
  progress: number;
}

export interface BridgeCallbacks {
  onPieceReceived?: (index: number, data: Uint8Array) => void;
  onStats?: (stats: TorrentStats) => void;
  onError?: (error: Error) => void;
  onReady?: (torrent: Torrent) => void;
  onDone?: () => void;
}

export class WebTorrentBridge {
  private client: WebTorrent.Instance | null = null;
  private torrent: Torrent | null = null;
  private _streamEngine: StreamEngine | null = null;
  private torrentEngine: TorrentEngine | null = null;
  private callbacks: BridgeCallbacks = {};
  private statsInterval: number | null = null;
  private selectedFileIndex: number = 0;

  constructor() {
    this.client = new WebTorrent({
      // Disable DHT - it's not available in browser environment
      dht: false,
      // Disable LSD (Local Service Discovery) - not available in browser
      lsd: false,
      // Enable WebRTC tracker support
      tracker: {
        announce: DEFAULT_TRACKERS,
      },
      // Disable uTP - not available in browser
      utp: false,
    });

    this.client.on('error', (err: Error | string) => {
      console.error('WebTorrent client error:', err);
      this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
    });
  }

  /**
   * Connect WASM engines to the bridge
   */
  connectEngines(streamEngine: StreamEngine, torrentEngine: TorrentEngine): void {
    this._streamEngine = streamEngine;
    this.torrentEngine = torrentEngine;
  }

  /**
   * Set callback functions
   */
  setCallbacks(callbacks: BridgeCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  /**
   * Add a torrent from a .torrent file, magnet URI, or info hash
   */
  async addTorrent(torrentInput: File | string | Uint8Array): Promise<Torrent> {
    return new Promise((resolve, reject) => {
      if (!this.client) {
        reject(new Error('WebTorrent client not initialized'));
        return;
      }

      // Options for adding torrent - force WSS trackers only
      const addOptions = {
        // Replace all trackers with our WSS-only trackers
        announce: DEFAULT_TRACKERS,
        // Don't use the trackers from the .torrent file (they're likely HTTP)
        // WebTorrent in browser can only use WSS trackers
      };

      // Handle different input types
      if (torrentInput instanceof File) {
        torrentInput.arrayBuffer().then(buf => {
          const uint8 = new Uint8Array(buf);
          this.client!.add(uint8 as unknown as string, addOptions, (torrent: Torrent) => {
            this.handleTorrentAdded(torrent, resolve);
          });
        });
        return;
      }

      this.client.add(torrentInput as unknown as string, addOptions, (torrent: Torrent) => {
        this.handleTorrentAdded(torrent, resolve);
      });
    });
  }

  private handleTorrentAdded(torrent: Torrent, resolve: (t: Torrent) => void): void {
    this.torrent = torrent;
    this.setupTorrentHandlers(torrent);
    
    console.log('Torrent added:', torrent.name);
    console.log('Info hash:', torrent.infoHash);
    console.log('Files:', torrent.files.length);
    console.log('Piece length:', torrent.pieceLength);
    
    this.callbacks.onReady?.(torrent);
    resolve(torrent);
  }

  /**
   * Set up event handlers for the torrent
   */
  private setupTorrentHandlers(torrent: Torrent): void {
    // Piece downloaded
    torrent.on('download', (bytes: number) => {
      console.log('[WEBTORRENT] Downloaded bytes:', bytes);
    });

    // New peer connected
    torrent.on('wire', (_wire: unknown) => {
      console.log('[WEBTORRENT] New peer connected! Total peers:', torrent.numPeers);
    });
    
    // Peer disconnected
    (torrent as unknown as { on: (event: string, cb: () => void) => void }).on('noPeers', () => {
      console.log('[WEBTORRENT] No peers found in tracker response');
    });

    // Download complete
    torrent.on('done', () => {
      console.log('[WEBTORRENT] Download complete!');
      this.callbacks.onDone?.();
    });

    // Error
    torrent.on('error', (err: Error | string) => {
      console.error('[WEBTORRENT] Torrent error:', err);
      this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
    });
    
    // Warning (non-fatal errors) - suppress most tracker warnings
    torrent.on('warning', (err: Error | string) => {
      const msg = String(err);
      // Only log non-tracker related warnings
      if (!msg.includes('tracker') && !msg.includes('Unsupported') && !msg.includes('connecting')) {
        console.warn('[WEBTORRENT] Torrent warning:', err);
      }
    });

    // Start stats polling
    this.startStatsPolling();
  }

  /**
   * Select a file to stream from the torrent
   */
  selectFile(fileIndex: number): TorrentFile | null {
    if (!this.torrent || fileIndex >= this.torrent.files.length) {
      return null;
    }

    this.selectedFileIndex = fileIndex;
    const file = this.torrent.files[fileIndex];
    
    // Deselect all files first
    this.torrent.files.forEach(f => f.deselect());
    
    // Select the chosen file
    file.select();
    
    // Also tell our WASM engine
    this.torrentEngine?.select_file(fileIndex);
    
    console.log('Selected file:', file.name);
    return file;
  }

  /**
   * Get a readable stream for the selected file
   */
  getFileStream(fileIndex?: number): ReadableStream<Uint8Array> | null {
    const idx = fileIndex ?? this.selectedFileIndex;
    if (!this.torrent || idx >= this.torrent.files.length) {
      return null;
    }

    const file = this.torrent.files[idx];
    // Use streamURL for browser or create a ReadableStream
    return file.createReadStream() as unknown as ReadableStream<Uint8Array>;
  }

  /**
   * Prioritize pieces for streaming (called from Rust engine)
   */
  prioritizePieces(pieces: number[]): void {
    if (!this.torrent) return;

    // Mark pieces as critical for immediate download
    for (const pieceIndex of pieces) {
      if (pieceIndex < this.torrent.pieces.length) {
        // WebTorrent API for critical pieces (using select with priority)
        (this.torrent as unknown as { critical: (start: number, end: number) => void })
          .critical(pieceIndex, pieceIndex);
      }
    }
  }

  /**
   * Start polling for stats
   */
  private startStatsPolling(): void {
    if (this.statsInterval) {
      window.clearInterval(this.statsInterval);
    }

    this.statsInterval = window.setInterval(() => {
      if (!this.torrent) return;

      const stats: TorrentStats = {
        numPeers: this.torrent.numPeers,
        downloaded: this.torrent.downloaded,
        downloadSpeed: this.torrent.downloadSpeed,
        uploadSpeed: this.torrent.uploadSpeed,
        progress: this.torrent.progress,
      };

      this.callbacks.onStats?.(stats);
    }, 1000);
  }

  /**
   * Get current stats
   */
  getStats(): TorrentStats | null {
    if (!this.torrent) return null;

    return {
      numPeers: this.torrent.numPeers,
      downloaded: this.torrent.downloaded,
      downloadSpeed: this.torrent.downloadSpeed,
      uploadSpeed: this.torrent.uploadSpeed,
      progress: this.torrent.progress,
    };
  }

  /**
   * Get all files in the torrent
   */
  getFiles(): Array<{ name: string; path: string; length: number; offset: number }> {
    if (!this.torrent) return [];

    return this.torrent.files.map((f) => ({
      name: f.name,
      path: f.path,
      length: f.length,
      offset: (f as unknown as { offset: number }).offset ?? 0,
    }));
  }

  /**
   * Get MIME type for a file extension
   */
  private getMimeType(filename: string): string {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const mimeTypes: Record<string, string> = {
      'mkv': 'video/x-matroska',
      'mp4': 'video/mp4',
      'webm': 'video/webm',
      'avi': 'video/x-msvideo',
      'mov': 'video/quicktime',
      'wmv': 'video/x-ms-wmv',
      'flv': 'video/x-flv',
      'ogv': 'video/ogg',
      'm4v': 'video/x-m4v',
    };
    return mimeTypes[ext] || 'video/mp4';
  }

  /**
   * Render file to a video element (convenience method)
   * Uses streaming chunks as they download for progressive playback
   */
  renderToVideo(videoElement: HTMLVideoElement, fileIndex?: number): void {
    const idx = fileIndex ?? this.selectedFileIndex;
    if (!this.torrent || idx >= this.torrent.files.length) {
      console.error('[WEBTORRENT] No torrent or invalid file index');
      return;
    }

    const file = this.torrent.files[idx];
    console.log('[WEBTORRENT] renderToVideo called for:', file.name, 'size:', file.length);
    
    const mimeType = this.getMimeType(file.name);
    console.log('[WEBTORRENT] Using mime type:', mimeType);
    
    // Cast to access browser-specific methods
    const fileAny = file as unknown as {
      renderTo?: (elem: HTMLMediaElement, opts?: object, cb?: (err: Error | null) => void) => void;
      getBlobURL?: (cb: (err: Error | null, url?: string) => void) => void;
    };
    
    // Try renderTo first (WebTorrent's preferred method for video elements)
    // This works in browser without needing a server
    if (typeof fileAny.renderTo === 'function') {
      console.log('[WEBTORRENT] Using renderTo method...');
      try {
        fileAny.renderTo(videoElement, {}, (err) => {
          if (err) {
            console.error('[WEBTORRENT] renderTo error:', err);
            // Fall back to other methods
            this.fallbackRenderToVideo(videoElement, file, fileAny, mimeType);
          } else {
            console.log('[WEBTORRENT] renderTo successful');
          }
        });
        return;
      } catch (e) {
        console.warn('[WEBTORRENT] renderTo threw, trying fallback:', e);
      }
    }
    
    // Fallback methods (createReadStream based)
    this.fallbackRenderToVideo(videoElement, file, fileAny, mimeType);
  }
  
  /**
   * Fallback render methods when primary methods don't work
   */
  private fallbackRenderToVideo(
    videoElement: HTMLVideoElement, 
    file: TorrentFile,
    fileAny: {
      getBlobURL?: (cb: (err: Error | null, url?: string) => void) => void;
    },
    mimeType: string
  ): void {
    // Try getBlobURL
    if (typeof fileAny.getBlobURL === 'function') {
      console.log('[WEBTORRENT] Using getBlobURL fallback...');
      fileAny.getBlobURL((err, url) => {
        if (err) {
          console.error('[WEBTORRENT] getBlobURL error:', err);
          // Try createReadStream as last resort
          this.streamViaReadStream(videoElement, file, mimeType);
          return;
        }
        if (url) {
          console.log('[WEBTORRENT] Got blob URL:', url.slice(0, 50) + '...');
          videoElement.src = url;
          videoElement.load();
          videoElement.play().catch(e => console.warn('[WEBTORRENT] Autoplay blocked:', e));
        }
      });
      return;
    }
    
    // Last resort: use createReadStream
    this.streamViaReadStream(videoElement, file, mimeType);
  }
  
  /**
   * Stream video using createReadStream and collecting chunks
   */
  private streamViaReadStream(videoElement: HTMLVideoElement, file: TorrentFile, mimeType: string): void {
    console.log('[WEBTORRENT] Using createReadStream fallback...');
    console.log('[WEBTORRENT] Current peers:', this.torrent?.numPeers ?? 0);
    console.log('[WEBTORRENT] Torrent progress:', (this.torrent?.progress ?? 0) * 100, '%');
    
    // Check if there's any data to stream
    if (this.torrent && this.torrent.progress === 0 && this.torrent.numPeers === 0) {
      console.warn('[WEBTORRENT] No peers and no downloaded data! Video cannot be streamed.');
      console.warn('[WEBTORRENT] This torrent may not have WebRTC-compatible seeders.');
      console.warn('[WEBTORRENT] Traditional BitTorrent clients (uTorrent, qBittorrent) do not support WebRTC.');
      console.warn('[WEBTORRENT] Need a WebTorrent, Brave browser, or hybrid seeder.');
      this.callbacks.onError?.(new Error('No WebRTC peers available. Traditional BitTorrent seeders cannot connect to browser clients.'));
    }
    
    try {
      // Create a readable stream from the file
      const stream = file.createReadStream();
      const chunks: Uint8Array[] = [];
      let totalSize = 0;
      let blobUrl: string | null = null;
      let lastProgressLog = 0;
      
      stream.on('data', (chunk: Buffer | Uint8Array) => {
        const uint8Chunk = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        chunks.push(uint8Chunk);
        totalSize += uint8Chunk.length;
        
        // Create progressive blob URL every 5MB for faster initial playback
        if (totalSize >= 5 * 1024 * 1024 && !blobUrl) {
          const combinedArray = this.combineChunks(chunks, totalSize);
          const blob = new Blob([combinedArray], { type: mimeType });
          blobUrl = URL.createObjectURL(blob);
          console.log('[WEBTORRENT] Created initial blob URL at', (totalSize / (1024 * 1024)).toFixed(1), 'MB');
          videoElement.src = blobUrl;
          videoElement.load();
          videoElement.play().catch(e => console.warn('[WEBTORRENT] Autoplay blocked:', e));
        }
        
        // Update progress every 10MB
        const progressMB = Math.floor(totalSize / (10 * 1024 * 1024));
        if (progressMB > lastProgressLog) {
          lastProgressLog = progressMB;
          const progress = (totalSize / file.length * 100).toFixed(1);
          console.log(`[WEBTORRENT] Streaming progress: ${progress}% (${(totalSize / (1024 * 1024)).toFixed(1)} MB)`);
        }
      });
      
      stream.on('end', () => {
        console.log('[WEBTORRENT] Stream complete, creating final blob...');
        // Revoke old blob URL
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
        }
        
        const combinedArray = this.combineChunks(chunks, totalSize);
        const blob = new Blob([combinedArray], { type: mimeType });
        const finalUrl = URL.createObjectURL(blob);
        
        // Remember current time to restore after src change
        const currentTime = videoElement.currentTime;
        const wasPlaying = !videoElement.paused;
        
        videoElement.src = finalUrl;
        videoElement.load();
        videoElement.currentTime = currentTime;
        if (wasPlaying) {
          videoElement.play().catch(e => console.warn('[WEBTORRENT] Autoplay blocked:', e));
        }
        
        console.log('[WEBTORRENT] Final blob URL created:', finalUrl.slice(0, 50) + '...');
      });
      
      stream.on('error', (err: Error) => {
        console.error('[WEBTORRENT] Stream error:', err);
        this.callbacks.onError?.(err);
      });
    } catch (err) {
      console.error('[WEBTORRENT] Failed to create read stream:', err);
      this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }
  
  /**
   * Combine chunks into a single ArrayBuffer for Blob compatibility
   */
  private combineChunks(chunks: Uint8Array[], totalSize: number): ArrayBuffer {
    const combined = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }
    // Return the underlying ArrayBuffer for Blob compatibility
    return combined.buffer as ArrayBuffer;
  }

  /**
   * Destroy the current torrent
   */
  destroyTorrent(): Promise<void> {
    return new Promise((resolve) => {
      if (this.statsInterval) {
        window.clearInterval(this.statsInterval);
        this.statsInterval = null;
      }

      if (this.torrent) {
        this.torrent.destroy({ destroyStore: true }, () => {
          this.torrent = null;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Destroy the entire client
   */
  async destroy(): Promise<void> {
    await this.destroyTorrent();
    
    if (this.client) {
      this.client.destroy();
      this.client = null;
    }
  }

  /**
   * Get stream engine (for internal use)
   */
  get streamEngine(): StreamEngine | null {
    return this._streamEngine;
  }
}

// Singleton instance
let bridgeInstance: WebTorrentBridge | null = null;

export function getWebTorrentBridge(): WebTorrentBridge {
  if (!bridgeInstance) {
    bridgeInstance = new WebTorrentBridge();
  }
  return bridgeInstance;
}
