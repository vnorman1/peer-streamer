import { useState, useCallback, useRef, useEffect } from 'react';
import type { ChangeEvent } from 'react';
import { useWasm } from './WasmContext';
import type { TorrentInfo as WasmTorrentInfo, TorrentFileInfo as WasmFileInfo } from './WasmContext';
import { useVideoStream } from './useVideoStream';
import { getWebTorrentBridge, WebTorrentBridge } from './WebTorrentBridge';
import type { TorrentStats } from './WebTorrentBridge';
import './App.css';

// Helper function to format file sizes
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface TorrentFileInfo {
  path: string;
  name: string;
  length: number;
  index: number;
  start_piece: number;
  end_piece: number;
}

interface TorrentInfo {
  name: string;
  size: number;
  pieceLength: number;
  isMultiFile: boolean;
  files: TorrentFileInfo[];
}

function App() {
  const { isLoading, error, engine, torrentEngine } = useWasm();
  const { videoRef, state, initializeStream, simulateDownload, setState: setStreamState } = useVideoStream();
  const [torrentInfo, setTorrentInfo] = useState<TorrentInfo | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [downloadStats, setDownloadStats] = useState<TorrentStats | null>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bridgeRef = useRef<WebTorrentBridge | null>(null);
  const torrentFileRef = useRef<File | null>(null);

  // Initialize WebTorrent bridge and connect engines
  useEffect(() => {
    if (engine && torrentEngine && !bridgeRef.current) {
      const bridge = getWebTorrentBridge();
      bridge.connectEngines(engine, torrentEngine);
      bridge.setCallbacks({
        onStats: (stats: TorrentStats) => {
          setDownloadStats(stats);
          // Update the video stream state with peer/speed info
          setStreamState(prev => ({
            ...prev,
            peers: stats.numPeers,
            speed: Math.round(stats.downloadSpeed / 1024), // KB/s
          }));
          // Update status based on peer count
          if (stats.numPeers === 0 && stats.progress === 0) {
            setStatusMessage('⚠️ No WebRTC peers found. Traditional BitTorrent clients cannot connect to browser.');
          } else if (stats.numPeers > 0) {
            setStatusMessage(`Connected to ${stats.numPeers} peers, downloading at ${Math.round(stats.downloadSpeed / 1024)} KB/s`);
          }
        },
        onError: (err: Error) => {
          console.error('WebTorrent error:', err);
          setStatusMessage(`❌ Error: ${err.message}`);
        },
        onReady: (torrent) => {
          console.log('Torrent ready via WebTorrent:', torrent.name);
          // Show initial status - waiting for peers
          setStatusMessage(`🔍 Torrent loaded: ${torrent.name}. Searching for WebRTC peers... (0 peers)`);
        },
        onDone: () => {
          setStatusMessage('✅ Download complete!');
        }
      });
      bridgeRef.current = bridge;
      console.log('[APP] WebTorrent bridge initialized and connected to engines');
    }
  }, [engine, torrentEngine, setStreamState]);

  // Log download stats for debugging
  useEffect(() => {
    if (downloadStats && downloadStats.numPeers > 0) {
      console.log('[APP] Download stats:', downloadStats);
    }
  }, [downloadStats]);

  // Process torrent file - parse and show all files for selection
  const processFile = useCallback(async (file: File) => {
    console.log('Processing torrent file:', file.name, file.size);
    
    if (!torrentEngine) {
      setStatusMessage('Error: Torrent engine not ready');
      return;
    }

    // Reset state
    setSelectedFileIndex(null);
    setIsEngineReady(false);
    
    // Store the file for WebTorrent to use later
    torrentFileRef.current = file;

    try {
      // Read the .torrent file as bytes
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      
      // Parse the torrent file using WASM
      const info = torrentEngine.parse_torrent_file(bytes) as WasmTorrentInfo;
      
      // Map files to our format
      const filesJson: TorrentFileInfo[] = info.files.map((f: WasmFileInfo) => ({
        path: f.path,
        name: f.name || f.path.split('/').pop() || f.path,
        length: f.length,
        index: f.index,
        start_piece: f.start_piece,
        end_piece: f.end_piece,
      }));
      
      setTorrentInfo({
        name: info.name,
        size: info.total_length,
        pieceLength: info.piece_length,
        isMultiFile: filesJson.length > 1, // Always treat as multi-file for selection
        files: filesJson,
      });
      
      // Show file count and prompt selection
      const videoFiles = filesJson.filter(f => 
        f.name.toLowerCase().endsWith('.mkv') ||
        f.name.toLowerCase().endsWith('.mp4') ||
        f.name.toLowerCase().endsWith('.avi') ||
        f.name.toLowerCase().endsWith('.webm')
      );
      
      setStatusMessage(`Torrent loaded: ${filesJson.length} files (${videoFiles.length} video). Select a file to stream.`);
      
      // Also add to WebTorrent for actual downloading
      if (bridgeRef.current) {
        try {
          console.log('[APP] Adding torrent to WebTorrent...');
          await bridgeRef.current.addTorrent(file);
          console.log('[APP] Torrent added to WebTorrent successfully');
        } catch (wtErr) {
          console.error('[APP] Failed to add torrent to WebTorrent:', wtErr);
          // Don't fail completely - we can still use WASM parsing
        }
      }
      
    } catch (err) {
      console.error('Failed to parse torrent:', err);
      setStatusMessage(`Error parsing torrent: ${err}`);
    }
  }, [torrentEngine]);

  // Select a file from multi-file torrent
  const selectFile = useCallback(async (fileIndex: number) => {
    if (!torrentInfo || !torrentEngine || !engine) return;

    const file = torrentInfo.files[fileIndex];
    if (!file) return;

    try {
      torrentEngine.select_file(fileIndex);
      setSelectedFileIndex(fileIndex);
      
      // Initialize stream for selected file
      await initializeStream(file.length, torrentInfo.pieceLength, file.name);
      setIsEngineReady(true);
      setStatusMessage(`Selected: ${file.name} - Looking for peers...`);
      
      // Use WebTorrent bridge to start actual streaming
      if (bridgeRef.current && videoRef.current) {
        // Select file in WebTorrent
        bridgeRef.current.selectFile(fileIndex);
        
        // Use WebTorrent's built-in renderTo for video streaming
        console.log('[APP] Starting video render via WebTorrent...');
        bridgeRef.current.renderToVideo(videoRef.current, fileIndex);
        
        setStatusMessage(`Streaming: ${file.name} - Connecting to peers...`);
      } else {
        setStatusMessage(`Selected: ${file.name} (${(file.length / (1024 * 1024)).toFixed(0)} MB) - WebTorrent not ready`);
      }
    } catch (err) {
      console.error('File selection error:', err);
      setStatusMessage(`Error selecting file: ${err}`);
    }
  }, [torrentInfo, torrentEngine, engine, initializeStream, videoRef]);

  // Handle file drop
  const handleDrop = useCallback(async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    console.log('Drop event triggered');
    const files = e.dataTransfer.files;
    if (files.length === 0) {
      console.log('No files in drop');
      return;
    }

    await processFile(files[0]);
  }, [processFile]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  // Handle file input change
  const handleFileInput = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processFile(files[0]);
    }
  }, [processFile]);

  // Click to open file dialog
  const handleDropZoneClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Test the sliding window logic
  const testSlidingWindow = useCallback(async () => {
    if (!engine) {
      setStatusMessage('Error: Engine not available');
      return;
    }

    try {
      // First initialize the engine if not already done
      if (!isEngineReady) {
        setStatusMessage('Initializing engine for test...');
        await engine.initialize(BigInt(30 * 16384), 16384, 'test-file.mp4');
        setIsEngineReady(true);
      }

      setStatusMessage('Testing sliding window...');
      
      // Simulate receiving pieces
      for (let i = 0; i < 30; i++) {
        const mockData = new Uint8Array(16384);
        mockData.fill(i);
        await engine.receive_piece_data(i, mockData);
      }
      
      setStatusMessage('30 pieces stored. Now simulating playback...');

      // Simulate cursor movement (like video playback)
      for (let pos = 0; pos < 25; pos++) {
        const byteOffset = BigInt(pos * 16384);
        const deleted = await engine.update_cursor(byteOffset);
        if (deleted.length > 0) {
          console.log(`Position ${pos}: Deleted chunks:`, deleted);
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const stats = engine.get_buffer_stats();
      setStatusMessage(`Test complete! Buffer stats: ${JSON.stringify(stats)}`);
    } catch (err) {
      console.error('Test failed:', err);
      setStatusMessage(`Test failed: ${err}`);
    }
  }, [engine, isEngineReady]);

  // Clear IndexedDB
  const clearStorage = useCallback(async () => {
    if (!engine) return;
    try {
      await engine.reset();
      setStatusMessage('Storage cleared!');
    } catch (err) {
      setStatusMessage(`Clear failed: ${err}`);
    }
  }, [engine]);

  if (isLoading) {
    return (
      <div className="app loading">
        <div className="loader"></div>
        <p>Loading WASM...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="app error">
        <h1>Error</h1>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <h1 className="logo">Peer.</h1>
        <span className="tagline">Zero-Download, Pure Streaming</span>
      </header>

      {/* Main Content */}
      <main className="main">
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".torrent,*/*"
          onChange={handleFileInput}
          style={{ display: 'none' }}
        />

        {/* Drop Zone */}
        <section 
          ref={dropZoneRef}
          className={`drop-zone ${isDragging ? 'dragging' : ''} ${torrentInfo ? 'loaded' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDragEnter={handleDragOver}
          onClick={handleDropZoneClick}
        >
          {torrentInfo ? (
            <div className="torrent-info">
              <h2>{torrentInfo.name}</h2>
              <p>{(torrentInfo.size / (1024 * 1024)).toFixed(2)} MB • {torrentInfo.files.length} file(s)</p>
              <p className="sub">Click to change torrent</p>
            </div>
          ) : (
            <div className="drop-prompt">
              <span className="drop-icon">⬇</span>
              <p>Drop .torrent file here</p>
              <p className="sub">or click to browse</p>
            </div>
          )}
        </section>

        {/* File List - ALWAYS show when torrent is loaded */}
        {torrentInfo && torrentInfo.files.length > 0 && (
          <section className="file-list">
            <h3>Select File to Stream ({torrentInfo.files.length} files):</h3>
            <div className="file-items">
              {torrentInfo.files.map((file, index) => {
                const ext = file.name.split('.').pop()?.toLowerCase() || '';
                const isVideo = ['mkv', 'mp4', 'avi', 'webm', 'mov', 'wmv', 'flv'].includes(ext);
                const isAudio = ['mp3', 'flac', 'aac', 'ogg', 'wav', 'm4a'].includes(ext);
                const isSubtitle = ['srt', 'sub', 'ass', 'ssa', 'vtt'].includes(ext);
                const isInfo = ['nfo', 'txt', 'readme'].includes(ext);
                const isSample = file.name.toLowerCase().includes('sample');
                
                let icon = '📄';
                if (isVideo) icon = isSample ? '🎬' : '🎥';
                else if (isAudio) icon = '🎵';
                else if (isSubtitle) icon = '💬';
                else if (isInfo) icon = 'ℹ️';
                
                return (
                  <button
                    key={index}
                    className={`file-item ${selectedFileIndex === index ? 'selected' : ''} ${isVideo && !isSample ? 'video' : ''} ${isSample ? 'sample' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectFile(index);
                    }}
                  >
                    <span className="file-icon">{icon}</span>
                    <span className="file-name">{file.name}</span>
                    <span className="file-size">{formatFileSize(file.length)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Video Player (hidden until streaming) */}
        <section className={`player-section ${torrentInfo ? 'visible' : ''}`}>
          <video 
            ref={videoRef} 
            className="video-player"
            controls
            playsInline
          />
        </section>

        {/* Stats Panel */}
        <section className="stats-panel">
          <div className="stat">
            <span className="stat-label">Buffered</span>
            <span className="stat-value">{state.bufferedMB.toFixed(2)} MB</span>
          </div>
          <div className="stat">
            <span className="stat-label">Peers</span>
            <span className="stat-value">{downloadStats?.numPeers ?? state.peers}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Speed</span>
            <span className="stat-value">{downloadStats ? Math.round(downloadStats.downloadSpeed / 1024) : state.speed} KB/s</span>
          </div>
          <div className="stat">
            <span className="stat-label">Progress</span>
            <span className="stat-value">{downloadStats ? (downloadStats.progress * 100).toFixed(1) : '0'}%</span>
          </div>
          <div className="stat">
            <span className="stat-label">Position</span>
            <span className="stat-value">{state.currentTime.toFixed(1)}s</span>
          </div>
        </section>

        {/* Control Buttons for Testing */}
        <section className="controls">
          <button onClick={testSlidingWindow} disabled={!engine}>
            Test Sliding Window
          </button>
          <button onClick={simulateDownload} disabled={!engine || !isEngineReady}>
            Simulate Download
          </button>
          <button onClick={clearStorage} disabled={!engine || !isEngineReady}>
            Clear Storage
          </button>
        </section>

        {/* Status Message */}
        {statusMessage && (
          <div className="status-message">
            {statusMessage}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="footer">
        <p>WASM + Rust + React • Sliding Window Buffer</p>
      </footer>
    </div>
  );
}

export default App;
