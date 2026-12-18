# Userscripts

> **Hinweis:** Die Skripte und übrigen Inhalte dieses Repositorys wurden mit KI-Unterstützung (Claude von Anthropic) erstellt.

| Skript | Seite | Installieren |
|---|---|---|
| [Projektfilter](#projektfilter) | freelance.de, freelancermap.de | [projektfilter.user.js](https://raw.githubusercontent.com/Hadvar42/Userscripts/main/projektfilter.user.js) |
| [Imgur – Weiter/Zurück folgt der Galerie](#imgur--weiterzurück-folgt-der-galerie) | imgur.com | [imgur-weiter-wie-raster.user.js](https://raw.githubusercontent.com/Hadvar42/Userscripts/main/imgur-weiter-wie-raster.user.js) |

Mit installiertem [Tampermonkey](https://www.tampermonkey.net/) öffnet ein Klick auf den Installieren-Link den Installationsdialog. Updates holt sich Tampermonkey danach selbst über `@updateURL`.

## Projektfilter

Tampermonkey-Skript mit zusätzlichen Filtern für die Freelancer-Projektbörsen [freelance.de](https://www.freelance.de/projekte) und [freelancermap.de](https://www.freelancermap.de/projekte).

**Installieren:** [projektfilter.user.js](https://raw.githubusercontent.com/Hadvar42/Userscripts/main/projektfilter.user.js)

### Funktionen

Auf den Projektseiten erscheint unten rechts ein Button **Filter** mit dem Einstellungsfenster. Jeder Filter lässt sich einzeln auf **Ausblenden** oder **Ausgrauen** stellen.

Ausgegraute Projekte sind nach Ursache unterscheidbar: **stark blass** = Stichwort, Start, ANÜ, Remote usw.; **grau schraffiert** = zu alt; **grüner Balken links** = bereits gesehen.

Beim Drucken erscheinen keine Einblendungen des Skripts (Knöpfe, Etiketten, Rahmen, Linien); ausgeblendete Projekte fehlen auch im Ausdruck.

**Gemeinsam für beide Seiten** (einmal eingeben, gilt überall – auch in bereits offenen Tabs der anderen Seite):

- Stichwörter im Titel, in der Firma oder im Ort ausschließen (Text oder `/regulärer Ausdruck/i`)
- Projektstart ab einem Datum ausschließen
- Arbeitnehmerüberlassung ausschließen
- Projekte ohne Remote-Möglichkeit ausschließen
- Wunsch-Stichwörter im Titel hervorheben
- Gemerkte (★, blauer Rahmen) und beworbene Projekte (✉, violetter Rahmen) hervorheben – sie werden nie ausgeblendet oder ausgegraut; das Etikett nennt Filter, die sonst gegriffen hätten. Erkannt am Merken-Stern bzw. -Lesezeichen der Seite; Bewerbungen auf freelance.de liest das Skript aus „Meine Bewerbungen“ (beim Besuch und alle 30 Minuten im Hintergrund). Beides einzeln abschaltbar.
- Bereits gesehene Anzeigen: Der grüne Knopf „✓ … angezeigte als gesehen markieren“ merkt sich alle gerade angezeigten Projekte der Liste (je Seite getrennt gespeichert, 180 Tage). Letzte Markierung lässt sich zurücknehmen.

**Je Seite getrennt:**

| | freelance.de | freelancermap.de |
|---|---|---|
| Alter der Anzeige in Tagen, mit Markierung der Altersgrenze in der Liste | ✓ | ✓ |
| Skills ausschließen | ✓ | – (Liste zeigt keine Skills) |
| Mindest-Remote-Anteil in Prozent | – (Seite zeigt nur Remote ja/nein) | ✓ |
| Festanstellung ausschließen | – | ✓ |

## Imgur – Weiter/Zurück folgt der Galerie

**Installieren:** [imgur-weiter-wie-raster.user.js](https://raw.githubusercontent.com/Hadvar42/Userscripts/main/imgur-weiter-wie-raster.user.js)

Öffnet man auf Imgur (z. B. [Hot → Viral](https://imgur.com/hot/viral)) eine Kachel aus der Mitte der Galerie, springt „Next“ normalerweise zum ersten Post statt zum nächsten. Das Skript merkt sich beim Klick auf eine Kachel die Reihenfolge der geladenen Kacheln; auf der Post-Seite führen dann **Next**, **Previous** und die Pfeiltasten **← →** zur Nachbarkachel. Funktioniert auch mit Mittelklick bzw. Strg+Klick (neuer Tab).

Ist der Post nicht in der gemerkten Galerie, das Ende der geladenen Kacheln erreicht oder der Klick älter als 6 Stunden, gilt wieder Imgurs eigenes Verhalten.

## Entwicklung

Bei jeder Änderung `@version` erhöhen, sonst erkennt Tampermonkey kein Update.

Die früheren Einzelskripte `freelance-de-filter.user.js` und `freelancermap-filter.user.js` sind in `projektfilter.user.js` aufgegangen.
