import 'dotenv/config'
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { WebSocketServer } from 'ws'

import { requireAuth } from './middleware/auth.js'
import { attachChatHandler } from './ws/chat.js'

import authRoutes from './routes/auth.js'
import journalRoutes from './routes/journal.js'
import storiesRoutes from './routes/stories.js'
import flashcardsRoutes from './routes/flashcards.js'
import chatRoutes from './routes/chat.js'
import vocabRoutes from './routes/vocab.js'
import progressRoutes from './routes/progress.js'

const app = express()

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }))
app.use(express.json())

// Health check — used by Railway (see docs/SETUP.md Step 6)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' })
})

// Auth routes are public (no JWT required)
app.use('/api/auth', authRoutes)

// Everything else under /api requires a valid Supabase JWT
app.use('/api', requireAuth)
app.use('/api/journal', journalRoutes)
app.use('/api/stories', storiesRoutes)
app.use('/api/flashcards', flashcardsRoutes)
app.use('/api/chat', chatRoutes)
app.use('/api/vocab', vocabRoutes)
app.use('/api/progress', progressRoutes)

const server = http.createServer(app)

// Streaming chat WebSocket — see CLAUDE.md rule #4 and PRD §4.4
const wss = new WebSocketServer({ server, path: '/api/chat/stream' })
attachChatHandler(wss)

const PORT = process.env.PORT || 3001
server.listen(PORT, () => {
  console.log(`Hanyu server listening on http://localhost:${PORT}`)
})

export default app
