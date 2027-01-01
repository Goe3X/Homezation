# Prüft den Start ohne Netz: Service Worker und Zwischenstand, mit nachgebildetem Supabase
# Aufruf: python3 tests/offline_test.py
import http.server, threading, functools, os, re, tempfile, glob
TESTS = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(TESTS)
BILDER = os.environ.get('BILDER') or tempfile.mkdtemp()
from playwright.sync_api import sync_playwright

lies = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
# jede Skriptdatei muss in der Liste des Service Workers stehen
for datei in glob.glob(os.path.join(APP, 'js', '**', '*.js'), recursive=True):
    assert f"'{os.path.relpath(datei, APP)}'" in lies(APP, 'sw.js'), datei + ' fehlt in sw.js'

# Nachbildung aus dem Oberflächentest, ergänzt um "kein Netz" und eine gespeicherte Anmeldung
STUB = re.search(r'STUB = r"""(.*?)"""', lies(TESTS, 'ui_test.py'), re.S).group(1)
STUB = STUB.replace('then(res){', "then(res){if(window.ohneNetz)return res({data:null,error:{message:'Failed to fetch'},status:0});")
STUB = STUB.replace("const T={", "window.ohneNetz=localStorage.getItem('test-netz')==='aus';\nconst T={")
STUB = STUB.replace('artikel:[],geschaefte', "artikel:[{id:'a1',name:'Milch',erstellt_am:'1',geschaeft_id:null,kategorie_id:null}],geschaefte")
STUB = STUB.replace('let n=0,cb;', 'window.T=T;\nlet n=0,cb;')
assert 'Milch' in STUB

h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP)
server = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), h)
threading.Thread(target=server.serve_forever, daemon=True).start()
netz = {'an': True}
def cdn(route):
    if netz['an']:
        route.fulfill(body=STUB, content_type='text/javascript', headers={'access-control-allow-origin': '*'})
    else:
        route.abort()

with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(viewport={'width': 390, 'height': 760})
    c.route('https://cdn.jsdelivr.net/**', cdn)
    pg = c.new_page()
    fehler = []
    pg.on('pageerror', lambda e: fehler.append(str(e)))
    pg.goto('http://127.0.0.1:8766/index.html')
    pg.evaluate("localStorage.setItem('sb-qksygeublzzgsyxnptyy-auth-token', JSON.stringify({user:{id:'u'}}))")
    pg.reload()
    pg.wait_for_selector('#liste >> text=Milch')
    pg.evaluate('navigator.serviceWorker.ready')
    pg.wait_for_timeout(800)
    assert not pg.is_visible('#offline')

    # Netz weg: Server aus, Bibliothek gesperrt, Supabase antwortet nicht
    netz['an'] = False
    server.shutdown(); server.server_close()
    pg.evaluate("localStorage.setItem('test-netz','aus')")
    pg.reload()
    pg.wait_for_selector('#liste >> text=Milch')
    pg.wait_for_selector('#offline >> text=Offline')
    def dazu(name):
        pg.fill('#name', name); pg.click('#neu button'); pg.wait_for_selector(f'#liste >> text={name}')
    # abhaken, hinzufügen, löschen ohne Netz
    pg.get_by_label('Milch abhaken').click(); pg.wait_for_selector('#chips >> text=Milch')
    dazu('Brot'); dazu('Salz')
    pg.once('dialog', lambda d: d.accept()); pg.get_by_label('Salz löschen').click()
    pg.wait_for_selector('#liste >> text=Salz', state='detached')
    pg.wait_for_selector('#offline >> text=4 Änderungen warten')
    # übersteht einen Neustart ohne Netz
    pg.reload(); pg.wait_for_selector('#liste >> text=Brot')
    assert 'Milch' in pg.inner_text('#chips') and 'Salz' not in pg.inner_text('#liste')
    assert not pg.is_visible('#meldung'), pg.inner_text('#meldung')
    pg.screenshot(path=os.path.join(BILDER, 'offline.png'), full_page=True)
    # Netz wieder da: in der richtigen Reihenfolge gesendet
    def netz_da():
        pg.evaluate("localStorage.removeItem('test-netz'); window.ohneNetz=false; dispatchEvent(new Event('online'))")
        pg.wait_for_selector('#offline', state='hidden')
    netz_da()
    server_stand = pg.evaluate('window.T.artikel.map(a=>[a.name,!!a.erledigt_am])')
    assert sorted(server_stand) == [['Brot', False], ['Milch', True]], server_stand
    # Flugmodus: das Gerät selbst meldet kein Netz; Wagen und Bezahlt
    pg.once('dialog', lambda d: d.accept('Billa')); pg.select_option('#geschaeft', 'neu')
    pg.wait_for_selector('#einkauf-bei option:text("Billa")', state='attached')
    c.set_offline(True)
    pg.select_option('#einkauf-bei', label='Billa')
    pg.get_by_label('Brot in den Wagen').click(); pg.wait_for_selector('#wagen >> text=Brot')
    pg.click('#bezahlt'); pg.wait_for_selector('#wagen', state='hidden')
    assert not pg.evaluate("window.T.artikel.find(a=>a.name==='Brot').erledigt_am")
    c.set_offline(False)
    pg.wait_for_selector('#offline', state='hidden')
    assert pg.evaluate("!!window.T.artikel.find(a=>a.name==='Brot').erledigt_am")
    pg.select_option('#einkauf-bei', '')
    # Rest bleibt nur lesbar
    netz['an'] = False
    c.set_offline(False)
    pg.click('#reiter-rezepte'); pg.wait_for_selector('#r-liste >> text=Testsuppe')
    pg.click('#reiter-plan'); pg.wait_for_selector('#p-tage .zeile')
    assert not fehler, fehler
    b.close()
print('OFFLINE_TEST_OK')
