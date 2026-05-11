import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';

import apiRoutes from './routes/api.js';
import redirectRoutes from './routes/redirect.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Security headers
app.use(helmet({
    contentSecurityPolicy: false, // Disabling for simplicity if using inline scripts/styles in static files, though it's better to configure it properly in production
}));

// Logging
app.use(morgan('combined'));

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files (frontend)
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
app.use('/', apiRoutes);

// Redirect Routes (must be last as it catches /:slug)
app.use('/', redirectRoutes);

// Catch-all for API 404
app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found' });
    } else {
        next();
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 LinkShrink server running on http://localhost:${PORT}`);
});
