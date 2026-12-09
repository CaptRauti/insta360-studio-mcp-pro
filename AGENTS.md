# AGENTS.md — Insta360 Studio MCP Pro

MCP-Server fuer Insta360 Studio (Windows): er liest und schreibt `.insproj`- und
`.insprj`-Projektdaten als JSON, spricht die gRPC-Helfer von Studio an und steuert den
Export-Dialog ueber das Fenster. Oeffentliches Repo `CaptRauti/insta360-studio-mcp-pro`,
MIT. Deutschsprachige Projektarbeit, ASCII-Stil (ae/ue/oes); die im Repo liegenden docs/
bleiben englisch.

## Layout

- `src/` — Node-Quelltext des Servers; `src/server.mjs` ist der Werkzeug-Registrar
- `src/proto/` — aus den Studio-Binaeries recovered `.proto`-Schemas
- `tests/` — `npm test` druckt seine eigene Zahl (`# pass N`); `npm run check` sagt `check clean`
- `research/` — Analyse-Skripte und hergeleitete JSON-Ergebnisse (gehören ins Repo, commit vor Sitzungsende)
- `docs/` — `FEATURE_SURVEY.md`, `INSPRJ_SCHEMA.md`, `INSPROJ_SCHEMA.md`, `DEVELOPMENT_BACKLOG.md`
- `scratch/` und `node_modules/` sind gitignored; die Agenten-Notizen unter `.hermes/` auch
- `README.md` ist das massgeschneiderte Gesicht des Projekts — er bleibt getrackt und muss zum
  gemessenen Stand passen

## Messregeln

- Ein Werkzeug gilt als getestet, wenn das Artefakt auf der Platte liegt, nicht wenn ein
  Statuscode schoen aussah. "Silence is not success" — Antwort gegen das Artefakt pruefen.
- Eine Zahl aus Tests oder Tool-Registry wird frisch aus dem Kommando gelesen, nie aus dem
  Gedraechtnis zitiert; steht sie bereits in einem Dokument, das gerade angefasst wird, wird sie
  im selben Commit berichtigt.
- Was nicht gemessen ist, steht als "nicht gemessen" da — nicht als funktioniert.
- Vor jedem gRPC-Aufruf: `discoverExporter()` liefert ein **Objekt** (`{pid, port, ports}`), nicht
  einen Port; das ganze Objekt als Port ergibt `Invalid URL` und sieht aus wie ein Protokollfehler.

## Stehende Projektregeln

- **Planungsdaten bleiben lokal**: diese Datei und `.hermes/plans/` sind nicht committet.
- **Board**: geteiltes Hermes-Kanban `studio-mcp`, eine Karte je Arbeitsblock, Karten geparkt;
  Bearbeiten nach Zuruf. Kartenstand pruefen, bevor in ein laufendes Setup gegriffen wird, und
  `git rev-list --count origin/main..HEAD` — ungeplante lokale Commits sind ein Signal.
- **Statusfortschreibung**: Vault-Notiz `Insta360_Studio_MCP_Pro_Projektstand.md` bei jedem
  Release und jedem Fix-Commit (Version, Commit, Tests, geaenderte Werkzeuge, offene Punkte).
- **Git-Flow**: `main`, ein Commit pro Task, `github-pr-workflow` fuer Landungen.
- **Vor schreibenden Aktionen** pruefen, ob Studio laeuft: Studio haelt seine Dateien im Gedraechtnis
  und schreibt sie beim Exit zurueck (`pro.insproj`, `startup.ini`, `.insprj`) — Reihenfolge ist
  stoppen → editieren → starten. Ein Studio-Neustart ist ein Eingriff ins Setup des Operators und wird
  vorher gefragt.
- **Quiet mode ist Standard** (`INSTA360_QUIET`): kein Fokus, kein Zeiger, kein Fensterverschieben.
- **Sitzungen**: Projektarbeit in Sitzungen mit dem Anfang `Studio MCP ...` (`/new Studio MCP
  <thema>`); Wiederfinden per `session_search` oder `/resume`.
- Neue Werkzeuge sind erst sichtbar, wenn der MCP-Server neu gestartet ist; ein laufender Server
  bedient den Code, mit dem er gestartet wurde — ein A/B ueber das live Tool testet still die alte
  Implementation.
