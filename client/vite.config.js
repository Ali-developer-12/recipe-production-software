import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.API_URL || `http://127.0.0.1:${process.env.API_PORT || 4000}`;

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': apiTarget } }
});
