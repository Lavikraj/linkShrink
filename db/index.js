import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = join(__dirname, '..', 'links.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Initialize database schema
db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    slug      TEXT    UNIQUE NOT NULL,
    original  TEXT    NOT NULL,
    clicks    INTEGER DEFAULT 0,
    created   TEXT    DEFAULT (datetime('now')),
    expires   TEXT,
    password  TEXT,
    ua_log    TEXT    DEFAULT '[]'  -- JSON array of click events
  );
`);

/**
 * Inserts a new link into the database.
 * @param {string} slug 
 * @param {string} original 
 * @param {string|null} expires 
 * @param {string|null} password 
 * @returns {object} Info about the inserted row
 */
export const insertLink = (slug, original, expires = null, password = null) => {
    const stmt = db.prepare('INSERT INTO links (slug, original, expires, password) VALUES (?, ?, ?, ?)');
    return stmt.run(slug, original, expires, password);
};

/**
 * Retrieves a link by its slug.
 * @param {string} slug 
 * @returns {object|undefined} The link record or undefined if not found
 */
export const getLinkBySlug = (slug) => {
    return db.prepare('SELECT * FROM links WHERE slug = ?').get(slug);
};

/**
 * Updates click count and user agent log for a link.
 * @param {string} slug 
 * @param {string} userAgent 
 * @param {string} timestamp 
 */
export const logClick = (slug, userAgent, timestamp) => {
    const link = getLinkBySlug(slug);
    if (!link) return;

    const uaLog = JSON.parse(link.ua_log || '[]');
    uaLog.push({ timestamp, userAgent });

    const stmt = db.prepare('UPDATE links SET clicks = clicks + 1, ua_log = ? WHERE slug = ?');
    stmt.run(JSON.stringify(uaLog), slug);
};

/**
 * Retrieves a paginated list of links.
 * @param {number} limit 
 * @param {number} offset 
 * @returns {Array<object>} List of links
 */
export const getAllLinks = (limit = 50, offset = 0) => {
    // Excluding password and ua_log for general listing
    return db.prepare('SELECT id, slug, original, clicks, created, expires FROM links ORDER BY created DESC LIMIT ? OFFSET ?').all(limit, offset);
};

/**
 * Deletes a link by its slug.
 * @param {string} slug 
 * @returns {object} Info about the operation
 */
export const deleteLink = (slug) => {
    return db.prepare('DELETE FROM links WHERE slug = ?').run(slug);
};

/**
 * Checks if a slug already exists.
 * @param {string} slug 
 * @returns {boolean} True if exists, false otherwise
 */
export const checkSlugExists = (slug) => {
    const row = db.prepare('SELECT 1 FROM links WHERE slug = ?').get(slug);
    return !!row;
};

export default db;
