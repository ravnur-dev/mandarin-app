import { Router } from 'express'

// Public auth routes (PRD §6). Single-user app — no registration (CLAUDE.md).
const router = Router()

const notImplemented = (req, res) => res.status(501).json({ error: 'not implemented' })

router.post('/login', notImplemented)
router.post('/logout', notImplemented)
router.get('/session', notImplemented)

export default router
