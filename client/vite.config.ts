import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'
import topLevelAwait from 'vite-plugin-top-level-await'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { resolve } from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    wasm(),
    topLevelAwait(),
    nodePolyfills({
      // Enable polyfills for all Node.js modules needed by WebTorrent
      include: [
        'buffer', 'crypto', 'stream', 'events', 'util', 
        'process', 'path', 'fs', 'os', 'net', 'dns', 
        'http', 'https', 'tls', 'dgram', 'child_process',
        'querystring', 'url', 'string_decoder', 'punycode',
        'timers', 'assert', 'zlib'
      ],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      // Provide empty implementations for unavailable modules
      overrides: {
        fs: 'memfs',
      },
      // Enable protocol imports
      protocolImports: true,
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      'peer-core': resolve(__dirname, './src/pkg'),
    }
  },
  optimizeDeps: {
    exclude: ['peer-core'],
    // Include webtorrent and its dependencies in optimization
    include: ['webtorrent'],
    esbuildOptions: {
      // Node.js global to browser global
      define: {
        global: 'globalThis',
      },
    },
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      plugins: [],
    }
  }
})
