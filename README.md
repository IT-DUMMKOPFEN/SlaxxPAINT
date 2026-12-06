<p align="center"><img src="design/logo-512.png" width="160" alt="SlaxxPAINT"></p>

<h1 align="center">SlaxxPAINT</h1>
<p align="center"><b>Malprogramm für Malen, Pixel-Art, Animation und Fotobearbeitung · Paint program for painting, pixel art, animation and photo editing</b><br>macOS (Apple Silicon) · Windows · Linux (AppImage / .deb)<br><i>Done by IT-DUMMKOPFEN</i></p>

---

## 🇩🇪 Deutsch

### Download
Die fertigen Programme findest du unter **[Releases](https://github.com/IT-DUMMKOPFEN/SlaxxPAINT/releases)**:

| System | Datei |
|---|---|
| macOS (Apple Silicon M1–M4) | `SlaxxPAINT-x.y.z-macOS-AppleSilicon.dmg` |
| Windows 10/11 | `SlaxxPAINT-x.y.z-Windows-Setup.exe` (Installer) oder `…-Portable.exe` |
| Linux | `SlaxxPAINT-x.y.z-Linux-x86_64.AppImage` oder `…-Linux-amd64.deb` |

**macOS:** DMG öffnen, SlaxxPAINT in „Programme“ ziehen. Weil die App nicht von Apple notarisiert ist, einmalig im Terminal:
```
xattr -cr /Applications/SlaxxPAINT.app
```
**Linux:** `chmod +x SlaxxPAINT-*.AppImage` und starten (ggf. wird `libfuse2` benötigt) – oder das .deb-Paket installieren.

### Funktionen
- **Moderne Oberfläche** mit Tag- und Nachtmodus, Deutsch & Englisch, **einfacher und erweiterter Modus**, Tooltips nach 2 Sekunden, mehrere Bilder als Reiter, frei belegbare Tastenkürzel
- **Pinsel-Engine** mit Drucksensitivität (Grafiktablett), Glättung, Papierstruktur und Vorlagen: Bleistift, Tusche, Kalligrafie, Marker, Airbrush, Spraydose, Kohle, Kreide, Aquarell, Öl (mischt Farben), Mischer – eigene Pinsel speicherbar
- **Symmetrie**: horizontal, vertikal, beide Achsen, radial (Mandala)
- **Pixel-Art** (nach Aseprite): Pixel-Stift mit Pixel-Perfect, Pixelraster, Raster, Kachel-Vorschau, Formen und Füllen ohne Kantenglättung, Paletten (C64, NES, Game Boy, PICO-8, CGA/EGA, ZX Spectrum, Sweetie 16 …), Farbreduktion mit Floyd-Steinberg/Bayer-Dithering
- **Animation**: Frames, Dauer pro Frame, Zwiebelschalen, Abspielen, Export als GIF, Spritesheet oder PNG-Sequenz
- **Ebenen**: Gruppen, Deckkraft, 17 Mischmodi, Ebenenmasken, Schnittmasken, Transparenz sperren, Zusammenfügen
- **Auswahl**: Rechteck, Ellipse, Lasso, Polygon, Zauberstab, Farbbereich, weiche Kante, vergrößern/verkleinern, Schnellmaske
- **Werkzeuge**: Verschieben, Transformieren (skalieren, drehen, spiegeln, Perspektive), Freistellen mit Seitenverhältnissen, Füllen, Verlauf, Linie/Rechteck/Ellipse, Text, Pipette
- **Retusche**: Kopierstempel, Reparaturpinsel, Rote Augen, Wischfinger, Weichzeichner, Scharfzeichner, Abwedler, Nachbelichter, Schwamm
- **Fotobearbeitung** mit Live-Vorschau: Helligkeit/Kontrast, Tonwertkorrektur, Gradationskurven, Farbton/Sättigung, Farbbalance, Belichtung, Weißabgleich, Dynamik, Schwarzweiß, Sepia, Tontrennung, Schwellenwert, Auto-Korrekturen
- **Filter**: Gaußscher Weichzeichner, Bewegungsunschärfe, Unscharf maskieren, Rauschen hinzufügen/entfernen, Vignette, Leuchten, Verpixeln, Ölfarbe, Relief, Kanten finden
- **Bild**: Bildgröße (Pixel, Bikubisch, Lanczos), Arbeitsfläche, drehen/begradigen, spiegeln, zuschneiden, Ränder entfernen
- **Dateien**: Öffnen von SLXP, PNG, JPEG, WebP, GIF (animiert), BMP, ICO, TIFF, TGA, ORA (Krita/MyPaint), PSD (mit Ebenen) · Export als PNG, JPEG, WebP, GIF, BMP, TIFF, TGA, ICO, ORA · eigenes Format **.slxp** mit allen Ebenen, Masken und Frames · automatische Sicherung
- **Hilfe** (DE/EN), Tastenkürzel-Übersicht, **Geschichte der Malprogramme**, Info-Seite mit allen Lizenzen

### Selbst bauen
Benötigt Rust, Node.js und unter Linux die WebKitGTK-Pakete (siehe Workflow).
```
npm install
npm run dev          # starten
npm run build        # App bauen
npm run serve        # nur die Oberfläche im Browser testen (http://localhost:8123)
```
Die GitHub-Action `.github/workflows/build.yml` baut bei jedem Tag `v*` alle drei Versionen und legt sie als Release ab.

Technik: **Tauri 2** (Rust) + eigene Mal-Engine in JavaScript (Canvas, ohne weitere Bibliotheken) – darum ist die App sehr klein.

---

## 🇬🇧 English

### Download
Get the ready-to-run programs from **[Releases](https://github.com/IT-DUMMKOPFEN/SlaxxPAINT/releases)** (macOS Apple Silicon DMG, Windows installer/portable EXE, Linux AppImage/.deb).

**macOS:** open the DMG and drag SlaxxPAINT to “Applications”. The app isn't notarized by Apple, so run once in Terminal: `xattr -cr /Applications/SlaxxPAINT.app`
**Linux:** `chmod +x SlaxxPAINT-*.AppImage` and start it (some systems need `libfuse2`) – or install the .deb package.

### Features
Modern UI with day/night mode, German/English, simple and advanced mode, 2-second tooltips, tabs and customizable shortcuts · pressure-sensitive brush engine with smoothing, paper grain and presets (pencil, ink, calligraphy, marker, airbrush, spray, charcoal, chalk, watercolor, oil, blender) and custom brushes · symmetry (incl. radial) · pixel art with pixel-perfect pencil, pixel grid, tiled preview, retro palettes and dithering · animation with frames, onion skin, GIF/sprite sheet/PNG sequence export · layers with groups, 17 blend modes, masks, clipping masks, alpha lock · selections incl. magic wand, color range, quick mask · move/transform/perspective/crop · retouching (clone, heal, red eye, smudge, blur, sharpen, dodge, burn, sponge) · photo adjustments with live preview (levels, curves, hue/saturation, color balance, exposure, white balance, vibrance, B&W …) · filters · open SLXP/PNG/JPEG/WebP/GIF/BMP/ICO/TIFF/TGA/ORA/PSD, export PNG/JPEG/WebP/GIF/BMP/TIFF/TGA/ICO/ORA · autosave · built-in help, shortcut list, history of paint programs and license page.

### Build
```
npm install
npm run dev
npm run build
```

### License
GPL-3.0-or-later – see [LICENSE](LICENSE).
