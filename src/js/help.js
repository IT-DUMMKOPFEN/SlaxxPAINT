// SlaxxPAINT – help, shortcut list, history of paint programs, about / licenses
import { el } from './util.js';
import { t, getLang } from './i18n.js';
import { modal } from './ui/dialogs.js';
import { actions, keyOf, displayKey } from './ui/actions.js';
import { app } from './app.js';

const HELP = {
  de: [
    ['start', 'Erste Schritte', `
      <p>Willkommen bei <b>SlaxxPAINT</b> – einem Malprogramm für Zeichnen und Malen, Pixel-Grafik mit Animation und Fotobearbeitung.</p>
      <ol>
        <li><b>Neues Bild</b> (Strg+N) anlegen – wähle eine Vorlage, z. B. „Full HD“ zum Malen oder „Pixel 32 × 32“ für Pixel-Art. Oder ein Bild <b>öffnen</b> (Strg+O) bzw. einfach ins Fenster ziehen.</li>
        <li>Links ein <b>Werkzeug</b> wählen. Werkzeuge mit kleinem Dreieck haben Varianten – <b>rechte Maustaste</b> oder lange drücken.</li>
        <li>Oben in der <b>Optionsleiste</b> stellst du Größe, Deckkraft usw. ein.</li>
        <li>Rechts wählst du die <b>Farbe</b> und arbeitest mit <b>Ebenen</b>.</li>
        <li><b>Speichern</b> (Strg+S) als <code>.slxp</code> behält alle Ebenen und Frames. <b>Exportieren</b> (Strg+Umschalt+E) erzeugt PNG, JPEG, GIF usw.</li>
      </ol>
      <p class="tip">Tipp: Über <b>Ansicht → Erweiterter Modus</b> kannst du zwischen einer einfachen und einer erweiterten Oberfläche umschalten.</p>`],
    ['ui', 'Oberfläche & Ansicht', `
      <ul>
        <li><b>Zoomen:</b> Strg + Mausrad, Trackpad-Zoom, + / – oder Strg+0 (einpassen), Strg+1 (100 %).</li>
        <li><b>Verschieben:</b> Leertaste gedrückt halten und ziehen, mittlere Maustaste oder Mausrad.</li>
        <li><b>Ansicht drehen:</b> Tasten 4 / 6, zurücksetzen mit 5. Leertaste + Umschalt + Ziehen dreht frei. <b>Spiegeln</b> der Ansicht im Menü Ansicht – praktisch zum Prüfen von Proportionen.</li>
        <li><b>Tab</b> blendet alle Bedienfelder aus. <b>Tag-/Nachtmodus</b> über das Sonnen-/Mondsymbol oben rechts.</li>
        <li>Mehrere Bilder öffnen sich als <b>Reiter</b> über der Arbeitsfläche.</li>
        <li>Fährst du 2 Sekunden über einen Knopf, erscheint ein <b>Hinweis</b>.</li>
      </ul>`],
    ['tools', 'Werkzeuge', `
      <table class="help-tbl">
        <tr><td><b>Verschieben (V)</b></td><td>Ebene oder Auswahlinhalt verschieben. Strg+Klick wählt die Ebene unter dem Mauszeiger, Alt zieht eine Kopie. Pfeiltasten verschieben pixelgenau.</td></tr>
        <tr><td><b>Auswahl (M)</b></td><td>Rechteck, Ellipse, Lasso, Polygon-Lasso. Umschalt = hinzufügen, Alt = abziehen. In die Auswahl klicken und ziehen verschiebt die Auswahlkante.</td></tr>
        <tr><td><b>Zauberstab (W)</b></td><td>Wählt ähnliche Farben aus (Toleranz). „Farbbereich“ wählt alle passenden Pixel im ganzen Bild.</td></tr>
        <tr><td><b>Freistellen (C)</b></td><td>Rahmen ziehen, Seitenverhältnis wählen, mit Enter anwenden.</td></tr>
        <tr><td><b>Transformieren (Strg+T)</b></td><td>Skalieren an den Ecken (Umschalt = Proportionen), Drehen außerhalb des Rahmens, <b>Strg</b> an einer Ecke = Perspektive/Verzerren. Enter übernimmt, Esc bricht ab.</td></tr>
        <tr><td><b>Pinsel (B)</b></td><td>Mit Pinsel-Vorlagen: Bleistift, Tusche, Kalligrafie, Marker, Airbrush, Spray, Kohle, Kreide, Aquarell, Öl (mischt Farbe) und Mischer. Alt+Klick nimmt eine Farbe auf, Umschalt+Klick zieht eine gerade Linie.</td></tr>
        <tr><td><b>Pixel-Stift (N)</b></td><td>Exakte Pixel ohne Kantenglättung, mit „Pixel-Perfect“ für saubere 1-Pixel-Linien. Rechte Maustaste malt mit der Hintergrundfarbe.</td></tr>
        <tr><td><b>Radierer (E)</b></td><td>Weich oder als Pixel-Radierer.</td></tr>
        <tr><td><b>Füllen / Verlauf (G)</b></td><td>Fülleimer mit Toleranz, Verläufe linear, radial, gespiegelt und kreisförmig.</td></tr>
        <tr><td><b>Formen (U)</b></td><td>Linie, Rechteck, Ellipse – mit oder ohne Kantenglättung. Umschalt = Quadrat/Kreis/45°, Alt = vom Mittelpunkt.</td></tr>
        <tr><td><b>Text (T)</b></td><td>Klicken, Text eingeben, Schrift wählen, mit der Maus verschieben und übernehmen. Der Text kommt auf eine neue Ebene.</td></tr>
        <tr><td><b>Wischfinger, Weichzeichner, Schärfen (R)</b></td><td>Verwischt, glättet oder schärft beim Malen.</td></tr>
        <tr><td><b>Abwedeln, Nachbelichten, Schwamm (O)</b></td><td>Hellt auf, dunkelt ab bzw. verändert die Sättigung – getrennt für Tiefen, Mitteltöne und Lichter.</td></tr>
        <tr><td><b>Kopierstempel, Reparatur, Rote Augen (S / J)</b></td><td>Alt+Klick legt die Quelle fest, dann darüber malen. Der Reparaturpinsel passt die Farbe an die Umgebung an.</td></tr>
        <tr><td><b>Pipette (I)</b></td><td>Farbe aufnehmen (rechte Maustaste = Hintergrundfarbe).</td></tr>
      </table>
      <p class="tip">Pinselgröße mit <b>[</b> und <b>]</b>, Härte mit Umschalt+[ / ]. Die <b>Symmetrie</b> (horizontal, vertikal, beides, radial) stellst du in der Optionsleiste der Malwerkzeuge ein.</p>`],
    ['layers', 'Ebenen & Masken', `
      <ul>
        <li>Neue Ebene: Strg+Umschalt+N. Gruppe: Strg+G. Reihenfolge per Ziehen ändern – auch in Gruppen hinein.</li>
        <li><b>Deckkraft</b> und <b>Mischmodus</b> (Multiplizieren, Negativ multiplizieren, Überlagern, …) oben im Ebenen-Bedienfeld.</li>
        <li><b>Sperren:</b> ganze Ebene, nur Transparenz (malt nur auf vorhandene Pixel) oder als <b>Schnittmaske</b> an die Ebene darunter.</li>
        <li><b>Ebenenmaske:</b> Schwarz versteckt, Weiß zeigt. Auf das Masken-Vorschaubild klicken, um die Maske zu bearbeiten. Umschalt+Klick schaltet sie aus.</li>
        <li>Alt+Klick auf das Auge zeigt nur diese Ebene.</li>
        <li><b>Bilder auf das Ebenen-Bedienfeld ziehen</b> fügt jedes Bild als neue Ebene hinzu.</li>
        <li>Strg+J: Auswahl auf neue Ebene kopieren. Strg+E: mit der Ebene darunter zusammenfügen.</li>
      </ul>`],
    ['select', 'Auswahlen', `
      <ul>
        <li>Alles auswählen: Strg+A. Aufheben: Strg+D. Umkehren: Strg+Umschalt+I.</li>
        <li>Menü <b>Auswahl</b>: weiche Kante, vergrößern, verkleinern, Rand, aus Ebenentransparenz.</li>
        <li><b>Schnellmaske (Q):</b> Die Auswahl wird rot angezeigt und kann mit allen Malwerkzeugen bemalt werden (Weiß = auswählen, Schwarz = abwählen). Nochmals Q beendet den Modus.</li>
        <li>Fast alle Werkzeuge und Filter wirken nur innerhalb der Auswahl.</li>
      </ul>`],
    ['colors', 'Farben & Paletten', `
      <ul>
        <li>Farbrad: außen der Farbton, innen Sättigung und Helligkeit. Darunter HSV- oder RGB-Regler und der Hex-Wert.</li>
        <li>X tauscht Vorder- und Hintergrundfarbe, D setzt Schwarz/Weiß.</li>
        <li><b>Paletten</b> (viele von lospec.com): Computer (C64, VIC-20, Amstrad CPC, ZX Spectrum, MSX, Apple II, Atari, CGA …), Spielkonsolen (NES, Game Boy, Intellivision, PICO-8 …) und Künstler-Paletten mit 8, 16, 32 und 64 Farben. Eigene Paletten laden/speichern (GIMP .gpl, JASC .pal, .hex) oder aus dem Bild erzeugen. Alt+Klick entfernt eine Farbe.</li>
        <li><b>Bild → Farben reduzieren</b> wandelt in eine Palette um – mit Floyd-Steinberg- oder Bayer-Dithering.</li>
      </ul>`],
    ['pixel', 'Pixel-Art', `
      <ul>
        <li>Pinsel-Vorlage <b>„Pixelart“</b> (1 Pixel, ohne Kantenglättung), Pixel-Stift mit „Pixel-Perfect“, Pixel-Radierer, Formen und Fülleimer ohne Kantenglättung.</li>
        <li>Ab 800 % Zoom erscheint das <b>Pixelraster</b>. Zusätzlich gibt es ein einstellbares <b>Raster</b> (Ansicht → Raster-Einstellungen).</li>
        <li><b>Kachel-Vorschau</b> (Ansicht) zeigt das Bild 3×3 wiederholt – ideal für nahtlose Texturen.</li>
        <li><b>Symmetrie</b> spiegelt jeden Strich.</li>
        <li>Pixelgenau vergrößern: Bild → Pixel-Skalierung (×2, ×3, ×4). Beim Export kannst du zusätzlich hochskalieren.</li>
      </ul>`],
    ['anim', 'Animation', `
      <ul>
        <li>Unten die <b>Zeitleiste</b> aufklappen (Umschalt+T). Neuer Frame: Alt+N, Frame duplizieren: Alt+D.</li>
        <li>Jeder Frame hat eine eigene Dauer in Millisekunden (oder „Alle“ für jeden Frame).</li>
        <li><b>Zwiebelschalen</b> (Alt+O) zeigen vorherige Frames rot und folgende blau durchscheinend.</li>
        <li>Abspielen mit Enter, vor/zurück mit , und .</li>
        <li>Export als animiertes <b>GIF</b> – aus den Frames oder aus den <b>Ebenen</b> (jede Ebene ein Bild), mit Anzeigedauer und Endlosschleife – als <b>Spritesheet</b> oder als <b>PNG-Sequenz</b> (ZIP).</li>
      </ul>`],
    ['photo', 'Fotobearbeitung', `
      <ul>
        <li>Menü <b>Farben</b>: Helligkeit/Kontrast, Tonwertkorrektur, Gradationskurven, Farbton/Sättigung, Farbbalance, Belichtung, Weißabgleich, Dynamik, Schwarzweiß, Sepia, Tontrennung, Schwellenwert und automatische Korrekturen.</li>
        <li>Menü <b>Filter</b>: Gaußscher Weichzeichner, Bewegungsunschärfe, Unscharf maskieren, Rauschen hinzufügen/entfernen, Vignette, Leuchten, Verpixeln, Ölfarbe, Relief, Kanten finden. Strg+F wiederholt den letzten Filter.</li>
        <li>Alle Dialoge zeigen eine <b>Live-Vorschau</b> direkt im Bild.</li>
        <li>Retusche mit Kopierstempel, Reparaturpinsel, Rote-Augen-Werkzeug, Abwedeln und Nachbelichten.</li>
        <li>Bild → Drehen (frei) mit „Zuschneiden“ begradigt schiefe Fotos.</li>
      </ul>`],
    ['files', 'Dateien', `
      <ul>
        <li><b>Öffnen:</b> SLXP, PNG, JPEG, WebP, GIF (auch animiert), BMP, ICO, TIFF, TGA, OpenRaster (Krita/MyPaint) und Photoshop PSD (8-Bit-RGB, mit Ebenen und Gruppen).</li>
        <li><b>Speichern:</b> SLXP (eigenes Format mit allen Ebenen, Masken und Frames).</li>
        <li><b>Exportieren:</b> PNG, JPEG, WebP (verlustfrei), GIF, BMP, TIFF, TGA, ICO, ORA.</li>
        <li>Ungespeicherte Bilder werden alle 2 Minuten automatisch gesichert und nach einem Absturz zur Wiederherstellung angeboten.</li>
      </ul>`],
  ],
  en: [
    ['start', 'Getting started', `
      <p>Welcome to <b>SlaxxPAINT</b> – a paint program for drawing and painting, pixel art with animation and photo editing.</p>
      <ol>
        <li>Create a <b>new image</b> (Ctrl+N) – pick a preset such as “Full HD” for painting or “Pixel 32 × 32” for pixel art. Or <b>open</b> an image (Ctrl+O) or simply drop it on the window.</li>
        <li>Pick a <b>tool</b> on the left. Tools with a small triangle have variants – use the <b>right mouse button</b> or a long press.</li>
        <li>The <b>options bar</b> at the top holds size, opacity and so on.</li>
        <li>Choose your <b>color</b> and work with <b>layers</b> on the right.</li>
        <li><b>Save</b> (Ctrl+S) as <code>.slxp</code> to keep all layers and frames. <b>Export</b> (Ctrl+Shift+E) creates PNG, JPEG, GIF and more.</li>
      </ol>
      <p class="tip">Tip: <b>View → Advanced mode</b> switches between a simple and an advanced interface.</p>`],
    ['ui', 'Interface & view', `
      <ul>
        <li><b>Zoom:</b> Ctrl + mouse wheel, trackpad pinch, + / – or Ctrl+0 (fit), Ctrl+1 (100 %).</li>
        <li><b>Pan:</b> hold Space and drag, middle mouse button or mouse wheel.</li>
        <li><b>Rotate the view:</b> keys 4 / 6, reset with 5. Space + Shift + drag rotates freely. <b>Mirror</b> the view in the View menu – great for checking proportions.</li>
        <li><b>Tab</b> hides all panels. <b>Day/night mode</b> via the sun/moon button at the top right.</li>
        <li>Several images open as <b>tabs</b> above the canvas.</li>
        <li>Hover a button for 2 seconds to see a <b>tooltip</b>.</li>
      </ul>`],
    ['tools', 'Tools', `
      <table class="help-tbl">
        <tr><td><b>Move (V)</b></td><td>Move a layer or the selected content. Ctrl+click picks the layer under the cursor, Alt drags a copy. Arrow keys nudge by one pixel.</td></tr>
        <tr><td><b>Select (M)</b></td><td>Rectangle, ellipse, lasso, polygon lasso. Shift = add, Alt = subtract. Drag inside a selection to move its outline.</td></tr>
        <tr><td><b>Magic wand (W)</b></td><td>Selects similar colors (tolerance). “Color range” selects all matching pixels in the whole image.</td></tr>
        <tr><td><b>Crop (C)</b></td><td>Drag a frame, choose an aspect ratio, press Enter.</td></tr>
        <tr><td><b>Transform (Ctrl+T)</b></td><td>Scale with the corners (Shift = keep proportions), rotate outside the frame, <b>Ctrl</b> on a corner = perspective/distort. Enter applies, Esc cancels.</td></tr>
        <tr><td><b>Brush (B)</b></td><td>With presets: pencil, ink, calligraphy, marker, airbrush, spray, charcoal, chalk, watercolor, oil (mixes paint) and blender. Alt+click picks a color, Shift+click draws a straight line.</td></tr>
        <tr><td><b>Pixel pencil (N)</b></td><td>Exact pixels without anti-aliasing, with “pixel perfect” for clean 1-pixel lines. Right mouse button paints with the background color.</td></tr>
        <tr><td><b>Eraser (E)</b></td><td>Soft or as a pixel eraser.</td></tr>
        <tr><td><b>Fill / gradient (G)</b></td><td>Paint bucket with tolerance; linear, radial, reflected and conic gradients.</td></tr>
        <tr><td><b>Shapes (U)</b></td><td>Line, rectangle, ellipse – with or without anti-aliasing. Shift = square/circle/45°, Alt = from center.</td></tr>
        <tr><td><b>Text (T)</b></td><td>Click, type, choose a font, drag to place and apply. The text goes onto a new layer.</td></tr>
        <tr><td><b>Smudge, blur, sharpen (R)</b></td><td>Smear, soften or sharpen while painting.</td></tr>
        <tr><td><b>Dodge, burn, sponge (O)</b></td><td>Lighten, darken or change saturation – for shadows, midtones or highlights.</td></tr>
        <tr><td><b>Clone stamp, healing, red eye (S / J)</b></td><td>Alt+click sets the source, then paint. The healing brush matches the color of the surroundings.</td></tr>
        <tr><td><b>Eyedropper (I)</b></td><td>Pick a color (right mouse button = background color).</td></tr>
      </table>
      <p class="tip">Brush size with <b>[</b> and <b>]</b>, hardness with Shift+[ / ]. <b>Symmetry</b> (horizontal, vertical, both, radial) is in the options bar of the painting tools.</p>`],
    ['layers', 'Layers & masks', `
      <ul>
        <li>New layer: Ctrl+Shift+N. Group: Ctrl+G. Drag to reorder – also into groups.</li>
        <li><b>Opacity</b> and <b>blend mode</b> (multiply, screen, overlay, …) at the top of the layers panel.</li>
        <li><b>Lock:</b> whole layer, transparency only (paint only on existing pixels) or as a <b>clipping mask</b> to the layer below.</li>
        <li><b>Layer mask:</b> black hides, white reveals. Click the mask thumbnail to edit the mask, Shift+click disables it.</li>
        <li>Alt+click on the eye shows only this layer.</li>
        <li><b>Drop images onto the layers panel</b> to add each one as a new layer.</li>
        <li>Ctrl+J: copy selection to a new layer. Ctrl+E: merge with the layer below.</li>
      </ul>`],
    ['select', 'Selections', `
      <ul>
        <li>Select all: Ctrl+A. Deselect: Ctrl+D. Invert: Ctrl+Shift+I.</li>
        <li>The <b>Select</b> menu offers feather, grow, shrink, border and selection from layer transparency.</li>
        <li><b>Quick mask (Q):</b> the selection is shown in red and can be painted with every painting tool (white = select, black = deselect). Press Q again to leave.</li>
        <li>Almost all tools and filters only work inside the selection.</li>
      </ul>`],
    ['colors', 'Colors & palettes', `
      <ul>
        <li>Color wheel: hue outside, saturation and brightness inside. Below are HSV or RGB sliders and the hex value.</li>
        <li>X swaps foreground and background color, D resets to black/white.</li>
        <li><b>Palettes</b> (many from lospec.com): computers (C64, VIC-20, Amstrad CPC, ZX Spectrum, MSX, Apple II, Atari, CGA …), game consoles (NES, Game Boy, Intellivision, PICO-8 …) and artist palettes with 8, 16, 32 and 64 colors. Load/save your own (GIMP .gpl, JASC .pal, .hex) or create one from the image. Alt+click removes a color.</li>
        <li><b>Image → Reduce colors</b> converts to a palette – with Floyd–Steinberg or Bayer dithering.</li>
      </ul>`],
    ['pixel', 'Pixel art', `
      <ul>
        <li>Brush preset <b>“Pixelart”</b> (1 pixel, no anti-aliasing), pixel pencil with “pixel perfect”, pixel eraser, shapes and fill without anti-aliasing.</li>
        <li>From 800 % zoom the <b>pixel grid</b> appears. There is also a configurable <b>grid</b> (View → Grid settings).</li>
        <li><b>Tiled preview</b> (View) repeats the image 3×3 – ideal for seamless textures.</li>
        <li><b>Symmetry</b> mirrors every stroke.</li>
        <li>Pixel-exact enlarging: Image → Pixel scaling (×2, ×3, ×4). You can also upscale when exporting.</li>
      </ul>`],
    ['anim', 'Animation', `
      <ul>
        <li>Open the <b>timeline</b> at the bottom (Shift+T). New frame: Alt+N, duplicate frame: Alt+D.</li>
        <li>Each frame has its own duration in milliseconds (or “All” for every frame).</li>
        <li><b>Onion skin</b> (Alt+O) shows previous frames in red and following frames in blue.</li>
        <li>Play with Enter, step with , and .</li>
        <li>Export as animated <b>GIF</b> – from the frames or from the <b>layers</b> (one image per layer), with display time and looping – as <b>sprite sheet</b> or <b>PNG sequence</b> (ZIP).</li>
      </ul>`],
    ['photo', 'Photo editing', `
      <ul>
        <li><b>Colors</b> menu: brightness/contrast, levels, curves, hue/saturation, color balance, exposure, white balance, vibrance, black & white, sepia, posterize, threshold and automatic corrections.</li>
        <li><b>Filter</b> menu: Gaussian blur, motion blur, unsharp mask, add/reduce noise, vignette, glow, pixelate, oil paint, emboss, find edges. Ctrl+F repeats the last filter.</li>
        <li>All dialogs show a <b>live preview</b> right in the image.</li>
        <li>Retouch with clone stamp, healing brush, red eye tool, dodge and burn.</li>
        <li>Image → Rotate (free) with “crop” straightens tilted photos.</li>
      </ul>`],
    ['files', 'Files', `
      <ul>
        <li><b>Open:</b> SLXP, PNG, JPEG, WebP, GIF (also animated), BMP, ICO, TIFF, TGA, OpenRaster (Krita/MyPaint) and Photoshop PSD (8-bit RGB with layers and groups).</li>
        <li><b>Save:</b> SLXP (own format with all layers, masks and frames).</li>
        <li><b>Export:</b> PNG, JPEG, WebP (lossless), GIF, BMP, TIFF, TGA, ICO, ORA.</li>
        <li>Unsaved images are backed up every 2 minutes and offered for recovery after a crash.</li>
      </ul>`],
  ],
};

const HISTORY = {
  de: [
    ['1963', 'Sketchpad', 'Ivan Sutherland zeichnet am MIT mit einem Lichtgriffel direkt auf einen Bildschirm – der Urahn aller grafischen Programme und Benutzeroberflächen.'],
    ['1973', 'SuperPaint', 'Richard Shoup entwickelt bei Xerox PARC eines der ersten Malprogramme mit Bildspeicher (Framebuffer): Pixel werden gemalt und sofort angezeigt.'],
    ['1975–77', 'NYIT Paint', 'Alvy Ray Smith schreibt am New York Institute of Technology „Paint“. Zusammen mit Ed Catmull entsteht dort das Konzept des Alphakanals für Transparenz.'],
    ['1981', 'Quantel Paintbox', 'Ein teures Profisystem für Fernsehgrafik – es prägte Senderlogos und Musikvideos der 80er.'],
    ['1983', 'KoalaPainter', 'Mit dem Grafiktablett KoalaPad kommt digitales Malen auf Heimcomputer wie den Commodore 64 und den Apple II.'],
    ['1984', 'MacPaint', 'Bill Atkinson schreibt MacPaint für den ersten Macintosh. Lasso, Fülleimer und Werkzeugleiste werden zum Vorbild für fast alle späteren Programme.'],
    ['1985', 'Deluxe Paint', 'Dan Silva entwickelt für Electronic Arts auf dem Amiga das Pixel-Programm schlechthin – mit Farbzyklen, Pinseln aus Bildteilen und später Animation. Unzählige Spielegrafiken entstanden damit.'],
    ['1985', 'Paint (Windows)', 'Mit Windows 1.0 erscheint „Paint“ (Paintbrush), lizenziert von ZSofts PC Paintbrush. Für viele der erste Kontakt mit einem Malprogramm.'],
    ['1990', 'Adobe Photoshop', 'Thomas und John Knoll entwickeln Photoshop, Adobe veröffentlicht 1990 die Version 1.0 für den Mac. Ebenen kommen 1994 mit Version 3.0 hinzu.'],
    ['1991', 'Fractal Design Painter', 'Mark Zimmer und Tom Hedges simulieren echte Malmittel wie Öl, Aquarell und Kohle. Das Programm heißt heute Corel Painter.'],
    ['1996', 'GIMP', 'Die Studenten Spencer Kimball und Peter Mattis starten an der Universität Berkeley das freie Bildbearbeitungsprogramm GIMP. Dafür entsteht das Toolkit GTK, auf dem später auch GNOME aufbaut.'],
    ['ab 1998', 'Krita', 'Im KDE-Projekt beginnt die Arbeit an einem Malprogramm, das seit 2002 Krita heißt und sich später ganz auf digitales Malen spezialisiert.'],
    ['2001', 'Aseprite', 'David Capello startet den „Allegro Sprite Editor“, aus dem Aseprite wird – heute ein Standard für Pixel-Art und Sprite-Animation.'],
    ['2004', 'Paint.NET', 'Als Studentenprojekt an der Washington State University entsteht ein schlanker, kostenloser Bildeditor für Windows.'],
    ['2005', 'MyPaint', 'Martin Renold entwickelt MyPaint mit unendlicher Leinwand und einer besonders natürlichen Pinsel-Engine. Die Bibliothek libmypaint nutzen später auch GIMP und Krita.'],
    ['2010', 'Inhaltsbasiertes Füllen', 'Photoshop CS5 entfernt Objekte und füllt die Lücke automatisch – ein Vorbote der KI-Werkzeuge.'],
    ['2011', 'Procreate', 'Auf dem iPad wird digitales Malen mobil; mit dem Apple Pencil ab 2015 noch beliebter.'],
    ['2023', 'Generative KI', 'Programme wie Photoshop erzeugen Bildteile per Texteingabe („Generative Fill“).'],
    ['2026', 'SlaxxPAINT', 'Von IT-DUMMKOPFEN: Malen, Pixel-Art mit Animation und Fotobearbeitung in einer schlanken, freien App für macOS, Windows und Linux.'],
  ],
  en: [
    ['1963', 'Sketchpad', 'At MIT, Ivan Sutherland draws directly on a screen with a light pen – the ancestor of all graphics programs and graphical user interfaces.'],
    ['1973', 'SuperPaint', 'Richard Shoup builds one of the first paint programs with a frame buffer at Xerox PARC: pixels are painted and shown immediately.'],
    ['1975–77', 'NYIT Paint', 'Alvy Ray Smith writes “Paint” at the New York Institute of Technology. Together with Ed Catmull he develops the alpha channel concept for transparency there.'],
    ['1981', 'Quantel Paintbox', 'An expensive professional system for TV graphics – it shaped station logos and music videos of the 80s.'],
    ['1983', 'KoalaPainter', 'Together with the KoalaPad tablet, digital painting reaches home computers like the Commodore 64 and the Apple II.'],
    ['1984', 'MacPaint', 'Bill Atkinson writes MacPaint for the first Macintosh. Lasso, paint bucket and tool palette become the model for almost every later program.'],
    ['1985', 'Deluxe Paint', 'Dan Silva creates the pixel program for Electronic Arts on the Amiga – with color cycling, brushes made from image parts and later animation. Countless game graphics were made with it.'],
    ['1985', 'Paint (Windows)', 'Windows 1.0 ships with “Paint” (Paintbrush), licensed from ZSoft’s PC Paintbrush. For many people it was their first paint program.'],
    ['1990', 'Adobe Photoshop', 'Thomas and John Knoll develop Photoshop; Adobe releases version 1.0 for the Mac in 1990. Layers arrive with version 3.0 in 1994.'],
    ['1991', 'Fractal Design Painter', 'Mark Zimmer and Tom Hedges simulate real media like oil, watercolor and charcoal. Today the program is called Corel Painter.'],
    ['1996', 'GIMP', 'Students Spencer Kimball and Peter Mattis start the free image editor GIMP at UC Berkeley. The GTK toolkit is created for it – later the base of GNOME.'],
    ['from 1998', 'Krita', 'Work on a paint program begins in the KDE project; it has been called Krita since 2002 and later focuses fully on digital painting.'],
    ['2001', 'Aseprite', 'David Capello starts the “Allegro Sprite Editor”, which becomes Aseprite – today a standard for pixel art and sprite animation.'],
    ['2004', 'Paint.NET', 'A student project at Washington State University becomes a lean, free image editor for Windows.'],
    ['2005', 'MyPaint', 'Martin Renold develops MyPaint with an infinite canvas and a very natural brush engine. Its library libmypaint is later used by GIMP and Krita too.'],
    ['2010', 'Content-aware fill', 'Photoshop CS5 removes objects and fills the gap automatically – a forerunner of AI tools.'],
    ['2011', 'Procreate', 'Digital painting goes mobile on the iPad – even more popular with the Apple Pencil from 2015.'],
    ['2023', 'Generative AI', 'Programs like Photoshop create image parts from a text prompt (“Generative Fill”).'],
    ['2026', 'SlaxxPAINT', 'By IT-DUMMKOPFEN: painting, pixel art with animation and photo editing in one lean, free app for macOS, Windows and Linux.'],
  ],
};

function bigWindow(title, sections, active = 0) {
  const nav = el('div', { class: 'help-nav' });
  const content = el('div', { class: 'help-content' });
  const show = (i) => {
    [...nav.children].forEach((b, j) => b.classList.toggle('on', i === j));
    content.innerHTML = `<h2>${sections[i][1]}</h2>` + sections[i][2];
    content.scrollTop = 0;
  };
  sections.forEach((s, i) => { const b = el('button', {}, s[1]); b.onclick = () => show(i); nav.append(b); });
  show(active);
  return modal({ title, body: el('div', { class: 'help-win' }, nav, content), buttons: [], cls: 'big' });
}

export function showHelp(section = 'start') {
  const list = HELP[getLang()] || HELP.de;
  const sc = [...list, ['keys', t('a.shortcutList'), shortcutTable()], ['hist', t('a.paintHistory'), historyHtml()], ['about', t('a.about'), aboutHtml()]];
  bigWindow(t('a.help'), sc, Math.max(0, sc.findIndex((s) => s[0] === section)));
}
export function showShortcuts() { showHelp('keys'); }
export function showHistory() { showHelp('hist'); }
export function showAbout() { showHelp('about'); }

function shortcutTable() {
  const rows = Object.keys(actions).filter((id) => keyOf(id)).map((id) => [t(actions[id].label), displayKey(keyOf(id))]);
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return `<p>${t('help.keysIntro')}</p><table class="help-tbl keys">${rows.map(([a, k]) => `<tr><td>${a}</td><td><kbd>${k}</kbd></td></tr>`).join('')}</table>`;
}
function historyHtml() {
  const list = HISTORY[getLang()] || HISTORY.de;
  return `<p>${t('help.histIntro')}</p><div class="timeline-hist">${list.map(([y, n, d]) => `<div class="th-item"><div class="th-year">${y}</div><div class="th-body"><b>${n}</b><p>${d}</p></div></div>`).join('')}</div>`;
}
function aboutHtml() {
  return `
    <div class="about-head"><img src="assets/logo-256.png" alt="SlaxxPAINT"><div><h3>SlaxxPAINT ${app.version}</h3><p>${t('about.tagline')}</p><p class="done">Done by <b>IT-DUMMKOPFEN</b></p>
    <p><a href="https://github.com/IT-DUMMKOPFEN/SlaxxPAINT" target="_blank">github.com/IT-DUMMKOPFEN/SlaxxPAINT</a></p></div></div>
    <h3>${t('about.license')}</h3>
    <p>${t('about.gpl')}</p>
    <h3>${t('about.thirdParty')}</h3>
    <table class="help-tbl">
      <tr><td><b>Tauri 2</b></td><td>MIT / Apache-2.0 – tauri.app</td></tr>
      <tr><td><b>tauri-plugin-dialog</b> (rfd)</td><td>MIT / Apache-2.0</td></tr>
      <tr><td><b>image</b> (Rust crate, WebP/TIFF/TGA)</td><td>MIT / Apache-2.0</td></tr>
      <tr><td><b>serde, serde_json</b></td><td>MIT / Apache-2.0</td></tr>
      <tr><td><b>WebView2 / WebKit</b></td><td>${t('about.webview')}</td></tr>
    </table>
    <p>${t('about.ownCode')}</p>
    <h3>${t('about.sources')}</h3>
    <ul>
      <li>${t('about.palC64')}</li>
      <li>PICO-8 – Lexaloffle Games</li>
      <li>${t('about.lospec')}</li>
      <li>Sweetie 16 – GrafxKid</li>
      <li>${t('about.palOthers')}</li>
    </ul>`;
}
