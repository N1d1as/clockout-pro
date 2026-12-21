import html as htmlmod
import json
import os
import re
import shutil
import sys
import traceback
import zipfile

# ── Konfiguration ──────────────────────────────────────────────
SRC_HTML   = 'src/index.html'
SRC_CSS    = 'src/style.css'
SRC_VENDOR = 'src/vendor.js'
SRC_CORE   = 'src/core.js'
SRC_APP    = 'src/app.js'
OUT_FILE   = 'dist/index.html'

# Firefox-Erweiterung: eigene Quellen in extension/, Ausgabe als
# entpackter Ordner (fuer about:debugging) plus .xpi zum Installieren.
EXT_SRC_DIR = 'extension'
EXT_OUT_DIR = 'dist/firefox'
EXT_XPI     = 'dist/clockout-pro-firefox.xpi'
# Unveraendert aus extension/ uebernommen (manifest.json wird befuellt)
EXT_FILES   = ('popup.html', 'popup.css', 'popup.js', 'icon.svg')
EXT_BINARY  = ('icon-48.png', 'icon-96.png', 'icon-128.png')
# Quellcode-Paket fuer die Pruefung auf addons.mozilla.org: vendor.js ist
# ein eigenes Bundle und handlers.js wird erzeugt, also will Mozilla den
# Quelltext samt Bauanleitung sehen.
SRC_ZIP     = 'dist/clockout-pro-source.zip'
SRC_ZIP_CONTENT = ('build.py', 'readme.md', 'LICENSE',
                   'THIRD-PARTY-LICENSES.md', 'src', 'extension',
                   'store/SOURCE-BUILD.md')

# Add-ons duerfen keinen Fremdcode nachladen. Der markierte Block in
# app.js (YouTube-IFrame-API) wird in der Erweiterung durch diesen Stub
# ersetzt; AudioController faengt die Ablehnung ab.
YT_BEGIN = '// {{YOUTUBE_API}}'
YT_END   = '// {{/YOUTUBE_API}}'
YT_STUB  = ('function ensureYouTubeApi() {\n'
            '  return Promise.reject(\n'
            '    new Error("YouTube ist in der Firefox-Erweiterung nicht verfuegbar"),\n'
            '  );\n'
            '}')
# Die Einstellungen sollen dort nichts anbieten, was nicht funktioniert.
EXT_TEXT_FIXES = (
    ('Link zur .mp3 oder YouTube-URL', 'Link zu einer Audiodatei (z.B. .mp3)'),
    ('z.B. https://youtube.com/watch?v=...', 'z.B. https://example.com/gong.mp3'),
    ('z.B. https://youtu.be/...', 'z.B. https://example.com/fanfare.mp3'),
    # Die CSP im <meta> soll dort keine fremde Skriptquelle nennen.
    ("'unsafe-inline' https://www.youtube.com;", "'unsafe-inline';"),
    (' frame-src https://www.youtube.com;', ''),
)

# Diese Strings werden in index.html gesucht und ersetzt.
# Passt sie an, falls ihr eure eigenen Marker-Kommentare nutzt.
CSS_MARKER    = '<!-- {{STYLE}} -->'
VENDOR_MARKER = '<!-- {{VENDOR}} -->'
CORE_MARKER   = '<!-- {{CORE}} -->'
APP_MARKER    = '<!-- {{APP}} -->'

# Fallback: Einfügen direkt vor </head> bzw. </body> wenn kein Marker gefunden
CSS_FALLBACK    = '</head>'
VENDOR_FALLBACK = '</body>'
CORE_FALLBACK   = '</body>'
APP_FALLBACK    = '</body>'
# ──────────────────────────────────────────────────────────────

# Wird auf True gesetzt, sobald eine Injection nicht am vorgesehenen
# Marker landet. Der Build laeuft dann zwar durch, endet aber mit
# Exit-Code 1 — ein vertippter Marker ist sonst nur eine Zeile
# Konsolenausgabe und schiebt ein kaputtes Bundle nach dist/.
had_warnings = False


def read_file(path: str) -> str:
    """Liest eine Datei robust (BOM-sicher, fehlertolerante Kodierung)."""
    with open(path, 'r', encoding='utf-8-sig', errors='replace') as f:
        return f.read()


def inject(html: str, marker: str, fallback: str, tag: str, content: str) -> str:
    """
    Ersetzt 'marker' in html durch einen <style>- bzw. <script>-Block.
    Falls der Marker fehlt: Einfügen VOR 'fallback'.
    'content' wird nur einmal zusammengebaut, nicht zwischengepuffert.
    """
    global had_warnings

    # Ein "</script>" im Quelltext wuerde den umschliessenden Block
    # vorzeitig beenden und den Rest der Datei als HTML ausliefern.
    closing = '</%s' % tag
    if closing in content:
        raise ValueError(
            'Inhalt enthaelt "%s" und wuerde den Block zerreissen. '
            'Im Quelltext aufteilen (z. B. "<\\/%s").' % (closing, tag)
        )

    block = '<%s>\n%s\n</%s>' % (tag, content, tag)

    if marker in html:
        return html.replace(marker, block, 1)

    if fallback in html:
        had_warnings = True
        print('  [WARN] Marker "%s" fehlt — eingefuegt vor "%s". '
              'Tippfehler im Marker?' % (marker, fallback))
        return html.replace(fallback, '%s\n%s' % (block, fallback), 1)

    had_warnings = True
    print('  [WARN] Weder Marker "%s" noch Fallback "%s" gefunden — '
          'Inhalt wird ans Ende angehaengt.' % (marker, fallback))
    return html + '\n' + block


def build_app() -> int:
    print("Starte ClockOut Build-Prozess...")

    try:
        # 1. HTML-Geruest laden (klein, kein Problem)
        print('  [READ] Lese %s ...' % SRC_HTML)
        html = read_file(SRC_HTML)

        # 2. CSS inline einfuegen (klein)
        print('  [INJECT] Injiziere %s ...' % SRC_CSS)
        css = read_file(SRC_CSS)
        html = inject(html, CSS_MARKER, CSS_FALLBACK, 'style', css)
        del css  # Speicher sofort freigeben

        # 3. vendor.js inline einfuegen
        #    Grosses File → in einem Stueck lesen, aber direkt in den
        #    bereits aufgebauten String einsetzen (kein zweites Kopieren).
        print('  [INJECT] Injiziere %s ... (kann einen Moment dauern)' % SRC_VENDOR)
        vendor = read_file(SRC_VENDOR)
        html = inject(html, VENDOR_MARKER, VENDOR_FALLBACK, 'script', vendor)
        del vendor

        # 4. core.js inline einfuegen (vor app.js, das darauf aufbaut)
        print('  [INJECT] Injiziere %s ...' % SRC_CORE)
        core = read_file(SRC_CORE)
        html = inject(html, CORE_MARKER, CORE_FALLBACK, 'script', core)
        del core

        # 5. app.js inline einfuegen
        print('  [INJECT] Injiziere %s ...' % SRC_APP)
        app = read_file(SRC_APP)
        html = inject(html, APP_MARKER, APP_FALLBACK, 'script', app)
        del app

        # 6. Output schreiben
        os.makedirs('dist', exist_ok=True)
        print('  [WRITE] Schreibe %s ...' % OUT_FILE)
        with open(OUT_FILE, 'w', encoding='utf-8') as f:
            f.write(html)

        size_kb = os.path.getsize(OUT_FILE) / 1024
        if had_warnings:
            print('\n[WARN] Build mit Warnungen beendet -> %s  (%.0f KB)'
                  % (OUT_FILE, size_kb))
            print('   Bitte die Marker in %s pruefen.' % SRC_HTML)
            return 1

        print('\n[OK] Build erfolgreich! -> %s  (%.0f KB)' % (OUT_FILE, size_kb))
        return 0

    except FileNotFoundError as e:
        print('\n[ERROR] Datei nicht gefunden:\n   %s' % e)
        return 1
    except ValueError as e:
        print('\n[ERROR] %s' % e)
        return 1
    except MemoryError:
        print('\n[ERROR] MemoryError: vendor.js ist zu gross fuer den verfuegbaren RAM.')
        print('   Loesung: Nutze die streaming-Variante (build_stream.py).')
        traceback.print_exc()
        return 1
    except Exception:
        print('\n[ERROR] Unerwarteter Fehler:')
        traceback.print_exc()
        return 1


# ── Firefox-Erweiterung ───────────────────────────────────────
# Erweiterungsseiten laufen unter einer CSP, die weder <script>-Bloecke
# noch onclick="..."-Attribute ausfuehrt. Deshalb hier kein Single-File:
# CSS/JS bleiben eigene Dateien, und jeder Inline-Handler wird in eine
# generierte handlers.js verschoben. src/ bleibt unveraendert.

HANDLER_RE = re.compile(
    r'''\s(on[a-z]+)=(?:"([^"]*)"|'([^']*)')''', re.IGNORECASE)

HANDLERS_HEAD = '''// Automatisch erzeugt von build.py aus den on*-Attributen in
// src/index.html. Nicht von Hand bearbeiten.
"use strict";
function on(n, type, fn) {
  const el = document.querySelector('[data-cp-h="' + n + '"]');
  if (el) el.addEventListener(type, fn);
}

'''


def extract_handlers(html: str):
    """Ersetzt on*-Attribute durch data-cp-h="N" und liefert den JS-Code,
    der dieselben Handler per addEventListener registriert."""
    lines = []

    def repl(m):
        n = len(lines)
        event = m.group(1)[2:].lower()
        raw = m.group(2) if m.group(2) is not None else m.group(3)
        code = htmlmod.unescape(raw).strip()
        # function statt Arrow: "this" ist wie beim Inline-Handler das
        # Element, und "event" heisst wie dort.
        lines.append('on(%d, %s, function (event) {\n  %s\n});'
                     % (n, json.dumps(event), code))
        return ' data-cp-h="%d"' % n

    html = HANDLER_RE.sub(repl, html)
    return html, HANDLERS_HEAD + '\n'.join(lines) + '\n', len(lines)


def replace_marker(html: str, marker: str, tag: str) -> str:
    if marker not in html:
        raise ValueError('Marker "%s" fehlt in %s. Die Erweiterung hat '
                         'keinen Fallback.' % (marker, SRC_HTML))
    return html.replace(marker, tag, 1)


def check_csp(html: str, name: str):
    if re.search(r'<script(?![^>]*\bsrc=)', html, re.IGNORECASE):
        raise ValueError('%s enthaelt einen Inline-<script>-Block, den '
                         'die CSP der Erweiterung blockieren wuerde.' % name)


def strip_youtube(app: str) -> str:
    a, b = app.find(YT_BEGIN), app.find(YT_END)
    if a < 0 or b < a:
        raise ValueError('Marker %s ... %s fehlen in %s.'
                         % (YT_BEGIN, YT_END, SRC_APP))
    app = app[:a] + YT_STUB + app[b + len(YT_END):]
    if 'youtube.com/' in app:
        raise ValueError('%s enthaelt ausserhalb der YouTube-Marker noch '
                         'eine youtube.com-URL.' % SRC_APP)
    return app


def write_zip(path: str, entries):
    """entries: (Pfad auf Platte, Name im Zip). Erst in eine Temp-Datei,
    damit eine gesperrte alte Datei nicht halb ueberschrieben zurueckbleibt.
    Feste Zeitstempel und Rechte, damit derselbe Quelltext auf jedem
    Rechner ein byte-gleiches Zip ergibt."""
    tmp = path + '.tmp'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
        for disk, name in entries:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(disk, 'rb') as f:
                z.writestr(info, f.read())
    try:
        os.replace(tmp, path)
    except OSError:
        os.remove(tmp)
        raise ValueError(
            '%s ist gesperrt - vermutlich hat Firefox sie geladen. '
            'Add-on entfernen oder Firefox schliessen und neu bauen. '
            '(%s/ ist aktuell.)' % (path, EXT_OUT_DIR))


def source_entries():
    for item in SRC_ZIP_CONTENT:
        if os.path.isfile(item):
            yield item, item
            continue
        if not os.path.isdir(item):
            raise FileNotFoundError(item)
        for root, dirs, files in os.walk(item):
            dirs.sort()
            for f in sorted(files):
                disk = os.path.join(root, f)
                yield disk, disk.replace(os.sep, '/')


def build_firefox() -> int:
    print('\nStarte Firefox-Erweiterung...')
    try:
        m = re.search(r'APP_VERSION\s*=\s*"([^"]+)"', read_file(SRC_APP))
        if not m:
            raise ValueError('APP_VERSION nicht in %s gefunden.' % SRC_APP)
        version = m.group(1)

        html = read_file(SRC_HTML)
        html = replace_marker(html, CSS_MARKER,
                              '<link rel="stylesheet" href="style.css" />')
        html = replace_marker(html, VENDOR_MARKER,
                              '<script src="vendor.js"></script>')
        html = replace_marker(html, CORE_MARKER,
                              '<script src="core.js"></script>')
        html = replace_marker(html, APP_MARKER,
                              '<script src="app.js"></script>\n'
                              '    <script src="handlers.js"></script>')
        for old, new in EXT_TEXT_FIXES:
            if old not in html:
                raise ValueError('Text "%s" nicht in %s gefunden '
                                 '(EXT_TEXT_FIXES anpassen).' % (old, SRC_HTML))
            html = html.replace(old, new)
        html, handlers_js, count = extract_handlers(html)
        print('  [HANDLER] %d Inline-Handler nach handlers.js verschoben'
              % count)
        check_csp(html, SRC_HTML)
        popup_html = read_file(os.path.join(EXT_SRC_DIR, 'popup.html'))
        check_csp(popup_html, 'extension/popup.html')
        if HANDLER_RE.search(popup_html):
            raise ValueError('extension/popup.html enthaelt on*-Attribute. '
                             'Dort addEventListener in popup.js nutzen.')

        manifest = read_file(os.path.join(EXT_SRC_DIR, 'manifest.json'))
        manifest = manifest.replace('{{VERSION}}', version)
        json.loads(manifest)  # kaputtes JSON hier melden, nicht in Firefox

        # Nur den Inhalt leeren: Hat Firefox den Ordner als temporaeres
        # Add-on geladen, laesst Windows ihn selbst nicht loeschen.
        os.makedirs(EXT_OUT_DIR, exist_ok=True)
        for name in os.listdir(EXT_OUT_DIR):
            p = os.path.join(EXT_OUT_DIR, name)
            if os.path.isdir(p):
                shutil.rmtree(p)
            else:
                os.remove(p)

        # newline='\n': sonst schreibt Python unter Windows CRLF, und das
        # .xpi weicht vom Linux-Nachbau der AMO-Pruefer ab.
        def write(name, text):
            with open(os.path.join(EXT_OUT_DIR, name), 'w',
                      encoding='utf-8', newline='\n') as f:
                f.write(text)

        write('manifest.json', manifest)
        write('app.html', html)
        write('handlers.js', handlers_js)
        for src in (SRC_CSS, SRC_VENDOR, SRC_CORE):
            write(os.path.basename(src), read_file(src))
        write('app.js', strip_youtube(read_file(SRC_APP)))
        for name in EXT_FILES:
            write(name, read_file(os.path.join(EXT_SRC_DIR, name)))
        for name in EXT_BINARY:
            shutil.copyfile(os.path.join(EXT_SRC_DIR, name),
                            os.path.join(EXT_OUT_DIR, name))

        # .xpi = Zip mit manifest.json auf oberster Ebene
        write_zip(SRC_ZIP, source_entries())
        write_zip(EXT_XPI, [(os.path.join(EXT_OUT_DIR, n), n)
                            for n in sorted(os.listdir(EXT_OUT_DIR))])

        print('[OK] Erweiterung v%s -> %s/, %s und %s'
              % (version, EXT_OUT_DIR, EXT_XPI, SRC_ZIP))
        return 0

    except FileNotFoundError as e:
        print('\n[ERROR] Datei nicht gefunden:\n   %s' % e)
        return 1
    except ValueError as e:
        print('\n[ERROR] %s' % e)
        return 1
    except Exception:
        print('\n[ERROR] Unerwarteter Fehler:')
        traceback.print_exc()
        return 1

if __name__ == '__main__':
    # Exit-Code setzen, damit ein fehlgeschlagener Build nicht als
    # Erfolg durchgeht (vorher: immer 0, egal was passierte).
    # Beide Ziele bauen, auch wenn das erste scheitert.
    sys.exit(build_app() | build_firefox())
