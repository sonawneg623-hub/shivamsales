import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({ plugins: [react(), VitePWA({ registerType: 'autoUpdate', manifest: {
  name: 'कृषी साहित्य बिलिंग', short_name: 'कृषी बिल', lang: 'mr', display: 'standalone',
  theme_color: '#0b5f7a', background_color: '#f3f7f6',
  icons: [192, 512].map(s => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })) } })] })
