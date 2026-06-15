import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const publicUrl = env.VITE_SOCKET_URL || 'http://localhost:4000';

  return {
    plugins: [
      react(),
      // Injecte window.__PUBLIC_URL__ dans index.html (dev seulement — en prod c'est Express qui le fait)
      mode === 'development' && {
        name: 'inject-public-url',
        transformIndexHtml(html) {
          return html.replace('<head>', `<head><script>window.__PUBLIC_URL__="${publicUrl}"</script>`);
        },
      },
    ].filter(Boolean),
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: 'http://localhost:4000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:4000',
          changeOrigin: true,
        },
      },
    },
  };
});
