# SETUP.md — Environment Setup Guide

Step-by-step instructions to get the development environment running. Do this before writing any application code.

---

## Prerequisites

- Node.js 24+ installed (Node 20 reached end-of-life April 2026 — use the current LTS)
- npm 10+ installed
- Git installed
- Supabase CLI installed: `npm install -g supabase`
- A GitHub account
- A Supabase account (free tier)
- A Railway account (Hobby plan — $5/month)
- A Vercel account (Hobby plan — free)
- An Upstash account (free tier)
- An Anthropic API account with API key

---

## Step 1 — Clone and install

```bash
git clone https://github.com/yourusername/hanyu-app.git
cd hanyu-app

# Install root workspace dependencies
npm install

# Install client dependencies
cd client && npm install && cd ..

# Install server dependencies  
cd server && npm install && cd ..
```

---

## Step 2 — Supabase setup

```bash
# Log in to Supabase CLI
supabase login

# Initialise Supabase in the project (if not already done)
supabase init

# Link to your Supabase project
supabase link --project-ref YOUR_PROJECT_REF

# Run migrations
supabase db push

# Create the initial user account (single user — do this once)
# Go to Supabase Dashboard → Authentication → Users → Add user
# Email: your@email.com
# Password: choose a strong password
```

Get your Supabase credentials from the Supabase Dashboard → Settings → API:
- Project URL → `SUPABASE_URL`
- `anon` public key → `SUPABASE_ANON_KEY`
- `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY`

---

## Step 3 — Upstash Redis setup

1. Go to [console.upstash.com](https://console.upstash.com)
2. Create a new Redis database
3. Select region closest to your Railway deployment (Europe West if using EU)
4. Copy REST URL → `UPSTASH_REDIS_REST_URL`
5. Copy REST Token → `UPSTASH_REDIS_REST_TOKEN`

---

## Step 4 — Environment variables

Create `/server/.env`:
```bash
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
ANTHROPIC_API_KEY=sk-ant-...
UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=xxx...
JWT_SECRET=generate-a-random-64-char-string-here
CORS_ORIGIN=http://localhost:5173
NODE_ENV=development
PORT=3001
```

Create `/client/.env`:
```bash
VITE_API_URL=http://localhost:3001
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
VITE_WS_URL=ws://localhost:3001
```

---

## Step 5 — Run locally

```bash
# Terminal 1 — start backend
cd server && npm run dev

# Terminal 2 — start frontend
cd client && npm run dev
```

Frontend: http://localhost:5173  
Backend: http://localhost:3001  
Backend health check: http://localhost:3001/health

---

## Step 6 — Deploy to Railway (backend)

1. Go to [railway.app](https://railway.app) and create a new project
2. Connect your GitHub repository
3. Set the root directory to `/server`
4. Add all environment variables from `/server/.env` (update `CORS_ORIGIN` to your Vercel domain)
5. Set start command: `node index.js`
6. Set health check path: `/health`
7. Add a custom domain: `api.yourdomain.com`
8. Update `CORS_ORIGIN` to `https://yourdomain.com` once Vercel is set up

---

## Step 7 — Deploy to Vercel (frontend)

1. Go to [vercel.com](https://vercel.com) and create a new project
2. Import your GitHub repository
3. Set root directory to `/client`
4. Set build command: `npm run build`
5. Set output directory: `dist`
6. Add environment variables from `/client/.env` (update `VITE_API_URL` and `VITE_WS_URL` to Railway domain)
7. Add custom domain: `yourdomain.com`

---

## Step 8 — Set up custom domain

1. Buy a domain from Cloudflare Registrar or Namecheap
2. In Vercel: add domain `yourdomain.com` → follow DNS instructions
3. In Railway: add domain `api.yourdomain.com` → add CNAME record
4. Both will auto-provision SSL certificates

---

## Package.json reference

### Root `package.json`
```json
{
  "name": "hanyu-app",
  "private": true,
  "scripts": {
    "dev:client": "cd client && npm run dev",
    "dev:server": "cd server && npm run dev",
    "dev": "concurrently \"npm run dev:client\" \"npm run dev:server\"",
    "build:client": "cd client && npm run build",
    "db:push": "supabase db push",
    "db:reset": "supabase db reset"
  },
  "devDependencies": {
    "concurrently": "^8.0.0"
  }
}
```

### `/server/package.json`
```json
{
  "name": "hanyu-server",
  "type": "module",
  "main": "index.js",
  "scripts": {
    "start": "node index.js",
    "dev": "node --watch index.js"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.24.0",
    "@supabase/supabase-js": "^2.0.0",
    "@upstash/redis": "^1.0.0",
    "cors": "^2.8.5",
    "dotenv": "^16.0.0",
    "express": "^4.18.0",
    "ws": "^8.0.0"
  }
}
```

### `/client/package.json`
```json
{
  "name": "hanyu-client",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.0.0",
    "axios": "^1.6.0",
    "lucide-react": "^0.383.0",
    "react": "^18.0.0",
    "react-dom": "^18.0.0",
    "react-router-dom": "^6.0.0",
    "zustand": "^4.0.0",
    "@tanstack/react-query": "^5.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.0.0",
    "autoprefixer": "^10.0.0",
    "postcss": "^8.0.0",
    "tailwindcss": "^3.4.0",
    "vite": "^5.0.0",
    "vite-plugin-pwa": "^0.19.0"
  }
}
```

---

## Tailwind configuration

`/client/tailwind.config.js`:
```js
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'media', // automatic dark mode via prefers-color-scheme
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        chinese: ['Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
```

---

## Vite PWA configuration

`/client/vite.config.js`:
```js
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
```
