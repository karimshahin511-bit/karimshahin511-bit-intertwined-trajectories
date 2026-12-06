import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
