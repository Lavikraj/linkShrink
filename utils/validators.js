/**
 * Validates a URL to ensure it is properly formatted and not pointing to local/private IPs or dangerous protocols.
 * @param {string} urlString 
 * @returns {boolean} True if valid, false otherwise
 */
export const isValidUrl = (urlString) => {
    try {
        const url = new URL(urlString);
        
        // Reject dangerous protocols
        if (['javascript:', 'file:', 'data:', 'vbscript:'].includes(url.protocol)) {
            return false;
        }

        // Must be http or https
        if (!['http:', 'https:'].includes(url.protocol)) {
            return false;
        }

        const hostname = url.hostname;

        // Block private/local IPs
        if (
            hostname === 'localhost' ||
            hostname.startsWith('127.') ||
            hostname.startsWith('192.168.') ||
            hostname.startsWith('10.') ||
            /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname)
        ) {
            return false;
        }

        return true;
    } catch (e) {
        return false;
    }
};

/**
 * Validates a custom slug format.
 * @param {string} slug 
 * @returns {boolean} True if valid, false otherwise
 */
export const isValidSlug = (slug) => {
    if (!slug) return false;
    if (slug.length > 32) return false;
    return /^[a-zA-Z0-9_-]+$/.test(slug);
};
