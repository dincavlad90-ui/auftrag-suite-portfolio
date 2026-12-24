# Entwicklung in Bildern

Die Bilder stammen aus meinem persönlichen Entwicklungsverlauf. Sie zeigen frühere Zwischenstände, nicht nur das heutige Ergebnis. Die Datumsangaben stammen von den Originaldateien und den sichtbaren Zeitangaben, soweit vorhanden. Die Bilder sind Ausschnitte; sensible Kontaktangaben wurden verdeckt.

## Oktober 2026 – vom Sprachassistenten zur Webanwendung

**18.10.2026:** Erste dokumentierte Einstellungen für die deutsche Spracherkennung mit Vapi.
  
![Erste Einstellungen des Transcribers](evidence/2026-10-18-vapi-transcriber.png)

**19.10.2026:** Eine frühe Version von Auftrag-Suite für unterschiedliche Dienstleistungsbetriebe.

![Frühe Startseite](evidence/2026-10-19-auftrag-start.png)

**20.10.2026:** Ein erfolgreiches Deployment auf Cloudflare Workers. In dieser Phase plante ich auch die Übertragung der Bestelllogik aus meinem Python-Lernprojekt in Auftrag-Suite mit KI-Unterstützung.

![Terminal mit erfolgreichem Deployment](evidence/2026-10-20-cloudflare-deploy.png)

## November 2026 – Küchenansicht und Adressprüfung

**19.11.2026:** Frühe lokale Küchenansicht mit einer Testbestellung. Kontaktangaben sind verdeckt.

![Küchenansicht mit Testbestellung](evidence/2026-11-19-kuechenansicht.png)

Ein Problem bei telefonischen Bestellungen war die Erkennung regionaler Orts- und Straßennamen. Dafür arbeitete ich mit öffentlichen Kartendaten und einer eigenen Datenbanktabelle.

Die Overpass-Abfrage enthält Ortsname, Postleitzahl und Straße im Umkreis von 25 km.

![Overpass Turbo Abfrage](evidence/2026-11-19-overpass-query.png)

**Datenquelle:** © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL. Es wird nur ein kleiner Bildausschnitt gezeigt, kein Datensatz bereitgestellt.

Der CSV-Import in Supabase zeigte 7.037 Zeilen an. Ein weiterer archivierter Screenshot bestätigt anschließend 7.037 Datensätze in der Tabelle. Das sind keine 7.037 vollständigen oder eindeutigen Lieferadressen.

![CSV-Import in Supabase](evidence/2026-11-19-csv-import.png)

**21.11.2026:** In Vapi ergänzte ich die Liste der Schlüsselwörter um regionale Ortsnamen, Speisen und Begriffe wie Abholung und Lieferung. Die Einstellungen zeigen einen Entwicklungsschritt; eine bestimmte Erkennungsquote kann daraus nicht abgeleitet werden.

![Erweiterte Liste der Schlüsselwörter in Vapi](evidence/2026-11-21-vapi-keywords.png)

## Heute

[Live-Anwendung und öffentliche Küchenansicht](https://auftrag-suite.vlad-auftrag.workers.dev/) · [Projektbeschreibung, Code und Testergebnisse](../README.md)

Die ursprünglichen Screenshots bleiben unverändert in meinem privaten Archiv. Die Entwicklung wurde mit KI-Werkzeugen unterstützt. Die Bilder ergänzen die Git-Historie, ersetzen sie aber nicht.