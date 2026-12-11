// ==UserScript==
// @name         Imgur – Weiter/Zurück folgt der Galerie
// @namespace    https://github.com/Hadvar42/Userscripts
// @version      1.0.1
// @description  Wird ein Post aus einer Imgur-Galerie geöffnet, springen „Next“/„Previous“ und die Pfeiltasten zur benachbarten Kachel dieser Galerie statt zum ersten Post.
// @match        https://imgur.com/*
// @grant        none
// @run-at       document-start
// @noframes
// @homepageURL  https://github.com/Hadvar42/Userscripts
// @updateURL    https://raw.githubusercontent.com/Hadvar42/Userscripts/main/imgur-weiter-wie-raster.user.js
// @downloadURL  https://raw.githubusercontent.com/Hadvar42/Userscripts/main/imgur-weiter-wie-raster.user.js
// ==/UserScript==

(function () {
  'use strict';

  const KEY = 'tm-imgur-grid-order';
  const MAX_AGE_MS = 6 * 60 * 60 * 1000; // forget a saved grid after 6 hours
  const SKIP = new Set(['custom', 'random']);
  const ID_RE = /^[A-Za-z0-9]+$/;   // Imgur post ids are plain letters/digits

  // "/gallery/some-title-AbC1234" -> "AbC1234"
  function idFromPath(path) {
    const m = String(path).match(/\/gallery\/([^/?#]+)/);
    if (!m) return null;
    const id = m[1].split('-').pop();
    return SKIP.has(id) || !ID_RE.test(id) ? null : id;
  }

  // Id of a link, but only for links on Imgur itself (not e.g. example.com/gallery/...)
  function idFromLink(a) {
    let url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch (e) { return null; }
    return url.hostname === location.hostname ? idFromPath(url.pathname) : null;
  }

  const isPostPage = () => /^\/gallery\/[^/]+/.test(location.pathname);

  // ---------- Grid page: remember the order of the tiles ----------

  function saveGridOrder() {
    const ids = [];
    const seen = new Set();
    document.querySelectorAll('a[href*="/gallery/"]').forEach((a) => {
      const id = idFromLink(a);
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    });
    if (ids.length) {
      try {
        // localStorage so it also works for posts opened in a new tab
        localStorage.setItem(KEY, JSON.stringify({ ids, time: Date.now(), from: location.href }));
      } catch (e) { /* storage unavailable: do nothing */ }
    }
  }

  // mousedown fires for left, middle and Ctrl/Cmd-clicks, before navigation starts
  window.addEventListener('mousedown', (e) => {
    if (isPostPage()) return;
    const a = e.target.closest && e.target.closest('a[href*="/gallery/"]');
    if (a && idFromLink(a)) saveGridOrder();
  }, true);

  // ---------- Post page: make Next/Previous follow the saved grid ----------

  function loadGridOrder() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || 'null');
      // localStorage is also writable by the page: only accept plain ids
      if (data && Array.isArray(data.ids) && Date.now() - data.time < MAX_AGE_MS
          && data.ids.every((id) => typeof id === 'string' && ID_RE.test(id))) return data.ids;
    } catch (e) { /* ignore */ }
    return null;
  }

  // Returns the target post id for direction +1 (next) or -1 (previous), or null
  function neighbour(dir) {
    if (!isPostPage()) return null;
    const ids = loadGridOrder();
    const current = idFromPath(location.pathname);
    if (!ids || !current) return null;
    const i = ids.indexOf(current);
    if (i === -1) return null;           // post wasn't in the grid: keep Imgur's behaviour
    return ids[i + dir] || null;         // end of the loaded grid: keep Imgur's behaviour
  }

  function go(id) {
    location.assign('/gallery/' + id);
  }

  // Click on Imgur's Next / Previous buttons
  window.addEventListener('click', (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const btn = e.target.closest && e.target.closest('.Navigation-next, .Navigation-prev');
    if (!btn) return;
    const id = neighbour(btn.classList.contains('Navigation-next') ? 1 : -1);
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(id);
  }, true);

  // Arrow keys on the post page
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const id = neighbour(e.key === 'ArrowRight' ? 1 : -1);
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(id);
  }, true);

  // Keep the buttons' links correct too (hover preview, middle-click, "open in new tab")
  function fixLinks() {
    if (!isPostPage()) return;
    [['.Navigation-next', 1], ['.Navigation-prev', -1]].forEach(([sel, dir]) => {
      const a = document.querySelector(sel);
      const id = neighbour(dir);
      if (a && id && a.getAttribute('href') !== '/gallery/' + id) a.setAttribute('href', '/gallery/' + id);
    });
  }

  function startObserver() {
    // Imgur changes the DOM very often: fix the links at most every 100 ms
    let timer = null;
    new MutationObserver(() => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; fixLinks(); }, 100);
    }).observe(document.body, { childList: true, subtree: true });
    fixLinks();
  }
  if (document.body) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);
})();
