import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5179,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 800,
  },
});
