import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Portable static build: with `base: './'` the bundle runs from any folder or sub-path (GitHub Pages, Netlify, a USB
 * stick served by any static server). Runtime asset urls in code are written as '/assets/...'; this rewrites them in the
 * output chunks to document-relative './assets/...' so they follow the deployment folder too.
 */
function relativeRuntimeAssets(): Plugin {
  return {
    name: 'relative-runtime-assets',
    apply: 'build',
    renderChunk(code) {
      const out = code.replace(/(["'`])\/assets\//g, '$1./assets/')
      return out === code ? null : { code: out, map: null }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), relativeRuntimeAssets()],
  build: {
    chunkSizeWarningLimit: 800, // the three.js vendor chunk is ~745 kB by itself
    rolldownOptions: {
      output: {
        // Vendor split: three/R3F/postprocessing are large and cache independently of app code.
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 30 },
            { name: 'postprocessing', test: /node_modules[\\/](postprocessing|@react-three[\\/]postprocessing)[\\/]/, priority: 25 },
            { name: 'r3f', test: /node_modules[\\/](@react-three[\\/](fiber|drei)|react-reconciler|scheduler|three-stdlib|troika[^\\/]*|meshline|camera-controls)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
})
