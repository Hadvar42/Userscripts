# CLAUDE.md – Hinweise für die Arbeit an diesem Repository

Tampermonkey-Userscripts von Henning (GitHub: Hadvar42). Er nutzt **Firefox mit Tampermonkey** und installiert die Skripte über die Raw-URLs dieses Repositorys; Updates holt Tampermonkey selbst über `@updateURL`. Kommunikation auf Deutsch.

## Arbeitsregeln

- **Bei jeder Änderung an einem Skript `@version` erhöhen** (SemVer: Fehlerbehebung = Patch, neue Funktion = Minor). Sonst bekommt Tampermonkey kein Update.
- `@updateURL`/`@downloadURL` zeigen auf `https://raw.githubusercontent.com/Hadvar42/Userscripts/main/<datei>`. GitHub cached Raw-Dateien ca. 5 Minuten – direkt nach dem Push findet Tampermonkey evtl. noch die alte Version.
- Commits mit der noreply-Adresse: `Henning Daum <358280082+Hadvar42@users.noreply.github.com>` (die private Adresse gehört nicht ins öffentliche Repo). Commit-Messages auf Deutsch.
- README.md beschreibt die Funktionen für Nutzer; bei neuen Funktionen mitpflegen. Der Hinweis auf KI-Erstellung oben in der README bleibt.
- Bestehende Nutzereinstellungen (GM-Speicher) bei Änderungen am Einstellungsformat übernehmen bzw. sinnvoll vorbelegen – nichts stillschweigend zurücksetzen.

## projektfilter.user.js

Ein Skript für **freelance.de** und **freelancermap.de** (vorher zwei getrennte Skripte, in 2.0.0 zusammengeführt, damit die Ausschlusslisten in *einem* GM-Speicher liegen – GM-Speicher ist pro Skript, nicht pro Domain).

### Aufbau

- `SITES.fl` / `SITES.fm`: Adapter je Seite mit `cards()`, `read(card)` → einheitliches Objekt (`id, title, company, location, skills, isAnue, isPerm, remote, remotePct, start, posted, top, main`), `render(card, state, cats, reason, hl)` und seiteneigenem `css`.
- `FILTERS`: Definition aller Filter mit `scope` (`shared` = beide Seiten, `fl`, `fm`), `type` (`list`, `number`, `date`, `bool`), optional `cat` (Optik beim Ausgrauen: `kw`, `age`, `seen`), `toggle` (Ein/Aus-Schalter), `def`/`defMode`.
- `CHECKS`: je Filter eine Funktion `(d, wert) → Grund | null`.
- Einstellungen: `GM_getValue('settings')` = `{ shared|fl|fm: { values, modes }, highlight, showHidden }`. Gesehene Anzeigen separat: `seen_fl` / `seen_fm` (`{ id: zeitstempel }`, 180 Tage), letzte Markierung für Rückgängig in `seenUndo_<site>`.
- **Mehrere Tabs:** Speichern liest die Einstellungen frisch aus dem GM-Speicher und schreibt nur die im Fenster geänderten Felder darüber (`fields[].shown` = zuletzt angezeigter Wert). `GM_addValueChangeListener('settings')` übernimmt Änderungen anderer Tabs sofort (`refreshFromStorage`); ungespeicherte Eingaben bleiben stehen. Nie wieder das ganze, beim Laden gelesene Objekt zurückschreiben – sonst überschreibt ein alter Tab neuere Listen.
- `seen` nur über `isSeen(id)` (`Object.hasOwn`) abfragen, nicht `seen[id]` (geerbte Eigenschaften wie `constructor`).
- Einstellungsfenster, Filter-Knopf, „Gesehen“-Knopf und Rückgängig-Hinweis liegen im **Shadow DOM** (`#flf-host`), weil freelancermap Checkboxen per Seiten-CSS versteckt.
- Druck: `SITE.css` und `commonCss` stehen in `@media screen`; nur das Ausblenden gilt immer, `@media print` versteckt `#flf-host` und `.flf-reason`. Neue Optik-Regeln gehören in `SITE.css`, nicht daneben.
- Aktualisierung: `MutationObserver` (childList, subtree, characterData) mit 150 ms Entprellung **plus** `setInterval` 1 s als Sicherheitsnetz. Deshalb schreibt `render` nur bei Änderungen (`setAttr` vergleicht vorher), sonst entstehen Endlosschleifen.

### freelance.de (Angular)

- Karten: `search-project-card`; Titel `h3`, Firma `h3 + small`, Vertragsart-Etikett `small.badge` („Arbeitnehmerüberlassung“, „Direktkunden-Projekt“), Skills `a.badge`.
- Infos über Icons in `li`: `fa-calendar-star` = Projektstart, `fa-map-marker-alt` = Ort, `fa-laptop-house` = Remote (nur ja/nein), `fa-history` = veröffentlicht/aktualisiert (`17.11.2026 14:42`).
- ID aus dem Link `/projekte/projekt-<id>-…`.
- Zustand über Klassen (`flf-hidden`, `flf-dim-kw|age|seen`, `flf-highlight`); Begründung als vorangestelltes `div.flf-reason` (Angular verträgt das). Der Observer ignoriert Mutationen an `.flf-reason`.
- Suchagenten: `/projekte?searchAgentId=…` benutzt dieselben Karten → funktioniert. Die Übersicht `/search/searchagent.php` ist alte PHP-Optik (`.searchagent-results [id^=object_id_]`) und bewusst **nicht** unterstützt (Henning braucht sie nicht).
- Kopfzeile scrollt mit der Seite weg (nicht fixiert); Seite scrollt mit `scroll-behavior: smooth` → in Tests `scrollTo({ top, behavior: 'instant' })`.
- **CSP blockiert `fetch` zu raw.githubusercontent.com** – Live-Tests durch Nachladen des Skripts aus GitHub gehen hier nicht.

### freelancermap.de (React)

- Karten: `.project-card`; Felder über `[data-testid=…]`: `title` (Link `/projekt/<slug>-<id>`, ID ist die Endnummer, sonst der Pfad), `city`, `remoteInPercent` („100% Remote“, „60% Remote“, „Vor Ort“), `type` (Vertragsart), `beginningMonth`/`beginningText` („1/2027“, „ab sofort“), `created` (Datum **oder nur Uhrzeit „13:06“ = heute**), `top-project` (bezahltes Top-Projekt).
- **React: keine Elemente in Karten einfügen**, nur `data-flf*`-Attribute setzen; Begründung und Linien über `::before`/`::after` mit `attr()`.
- React verwendet Karten-Knoten beim Blättern wieder (Text ändert sich → `characterData`).
- **„Ähnliche Projekte“** (`.similar-projects`, außerhalb von `#project-search-result`) werden nachgeladen und haben alte Daten → zählen für die Altersgrenze nicht (`main`). Top-Projekte (oben, nicht nach Datum sortiert) ebenfalls nicht.
- Kopfzeile ist sticky (Unterkante ca. 160 px); der „Gesehen“-Knopf rastet per `headerBottom()` darunter ein.
- Blättern: Paginierung `.paginator-item` (Desktop-Variante mit `offsetParent`); URL-Parameter `pagenr` wirkt nur angemeldet. Ohne Anmeldung zeigt freelancermap nur Seite 1.

### Gemerkt / Beworben (angemeldet, erkundet 2026-12-11)

Umgesetzt in 2.4.0: `read()` liefert `fav`/`applied`, `applyFilters` setzt `mark` (Vorrang vor allen Filtern, nie ausgeblendet), Schalter in `settings.marks.{fav,applied}`. freelance.de-Bewerbungen in `applied_fl` (`{ id: zeitstempel }`, 365 Tage), gelesen auf `/application/manage.php` und per Same-Origin-Abruf (nur auf Seiten mit Projektkarten, `appliedFetched_fl`, 30 min, geprüft im 1-s-Intervall). Erkennung neu eingestellter Anzeigen über Titel + Firma ist nicht umgesetzt.

Nur lesen. Nie Merken-, Ausblenden- oder Bewerben-Knöpfe auslösen.

**freelancermap (Trefferliste, DOM):**
- Merken-Knopf `[data-testid=project-memo-list-button]` enthält `i.fas.fa-star` = auf der Merkliste (gemerkt **oder** beworben), `i.far.fa-star` = nicht.
- `.project-actions-info .icon-list i.fa-envelope` = beworben; `i.fa-check-double` bzw. Kartenklasse `viewed-project` = von freelancermap als angesehen markiert.
- Eingebettete Daten (`script[data-component-name=ProjectSearch]`, nur Erstaufruf): `initialState.meta.projectMemolistInfo[id].state` (`gemerkt`/`beworben`/…), `initialState.meta.appliedInfo[id].hasApplied`, `hasViewedProjectList[id]`.
- Merkliste `/merkliste_projekte.html`, Reiter `folder` 0 = gemerkt, 1 = beworben, 2 = ausgeblendet. Als JSON: `/merkliste_projekte.html?folder=N&page=P&q=&json=1` → `pagination.{totalItemCount,itemNumberPerPage(20),items[].projectOutput.{id,slug,projectUrl}}`. `/api/memolist_projects` (Sammlung) gibt 404.
- **Viele Projekt-URLs haben keine Nummer** (nur Slug) → beim Abgleich Nummer **und** Slug (`/projekt/<slug>`) speichern.

**freelance.de:**
- Trefferliste: Lesezeichen `.position-absolute.top-0.end-0 i.fa-bookmark` – `fas text-warning` = gemerkt, `far` = nicht; `i.fa-ban` = Ausblenden-Knopf. Such-API `POST /api/ui/projects/search` liefert `bookmarked`, `blacklisted`, `interactionHistory` (Bewerbung dort noch nicht beobachtet – keine offene beworbene Anzeige zum Prüfen).
- Merkliste `/network/watchlist` (alte PHP-Seite, `.list-item-main h3 a[href*="projekt-"]`).
- Bewerbungen `/application/manage.php` (PHP, Reiter per `application_search('current'|'archive', offset)`), Links `/projekte/projekt-<id>-…`. Same-Origin-`fetch` ist erlaubt (CSP blockt nur fremde Hosts).
- **Neu eingestellte Anzeigen bekommen eine neue ID** (beworben auf 1304235, später dasselbe Projekt als 1305365) → ID-Abgleich allein verfehlt Wiederholungen; Titel + Firma als Zusatzmerkmal nötig.

### Altersgrenze (Linie „Ab hier älter als N Tage“)

- Die Sortierung „neue Projekte zuerst“ ist **nicht streng** (einzelne ältere Ausreißer zwischen neueren). Daher: Beginn des Endstücks der Liste suchen, ab dem nur noch zu alte Projekte kommen (`markCutoff`), nicht „erstes altes Projekt“.
- Varianten: `before` (rote Linie über dem ersten alten sichtbaren Projekt), `after` (unter dem letzten sichtbaren, wenn die alten ausgeblendet sind), `pending` (grau gestrichelt: noch nichts zu Altes auf dieser Seite), `data-flf-cutoff-list` am Container (alle Projekte der Seite alt und ausgeblendet).
- Debug-Ausgabe: `console.debug('[Projektfilter] Altersgrenze', …)` nur bei Änderungen.

### Reguläre Ausdrücke in den Listen

Eintrag `/muster/flags` = RegExp (Flags `g` und `y` werden entfernt, sie machen `test()` zustandsabhängig), sonst „enthält“, ohne Groß-/Kleinschreibung. `\b` kennt keine Umlaute – für Wortgrenzen mit Umlaut `(?<!\p{L})…(?!\p{L})` mit Flag `u` – oder einfacher `\b` nur vor dem Wort, wenn es mit einem normalen Buchstaben beginnt (z. B. `\bANÜ`).

## Testen

- **Offline mit Playwright** (Chrome) gegen gespeicherte Seiten: Seite per `page.route` unter der echten URL (`https://www.freelancermap.de/test`) ausliefern, damit die Seitenerkennung über `location.hostname` greift; GM-Funktionen mit einem kleinen Shim auf `window.__store` ersetzen; dann das Skript per `add_script_tag` einspielen. Shadow DOM über `#flf-host >> #id` ansprechen.
- **Ohne Playwright** geht es auch mit `jsdom` (in den Scratchpad installieren): Seite mit `url: 'https://www.freelancermap.de/test'`, `runScripts: 'outside-only'`, `pretendToBeVisual: true`, GM-Shim inkl. `GM_addValueChangeListener` auf ein gemeinsames Objekt → zwei „Tabs“ lassen sich simulieren. Tests immer auch gegen die alte Version laufen lassen (müssen dort fehlschlagen).
- **Live auf freelancermap**: Skript aus einem bestimmten Commit laden (`raw.githubusercontent.com/Hadvar42/Userscripts/<commit>/projektfilter.user.js`, umgeht den Cache), GM-Shim setzen, per `eval` ausführen; Blättern per Klick auf die Paginierung und Zustände mehrmals pro Sekunde protokollieren (Flackern erkennen!).
- **Live auf freelance.de** nur Teilprüfungen (Selektoren/DOM per Skript auslesen), wegen CSP.
- Nicht gepushte Stände live testen: `fetch` von `127.0.0.1` scheitert auch auf freelancermap; stattdessen die betroffenen Funktionen direkt über das Browser-Werkzeug ausführen.
- Echte Nutzung in Firefox/Tampermonkey kann nur Henning prüfen – nach Änderungen sagen, was live getestet wurde und was nicht.

## imgur-weiter-wie-raster.user.js

Eigenes, unabhängiges Skript (in einer anderen Sitzung entstanden): Weiter/Zurück in Imgur folgt der Reihenfolge der zuletzt angeklickten Galerie.
