import { useRef, useCallback, useState, useEffect } from 'react';
import { useWasm } from './WasmContext';

interface VideoStreamState {
  isPlaying: boolean;
  bufferedMB: number;
  currentTime: number;
  duration: number;
  peers: number;
  speed: number;
}

interface UseVideoStreamReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  state: VideoStreamState;
  setState: React.Dispatch<React.SetStateAction<VideoStreamState>>;
  initializeStream: (fileSize: number, pieceLength: number, name: string) => Promise<void>;
  appendChunk: (index: number, data: Uint8Array) => Promise<void>;
  updateCursor: (time: number) => Promise<void>;
  simulateDownload: () => void;
}

export const useVideoStream = (): UseVideoStreamReturn => {
  const { engine } = useWasm();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaSourceRef = useRef<MediaSource | null>(null);
  const sourceBufferRef = useRef<SourceBuffer | null>(null);
  const updateIntervalRef = useRef<number | null>(null);
  
  // Mutex to prevent concurrent WASM calls
  const isUpdatingRef = useRef<boolean>(false);
  const pieceLengthRef = useRef<number>(0);
  
  const [state, setState] = useState<VideoStreamState>({
    isPlaying: false,
    bufferedMB: 0,
    currentTime: 0,
    duration: 0,
    peers: 0,
    speed: 0,
  });

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (updateIntervalRef.current) {
        clearInterval(updateIntervalRef.current);
      }
    };
  }, []);

  // Check if a file type supports MediaSource Extensions
  const supportsMSE = useCallback((filename: string): boolean => {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    // Only MP4 and WebM properly support MSE in browsers
    // MKV, AVI, etc. need to be played via blob URLs
    const mseSupported = ['mp4', 'webm', 'm4v'];
    return mseSupported.includes(ext);
  }, []);

  // Get the MIME type and codecs for MSE
  const getMSEMimeType = useCallback((filename: string): string | null => {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    
    if (ext === 'webm') {
      const webmMime = 'video/webm; codecs="vp8, vorbis"';
      if (MediaSource.isTypeSupported(webmMime)) return webmMime;
      const webmVp9 = 'video/webm; codecs="vp9, opus"';
      if (MediaSource.isTypeSupported(webmVp9)) return webmVp9;
    }
    
    if (ext === 'mp4' || ext === 'm4v') {
      const mp4Mime = 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"';
      if (MediaSource.isTypeSupported(mp4Mime)) return mp4Mime;
      const mp4H264 = 'video/mp4; codecs="avc1.64001E, mp4a.40.2"';
      if (MediaSource.isTypeSupported(mp4H264)) return mp4H264;
    }
    
    return null;
  }, []);

  const initializeStream = useCallback(async (
    fileSize: number, 
    pieceLength: number, 
    name: string
  ) => {
    if (!engine) {
      throw new Error('WASM engine not initialized');
    }

    try {
      // Initialize the Rust engine
      await engine.initialize(BigInt(fileSize), pieceLength, name);
      
      // Only set up MediaSource Extensions for supported formats (MP4, WebM)
      // MKV, AVI, etc. will be played via WebTorrent's blob URL streaming
      const useMSE = supportsMSE(name) && 'MediaSource' in window;
      
      if (useMSE && videoRef.current) {
        const mimeType = getMSEMimeType(name);
        
        if (mimeType) {
          console.log('[VIDEO_STREAM] Setting up MSE for', name, 'with', mimeType);
          const mediaSource = new MediaSource();
          mediaSourceRef.current = mediaSource;
          
          videoRef.current.src = URL.createObjectURL(mediaSource);
          
          mediaSource.addEventListener('sourceopen', () => {
            console.log('MediaSource opened');
            try {
              sourceBufferRef.current = mediaSource.addSourceBuffer(mimeType);
              console.log('SourceBuffer created with type:', mimeType);
            } catch (e) {
              console.error('Failed to create SourceBuffer:', e);
            }
          });
        } else {
          console.log('[VIDEO_STREAM] No suitable MSE codec found for', name);
        }
      } else {
        console.log('[VIDEO_STREAM] Skipping MSE setup for', name, '- will use WebTorrent blob streaming');
      }

      // Start the cursor update loop with mutex to prevent concurrent calls
      pieceLengthRef.current = pieceLength;
      updateIntervalRef.current = window.setInterval(() => {
        // Skip if already updating (prevent concurrent WASM calls)
        if (isUpdatingRef.current) {
          console.log('[VIDEO_STREAM] Skipping update - already in progress');
          return;
        }
        
        if (videoRef.current && engine) {
          isUpdatingRef.current = true;
          const currentTime = videoRef.current.currentTime;
          const byteOffset = currentTime * pieceLength; // Approximate byte offset
          
          // Update Rust engine with current playback position - use sync version
          try {
            // Use the sync version to avoid async aliasing issues
            engine.update_cursor_sync(BigInt(Math.floor(byteOffset)));
            
            // Update state synchronously
            const bufferedBytes = engine.get_buffered_bytes();
            setState(prev => ({
              ...prev,
              currentTime,
              bufferedMB: Number(bufferedBytes) / (1024 * 1024),
              isPlaying: !videoRef.current?.paused,
            }));
          } catch (e) {
            console.warn('[VIDEO_STREAM] update_cursor error:', e);
          } finally {
            isUpdatingRef.current = false;
          }
        }
      }, 500);

      console.log('Stream initialized:', name);
    } catch (error) {
      console.error('Failed to initialize stream:', error);
      throw error;
    }
  }, [engine]);

  const appendChunk = useCallback(async (index: number, data: Uint8Array) => {
    if (!engine) {
      throw new Error('WASM engine not initialized');
    }

    try {
      // Store chunk in IndexedDB via Rust
      await engine.receive_piece_data(index, data);
      
      // If we have a source buffer, append the data
      if (sourceBufferRef.current && !sourceBufferRef.current.updating) {
        try {
          const buffer = new Uint8Array(data).buffer as ArrayBuffer;
          sourceBufferRef.current.appendBuffer(buffer);
        } catch (e) {
          console.warn('Could not append to SourceBuffer:', e);
        }
      }

      // Update buffered stats
      const bufferedBytes = engine.get_buffered_bytes();
      setState(prev => ({
        ...prev,
        bufferedMB: Number(bufferedBytes) / (1024 * 1024),
      }));
    } catch (error) {
      console.error('Failed to append chunk:', error);
      throw error;
    }
  }, [engine]);

  const updateCursor = useCallback(async (time: number) => {
    if (!engine) return;
    
    // Get piece length from metadata
    const metadata = engine.get_metadata();
    if (metadata && metadata.piece_length) {
      const byteOffset = BigInt(Math.floor(time * metadata.piece_length));
      await engine.update_cursor(byteOffset);
    }
  }, [engine]);

  // Simulate downloading pieces for testing
  const simulateDownload = useCallback(() => {
    if (!engine) return;

    const priorityPieces = engine.get_priority_pieces();
    console.log('Priority pieces to download:', priorityPieces);
    
    // Simulate mock data for each piece
    priorityPieces.slice(0, 5).forEach(async (pieceIndex: number) => {
      // Create mock piece data (16KB chunks for testing)
      const mockData = new Uint8Array(16384);
      for (let i = 0; i < mockData.length; i++) {
        mockData[i] = Math.floor(Math.random() * 256);
      }
      
      try {
        await engine.receive_piece_data(pieceIndex, mockData);
        console.log(`Mock piece ${pieceIndex} stored`);
      } catch (e) {
        console.error(`Failed to store piece ${pieceIndex}:`, e);
      }
    });
  }, [engine]);

  return {
    videoRef,
    state,
    setState,
    initializeStream,
    appendChunk,
    updateCursor,
    simulateDownload,
  };
};

export default useVideoStream;
