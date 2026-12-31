/* ============================================================================
 * SugarMag Bike Fit System — Collapsible Editorial Sections (Icon-Only Toggle)
 * Pins a minimalist rotating chevron graphic in the top-right corner of every
 * [data-collapsible] section and remembers collapsed states via cookie
 * (with localStorage fallback for file:// usage).
 * ============================================================================ */
(() => {
  'use strict';

  const COOKIE_SECTIONS = 'sugarmag_collapsed_sections';
  const LEGACY_WHY_COOKIE = 'sugarmag_why_collapsed';

  function getCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
    if (match) return decodeURIComponent(match[1]);
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  }

  function setCookie(name, value) {
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=31536000; path=/; SameSite=Lax`;
    try {
      localStorage.setItem(name, value);
    } catch {
      // Ignore storage restrictions
    }
  }

  function readCollapsedSet() {
    const set = new Set();
    const raw = getCookie(COOKIE_SECTIONS);
    if (raw) {
      raw.split(',').forEach((id) => {
        const clean = id.trim();
        if (clean) set.add(clean);
      });
    }
    // Preserve compatibility with the earlier single-section cookie
    if (getCookie(LEGACY_WHY_COOKIE) === '1') {
      set.add('why-sugarmag');
    }
    return set;
  }

  function writeCollapsedSet(set) {
    setCookie(COOKIE_SECTIONS, Array.from(set).join(','));
    setCookie(LEGACY_WHY_COOKIE, set.has('why-sugarmag') ? '1' : '0');
  }

  const CHEVRON_SVG =
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="5 12.5 10 7.5 15 12.5"/>' +
    '</svg>';

  function initCollapsibleSections() {
    const sections = Array.from(document.querySelectorAll('.editorial-section[data-collapsible]'));
    if (!sections.length) return;

    const collapsedSet = readCollapsedSet();
    const registry = new Map();

    function applyState(sec, btn, isCollapsed) {
      sec.classList.toggle('is-collapsed', isCollapsed);
      btn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      const label = isCollapsed ? 'Expand section' : 'Collapse section';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    }

    sections.forEach((sec) => {
      const key = (sec.dataset.collapsible || sec.id || '').trim();
      if (!key) return;
      sec.classList.add('is-collapsible');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'section-collapse-btn no-print';
      btn.innerHTML = CHEVRON_SVG;
      sec.appendChild(btn);

      applyState(sec, btn, collapsedSet.has(key));
      registry.set(sec.id || key, { sec, btn, key });

      btn.addEventListener('click', () => {
        const next = !sec.classList.contains('is-collapsed');
        applyState(sec, btn, next);
        if (next) collapsedSet.add(key);
        else collapsedSet.delete(key);
        writeCollapsedSet(collapsedSet);
      });
    });

    // Auto-expand a collapsed section if the user clicks an in-page jump link to it
    function expandByHash(hashStr) {
      const id = (hashStr || '').replace(/^#/, '');
      if (!id || !registry.has(id)) return;
      const entry = registry.get(id);
      if (entry.sec.classList.contains('is-collapsed')) {
        applyState(entry.sec, entry.btn, false);
        collapsedSet.delete(entry.key);
        writeCollapsedSet(collapsedSet);
      }
    }

    if (window.location.hash) expandByHash(window.location.hash);
    window.addEventListener('hashchange', () => expandByHash(window.location.hash));
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', () => expandByHash(link.getAttribute('href')));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCollapsibleSections);
  } else {
    initCollapsibleSections();
  }
})();
