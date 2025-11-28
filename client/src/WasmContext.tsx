import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import init, { 
  StreamEngine, 
  TorrentEngine, 
  NetworkBridge, 
  BufferManager
} from './pkg/peer_core';

// TypeScript interfaces for JSON returns from WASM
export interface TorrentFileInfo {
  index: number;
  path: string;
  name: string;
  length: number;
  offset: number;
  start_piece: number;
  end_piece: number;
}

export interface TorrentInfo {
  name: string;
  total_length: number;
  piece_length: number;
  pieces_count: number;
  info_hash: string;
  is_multi_file: boolean;
  files: TorrentFileInfo[];
  comment?: string;
  created_by?: string;
}

// Types for the WASM module
interface WasmModule {
  StreamEngine: typeof StreamEngine;
  TorrentEngine: typeof TorrentEngine;
  NetworkBridge: typeof NetworkBridge;
  BufferManager: typeof BufferManager;
  initialized: boolean;
}

interface WasmContextType {
  wasm: WasmModule | null;
  engine: StreamEngine | null;
  torrentEngine: TorrentEngine | null;
  isLoading: boolean;
  error: string | null;
}

const WasmContext = createContext<WasmContextType>({
  wasm: null,
  engine: null,
  torrentEngine: null,
  isLoading: true,
  error: null,
});

export const useWasm = () => useContext(WasmContext);

interface WasmProviderProps {
  children: ReactNode;
}

export const WasmProvider: React.FC<WasmProviderProps> = ({ children }) => {
  const [wasm, setWasm] = useState<WasmModule | null>(null);
  const [engine, setEngine] = useState<StreamEngine | null>(null);
  const [torrentEngine, setTorrentEngine] = useState<TorrentEngine | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const initWasm = async () => {
      console.log('[WASM_CONTEXT] Starting WASM initialization...');
      try {
        console.log('[WASM_CONTEXT] Calling init()...');
        await init();
        console.log('[WASM_CONTEXT] init() returned successfully');
        
        // Create the stream engine instance
        console.log('[WASM_CONTEXT] Creating StreamEngine...');
        const streamEngine = new StreamEngine();
        console.log('[WASM_CONTEXT] StreamEngine created');
        
        console.log('[WASM_CONTEXT] Creating TorrentEngine...');
        const torrentEng = new TorrentEngine();
        console.log('[WASM_CONTEXT] TorrentEngine created');
        
        setWasm({
          StreamEngine,
          TorrentEngine,
          NetworkBridge,
          BufferManager,
          initialized: true,
        });
        setEngine(streamEngine);
        setTorrentEngine(torrentEng);
        setIsLoading(false);
        console.log('[WASM_CONTEXT] WASM module initialized successfully!');
      } catch (err) {
        console.error('[WASM_CONTEXT] FATAL ERROR during initialization:', err);
        console.error('[WASM_CONTEXT] Error type:', typeof err);
        console.error('[WASM_CONTEXT] Error stack:', err instanceof Error ? err.stack : 'N/A');
        setError(err instanceof Error ? err.message : 'Failed to initialize WASM');
        setIsLoading(false);
      }
    };

    initWasm();
  }, []);

  return (
    <WasmContext.Provider value={{ wasm, engine, torrentEngine, isLoading, error }}>
      {children}
    </WasmContext.Provider>
  );
};

export default WasmContext;
