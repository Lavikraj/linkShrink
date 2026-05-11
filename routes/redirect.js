import express from 'express';
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';
import { getLinkBySlug, logClick } from '../db/index.js';
import { redirectLimiter } from '../middleware/rateLimiters.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const router = express.Router();

/**
 * Handle redirection for short links
 */
router.get('/:slug', redirectLimiter, (req, res) => {
    try {
        const { slug } = req.params;
        const link = getLinkBySlug(slug);

        if (!link) {
            return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
        }

        // Check expiry
        if (link.expires) {
            const expiryDate = new Date(link.expires);
            if (new Date() > expiryDate) {
                return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
            }
        }

        // Check password protection
        if (link.password) {
            return res.sendFile(path.join(__dirname, '..', 'public', 'unlock.html'));
        }

        // Log click and redirect
        const userAgent = req.get('User-Agent') || 'Unknown';
        const timestamp = new Date().toISOString();
        
        // Log asynchronously so we don't block the redirect
        setTimeout(() => {
            try {
                logClick(slug, userAgent, timestamp);
            } catch (e) {
                console.error('Failed to log click', e);
            }
        }, 0);

        res.redirect(301, link.original);
    } catch (error) {
        console.error('Error handling redirect:', error);
        res.status(500).sendFile(path.join(__dirname, '..', 'public', '500.html'));
    }
});

export default router;
