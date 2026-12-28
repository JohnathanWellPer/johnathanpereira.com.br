/* Outbound click tracker (v20261228)
 * Privacy-first: zero cookies, zero localStorage, zero PII, zero preventDefault.
 * Emits cookie-less virtual pageviews via History API for Cloudflare Web Analytics (SPA).
 */
(function () {
    'use strict';

    var RESTORE_DELAY_MS = 120;
    var SAFE_TOKEN = /^[a-z0-9_-]{1,40}$/;
    var restoreTimer = null;
    var originalUrl = null;

    function sanitizeToken(value, fallback) {
        var clean = String(value || '').toLowerCase().trim();
        return SAFE_TOKEN.test(clean) ? clean : fallback;
    }

    function detectFromHref(href) {
        var raw = String(href || '').trim();
        if (!raw) return null;
        var lower = raw.toLowerCase();

        if (lower.indexOf('mailto:') === 0 || lower.indexOf('/cdn-cgi/l/email-protection') !== -1) {
            return { channel: 'email', slot: 'mailto_link' };
        }
        try {
            var parsed = new URL(raw, window.location.href);
            var host = parsed.hostname.toLowerCase();
            if (host === 'github.com' || host.endsWith('.github.com')) {
                return { channel: 'github', slot: 'project_link' };
            }
            if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
                return { channel: 'linkedin', slot: 'profile_link' };
            }
        } catch (_) {
            return null;
        }
        return null;
    }

    function resolveTarget(node) {
        if (!node || !node.closest) return null;
        var explicit = node.closest('[data-outbound]');
        if (explicit) {
            var channel = sanitizeToken(explicit.getAttribute('data-outbound'), '');
            if (!channel) return null;
            var slot = sanitizeToken(explicit.getAttribute('data-outbound-slot'), 'default');
            return { channel: channel, slot: slot };
        }
        var anchor = node.closest('a[href]');
        if (!anchor) return null;
        return detectFromHref(anchor.getAttribute('href'));
    }

    function emitOutbound(channel, slot) {
        var virtualPath = '/outbound/' + channel + '/' + slot;
        try {
            if (window.history && typeof window.history.pushState === 'function') {
                if (!originalUrl) {
                    originalUrl = window.location.pathname + window.location.search + window.location.hash;
                }
                if (restoreTimer) {
                    clearTimeout(restoreTimer);
                    restoreTimer = null;
                }
                window.history.pushState({ jpOutbound: true }, '', virtualPath);
                restoreTimer = setTimeout(function () {
                    try {
                        if (originalUrl && window.history.replaceState) {
                            window.history.replaceState(null, '', originalUrl);
                        }
                    } catch (_) {
                        /* Keep navigation safe even if browser blocks history updates. */
                    } finally {
                        originalUrl = null;
                        restoreTimer = null;
                    }
                }, RESTORE_DELAY_MS);
            }
        } catch (_) {
            /* Never interrupt navigation. */
        }

        try {
            window.dispatchEvent(new CustomEvent('jp:outbound', {
                detail: { channel: channel, slot: slot, path: virtualPath }
            }));
        } catch (_) {
            /* CustomEvent unsupported fallback. */
        }
    }

    document.addEventListener('click', function (event) {
        try {
            var info = resolveTarget(event.target);
            if (!info) return;
            emitOutbound(info.channel, info.slot);
        } catch (_) {
            /* Never block click behavior. */
        }
    }, { passive: true });
})();
