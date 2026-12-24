# Auftrag-Suite | KI-Telefonbestellungen und Auftragsverwaltung

**Mein eigenständig begonnenes Lernprojekt für die Gastronomie – von der Idee bis zu einer online erreichbaren Anwendung.**

[Anwendung und öffentliche Küchenansicht](https://auftrag-suite.vlad-auftrag.workers.dev/) · [Python-Lernprojekt](https://github.com/dincavlad90-ui/primul-proiect-ai)

Die Anwendung verbindet einen KI-Sprachassistenten mit einer strukturierten Bestellverarbeitung. Auf der öffentlichen Startseite sind echte **Testbestellungen** aus der Telefonintegration zu sehen. Freigegebene Testkontakte können für Anruf und Navigation verwendet werden. Die Bearbeitung und Verwaltung bleiben hinter der Anmeldung geschützt.

## Was die Anwendung kann

- Telefonische Bestellannahme mit Vapi; Auswertung des Gesprächs mit Gemini.
- Abgleich mit der Speisekarte, Mengen- und Preisberechnung, Prüfung von Lieferadressen sowie Unterscheidung zwischen Lieferung und Abholung.
- Küchenbons mit Status, Lieferzeit, Gesamtpreis und Hinweisen bei unklaren Angaben.
- Auftragsübersicht, Kalender, Teamverwaltung, Chat, Zeiterfassung und Kundenanfragen.
- Deutsche und rumänische Oberfläche; mehrere Betriebe mit getrennten Daten.

## So funktioniert die Bestellung

```mermaid
flowchart LR
    A[Telefonanruf] --> B[Vapi]
    B --> C[Webhook auf Cloudflare Workers]
    C --> D[Gemini: Bestelldaten extrahieren]
    D --> E[TypeScript: prüfen und berechnen]
    E --> F[(Supabase)]
    F --> G[Küchenansicht nach Anmeldung]
    F --> H[Öffentliche Testansicht: freigegebene Felder]
```

Der Sprachassistent liefert Informationen aus dem Gespräch. Die Preisberechnung erfolgt im Programm anhand der Speisekarte und nicht durch die KI. Unklare Produkte, Mengen oder Adressen werden zur manuellen Prüfung markiert.

## Technische Einblicke

| Beispiel | Was der Code zeigt |
|---|---|
| [Bon-Erstellung](src/lib/robot/receipt.ts) | Strukturierte Bestelldaten, Produktabgleich und Preisberechnung |
| [Speisekarte](src/lib/robot/real-menu.ts) | Größen, Auswahlmöglichkeiten und Regeln für Produkte |
| [Adressprüfung](src/lib/robot/address.ts) | Normalisierung und Zuordnung möglicher Schreibvarianten |
| [Küchenlogik](src/lib/kitchen.ts) | Status, Lieferung/Abholung, Warnhinweise und Zeiten |
| [Öffentliche Ansicht](src/lib/portfolio-kitchen.ts) | Explizite Auswahl zulässiger Daten, Kontaktfreigabe und sichere Fehlerantworten |

Dieses Repository ist ein **ausgewählter Codeausschnitt** aus der tatsächlich laufenden Anwendung, Stand des Original-Commits `db24b74` (24.12.2026). Es enthält keine produktiven Zugänge, persönlichen Fotos, Kundendaten, internen Mandanten-IDs oder Gesprächsaufzeichnungen. Adressen und Telefonnummern in den kopierten Tests sind illustrative Testwerte. Der vollständige Quellcode mit ursprünglicher Git-Historie wird getrennt aufbewahrt.

Technologien: TypeScript, React, TanStack, Vite, Supabase/PostgreSQL, Cloudflare Workers, Vapi, Gemini, Vitest.

## Tests und Qualität

Stand 24.12.2026, vollständiges Projekt lokal geprüft:

| Prüfung | Ergebnis |
|---|---:|
| Vitest (13 Testdateien) | 264 erfolgreich |
| Datenbank- und Zugriffstests (Row Level Security) | 65 erfolgreich |
| TypeScript-Typprüfung und Produktionsbuild | erfolgreich |

Die 65 Datenbanktests wurden vor den letzten reinen UI- und Kontaktfreigabe-Änderungen ausgeführt. Die Testzahlen zählen keine echten Telefonanrufe. Die Anwendung ist ein Lernprojekt mit funktionierender Live-Testintegration, kein fertig validiertes Produkt für den kommerziellen Einsatz.

### Codebeispiele lokal testen

Voraussetzung: Node.js und npm.

```bash
npm install
npm test
npm run typecheck
```

Die 85 enthaltenen Tests in vier Testdateien wurden ebenfalls erfolgreich geprüft. Sie laufen ohne Vapi, Gemini, Supabase oder API-Schlüssel. Der Ausschnitt ist keine vollständige, separat deploybare Anwendung.

## Meine Entwicklung

[Entwicklung in Bildern: Originalaufnahmen aus Oktober und November 2026](docs/entwicklung.md)


- Mein Interesse an Webseiten und digitaler Gestaltung begann bereits in meiner Kindheit mit HTML und GIMP.
- Aus Neugier entstand in Lovable ein früheres Projekt namens **Funeral-Helper-Suite**, unabhängig von einer beruflichen Anforderung.
- **10.10.2026:** Erster Git-Commit meines separaten Python-Lernprojekts (Telefonbestellungen und Bon-Erstellung).
- **19.10.2026:** Erster lokaler Commit von Auftrag-Suite mit der Beschreibung „Copie de pornire din funeral-helper-suite“. Die Bestelllogik aus Python wurde später in TypeScript übertragen.
- **November 2026:** Ausbau der realen Telefonintegration, Adressprüfung, Küchenabläufe und Tests.
- **24.12.2026:** Öffentliche Küchenansicht mit Testbestellungen, verbesserte Lesbarkeit, kontrollierte Kontaktfreigabe und weitere Tests.

Ich habe aus eigenem Interesse begonnen, bevor ich eine Umschulung geplant habe. Ich nutze KI-Werkzeuge zur Unterstützung bei der Entwicklung und lerne dabei, Anforderungen zu formulieren, Code zu verstehen, Fehler zu analysieren und Lösungen zu überprüfen. Meine Arbeitsschritte und Erkenntnisse halte ich in einem persönlichen Notion-Lernjournal fest.

**Berufliches Ziel:** Umschulung zum Fachinformatiker für Anwendungsentwicklung (IHK), um meine praktischen Erfahrungen durch fundierte Programmierkenntnisse zu erweitern.

Autor: Vlad Dincă
