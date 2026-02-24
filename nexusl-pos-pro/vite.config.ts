
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Cargar variables de entorno (incluyendo .env.local)
  const env = loadEnv(mode, (process as any).cwd(), '');
  const isProd = mode === 'production';
  
  return {
    plugins: [react()],
    // Base relativa obligatoria para que Capacitor encuentre los archivos en local
    base: './', 
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
      // SEGURIDAD: Desactivar sourcemaps en producción para no exponer código fuente
      sourcemap: !isProd, 
      target: 'es2020',
      chunkSizeWarningLimit: 2000,
      minify: 'terser', 
      terserOptions: {
        compress: {
          // SEGURIDAD: Eliminar logs y debuggers en producción
          drop_console: isProd, 
          drop_debugger: isProd,
        },
        format: {
          comments: false, // Eliminar comentarios
        },
      },
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'framer-motion', 'dexie'],
            utils: ['jspdf', 'xlsx', 'crypto-js']
          }
        }
      }
    },
    define: {
      'global': 'globalThis',
      // SEGURIDAD: Reemplazo literal seguro. No inyectar el objeto process.env completo.
      'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY || env.API_KEY || ''),
      // Asegurar que NODE_ENV esté disponible como string constante
      'process.env.NODE_ENV': JSON.stringify(mode)
    }
  }
})
