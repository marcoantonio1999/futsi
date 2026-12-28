import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({command, mode}) => {
  const configured = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL?.trim();
  const production = command === 'build';
  if (production && !configured) throw new Error('Falta VITE_API_BASE_URL para publicar el ERP.');
  const api = new URL(configured || 'http://127.0.0.1:3000');
  if ((production && api.protocol !== 'https:') || api.username || api.password ||
      api.pathname !== '/' || api.search || api.hash || !['https:', 'http:'].includes(api.protocol)) {
    throw new Error('Configura el origen de la API sin rutas ni credenciales. Usa HTTPS en producción.');
  }
  const apiOrigin = api.origin;
  return {
    base: '/erp/',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiOrigin) },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'security-headers',
        transformIndexHtml(html) {
          if (process.env.NODE_ENV !== 'production') return html;
          const csp = [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            `img-src 'self' data: blob: ${apiOrigin}`,
            `connect-src 'self' ${apiOrigin}`,
            "font-src 'self' data:",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
          ].join('; ');
          return html.replace(
            '<head>',
            `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '127.0.0.1',
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '127.0.0.1',
    },
  };
});
