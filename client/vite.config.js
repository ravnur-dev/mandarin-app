import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Hanyu — Learn Mandarin',
        short_name: 'Hanyu',
        description: 'Personal Mandarin Chinese learning app',
        theme_color: '#2563eb',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /\/api\/flashcards\/due/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'flashcard-queue',
              expiration: { maxAgeSeconds: 172800 }, // 48h
            },
          },
        ],
      },
    }),
  ],
})
