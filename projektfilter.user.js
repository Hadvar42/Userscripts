// ==UserScript==
// @name         Projektbörsen – Erweiterte Projektfilter
// @namespace    https://github.com/Hadvar42/Userscripts
// @version      2.5.0
// @description  Filter für freelance.de und freelancermap.de mit gemeinsamen Ausschlusslisten: Stichwörter, Projektstart, Alter, Remote, Arbeitnehmerüberlassung, bereits gesehene Anzeigen – pro Filter ausblenden oder ausgrauen. Gemerkte und beworbene Projekte werden hervorgehoben und nie ausgeblendet.
// @match        https://www.freelance.de/*
// @match        https://freelance.de/*
// @match        https://www.freelancermap.de/*
// @match        https://freelancermap.de/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @noframes
// @run-at       document-idle
// @homepageURL  https://github.com/Hadvar42/Userscripts
// @updateURL    https://raw.githubusercontent.com/Hadvar42/Userscripts/main/projektfilter.user.js
// @downloadURL  https://raw.githubusercontent.com/Hadvar42/Userscripts/main/projektfilter.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ===========================================================================
  // Hilfsfunktionen
  // ===========================================================================
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const fmt = (d) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });   // 01.12.2026

  function parseRules(text) {
    return String(text || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^\/(.+)\/([gimsuy]*)$/);
        if (m) {
          try {
            const re = new RegExp(m[1], m[2].replace(/[gy]/g, ''));   // g und y machen test() zustandsabhängig
            return { label: line, test: (s) => re.test(s) };
          } catch (e) {
            console.warn('[Projektfilter] Ungültiger regulärer Ausdruck:', line);
            return null;
          }
        }
        const needle = line.toLowerCase();
        return { label: line, test: (s) => s.toLowerCase().includes(needle) };
      })
      .filter(Boolean);
  }
  const firstMatch = (rules, text) => rules.find((r) => r.test(text)) || null;

  // Ganze Kalendertage zwischen heute und dem Datum (positiv = Vergangenheit)
  function daysAgo(date) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(date); d.setHours(0, 0, 0, 0);
    return Math.round((today - d) / 86400000);
  }

  // "17.11.2026" / "17.11.2026 14:42" → Date
  function parseDMY(s) {
    const m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null;
  }

  // Projektstart: "17.11.2026", "Ab Dezember 2026", "12/2026" → Date (Monatsangaben = Monatserster); "ab sofort" → null
  const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
  function parseStart(s) {
    const d = parseDMY(s);
    if (d) return d;
    let m = s.toLowerCase().match(new RegExp('(' + MONTHS.join('|') + ')\\s+(\\d{4})'));
    if (m) return new Date(+m[2], MONTHS.indexOf(m[1]), 1);
    m = s.match(/(\d{1,2})\/(\d{4})/);
    return m ? new Date(+m[2], m[1] - 1, 1) : null;
  }

  // Veröffentlicht: Datum, oder nur Uhrzeit / "heute" / "gestern" / "vor 3 Tagen"
  function parseCreated(s) {
    const d0 = parseDMY(s);
    if (d0) return d0;
    const d = new Date();
    if (/^\s*\d{1,2}:\d{2}\s*(uhr)?\s*$/i.test(s)) return d;
    if (/heute|vor\s+\d+\s*(sek|min|std|stunde)/i.test(s)) return d;
    if (/gestern/i.test(s)) { d.setDate(d.getDate() - 1); return d; }
    const m = s.match(/vor\s+(\d+)\s*tag/i);
    if (m) { d.setDate(d.getDate() - +m[1]); return d; }
    return null;
  }

  // "100% Remote" → 100, "Vor Ort" → 0, "Remote" ohne Zahl → 100, unbekannt → null
  function parseRemotePct(s) {
    const m = s.match(/(\d+)\s*%/);
    if (m) return +m[1];
    if (/vor\s*ort/i.test(s)) return 0;
    if (/remote/i.test(s)) return 100;
    return null;
  }

  function setAttr(el, name, value) {
    if (value == null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  // ===========================================================================
  // Seiten-Anpassungen: wie Projektkarten gefunden, gelesen und markiert werden
  // Einheitliche Felder: title, company, location, skills[], isAnue, isPerm,
  //   remote (true/false/null), remotePct, start, posted, top, main
  // ===========================================================================
  const SITES = {
    fl: {
      name: 'freelance.de',
      // Angular-App; Karten = <search-project-card>
      cards: () => document.querySelectorAll('search-project-card'),
      read(card) {
        const info = (icon) => { const i = card.querySelector('i.' + icon); return i ? txt(i.closest('li')) : ''; };
        const location = info('fa-map-marker-alt');
        const remoteText = info('fa-laptop-house');
        const link = card.querySelector('a[href*="/projekte/projekt-"]');
        const idm = link && link.getAttribute('href').match(/projekt-(\d+)/);
        return {
          id: idm ? idm[1] : null,
          title: txt(card.querySelector('h3')),
          company: txt(card.querySelector('h3 + small')),
          location,
          skills: [...card.querySelectorAll('a.badge')].map(txt),
          isAnue: [...card.querySelectorAll('small.badge')].some((b) => /arbeitnehmerüberlassung/i.test(txt(b))),
          isPerm: false,
          remote: /remote/i.test(remoteText + ' ' + location),
          remotePct: null,
          start: parseStart(info('fa-calendar-star')),
          posted: parseDMY(info('fa-history')),
          top: false,
          main: true,
          fav: !!card.querySelector('i.fa-bookmark.fas'),   // gefülltes Lesezeichen = auf der Merkliste
          applied: !!idm && isApplied(idm[1]),                // aus „Meine Bewerbungen“ (siehe APPLIED_KEY)
        };
      },
      // Angular verträgt ein vorangestelltes Hinweis-Element; Zustand über Klassen
      render(card, state, cats, reason, hl, mark) {
        card.classList.toggle('flf-hidden', state === 'hidden');
        card.classList.toggle('flf-fav', mark === 'fav');
        card.classList.toggle('flf-applied', mark === 'applied');
        for (const c of CATS) card.classList.toggle('flf-dim-' + c, state === 'dim' && cats.includes(c));
        card.classList.toggle('flf-highlight', hl);
        let tag = card.querySelector(':scope > .flf-reason');
        if (reason) {
          if (!tag) { tag = document.createElement('div'); tag.className = 'flf-reason'; card.prepend(tag); }
          if (tag.textContent !== reason) tag.textContent = reason;
        } else if (tag) tag.remove();
      },
      css: `
        search-project-card.flf-hidden { display: none !important; }
        /* Gesehen: grüner Balken links, leicht blass */
        search-project-card.flf-dim-seen .card { box-shadow: inset 6px 0 0 #27ae60 !important; }
        search-project-card.flf-dim-seen > a { opacity: .6; }
        /* Alter: grau schraffiert, ohne Farbe */
        search-project-card.flf-dim-age .card { background: repeating-linear-gradient(135deg, #f4f4f4 0 8px, #e4e4e4 8px 16px) !important; }
        search-project-card.flf-dim-age > a { filter: grayscale(1); opacity: .6; }
        /* Stichwort & Co.: stark blass */
        search-project-card.flf-dim-kw > a { opacity: .3; }
        search-project-card[class*="flf-dim-"]:hover > a { opacity: .85; }
        search-project-card.flf-highlight .card { outline: 3px solid #f5b700; background: #fffbea; }
        .flf-reason { font: 12px sans-serif; color: #a33; margin: 0 0 4px 4px; }
        /* Gemerkt (blau) / Beworben (violett): Rahmen und fettes Etikett, haben Vorrang vor Filtern */
        search-project-card.flf-fav .card { outline: 3px solid #2e86c1; background: #f2f8fc; }
        search-project-card.flf-applied .card { outline: 3px solid #8e44ad; background: #f7f0fb; }
        search-project-card.flf-fav > .flf-reason { color: #1f6fb2; font-weight: 700; }
        search-project-card.flf-applied > .flf-reason { color: #7d3c98; font-weight: 700; }
        search-project-card[data-flf-cutoff=before]::before,
        search-project-card[data-flf-cutoff=after]::after,
        search-project-card[data-flf-cutoff=pending]::after {
          content: attr(data-flf-cutoff-label); display: block; padding: 6px 4px; margin: 6px 0 12px;
          font: 700 14px sans-serif; color: #c0392b; border-top: 5px solid #c0392b; }
        search-project-card[data-flf-cutoff=after]::after,
        search-project-card[data-flf-cutoff=pending]::after { margin: 12px 0 6px; }
        search-project-card[data-flf-cutoff=pending]::after { color: #888; border-top: 3px dashed #aaa; font-weight: 600; }
      `,
    },

    fm: {
      name: 'freelancermap.de',
      // React-App; Karten = .project-card (auch in nachgeladenen „Ähnliche Projekte“)
      cards: () => document.querySelectorAll('.project-card'),
      read(card) {
        const f = (id) => txt(card.querySelector(`[data-testid="${id}"]`));
        const type = f('type');
        const remotePct = parseRemotePct(f('remoteInPercent'));
        const href = (card.querySelector('[data-testid="title"]') || {}).getAttribute?.('href') || '';
        const idm = href.match(/-(\d+)\/?$/);
        return {
          id: idm ? idm[1] : (href || null),
          title: f('title'),
          company: txt(card.querySelector('.project-card-company')),
          location: f('city'),
          skills: [],
          isAnue: /überlassung|\bANÜ/i.test(type),   // \b nur vorne: hinter Ü wirkt \b nicht
          isPerm: /festanstellung/i.test(type),
          remote: remotePct === null ? null : remotePct > 0,
          remotePct,
          start: parseStart(f('beginningMonth') || f('beginningText')),
          posted: parseCreated(f('created')),
          top: !!card.querySelector('[data-testid="top-project"]'),
          main: !!card.closest('#project-search-result') || !document.querySelector('#project-search-result'),
          fav: !!card.querySelector('[data-testid="project-memo-list-button"] i.fas.fa-star'),   // gefüllter Stern = Merkliste
          applied: !!card.querySelector('.project-actions-info i.fa-envelope'),                   // Briefumschlag = beworben
        };
      },
      // React: keine Elemente in die Karten einfügen, nur data-Attribute setzen
      render(card, state, cats, reason, hl, mark) {
        setAttr(card, 'data-flf', state);
        setAttr(card, 'data-flf-mark', mark);
        setAttr(card, 'data-flf-dim', state === 'dim' ? cats.join(' ') : null);
        setAttr(card, 'data-flf-reason', reason);
        setAttr(card, 'data-flf-hl', hl ? '1' : null);
      },
      css: `
        .project-card[data-flf="hidden"] { display: none !important; }
        .project-card[data-flf="dim"], .project-card[data-flf-cutoff] { position: relative; }
        /* Gesehen: grüner Balken links, leicht blass */
        .project-card[data-flf-dim~="seen"] { box-shadow: inset 6px 0 0 #27ae60 !important; }
        .project-card[data-flf-dim~="seen"] > * { opacity: .6; }
        /* Alter: grau schraffiert, ohne Farbe */
        .project-card[data-flf-dim~="age"] { background: repeating-linear-gradient(135deg, #f4f4f4 0 8px, #e4e4e4 8px 16px) !important; }
        .project-card[data-flf-dim~="age"] > * { filter: grayscale(1); opacity: .6; }
        /* Stichwort & Co.: stark blass */
        .project-card[data-flf-dim~="kw"] > * { opacity: .3; }
        .project-card[data-flf="dim"]:hover > * { opacity: .85; }
        .project-card[data-flf-hl] { outline: 3px solid #f5b700; background: #fffbea; }
        /* Gemerkt (blau) / Beworben (violett): Rahmen und fettes Etikett, haben Vorrang vor Filtern */
        .project-card[data-flf-mark] { position: relative; }
        .project-card[data-flf-mark=fav] { outline: 3px solid #2e86c1; background: #f2f8fc; }
        .project-card[data-flf-mark=applied] { outline: 3px solid #8e44ad; background: #f7f0fb; }
        .project-card[data-flf-mark=fav]::before { color: #1f6fb2 !important; font-weight: 700 !important; }
        .project-card[data-flf-mark=applied]::before { color: #7d3c98 !important; font-weight: 700 !important; }
        .project-card[data-flf-reason]::before { content: attr(data-flf-reason); position: absolute; top: 2px; left: 8px;
          font: 11px sans-serif; color: #a33; z-index: 1; }
        .project-card[data-flf-cutoff=before] { margin-top: 44px !important; }
        .project-card[data-flf-cutoff=after], .project-card[data-flf-cutoff=pending] { margin-bottom: 44px !important; }
        .project-card[data-flf-cutoff]::after {
          content: attr(data-flf-cutoff-label); position: absolute; left: 0; right: 0; padding: 4px 2px;
          font: 700 14px sans-serif; color: #c0392b; border-top: 5px solid #c0392b; pointer-events: none; }
        .project-card[data-flf-cutoff=before]::after { top: -40px; }
        .project-card[data-flf-cutoff=after]::after, .project-card[data-flf-cutoff=pending]::after { bottom: -40px; }
        .project-card[data-flf-cutoff=pending]::after { color: #888; border-top: 3px dashed #aaa; font-weight: 600; }
      `,
    },
  };

  const siteKey = /(^|\.)freelancermap\.de$/.test(location.hostname) ? 'fm' : 'fl';
  const SITE = SITES[siteKey];

  // ===========================================================================
  // Filterdefinitionen
  //   scope 'shared' = gilt auf beiden Seiten, 'fl' = nur freelance.de, 'fm' = nur freelancermap.de
  //   type: list (ein Eintrag pro Zeile), number, date, bool
  // ===========================================================================
  // Kategorien für die Optik beim Ausgrauen: kw = Stichwort & Co., age = Alter, seen = gesehen
  const CATS = ['kw', 'age', 'seen'];

  const FILTERS = [
    { scope: 'shared', key: 'title',     type: 'list',   label: 'Titel ausschließen' },
    { scope: 'shared', key: 'company',   type: 'list',   label: 'Firma ausschließen' },
    { scope: 'shared', key: 'location',  type: 'list',   label: 'Ort ausschließen' },
    { scope: 'shared', key: 'startFrom', type: 'date',   label: 'Projektstart ab … ausschließen' },
    { scope: 'shared', key: 'anue',      type: 'bool',   label: 'Arbeitnehmerüberlassung' },
    { scope: 'shared', key: 'remote',    type: 'bool',   label: 'Ohne Remote-Möglichkeit' },
    { scope: 'shared', key: 'seen',      type: 'bool',   label: 'Bereits gesehen', cat: 'seen', def: true, defMode: 'dim' },
    { scope: 'fl',     key: 'skill',     type: 'list',   label: 'Skill ausschließen' },
    { scope: 'fl',     key: 'maxAge',    type: 'number', label: 'Veröffentlicht vor mehr als … Tagen', cat: 'age', toggle: true },
    { scope: 'fm',     key: 'maxAge',    type: 'number', label: 'Veröffentlicht vor mehr als … Tagen', cat: 'age', toggle: true },
    { scope: 'fm',     key: 'minRemote', type: 'number', label: 'Remote-Anteil unter … %' },
    { scope: 'fm',     key: 'perm',      type: 'bool',   label: 'Festanstellung' },
  ];
  const ACTIVE = FILTERS.filter((f) => f.scope === 'shared' || f.scope === siteKey);
  const fid = (f) => `${f.scope}-${f.key}`;

  // ===========================================================================
  // Einstellungen: { shared|fl|fm: { values, modes }, highlight, showHidden, marks: { fav, applied } }
  // ===========================================================================
  function loadSettings() {
    const raw = GM_getValue('settings', {});
    const s = { highlight: raw.highlight ?? '', showHidden: raw.showHidden ?? false };
    // Hervorhebung gemerkter/beworbener Projekte: neu in 2.4.0, standardmäßig an
    s.marks = { fav: raw.marks?.fav ?? true, applied: raw.marks?.applied ?? true };
    for (const scope of ['shared', 'fl', 'fm']) {
      const r = raw[scope] || {};
      s[scope] = { values: Object.assign({}, r.values), modes: Object.assign({}, r.modes) };
    }
    for (const f of FILTERS) {
      const g = s[f.scope];
      if (g.values[f.key] === undefined) g.values[f.key] = f.def ?? (f.type === 'bool' ? false : '');
      // Filter mit Ein/Aus-Schalter: bisherige Einstellungen bleiben aktiv
      if (f.toggle && g.values[f.key + 'On'] === undefined) g.values[f.key + 'On'] = true;
      if (!g.modes[f.key]) g.modes[f.key] = f.defMode || 'hide';
    }
    return s;
  }
  const settings = loadSettings();
  // Einstellungen neu aus dem Speicher lesen (Änderungen aus anderen Tabs)
  const reloadSettings = () => Object.assign(settings, loadSettings());
  const save = () => GM_setValue('settings', settings);
  const val = (f) => settings[f.scope].values[f.key];
  const isOn = (f) => !f.toggle || settings[f.scope].values[f.key + 'On'] !== false;
  const mode = (f) => settings[f.scope].modes[f.key];
  const siteVal = (key) => settings[siteKey].values[key];

  // ===========================================================================
  // Gesehene Anzeigen: je Seite { id: Zeitstempel }, Einträge älter als 180 Tage werden verworfen
  // ===========================================================================
  const SEEN_KEY = 'seen_' + siteKey, UNDO_KEY = 'seenUndo_' + siteKey;
  const SEEN_MAX_AGE = 180 * 86400000;
  let seen = GM_getValue(SEEN_KEY, {});
  (function prune() {
    const now = Date.now();
    let changed = false;
    for (const id in seen) if (now - seen[id] > SEEN_MAX_AGE) { delete seen[id]; changed = true; }
    if (changed) GM_setValue(SEEN_KEY, seen);
  })();
  const reloadSeen = () => { seen = GM_getValue(SEEN_KEY, {}); };
  const isSeen = (id) => !!id && Object.hasOwn(seen, id);   // hasOwn: keine geerbten Eigenschaften wie „constructor“
  function markSeen(ids) {
    reloadSeen();
    const now = Date.now();
    ids.forEach((id) => (seen[id] = now));
    GM_setValue(SEEN_KEY, seen);
    GM_setValue(UNDO_KEY, ids);
  }
  function undoLastSeen() {
    reloadSeen();
    const ids = GM_getValue(UNDO_KEY, []);
    ids.forEach((id) => delete seen[id]);
    GM_setValue(SEEN_KEY, seen);
    GM_setValue(UNDO_KEY, []);
    return ids.length;
  }
  function clearSeen() {
    seen = {};
    GM_setValue(SEEN_KEY, seen);
    GM_setValue(UNDO_KEY, []);
  }

  // ===========================================================================
  // Beworbene Projekte (nur freelance.de – freelancermap zeigt das selbst in der Trefferliste):
  // { id: Zeitstempel } aus „Meine Bewerbungen“ (/application/manage.php), beim Besuch der Seite
  // und im Hintergrund höchstens alle 30 Minuten gelesen. Einträge bleiben 365 Tage.
  // ===========================================================================
  const APPLIED_KEY = 'applied_' + siteKey, APPLIED_FETCHED_KEY = 'appliedFetched_' + siteKey;
  const APPLIED_MAX_AGE = 365 * 86400000, APPLIED_REFRESH = 30 * 60000;
  let applied = GM_getValue(APPLIED_KEY, {});
  const isApplied = (id) => !!id && Object.hasOwn(applied, id);
  function harvestApplied(root) {
    const ids = [...root.querySelectorAll('a[href*="/projekte/projekt-"]')]
      .map((a) => (a.getAttribute('href').match(/projekt-(\d+)/) || [])[1]).filter(Boolean);
    applied = GM_getValue(APPLIED_KEY, {});
    const now = Date.now();
    let changed = false;
    for (const id of ids) if (!Object.hasOwn(applied, id)) { applied[id] = now; changed = true; }
    for (const id in applied) if (now - applied[id] > APPLIED_MAX_AGE) { delete applied[id]; changed = true; }
    if (changed) GM_setValue(APPLIED_KEY, applied);
  }
  const onApplicationsPage = siteKey === 'fl' && location.pathname === '/application/manage.php';
  function fetchApplied() {
    if (siteKey !== 'fl' || onApplicationsPage || !settings.marks.applied || !SITE.cards().length) return;
    if (Date.now() - GM_getValue(APPLIED_FETCHED_KEY, 0) < APPLIED_REFRESH) return;
    GM_setValue(APPLIED_FETCHED_KEY, Date.now());   // auch bei Fehlern nicht sofort wiederholen
    fetch('/application/manage.php', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => { if (t) { harvestApplied(new DOMParser().parseFromString(t, 'text/html')); applyFilters(); } })
      .catch((e) => console.debug('[Projektfilter] Bewerbungen nicht abrufbar', e));
  }

  // ===========================================================================
  // Prüfungen: liefern einen Grund (String) oder null
  // ===========================================================================
  let rules = {};
  function compileRules() {
    rules = {
      title: parseRules(settings.shared.values.title),
      company: parseRules(settings.shared.values.company),
      location: parseRules(settings.shared.values.location),
      skill: parseRules(settings.fl.values.skill),
      highlight: parseRules(settings.highlight),
    };
  }

  function parseInputDate(v) {   // <input type=date> liefert "2026-12-01"
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(+m[1], m[2] - 1, +m[3]) : null;
  }

  // Tage-Eingabe: ganze Zahl ≥ 0, sonst Filter aus
  const parseDays = (v) => { const n = parseInt(v, 10); return n >= 0 ? n : null; };

  const CHECKS = {
    title: (d) => { const r = firstMatch(rules.title, d.title); return r && 'Titel: ' + r.label; },
    company: (d) => { const r = firstMatch(rules.company, d.company); return r && 'Firma: ' + r.label; },
    location: (d) => { const r = firstMatch(rules.location, d.location); return r && 'Ort: ' + r.label; },
    skill: (d) => {
      for (const s of d.skills) { const r = firstMatch(rules.skill, s); if (r) return 'Skill: ' + r.label; }
      return null;
    },
    startFrom: (d, v) => {
      const limit = parseInputDate(v);
      return limit && d.start && d.start >= limit ? `Start ${fmt(d.start)}` : null;
    },
    anue: (d, v) => (v && d.isAnue ? 'Arbeitnehmerüberlassung' : null),
    seen: (d, v) => (v && isSeen(d.id) ? `✓ gesehen am ${fmt(new Date(seen[d.id]))}` : null),
    perm: (d, v) => (v && d.isPerm ? 'Festanstellung' : null),
    remote: (d, v) => (v && d.remote === false ? 'kein Remote' : null),
    maxAge: (d, v) => {
      const n = parseDays(v);
      return n !== null && d.posted && daysAgo(d.posted) > n ? `älter als ${n} Tag(e) (${fmt(d.posted)})` : null;
    },
    minRemote: (d, v) => {
      const n = parseInt(v, 10);
      return !isNaN(n) && d.remotePct !== null && d.remotePct < n ? `nur ${d.remotePct}% remote` : null;
    },
  };

  // ===========================================================================
  // Altersgrenze markieren (Linie in der Ergebnisliste)
  // ===========================================================================
  let lastLog = '';
  function debugLog(label, data) {
    const sig = label + JSON.stringify(data);
    if (sig === lastLog) return;
    lastLog = sig;
    console.debug('[Projektfilter] ' + label, data);
  }

  function markCutoff(all) {
    all.forEach(({ card }) => {
      setAttr(card, 'data-flf-cutoff', null);
      setAttr(card, 'data-flf-cutoff-label', null);
    });
    document.querySelectorAll('[data-flf-cutoff-list]').forEach((el) => el.removeAttribute('data-flf-cutoff-list'));

    if (siteVal('maxAgeOn') === false) return;
    const n = parseDays(siteVal('maxAge'));
    if (n === null) return;

    // Nur die eigentliche Ergebnisliste zählt; Top-Projekte stehen unabhängig vom Datum oben
    const list = all.filter((x) => x.d.main && !x.d.top);
    const isOld = list.map(({ d }) => (d.posted ? daysAgo(d.posted) > n : null));
    const days = n === 1 ? '1 Tag' : `${n} Tage`;
    debugLog('Altersgrenze', {
      projekte: list.length, ignoriert: all.length - list.length, grenzeTage: n,
      alt: isOld.map((o) => (o === null ? '?' : o ? 'A' : 'n')).join(''),
    });

    // Sortierung ist nicht streng → Beginn des Endstücks suchen, in dem nur noch alte Projekte kommen
    let start = list.length;
    while (start > 0 && isOld[start - 1] !== false) start--;
    while (start < list.length && isOld[start] !== true) start++;
    const first = start < list.length ? start : -1;

    if (first === -1) {
      let last = list.length - 1;
      while (last >= 0 && !list[last].visible) last--;
      if (last >= 0 && isOld.some((o) => o === false)) {
        setAttr(list[last].card, 'data-flf-cutoff', 'pending');
        setAttr(list[last].card, 'data-flf-cutoff-label', `▼ Noch nichts älter als ${days} – auf der nächsten Seite weiterlesen`);
      }
      return;
    }
    let i = list.findIndex((x, idx) => idx >= first && x.visible);
    if (i !== -1) {
      setAttr(list[i].card, 'data-flf-cutoff', 'before');
      setAttr(list[i].card, 'data-flf-cutoff-label', `▼ Ab hier älter als ${days}`);
      return;
    }
    for (i = first - 1; i >= 0 && !list[i].visible; i--);
    if (i >= 0) {
      setAttr(list[i].card, 'data-flf-cutoff', 'after');
      setAttr(list[i].card, 'data-flf-cutoff-label', `▲ Alle weiteren Projekte sind älter als ${days}`);
      return;
    }
    const container = list[first].card.parentElement;
    if (container) setAttr(container, 'data-flf-cutoff-list', `▲ Alle Projekte auf dieser Seite sind älter als ${days}`);
  }

  // ===========================================================================
  // Filter anwenden
  // ===========================================================================
  let unseenVisible = [];

  function applyFilters() {
    reloadSeen();   // Markierungen aus anderen Tabs übernehmen
    if (onApplicationsPage) harvestApplied(document);   // auch nachgeladene Reiter (Archiv)
    else if (siteKey === 'fl') applied = GM_getValue(APPLIED_KEY, {});
    const cards = SITE.cards();
    let hiddenCount = 0, dimCount = 0;
    const all = [];

    cards.forEach((card) => {
      const d = SITE.read(card);
      const hits = ACTIVE.filter(isOn).map((f) => ({ mode: mode(f), cat: f.cat || 'kw', reason: CHECKS[f.key](d, val(f)),
        name: f.key === 'seen' && isSeen(d.id) ? `${f.label} (${fmt(new Date(seen[d.id]))})` : null }))
        .filter((h) => h.reason);
      const hide = hits.some((h) => h.mode === 'hide');
      // Beworben/gemerkt hat Vorrang: nie ausblenden oder ausgrauen, übergangene Filter nur nennen
      const mark = d.applied && settings.marks.applied ? 'applied' : d.fav && settings.marks.fav ? 'fav' : null;
      const hl = !mark && !hits.length && !!firstMatch(rules.highlight, d.title);

      let state = null, reason = null;
      if (mark) {
        reason = (mark === 'applied' ? '✉ Beworben' : '★ Gemerkt')
          + (hits.length ? ` – sonst ${hide ? 'ausgeblendet' : 'ausgegraut'} durch Filter: ` + hits.map((h) => h.name || h.reason).join(' · ') : '');
      } else if (hits.length) {
        if (hide && !settings.showHidden) state = 'hidden';
        else {
          state = 'dim';
          reason = (hide ? 'Ausgeblendet – ' : 'Ausgegraut – ') + hits.map((h) => h.reason).join(' · ');
        }
        hide ? hiddenCount++ : dimCount++;
      }
      const cats = [...new Set(hits.map((h) => h.cat))];
      SITE.render(card, state, cats, reason, hl, mark);
      all.push({ card, d, visible: state !== 'hidden' });
    });

    markCutoff(all);
    // Für „Als gesehen markieren“: angezeigte Projekte der Ergebnisliste, die noch nicht gesehen sind
    unseenVisible = all.filter((x) => x.visible && x.d.main && x.d.id && !isSeen(x.d.id)).map((x) => x.d.id);
    updateCounter(hiddenCount, dimCount, cards.length);
  }

  // ===========================================================================
  // Oberfläche: Button + Einstellungsfenster (im Shadow DOM, Seiten-CSS wirkt dort nicht)
  // ===========================================================================
  const commonCss = `
    [data-flf-cutoff-list]::before { content: attr(data-flf-cutoff-list); display: block; grid-column: 1 / -1;
      padding: 6px 4px; margin: 6px 0 12px; font: 700 14px sans-serif; color: #c0392b; border-top: 5px solid #c0392b; }
  `;

  const panelCss = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    #flf-btn { position: fixed; right: 16px; bottom: 16px; z-index: 99999; background: #242d2e; color: #fff;
      border: 0; border-radius: 20px; padding: 8px 14px; font: 600 13px sans-serif; cursor: pointer;
      box-shadow: 0 2px 6px rgba(0,0,0,.3); }
    /* „Gesehen“-Knopf und Rückgängig-Hinweis oben rechts, unterhalb der Kopfzeile der Seiten */
    #flf-seen { position: fixed; right: 16px; top: 16px; z-index: 99999; background: #27ae60; color: #fff;
      border: 0; border-radius: 20px; padding: 7px 14px; font: 600 13px sans-serif; cursor: pointer;
      box-shadow: 0 2px 6px rgba(0,0,0,.3); }
    #flf-seen[hidden], #flf-toast[hidden] { display: none; }
    #flf-toast { position: fixed; right: 16px; top: 16px; z-index: 100000; display: flex; align-items: center; gap: 10px;
      background: #242d2e; color: #fff; border-radius: 8px; padding: 8px 8px 8px 14px; font: 13px sans-serif;
      box-shadow: 0 2px 10px rgba(0,0,0,.35); }
    #flf-toast button { background: #f5b700; color: #222; border: 0; border-radius: 5px; padding: 5px 10px;
      font: 700 13px sans-serif; cursor: pointer; }
    #flf-toast .bar { position: absolute; left: 0; bottom: 0; height: 3px; background: #f5b700; border-radius: 0 0 0 8px;
      animation: flf-countdown linear forwards; }
    @keyframes flf-countdown { from { width: 100%; } to { width: 0; } }
    #flf-panel { position: fixed; right: 16px; bottom: 60px; z-index: 99999; width: 400px; max-height: 82vh;
      overflow: auto; background: #fff; color: #222; border-radius: 8px; padding: 14px;
      box-shadow: 0 4px 16px rgba(0,0,0,.3); font: 13px sans-serif; display: none; text-align: left; }
    #flf-panel.open { display: block; }
    h4 { margin: 0 0 10px; font-size: 15px; }
    fieldset { border: 0; border-left: 4px solid; border-radius: 4px; margin: 0 0 12px; padding: 4px 10px 6px; }
    fieldset.shared { border-color: #2e86c1; background: #f2f8fc; }
    fieldset.site { border-color: #d68910; background: #fef8ee; }
    legend { font-weight: 700; font-size: 13px; padding: 0; margin-bottom: 2px; float: left; width: 100%; }
    legend small { display: block; font-weight: 400; color: #666; font-size: 11px; }
    .flf-item { border-top: 1px solid rgba(0,0,0,.08); padding: 7px 0; clear: both; }
    .flf-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .flf-head > span, .flf-head > label { font-weight: 600; }
    select { font-size: 12px; }
    textarea { width: 100%; height: 50px; margin-top: 4px; font: 12px monospace; }
    input[type=number] { width: 56px; margin: 0 3px; }
    .flf-item.off .flf-head > span { color: #999; }
    .flf-item.off input[type=number], .flf-item.off select { opacity: .5; }
    input[type=date] { margin: 0 3px; font-size: 12px; }
    input[type=checkbox] { margin: 0 4px 0 0; vertical-align: middle; }
    code { font-size: 11px; }
    .flf-hint { color: #666; font-size: 11px; margin-top: 6px; }
    button.save { margin-top: 10px; padding: 6px 12px; cursor: pointer; }
    .legend { display: grid; grid-template-columns: 34px 1fr; gap: 5px 8px; align-items: center; margin: 4px 0 12px; font-size: 12px; }
    .sw { height: 18px; border-radius: 3px; border: 1px solid #ccc; }
    .sw.kw { background: #fff; opacity: .3; border-color: #888; }
    .sw.age { background: repeating-linear-gradient(135deg, #f4f4f4 0 5px, #d8d8d8 5px 10px); }
    .sw.seen { background: #fff; box-shadow: inset 6px 0 0 #27ae60; }
    .sw.fav { background: #f2f8fc; border: 3px solid #2e86c1; }
    .sw.applied { background: #f7f0fb; border: 3px solid #8e44ad; }
    .seen-tools { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
    .seen-tools button { font-size: 12px; padding: 3px 8px; cursor: pointer; }
    .seen-info { font-size: 11px; color: #555; margin-top: 4px; }
  `;

  const modeSelect = (f) => `
    <select id="mode-${fid(f)}" title="Was soll mit passenden Projekten passieren?">
      <option value="hide">Ausblenden</option>
      <option value="dim">Ausgrauen</option>
    </select>`;

  function filterHTML(f) {
    const id = 'val-' + fid(f);
    if (f.type === 'list') {
      return `<div class="flf-item"><div class="flf-head"><span>${f.label}</span>${modeSelect(f)}</div>
        <textarea id="${id}" spellcheck="false"></textarea></div>`;
    }
    if (f.type === 'number' || f.type === 'date') {
      const [a, b] = f.label.split('…');
      const input = f.type === 'number' ? `<input type="number" min="0" id="${id}">` : `<input type="date" id="${id}">`;
      if (f.toggle) {
        return `<div class="flf-item" id="item-${fid(f)}"><div class="flf-head">
          <span><input type="checkbox" id="on-${fid(f)}" title="Filter ein/aus">${a}${input}${b}</span>${modeSelect(f)}</div></div>`;
      }
      return `<div class="flf-item"><div class="flf-head"><span>${a}${input}${b}</span>${modeSelect(f)}</div></div>`;
    }
    return `<div class="flf-item"><div class="flf-head">
      <label><input type="checkbox" id="${id}"> ${f.label}</label>${modeSelect(f)}</div></div>`;
  }

  let btn, panel, seenBtn, toast;
  let refreshFromStorage = () => {};   // wird in buildUI gesetzt

  function buildUI() {
    const style = document.createElement('style');
    // Markierungen, Etiketten und Linien nur am Bildschirm; beim Drucken bleiben nur die ausgeblendeten Projekte weg
    style.textContent = `@media screen {${SITE.css}${commonCss}}
      search-project-card.flf-hidden, .project-card[data-flf="hidden"] { display: none !important; }
      @media print { #flf-host, .flf-reason { display: none !important; } }`;
    document.head.appendChild(style);

    const host = document.createElement('div');
    host.id = 'flf-host';
    const root = host.attachShadow({ mode: 'open' });
    const pstyle = document.createElement('style');
    pstyle.textContent = panelCss;

    btn = document.createElement('button');
    btn.id = 'flf-btn';
    btn.type = 'button';
    btn.textContent = 'Filter';
    btn.addEventListener('click', () => {
      // beim Öffnen den aktuellen Stand zeigen (falls Änderungen aus anderen Tabs nicht gemeldet wurden)
      if (!panel.classList.contains('open')) refreshFromStorage();
      panel.classList.toggle('open');
    });

    const shared = ACTIVE.filter((f) => f.scope === 'shared');
    const own = ACTIVE.filter((f) => f.scope === siteKey);
    const other = SITES[siteKey === 'fl' ? 'fm' : 'fl'].name;

    seenBtn = document.createElement('button');
    seenBtn.id = 'flf-seen';
    seenBtn.type = 'button';
    seenBtn.hidden = true;
    seenBtn.title = 'Alle gerade angezeigten Projekte dieser Liste als gesehen merken';
    seenBtn.addEventListener('click', () => {
      if (!unseenVisible.length) return;
      const n = unseenVisible.length;
      markSeen(unseenVisible);
      applyFilters();
      showUndoToast(n);
    });

    // Rückgängig-Hinweis nach dem Markieren (verschwindet nach 5 Sekunden)
    const UNDO_MS = 5000;
    toast = document.createElement('div');
    toast.id = 'flf-toast';
    toast.hidden = true;
    let toastTimer;
    function showUndoToast(n) {
      toast.innerHTML = `<span>✓ ${n} als gesehen markiert</span><button type="button">Rückgängig</button>
        <span class="bar" style="animation-duration:${UNDO_MS}ms"></span>`;
      toast.querySelector('button').addEventListener('click', () => {
        clearTimeout(toastTimer);
        toast.hidden = true;
        undoLastSeen();
        applyFilters();
      });
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast.hidden = true), UNDO_MS);
    }

    panel = document.createElement('div');
    panel.id = 'flf-panel';
    panel.innerHTML = `
      <h4>Erweiterte Projektfilter</h4>
      <div class="legend">
        <span class="sw kw"></span><span>Ausgegraut durch Stichwort, Start, ANÜ, Remote …: <b>stark blass</b></span>
        <span class="sw age"></span><span>Ausgegraut durch Alter: <b>grau schraffiert</b></span>
        <span class="sw seen"></span><span>Ausgegraut, weil gesehen: <b>grüner Balken</b>, leicht blass</span>
        <span class="sw fav"></span><span>★ Gemerkt: <b>blauer Rahmen</b>, wird nie ausgeblendet</span>
        <span class="sw applied"></span><span>✉ Beworben: <b>violetter Rahmen</b>, wird nie ausgeblendet</span>
      </div>
      <fieldset class="shared">
        <legend>Gemeinsam für freelance.de und freelancermap.de
          <small>Änderungen hier gelten auch auf ${other}.</small></legend>
        ${shared.map(filterHTML).join('')}
        <div class="flf-item" style="border-top:0;padding-top:0">
          <div class="seen-info" id="seenInfo"></div>
          <div class="seen-tools">
            <button type="button" id="seenUndo">Letzte Markierung zurücknehmen</button>
            <button type="button" id="seenClear">Alle „gesehen“-Markierungen löschen</button>
          </div></div>
        <div class="flf-item"><div class="flf-head"><span>Titel hervorheben</span></div>
          <textarea id="highlight" spellcheck="false"></textarea></div>
        <div class="flf-item">
          <label><input type="checkbox" id="markFav"> ★ Gemerkte Projekte hervorheben und immer anzeigen</label><br>
          <label><input type="checkbox" id="markApplied"> ✉ Beworbene Projekte hervorheben und immer anzeigen</label>
          <div class="seen-info">Erkannt am Stern/Lesezeichen der Seite. Bewerbungen auf freelance.de werden aus
            „Meine Bewerbungen“ gelesen (beim Besuch und alle 30 Minuten im Hintergrund)${siteKey === 'fl'
            ? ` – zurzeit <span id="appliedCount"></span> bekannt` : ''}.</div></div>
      </fieldset>
      <fieldset class="site">
        <legend>Nur für ${SITE.name}
          <small>Gilt nicht auf ${other}.</small></legend>
        ${own.map(filterHTML).join('')}
      </fieldset>
      <label><input type="checkbox" id="showHidden"> Ausgeblendete vorübergehend (ausgegraut) anzeigen</label>
      <div class="flf-hint">Listen: ein Eintrag pro Zeile, Text = „enthält“ (Groß-/Kleinschreibung egal),
        reguläre Ausdrücke als <code>/muster/i</code>, z. B. <code>/\\bSAP\\b/i</code>.
        Leere Felder = Filter aus. Tage: 0 = nur heute.
        Projektstart: Monatsangaben („Dezember 2026“, „12/2026“) zählen als Monatserster; „ab sofort“ wird nie gefiltert.
        Trifft ein Projekt mehrere Filter, gewinnt „Ausblenden“.</div>
      <button type="button" class="save" id="save">Speichern &amp; anwenden</button>
    `;
    root.append(pstyle, btn, seenBtn, toast, panel);
    document.body.append(host);

    const $ = (id) => panel.querySelector('#' + id);

    // Alle Eingabefelder mit Lese-/Schreibfunktion für die Einstellungen.
    // „shown“ = zuletzt angezeigter Wert → weicht das Feld davon ab, hat der Nutzer etwas geändert.
    const fields = [];
    const field = (el, prop, get, put) => fields.push({ el, prop, get, put, shown: null });
    for (const f of ACTIVE) {
      const g = (s) => s[f.scope];
      if (f.type === 'bool') field($('val-' + fid(f)), 'checked', (s) => !!g(s).values[f.key], (s, v) => (g(s).values[f.key] = v));
      else field($('val-' + fid(f)), 'value', (s) => g(s).values[f.key] ?? '', (s, v) => (g(s).values[f.key] = v.trim()));
      field($('mode-' + fid(f)), 'value', (s) => g(s).modes[f.key], (s, v) => (g(s).modes[f.key] = v));
      if (f.toggle) field($('on-' + fid(f)), 'checked', (s) => g(s).values[f.key + 'On'] !== false, (s, v) => (g(s).values[f.key + 'On'] = v));
    }
    field($('highlight'), 'value', (s) => s.highlight, (s, v) => (s.highlight = v));
    field($('showHidden'), 'checked', (s) => s.showHidden, (s, v) => (s.showHidden = v));
    field($('markFav'), 'checked', (s) => s.marks.fav, (s, v) => (s.marks.fav = v));
    field($('markApplied'), 'checked', (s) => s.marks.applied, (s, v) => (s.marks.applied = v));
    const changed = (x) => x.el[x.prop] !== x.shown;

    // Fenster aus den Einstellungen füllen; Felder mit ungespeicherten Eingaben bleiben unberührt
    function syncPanel(force) {
      for (const x of fields) {
        if (force || !changed(x)) { x.el[x.prop] = x.get(settings); x.shown = x.el[x.prop]; }
      }
      for (const f of ACTIVE) if (f.toggle) $('item-' + fid(f)).classList.toggle('off', !isOn(f));
    }
    syncPanel(true);

    // Neuer Stand aus dem Speicher (anderer Tab hat gespeichert) → übernehmen und anwenden
    refreshFromStorage = () => {
      reloadSettings();
      compileRules();
      syncPanel(false);
      applyFilters();
    };

    // Speichern: frisch aus dem Speicher lesen und nur die hier geänderten Felder darüberschreiben.
    // So überschreibt ein älterer Tab nicht, was inzwischen in einem anderen Tab gespeichert wurde.
    const commit = () => {
      const fresh = loadSettings();
      for (const x of fields) {
        if (changed(x)) { x.put(fresh, x.el[x.prop]); x.shown = x.el[x.prop]; }
      }
      Object.assign(settings, fresh);
      save();
      syncPanel(false);
      compileRules();
      applyFilters();
    };
    $('save').addEventListener('click', commit);

    $('seenUndo').addEventListener('click', () => {
      const n = undoLastSeen();
      $('seenUndo').textContent = n ? `${n} zurückgenommen` : 'Nichts zurückzunehmen';
      setTimeout(() => ($('seenUndo').textContent = 'Letzte Markierung zurücknehmen'), 2500);
      applyFilters();
    });
    let clearArmed = false;
    $('seenClear').addEventListener('click', () => {
      if (!clearArmed) {   // zweiter Klick zur Bestätigung, ohne Browser-Dialog
        clearArmed = true;
        $('seenClear').textContent = `Wirklich alle ${Object.keys(seen).length} löschen?`;
        setTimeout(() => { clearArmed = false; $('seenClear').textContent = 'Alle „gesehen“-Markierungen löschen'; }, 4000);
        return;
      }
      clearArmed = false;
      clearSeen();
      $('seenClear').textContent = 'Gelöscht';
      setTimeout(() => ($('seenClear').textContent = 'Alle „gesehen“-Markierungen löschen'), 2500);
      applyFilters();
    });
    panel.querySelectorAll('select, input[type=checkbox], input[type=date]').forEach((el) => el.addEventListener('change', commit));
  }

  // Oberkante für „Gesehen“-Knopf/Hinweis: knapp unter der gerade sichtbaren Kopfzeile der Seite
  // (mitwandernd bei freelancermap, beim Scrollen verschwindend bei freelance.de)
  function headerBottom() {
    let bottom = 0;
    for (const el of document.querySelectorAll('header, app-header, [class*="header"], nav')) {
      if (el.closest('.project-card, search-project-card')) continue;   // Kopfbereiche von Projektkarten zählen nicht
      const r = el.getBoundingClientRect();
      if (r.top < 100 && r.bottom > bottom && r.bottom < innerHeight / 2) bottom = r.bottom;
    }
    return Math.round(bottom);
  }
  function positionSeenUI() {
    if (!seenBtn) return;
    const top = (headerBottom() + 12) + 'px';
    if (seenBtn.style.top !== top) { seenBtn.style.top = top; toast.style.top = top; }
  }
  // höchstens einmal pro Bild neu berechnen, nicht bei jedem einzelnen Scroll-Ereignis
  let positionQueued = false;
  const queuePosition = () => {
    if (positionQueued) return;
    positionQueued = true;
    requestAnimationFrame(() => { positionQueued = false; positionSeenUI(); });
  };
  addEventListener('scroll', queuePosition, { passive: true });
  addEventListener('resize', queuePosition, { passive: true });

  function updateCounter(hidden, dimmed, total) {
    if (!btn) return;
    positionSeenUI();
    btn.style.display = total || panel.classList.contains('open') ? '' : 'none';
    const parts = [];
    if (hidden) parts.push(`${hidden} ausgeblendet`);
    if (dimmed) parts.push(`${dimmed} ausgegraut`);
    const label = parts.length ? `Filter (${parts.join(', ')} von ${total})` : 'Filter';
    if (btn.textContent !== label) btn.textContent = label;

    const n = unseenVisible.length;
    seenBtn.hidden = !n || !toast.hidden;   // solange der Rückgängig-Hinweis steht, nicht doppelt
    const sl = `✓ ${n} angezeigte als gesehen markieren`;
    if (seenBtn.textContent !== sl) seenBtn.textContent = sl;
    const info = panel.querySelector('#seenInfo');
    const il = `${Object.keys(seen).length} Anzeigen auf ${SITE.name} als gesehen gespeichert (werden nach 180 Tagen vergessen).`;
    if (info && info.textContent !== il) info.textContent = il;
    const ac = panel.querySelector('#appliedCount');
    const al = String(Object.keys(applied).length);
    if (ac && ac.textContent !== al) ac.textContent = al;
  }

  // ===========================================================================
  // Start: auf Änderungen der Seite reagieren (neue Suche, Seitenwechsel, Nachladen)
  // ===========================================================================
  compileRules();
  buildUI();

  // In einem anderen Tab gespeicherte Einstellungen sofort übernehmen
  if (typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener('settings', (name, oldValue, newValue, remote) => { if (remote) refreshFromStorage(); });
  }

  const ownNode = (n) => n.nodeType === 1
    ? n.classList.contains('flf-reason')
    : !!(n.parentElement && n.parentElement.closest('.flf-reason'));
  let timer;
  new MutationObserver((mutations) => {
    // eigene Hinweis-Elemente (freelance.de) ignorieren; das Panel liegt im Shadow DOM und erscheint hier nicht
    if (mutations.every((m) => ownNode(m.target) || [...m.addedNodes, ...m.removedNodes].every(ownNode)
        && (m.addedNodes.length + m.removedNodes.length) > 0)) return;
    clearTimeout(timer);
    timer = setTimeout(applyFilters, 150);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  // Sicherheitsnetz für Seitenwechsel, die der Observer nicht mitbekommt; Unverändertes wird nicht neu geschrieben
  setInterval(() => { if (!document.hidden) { applyFilters(); fetchApplied(); } }, 1000);

  applyFilters();
  fetchApplied();
})();
