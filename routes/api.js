import express from 'express';
import { nanoid } from 'nanoid';
import QRCode from 'qrcode';
import bcrypt from 'bcrypt';
import { insertLink, getLinkBySlug, getAllLinks, deleteLink, checkSlugExists, logClick } from '../db/index.js';
import { isValidUrl, isValidSlug } from '../utils/validators.js';
import { shortenLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

/**
 * Health check endpoint
 */
router.get('/api/health', (req, res) => {
    res.json({
        ok: true,
        data: {
            status: 'up',
            version: '1.0.0',
            timestamp: new Date().toISOString()
        }
    });
});

/**
 * Create a short link
 */
router.post('/api/shorten', shortenLimiter, async (req, res) => {
    try {
        const { url, customSlug, expires, password } = req.body;

        if (!url) {
            return res.status(400).json({ ok: false, error: 'URL is required' });
        }

        if (!isValidUrl(url)) {
            return res.status(400).json({ ok: false, error: 'Invalid or unsafe URL' });
        }

        let slug = customSlug;

        if (slug) {
            if (!isValidSlug(slug)) {
                return res.status(400).json({ ok: false, error: 'Invalid custom slug format' });
            }
            if (checkSlugExists(slug)) {
                return res.status(400).json({ ok: false, error: 'Custom slug is already in use' });
            }
        } else {
            // Generate unique slug
            let isUnique = false;
            while (!isUnique) {
                slug = nanoid(7);
                if (!checkSlugExists(slug)) {
                    isUnique = true;
                }
            }
        }

        // Handle expiry date validation
        let expiryDate = null;
        if (expires) {
            expiryDate = new Date(expires);
            if (isNaN(expiryDate.getTime())) {
                return res.status(400).json({ ok: false, error: 'Invalid expiry date format. Use ISO 8601' });
            }
            expiryDate = expiryDate.toISOString();
        }

        // Handle password hashing
        let hashedPassword = null;
        if (password) {
            hashedPassword = await bcrypt.hash(password, 10);
        }

        insertLink(slug, url, expiryDate, hashedPassword);

        res.status(201).json({
            ok: true,
            data: {
                slug,
                original: url,
                expires: expiryDate,
                hasPassword: !!password
            }
        });
    } catch (error) {
        console.error('Error creating short link:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

/**
 * Get link stats
 */
router.get('/api/stats/:slug', (req, res) => {
    try {
        const { slug } = req.params;
        const link = getLinkBySlug(slug);

        if (!link) {
            return res.status(404).json({ ok: false, error: 'Link not found' });
        }

        res.json({
            ok: true,
            data: {
                slug: link.slug,
                original: link.original,
                clicks: link.clicks,
                created: link.created,
                expires: link.expires,
                hasPassword: !!link.password,
                uaLog: JSON.parse(link.ua_log || '[]')
            }
        });
    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

/**
 * Generate QR code
 */
router.get('/api/qr/:slug', async (req, res) => {
    try {
        const { slug } = req.params;
        const { format = 'png' } = req.query; // png, svg, base64
        const link = getLinkBySlug(slug);

        if (!link) {
            return res.status(404).json({ ok: false, error: 'Link not found' });
        }

        // Determine the full short URL
        const protocol = req.headers['x-forwarded-proto'] || req.protocol;
        const host = req.headers.host;
        const shortUrl = `${protocol}://${host}/${slug}`;

        if (format === 'svg') {
            const svg = await QRCode.toString(shortUrl, { type: 'svg' });
            res.type('image/svg+xml');
            return res.send(svg);
        } else if (format === 'base64') {
            const dataUrl = await QRCode.toDataURL(shortUrl);
            return res.json({ ok: true, data: { qr: dataUrl } });
        } else {
            // Default PNG stream
            res.type('image/png');
            QRCode.toFileStream(res, shortUrl);
        }
    } catch (error) {
        console.error('Error generating QR code:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

/**
 * List all links (paginated)
 */
router.get('/api/links', (req, res) => {
    try {
        const limit = parseInt(req.query.limit, 10) || 50;
        const offset = parseInt(req.query.offset, 10) || 0;

        const links = getAllLinks(Math.min(limit, 100), offset);
        res.json({ ok: true, data: links });
    } catch (error) {
        console.error('Error fetching links:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

/**
 * Delete a link
 */
router.delete('/api/links/:slug', (req, res) => {
    try {
        const { slug } = req.params;
        const info = deleteLink(slug);

        if (info.changes === 0) {
            return res.status(404).json({ ok: false, error: 'Link not found' });
        }

        res.json({ ok: true, data: { deleted: true } });
    } catch (error) {
        console.error('Error deleting link:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

/**
 * Unlock a password-protected link
 */
router.post('/api/unlock/:slug', async (req, res) => {
    try {
        const { slug } = req.params;
        const { password } = req.body;

        if (!password) {
            return res.status(400).json({ ok: false, error: 'Password is required' });
        }

        const link = getLinkBySlug(slug);

        if (!link) {
            return res.status(404).json({ ok: false, error: 'Link not found' });
        }

        if (!link.password) {
            return res.status(400).json({ ok: false, error: 'Link is not password protected' });
        }

        const match = await bcrypt.compare(password, link.password);

        if (!match) {
            return res.status(401).json({ ok: false, error: 'Incorrect password' });
        }

        // Log click asynchronously since the link was successfully unlocked
        const userAgent = req.get('User-Agent') || 'Unknown';
        const timestamp = new Date().toISOString();
        setTimeout(() => {
            try {
                logClick(slug, userAgent, timestamp);
            } catch (e) {
                console.error('Failed to log click', e);
            }
        }, 0);

        res.json({
            ok: true,
            data: { original: link.original }
        });
    } catch (error) {
        console.error('Error unlocking link:', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
});

export default router;
