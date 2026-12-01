# Inbound — Boston Sports Scores, Stats & News

A single-page, dependency-free dashboard for Boston sports: live scores ticker,
team pages, standings, and interactive charts (win/loss trends, injury return
timelines, etc.) for the Celtics, Red Sox, Patriots, and Bruins.

No backend, no build step, no frameworks — just one self-contained HTML file.

## Running it locally

Since it's a single static file, you have two options:

**Option 1 — just open it**
Double-click `index.html`, or open it directly in your browser:
```
open index.html        # macOS
start index.html        # Windows
```

**Option 2 — serve it (recommended, avoids some browser file:// restrictions)**
```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Features

- Live-style scores ticker across teams
- Sticky masthead with team navigation and search
- Light/dark theme support (follows system preference)
- Drag-to-rank favorite teams (saved to local storage)
- Inline SVG data visualizations (win/loss arc, injury timelines, etc.)

## Tech

Vanilla HTML/CSS/JS. Google Fonts (Barlow, Barlow Condensed) loaded via
`<link>`. No external JS dependencies.

## Contributing

Issues and pull requests welcome. Since everything lives in `index.html`,
please try to keep changes focused and note which section (styles, data,
rendering logic) you're touching in the PR description.

## License

MIT — see [LICENSE](LICENSE).
