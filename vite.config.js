import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `--mode static` (npm run dev:static / build:static) builds a frontend-only test version:
// no server, the data is kept in the browser (src/local/). Used for GitHub Pages.
export default defineConfig(({ mode }) => {
  const isStatic = mode === 'static';
  return {
    plugins: [react()],
    base: isStatic ? './' : '/',
    define: { 'import.meta.env.VITE_STATIC': JSON.stringify(isStatic ? '1' : '') },
    build: isStatic ? { outDir: 'dist-static' } : {},
    server: {
      port: 5173,
      proxy: isStatic ? undefined : { '/api': 'http://localhost:5174' },
    },
  };
});
