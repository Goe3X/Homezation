# Oberflächentest mit nachgebildetem Supabase (keine echten Daten)
# Aufruf: python3 tests/ui_test.py   (braucht Playwright mit Chromium)
import http.server, threading, functools, os, re, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V, STAND = re.findall(r"'([^']+)'", open(os.path.join(APP, 'js/version.js'), encoding='utf-8').read())
BILDER = os.environ.get("BILDER") or tempfile.mkdtemp()
from playwright.sync_api import sync_playwright
STUB = r"""
const T={kochbuch_rezepte:[],kochbuch_zutaten:[],essensplan:[],einstellungen:[],rezepte:[{id:'r1',name:'Testsuppe',portionen:2,art:'Eintopf & Curry',vegetarisch:true,dauer:45,anleitung:'1. Kochen.\nQuelle: https://example.invalid/x'}],rezept_zutaten:[],vorrat:[],produkte:[],artikel:[],geschaefte:[],kategorien:[{id:'k1',name:'Obst & Gemüse'}],haushalte:[{id:'h',name:'Testhaus'}],mitglieder:[{haushalt_id:'h',user_id:'u',name:'Anna'},{haushalt_id:'h',user_id:'v',name:'Ben'}]};
let n=0,cb;
function merke(r){let p=T.produkte.find(x=>x.name.toLowerCase()===r.name.toLowerCase());
 if(!p){p={id:'p'+(++n),name:r.name,vorrat_fuehren:true};T.produkte.push(p)}
 Object.assign(p,{einheit:r.einheit??p.einheit,kategorie_id:r.kategorie_id,geschaeft_id:r.geschaeft_id});r.produkt_id=p.id}
function q(t){let op='sel',val,f=[],single=false;const o={
 select(){return o},order(){return o},single(){single=true;return o},
 eq(k,v){f.push([k,v]);return o},ilike(k,v){f.push([k,{wie:v}]);return o},gte(k,v){f.push([k,{ab:v}]);return o},upsert(v){op='ups';val=v;return o},in(k,v){f.push([k,v]);return o},insert(v){op='ins';val=v;return o},update(v){op='upd';val=v;return o},delete(){op='del';return o},
 then(res){let m=T[t].filter(r=>f.every(([k,v])=>v&&v.ab?r[k]>=v.ab:v&&v.wie?String(r[k]).toLowerCase()===v.wie.toLowerCase():Array.isArray(v)?v.includes(r[k]):r[k]===v));
  if(op==='ins'){const r={id:'id'+(++n),erstellt_am:String(n),...val};T[t].push(r);if(t==='artikel')merke(r);if(t==='produkte'){r.vorrat_fuehren=true;r.kategorie_id=null}m=[r]}
  if(op==='ups'){const r=T[t].find(x=>t==='einstellungen'?x.haushalt_id===val.haushalt_id:x.datum===val.datum);if(r)Object.assign(r,val);else T[t].push({id:'id'+(++n),...val})}
  if(op==='upd')m.forEach(r=>{Object.assign(r,val);if(t==='artikel'&&'name' in val)merke(r)});
  if(op==='del')T[t]=T[t].filter(r=>!m.includes(r));
  if(op==='del'&&t==='rezepte')for(const k of ['essensplan','rezept_zutaten'])T[k]=T[k].filter(x=>!m.some(r=>r.id===x.rezept_id));
  res({data:structuredClone(single?m[0]:m),error:null})}};return o}
const F={bin_admin:()=>true,
 ins_kochbuch({p_rezept}){const r=T.rezepte.find(x=>x.id===p_rezept);let k=T.kochbuch_rezepte.find(x=>x.name===r.name);if(!k){k={id:'b'+(++n)};T.kochbuch_rezepte.push(k)}
  Object.assign(k,{name:r.name,portionen:r.portionen,anleitung:r.anleitung,art:r.art,vegetarisch:r.vegetarisch,dauer:r.dauer});T.kochbuch_zutaten=T.kochbuch_zutaten.filter(z=>z.rezept_id!==k.id);
  for(const z of T.rezept_zutaten.filter(z=>z.rezept_id===r.id))T.kochbuch_zutaten.push({...z,id:'bz'+(++n),rezept_id:k.id,produkt:T.produkte.find(p=>p.id===z.produkt_id).name});return k.id},
 kochbuch_uebernehmen({p_rezept}){const k=T.kochbuch_rezepte.find(x=>x.id===p_rezept);const r={id:'r'+(++n),name:k.name,portionen:k.portionen,anleitung:k.anleitung,art:k.art,vegetarisch:k.vegetarisch,dauer:k.dauer};T.rezepte.push(r);
  for(const z of T.kochbuch_zutaten.filter(z=>z.rezept_id===k.id))T.rezept_zutaten.push({...z,id:'z'+(++n),rezept_id:r.id,produkt_id:T.produkte.find(p=>p.name===z.produkt).id});return r.id}};
F.rezept_speichern=({p_haushalt,p_id,p_rezept,p_zutaten})=>{let r=T.rezepte.find(x=>x.id===p_id);if(!r){r={id:'r'+(++n)};T.rezepte.push(r)}Object.assign(r,p_rezept,{haushalt_id:p_haushalt});
 T.rezept_zutaten=T.rezept_zutaten.filter(z=>z.rezept_id!==r.id);
 for(const z of p_zutaten){let p=T.produkte.find(x=>x.name.toLowerCase()===z.name.toLowerCase());if(!p){p={id:'p'+(++n),name:z.name,vorrat_fuehren:true};T.produkte.push(p)}
  T.rezept_zutaten.push({id:'z'+(++n),rezept_id:r.id,produkt_id:p.id,anzahl:z.anzahl,einheit:z.einheit,hinweis:z.hinweis})}return r.id};
export function createClient(){const s={user:{id:'u'}};return{from:q,async rpc(f,a){return{data:F[f](a),error:null}},
 auth:{async getSession(){return{data:{session:s}}},onAuthStateChange(c){cb=c;location.hash.includes('recovery')?c('PASSWORD_RECOVERY',s):c('INIT',null)},async updateUser(v){window.neu=v.password;return{}},async signInWithPassword(){cb('IN',s);return{}},signOut(){cb('OUT',null)}},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){}}}
"""
h=functools.partial(http.server.SimpleHTTPRequestHandler,directory=APP)
s=http.server.ThreadingHTTPServer(('127.0.0.1',8765),h);threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch();pg=b.new_page(viewport={'width':390,'height':760},service_workers='block');err=[]
    pg.on('pageerror',lambda e:err.append(str(e)))
    pg.route('https://cdn.jsdelivr.net/**',lambda r:r.fulfill(body=STUB,content_type='text/javascript',headers={'access-control-allow-origin':'*'}))
    pg.goto('http://127.0.0.1:8765/index.html')
    pg.fill('#email','a@test.invalid');pg.fill('#passwort','x');pg.click('#login button')
    pg.wait_for_selector('text=Alles eingekauft')
    pg.once('dialog',lambda d:d.accept('Billa'));pg.select_option('#geschaeft','neu');pg.wait_for_timeout(200)
    pg.fill('#name','Äpfel');pg.fill('#anzahl','1,5');pg.select_option('#einheit','kg');pg.select_option('#kategorie','k1');pg.click('#neu button')
    pg.wait_for_selector('.zeile');assert pg.inner_text('#liste h2')=='Billa' and pg.inner_text('.zeile small')=='1,5 kg'
    pg.fill('#name','Milch');pg.select_option('#geschaeft','');pg.select_option('#kategorie','');pg.click('#neu button')
    pg.wait_for_timeout(200);pg.screenshot(path=os.path.join(BILDER,'liste.png'))
    pg.locator('.zeile .artikel').first.click();pg.wait_for_selector('#bearbeiten[open]')
    pg.fill('#b-anzahl','2');pg.select_option('#b-einheit','Pkg');pg.fill('#b-packung','500')
    pg.screenshot(path=os.path.join(BILDER,'dialog.png'));pg.click('#aendern button:not([type])')
    pg.wait_for_selector('#bearbeiten:not([open])',state='attached')
    assert pg.inner_text('.zeile small')=='2 Pkg'
    pg.locator('.zeile .artikel').first.click();assert pg.input_value('#b-packung')=='500';pg.click('#b-abbrechen')
    pg.fill('#name','äpfel');assert pg.input_value('#einheit')=='Pkg' and pg.input_value('#kategorie')=='k1';pg.fill('#name','')
    pg.locator('.zeile input').first.click();pg.wait_for_selector('#chips button')
    pg.fill('#name','äpfel');pg.click('#neu button');pg.wait_for_timeout(200)
    assert pg.locator('#ansicht-einkauf .zeile').count()==2 and pg.locator('#chips button').count()==0
    pg.once('dialog',lambda d:d.accept());pg.get_by_label('löschen').first.click();pg.wait_for_timeout(200)
    assert pg.locator('#ansicht-einkauf .zeile').count()==1
    pg.fill('#name','Brot');pg.select_option('#geschaeft','');pg.click('#neu button:not([type])');pg.wait_for_timeout(200)
    pg.once('dialog',lambda d:d.accept('Spar'));pg.select_option('#geschaeft','neu');pg.wait_for_timeout(200)
    pg.fill('#name','Käse');pg.click('#neu button:not([type])');pg.wait_for_timeout(200)
    alle=pg.locator('#ansicht-einkauf .zeile').count()
    pg.locator('.zeile .artikel',has_text='Brot').click();assert pg.input_value('#b-name')=='Brot';pg.click('#b-abbrechen')
    pg.select_option('#einkauf-bei',label='Billa');t=pg.inner_text('#liste')
    assert 'Brot' in t and 'Käse' not in t and 'Egal wo' not in t and not pg.is_visible('#neu'),t
    pg.screenshot(path=os.path.join(BILDER,'modus.png'));pg.locator('.zeile .artikel',has_text='Brot').click();pg.wait_for_timeout(200)
    w=pg.locator('#wagen');assert 'Brot' not in pg.inner_text('#liste') and 'Brot' in w.inner_text() and 'Brot' not in (pg.inner_text('#chips') if pg.is_visible('#chips') else '')
    pg.get_by_label('Brot aus dem Wagen entfernen').click();pg.wait_for_timeout(200)
    assert 'Brot' in pg.inner_text('#liste') and not w.is_visible()
    pg.get_by_label('Brot in den Wagen').click();pg.wait_for_timeout(200)
    pg.locator('#liste .zeile .artikel').first.click();pg.wait_for_timeout(200)
    assert '(2)' in pg.inner_text('#wagen-titel');pg.screenshot(path=os.path.join(BILDER,'wagen.png'),full_page=True)
    pg.select_option('#einkauf-bei',label='Spar');assert not w.is_visible() and 'Brot' not in pg.inner_text('#liste')
    pg.select_option('#einkauf-bei','');assert 'im Wagen' in pg.inner_text('#liste') and pg.locator('#liste .zeile').count()==alle
    pg.select_option('#einkauf-bei',label='Billa');pg.click('#bezahlt');pg.wait_for_timeout(300)
    assert not w.is_visible() and 'Brot' in pg.inner_text('#chips')
    pg.select_option('#einkauf-bei','');assert pg.is_visible('#neu') and pg.locator('#liste .zeile').count()==alle-2
    def neu(name,anzahl,einheit):
        pg.fill('#name',name);pg.fill('#anzahl',anzahl);pg.select_option('#einheit',einheit);pg.click('#neu button:not([type])');pg.wait_for_timeout(200)
    d=pg.locator('#doppelt')
    zeile=lambda n:pg.locator('#liste .zeile',has_text=n).locator('small').inner_text()
    neu('Mehl','1','kg');assert not d.is_visible()
    neu('mehl','500','g');assert d.is_visible() and '1,5 kg' in d.inner_text();pg.screenshot(path=os.path.join(BILDER,'doppelt.png'))
    pg.select_option('#d-einheit','g');assert '1.500 g' in d.inner_text() or '1500 g' in d.inner_text() or '1 500 g' in d.inner_text().replace('\xa0',' '),d.inner_text()
    pg.select_option('#d-einheit','kg');pg.click('#d-plus');pg.wait_for_timeout(200);assert zeile('Mehl')=='1,5 kg' and not d.is_visible()
    neu('Mehl','2','kg');pg.click('#d-ersetzen');pg.wait_for_timeout(200);assert zeile('Mehl')=='2 kg'
    neu('Mehl','1','Pkg');pg.select_option('#d-einheit','Pkg');assert pg.is_disabled('#d-plus') and 'hat eine Packung' in d.inner_text()
    pg.fill('#d-wert','1');assert 'Zusammen: 3 Pkg' in d.inner_text(),d.inner_text();pg.click('#d-plus');pg.wait_for_timeout(200);assert zeile('Mehl')=='3 Pkg'
    neu('Mehl','1','kg');pg.select_option('#d-einheit','kg');assert 'Zusammen: 4 kg' in d.inner_text();pg.click('#d-abbrechen');assert zeile('Mehl')=='3 Pkg'
    pg.fill('#name','');neu('Eier','6','Stk');neu('Eier','200','g');assert 'nicht umrechnen' in d.inner_text();pg.fill('#d-wert','9');pg.click('#d-plus');pg.wait_for_timeout(200);assert zeile('Eier')=='9 Stk'
    neu('Salz','','Stk');neu('Salz','','Stk');pg.click('#d-plus');pg.wait_for_timeout(200);assert zeile('Salz')=='2 Stk'
    pg.select_option('#geschaeft','');neu('Reis','1','kg');pg.select_option('#geschaeft',label='Billa');pg.fill('#name','Reis');pg.fill('#anzahl','1');pg.select_option('#einheit','kg');pg.click('#neu button:not([type])');pg.wait_for_timeout(200)
    assert d.is_visible() and pg.is_visible('#d-geschaeft') and pg.input_value('#d-geschaeft')=='';pg.click('#d-plus');pg.wait_for_timeout(200)
    reis=lambda:pg.evaluate("[...document.querySelectorAll('#liste > *')].reduce((s,e)=>{if(e.tagName==='H2')s.h=e.textContent;else if(e.textContent.includes('Reis'))s.r=s.h;return s},{}).r")
    assert reis()=='Egal wo' and zeile('Reis')=='2 kg',reis()
    pg.fill('#name','Reis');pg.fill('#anzahl','1');pg.select_option('#einheit','kg');pg.select_option('#geschaeft',label='Spar');pg.click('#neu button:not([type])');pg.wait_for_timeout(200)
    pg.select_option('#d-geschaeft',label='Spar');pg.click('#d-plus');pg.wait_for_timeout(200);assert reis()=='Spar' and zeile('Reis')=='3 kg'
    pg.select_option('#einkauf-bei','')
    pg.click('#reiter-vorrat');pg.wait_for_timeout(200);assert not pg.is_visible('#neu') and pg.inner_text('#titel')=='Vorratskammer'
    def rein(n,a,e):
        pg.fill('#v-name',n);pg.fill('#v-neu-anzahl',a);pg.select_option('#v-neu-einheit',e);pg.click('#v-neu button');pg.wait_for_timeout(200)
    vz=lambda n:pg.locator('#v-liste .zeile',has_text=n).locator('small').all_inner_texts()
    rein('Zucker','800','g');rein('zucker','0,5','kg');assert vz('Zucker')==['1,3 kg'],vz('Zucker')
    pg.screenshot(path=os.path.join(BILDER,'vorrat.png'))
    pg.locator('#v-liste .artikel',has_text='Zucker').click();assert pg.input_value('#v-anzahl')=='1,3'
    pg.fill('#v-anzahl','700');pg.select_option('#v-einheit','g');pg.screenshot(path=os.path.join(BILDER,'vdialog.png'));pg.click('#v-form button:not([type])');pg.wait_for_timeout(200);assert vz('Zucker')==['700 g']
    pg.locator('#v-liste .artikel',has_text='Zucker').click();pg.click('#v-leer');pg.wait_for_timeout(200);assert vz('Zucker')==[]
    rein('Öl','1','l');pg.once('dialog',lambda x:x.accept());pg.locator('#v-liste .artikel',has_text='Öl').click();pg.click('#v-nie');pg.wait_for_timeout(200);assert vz('Öl')==[]
    pg.click('#reiter-einkauf');assert pg.is_visible('#neu')
    fragen=[]
    def antworte(ja):
        def f(x):
            fragen.append(x.message);x.accept() if ja else x.dismiss()
        pg.once('dialog',f)
    pg.click('#reiter-vorrat');rein('Kakao','250','g');pg.click('#reiter-einkauf');pg.wait_for_timeout(200)
    pg.fill('#name','kakao');antworte(False);pg.click('#neu button:not([type])');pg.wait_for_timeout(300)
    assert '250 g' in fragen[-1] and pg.locator('#liste .zeile',has_text='Kakao').count()==0 and pg.input_value('#name')==''
    pg.fill('#name','Kakao');antworte(True);pg.click('#neu button:not([type])');pg.wait_for_timeout(300)
    assert len(fragen)==2 and pg.locator('#liste .zeile',has_text='Kakao').count()==1
    pg.get_by_label('Kakao abhaken').click();pg.wait_for_timeout(300)
    chip=pg.locator('#chips button',has_text='Kakao')
    antworte(False);chip.click();pg.wait_for_timeout(300);assert len(fragen)==3 and pg.locator('#liste .zeile',has_text='Kakao').count()==0
    antworte(True);chip.click();pg.wait_for_timeout(300);assert pg.locator('#liste .zeile',has_text='Kakao').count()==1
    assert pg.inner_text('#version')==f'Version {V} · {STAND}'
    pg.click('#reiter-rezepte');pg.wait_for_selector('#r-liste >> text=alles da')
    pg.click('#reiter-vorrat');rein('Linsen','100','g');rein('Sahne','500','ml')
    pg.click('#reiter-rezepte')
    pg.evaluate("""async()=>{const db=await import('./js/db.js');const p=await db.produkte.alle();const id=async n=>(p.find(x=>x.name===n)??await db.produkte.neu({name:n,haushalt_id:'h'})).id;
      const c=(await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')).createClient();
      for(const [n,a,e,h] of [['Linsen',300,'g',null],['Sahne',200,'ml',null],['Mehl',1,'kg',null],['Lauch',2,'Stk','Stangen'],['Salz',null,null,'nach Geschmack']])
        await c.from('rezept_zutaten').insert({rezept_id:'r1',produkt_id:await id(n),anzahl:a,einheit:e,hinweis:h})}""")
    pg.click('#reiter-rezepte');pg.wait_for_selector('#r-liste >> text=3 fehlen')
    pg.locator('#r-liste .artikel').click();t=pg.inner_text('#r-detail')
    assert 'es fehlen 200 g' in t and 'im Vorrat' in t and 'steht auf der Liste: 3 Pkg' in t,t
    k=pg.locator('#r-auf-liste');assert k.inner_text()=='2 auf die Einkaufsliste',k.inner_text()
    pg.screenshot(path=os.path.join(BILDER,'rezept.png'),full_page=True)
    pg.get_by_role('checkbox',name='Mehl').check();k.click();pg.wait_for_selector('text=3 auf der Einkaufsliste')
    assert k.is_disabled() and pg.get_attribute('#r-quelle','href')=='https://example.invalid/x'
    pg.click('#r-gekocht');pg.wait_for_selector('#r-gekocht-dialog[open]');t=pg.inner_text('#g-liste')
    assert 'Linsen' in t and 'Sahne' in t and '−200 ml, bleiben 300 ml' in t and 'dann leer' in t and 'Salz' not in t,t
    pg.screenshot(path=os.path.join(BILDER,'gekocht.png'));pg.locator('#g-liste').get_by_role('checkbox',name='Sahne').uncheck();pg.click('#g-ok')
    pg.wait_for_selector('text=1 Zutat vom Vorrat abgebucht')
    pg.click('#r-gekocht');t=pg.inner_text('#g-liste');assert 'Linsen' not in t and 'Sahne' in t,t;pg.click('#g-abbrechen')
    pg.click('#r-zurueck');assert pg.is_visible('#r-liste')
    pg.click('#reiter-einkauf');pg.wait_for_timeout(300)
    assert zeile('Linsen')=='200 g' and zeile('Lauch')=='2 Stk' and zeile('Mehl')=='4 Pkg'
    pg.click('#reiter-plan');pg.wait_for_selector('#p-tage .zeile')
    assert pg.locator('#p-tage .zeile').count()==7 and pg.is_disabled('#p-frueher') and pg.inner_text('#titel')=='Essensplan'
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');assert 'noch kein Rezept' in pg.inner_text('#p-hinweis');pg.click('#p-abbrechen')
    tage=pg.locator('#p-tage select:not(.portionen)')
    tage.nth(0).select_option('r1');pg.wait_for_timeout(200);tage.nth(1).select_option('r1');pg.wait_for_timeout(200)
    pg.once('dialog',lambda x:x.accept('Reste'));tage.nth(2).select_option('eigen');pg.wait_for_timeout(200)
    assert [tage.nth(i).input_value() for i in range(3)]==['r1','r1','notiz']
    pg.screenshot(path=os.path.join(BILDER,'plan.png'),full_page=True)
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');t=pg.inner_text('#p-zutaten')
    assert '600 g Linsen' in t and 'steht auf der Liste: 200 g, es fehlen noch 400 g' in t and 'Salz' not in t,t
    pg.screenshot(path=os.path.join(BILDER,'planliste.png'));pg.click('#p-ok');pg.wait_for_selector('text=auf der Einkaufsliste.')
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');t=pg.inner_text('#p-zutaten')
    assert 'steht auf der Liste: 600 g' in t and 'noch' not in t,t;pg.click('#p-abbrechen')
    pg.click('#reiter-rezepte');pg.locator('#r-liste .artikel').click();pg.click('#r-gekocht');pg.wait_for_selector('#r-gekocht-dialog[open]')
    pg.click('#g-ok');pg.wait_for_selector('text=vom Vorrat abgebucht');pg.click('#reiter-plan');pg.wait_for_selector('#p-tage >> text=gekocht')
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');t=pg.inner_text('#p-zutaten');assert '300 g Linsen' in t,t;pg.click('#p-abbrechen')
    tage.nth(0).select_option('');pg.wait_for_timeout(300);assert tage.nth(0).input_value()=='' and 'gekocht' not in pg.inner_text('#p-tage')
    if pg.is_visible('#p-weg'): pg.click('#w-nein')
    pg.click('#p-spaeter');assert tage.nth(1).input_value()=='';pg.click('#p-frueher');assert tage.nth(1).input_value()=='r1'
    # Plan geändert: nur der Anteil des Plans verschwindet von der Liste
    w=pg.locator('#p-weg')
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');pg.click('#p-abbrechen')
    tage.nth(1).select_option('');pg.wait_for_selector('#p-weg[open]');t=pg.inner_text('#w-liste')
    assert 'Linsen' in t and 'bleiben 200 g' in t and 'Lauch' in t and 'bleiben 2 Stk' in t and 'Mehl' not in t,t
    pg.screenshot(path=os.path.join(BILDER,'weg.png'));pg.click('#w-ok');pg.wait_for_selector('text=auf der Einkaufsliste angepasst')
    pg.click('#reiter-einkauf');pg.wait_for_timeout(300);assert zeile('Linsen')=='200 g' and zeile('Lauch')=='2 Stk'
    # Portionen je Tag: Menge wird umgerechnet, weniger nimmt von der Liste
    menge=pg.locator('#p-tage select.portionen')
    pg.click('#reiter-plan');pg.wait_for_selector('#p-tage .zeile')
    tage.nth(0).select_option('r1');pg.wait_for_timeout(300)
    assert menge.count()==1 and menge.first.input_value()=='2'
    menge.first.select_option('3');pg.wait_for_timeout(300);assert menge.first.input_value()=='3'
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');t=pg.inner_text('#p-zutaten');assert '450 g Linsen' in t,t;pg.click('#p-abbrechen')
    pg.screenshot(path=os.path.join(BILDER,'portionen.png'),full_page=True)
    pg.click('#reiter-rezepte')
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.locator('#r-liste .artikel').click();assert pg.input_value('#r-menge')=='3'
    pg.select_option('#r-menge','0.5');assert '75 g Linsen' in pg.inner_text('#r-zutaten'),pg.inner_text('#r-zutaten')
    pg.screenshot(path=os.path.join(BILDER,'rezeptportionen.png'),full_page=True);pg.click('#r-zurueck')
    pg.click('#reiter-plan');pg.wait_for_timeout(300);tage.nth(0).select_option('');pg.wait_for_timeout(400)
    if pg.is_visible('#p-weg'): pg.click('#w-nein')
    assert menge.count()==0
    # Einkaufstag gilt für den Beginn der Planwoche
    import datetime
    morgen=(datetime.date.today()+datetime.timedelta(days=1)).isoweekday()%7
    pg.click('#zahnrad');assert pg.inner_text('#titel')=='Einstellungen'
    pg.wait_for_selector('#s-mitglieder >> text=Anna (du)');assert pg.inner_text('#haushalt')=='Testhaus' and 'Testhaus' in pg.inner_text('#s-haushalt') and pg.locator('.mitglied').count()==2
    pg.select_option('#s-einkaufstag',str(morgen));pg.wait_for_selector('text=Gespeichert')
    pg.screenshot(path=os.path.join(BILDER,'einstellungen.png'))
    pg.click('#reiter-plan');pg.wait_for_timeout(300)
    assert pg.locator('#p-tage .zeile').count()==7 and 'Heute' == pg.locator('#p-tage .zeile').nth(6).locator('span').inner_text()
    pg.click('#zahnrad');pg.wait_for_timeout(200);assert pg.input_value('#s-einkaufstag')==str(morgen)
    # Frisches: nicht im Wocheneinkauf, sondern am Kochtag im Kasten
    pg.click('#zahnrad');pg.select_option('#s-einkaufstag','');pg.wait_for_timeout(200)
    haken=lambda n:pg.locator('#s-artikel .zeile',has_text=n).locator('input')
    assert not haken('Lauch').is_checked();haken('Lauch').check();pg.wait_for_timeout(200)
    pg.click('#reiter-einkauf');pg.wait_for_timeout(300)
    pg.once('dialog',lambda d:d.accept());pg.get_by_label('Lauch löschen').click();pg.wait_for_timeout(300)
    pg.click('#reiter-plan');pg.wait_for_selector('#p-tage .zeile');tage.nth(0).select_option('r1');pg.wait_for_timeout(300)
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]')
    z=pg.locator('#p-zutaten .zeile',has_text='Lauch');assert 'frisch, kommt zum Kochen' in z.inner_text() and not z.locator('input').is_checked()
    pg.click('#p-abbrechen');pg.click('#reiter-einkauf');pg.wait_for_selector('#frisch:not([hidden])')
    t=pg.inner_text('#frisch');assert 'Frisch für heute' in t and 'Lauch' in t and 'Linsen' not in t,t
    pg.screenshot(path=os.path.join(BILDER,'frisch.png'),full_page=True)
    pg.click('#frisch-ok');pg.wait_for_selector('#frisch',state='hidden');assert zeile('Lauch')=='2 Stk'
    pg.locator('#liste .artikel',has_text='Lauch').click();assert pg.is_checked('#b-frisch')
    pg.uncheck('#b-frisch');pg.click('#aendern button:not([type])');pg.wait_for_timeout(300)
    pg.locator('#liste .artikel',has_text='Lauch').click();assert not pg.is_checked('#b-frisch');pg.click('#b-abbrechen')
    pg.click('#zahnrad');pg.wait_for_timeout(200);pg.select_option('#s-vortag','1');pg.wait_for_selector('text=Gespeichert')
    pg.screenshot(path=os.path.join(BILDER,'einstellungen.png'),full_page=True)
    # Kochbuch: aufnehmen, ansehen, zurückholen, entfernen
    pg.click('#reiter-rezepte')
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.click('#r-kochbuch');pg.wait_for_selector('text=Das Kochbuch ist noch leer.')
    pg.click('#r-eigene');pg.locator('#r-liste .artikel').click();assert pg.inner_text('#r-ins-buch')=='Ins Kochbuch' and not pg.is_visible('#r-holen')
    pg.click('#r-ins-buch');pg.wait_for_selector('text=Ins Kochbuch übernommen.');assert pg.inner_text('#r-ins-buch')=='Im Kochbuch aktualisieren'
    pg.click('#r-zurueck');pg.click('#r-kochbuch');assert 'bei euch' in pg.inner_text('#r-liste')
    assert pg.text_content('#r-liste h3')=='Eintopf & Curry'
    pg.click('#r-schnell');assert 'Kein Rezept passt zum Filter.' in pg.inner_text('#r-liste')
    pg.click('#r-schnell');pg.click('#r-veg');assert pg.locator('#r-liste .artikel').count()==1
    pg.screenshot(path=os.path.join(BILDER,'kategorien.png'),full_page=True);pg.click('#r-veg')
    pg.locator('#r-liste .artikel').click();t=pg.inner_text('#r-detail');assert '300 g Linsen' in t and pg.is_disabled('#r-holen'),t
    assert pg.inner_text('#r-merkmale')=='Eintopf & Curry · vegetarisch · 45 Min.' and not pg.is_visible('#r-filter')
    assert not pg.is_visible('#r-auf-liste') and not pg.is_visible('#r-gekocht') and not pg.is_visible('#r-ins-buch')
    pg.screenshot(path=os.path.join(BILDER,'kochbuch.png'),full_page=True)
    # Haushalt ohne dieses Rezept
    pg.evaluate("""async()=>{const c=(await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')).createClient();await c.from('rezepte').delete().eq('id','r1')}""")
    pg.click('#r-zurueck');pg.click('#r-kochbuch');pg.wait_for_timeout(200);pg.locator('#r-liste .artikel').click();pg.click('#r-holen')
    pg.wait_for_selector('text=Zu euren Rezepten hinzugefügt.');assert pg.is_visible('#r-auf-liste') and pg.get_attribute('#r-eigene','aria-pressed')=='true'
    pg.click('#r-zurueck');pg.click('#r-kochbuch');pg.locator('#r-liste .artikel').click()
    pg.once('dialog',lambda d:d.accept());pg.click('#r-entfernen');pg.wait_for_selector('text=Das Kochbuch ist noch leer.')
    pg.screenshot(path=os.path.join(BILDER,'kochbuchleer.png'))
    # Rezepte anlegen, bearbeiten, löschen
    pg.click('#reiter-rezepte')
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.click('#r-eigene');pg.click('#r-neu');pg.wait_for_selector('#rf[open]');pg.click('#rf-ok')
    assert 'Namen' in pg.inner_text('#rf-fehler')
    pg.fill('#rf-name','Nudeltopf');z=pg.locator('.rf-zutat')
    z.nth(0).locator('.rf-anzahl').fill('abc');z.nth(0).locator('.rf-artikel').fill('Nudeln');pg.click('#rf-ok')
    assert 'Nudeln' in pg.inner_text('#rf-fehler') and pg.is_visible('#rf')
    z.nth(0).locator('.rf-anzahl').fill('250');z.nth(0).locator('.rf-einheit').select_option('g')
    pg.click('#rf-dazu');z.nth(1).locator('.rf-artikel').fill('Pfeffer');z.nth(1).locator('.rf-hinweis').fill('nach Geschmack')
    pg.fill('#rf-anleitung','1. Kochen.\n2. Essen.');pg.fill('#rf-quelle','https://example.invalid/n')
    pg.screenshot(path=os.path.join(BILDER,'formular.png'))
    pg.click('#rf-ok');pg.wait_for_selector('#rf',state='hidden');pg.wait_for_selector('text=Gespeichert.')
    t=pg.inner_text('#r-detail');assert 'Nudeltopf' in t and '250 g Nudeln' in t and 'Pfeffer' in t and '2. Essen.' in t,t
    assert pg.get_attribute('#r-quelle','href')=='https://example.invalid/n'
    pg.click('#r-bearbeiten');pg.wait_for_selector('#rf[open]')
    assert pg.input_value('#rf-name')=='Nudeltopf' and z.count()==2 and pg.input_value('#rf-anleitung')=='1. Kochen.\n2. Essen.'
    z.nth(0).locator('.rf-anzahl').fill('300');z.nth(1).locator('button').click();pg.click('#rf-ok');pg.wait_for_selector('#rf',state='hidden')
    pg.wait_for_selector('#r-zutaten >> text=300 g Nudeln');assert 'Pfeffer' not in pg.inner_text('#r-zutaten')
    # geplant: Löschen warnt und bietet an, die Zutaten von der Liste zu nehmen
    pg.click('#reiter-plan');pg.wait_for_selector('#p-tage .zeile');tage.nth(3).select_option(label='Nudeltopf · 1 fehlt');pg.wait_for_timeout(300)
    if pg.is_visible('#p-weg'): pg.click('#w-nein')
    pg.click('#p-einkauf');pg.wait_for_selector('#p-dialog[open]');pg.click('#p-ok');pg.wait_for_selector('#p-dialog',state='hidden')
    pg.click('#reiter-rezepte');pg.wait_for_timeout(200)
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.locator('#r-liste .artikel',has_text='Nudeltopf').click();frage=[]
    pg.once('dialog',lambda d:(frage.append(d.message),d.accept()));pg.click('#r-loeschen');pg.wait_for_selector('#p-weg[open]')
    assert 'geplant' in frage[0] and 'Nudeln' in pg.inner_text('#w-liste'),frage
    pg.click('#w-ok');pg.wait_for_selector('#p-weg',state='hidden');assert 'Nudeltopf' not in pg.inner_text('#r-liste')
    pg.click('#reiter-einkauf');pg.wait_for_timeout(300);assert 'Nudeln' not in pg.inner_text('#liste')
    # Kochmodus: Portionen, direkt ändern, Schritte, gekocht
    pg.click('#reiter-rezepte')
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.click('#r-neu');pg.fill('#rf-name','Reispfanne');z=pg.locator('.rf-zutat')
    z.nth(0).locator('.rf-anzahl').fill('100');z.nth(0).locator('.rf-einheit').select_option('g');z.nth(0).locator('.rf-artikel').fill('Reis')
    pg.fill('#rf-anleitung','1. Reis kochen.\n2. Anrichten.');pg.click('#rf-ok');pg.wait_for_selector('#r-kochen')
    pg.click('#reiter-vorrat');rein('Reis','1','kg');pg.click('#reiter-plan');pg.wait_for_selector('#p-tage .zeile')
    tage.nth(3).select_option(label='Reispfanne · alles da');pg.wait_for_timeout(300)
    if pg.is_visible('#p-weg'): pg.click('#w-nein')
    menge.last.select_option('4');pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(BILDER,'plankochen.png'),full_page=True)
    pg.locator('#p-tage .kochen').last.click();pg.wait_for_selector('#km[open]')
    km=pg.locator('#km-zutaten');assert '200 g Reis' in km.inner_text() and pg.input_value('#km-menge')=='4' and pg.is_disabled('#km-zurueck')
    km.locator('input').check();pg.screenshot(path=os.path.join(BILDER,'koch1.png'))
    pg.get_by_label('Reis ändern').click();assert pg.input_value('#km-anzahl')=='200' and 'gespeichert wird sie für 2' in pg.inner_text('#km-zutat-info')
    pg.fill('#km-anzahl','300');pg.click('#km-zutat-form button:not([type])');pg.wait_for_selector('#km-zutat',state='hidden')
    assert '300 g Reis' in km.inner_text() and km.locator('input').is_checked()
    assert pg.evaluate("(async()=>{const d=await import('./js/db.js');const r=(await d.rezepte.alle()).find(x=>x.name==='Reispfanne');return (await d.rezepte.zutaten()).filter(z=>z.rezept_id===r.id).map(z=>z.anzahl)})()")==[150]
    pg.click('#km-zutat-neu');pg.fill('#km-name','Butter');pg.click('#km-zutat-form button:not([type])');pg.wait_for_selector('#km-zutat',state='hidden');assert 'Butter' in km.inner_text()
    pg.get_by_label('Butter ändern').click();pg.once('dialog',lambda d:d.accept());pg.click('#km-zutat-weg');pg.wait_for_selector('#km-zutat',state='hidden');assert 'Butter' not in km.inner_text()
    pg.click('#km-weiter');assert pg.inner_text('#km-nummer')=='Schritt 1 von 2' and pg.inner_text('#km-text')=='Reis kochen.'
    pg.screenshot(path=os.path.join(BILDER,'koch2.png'))
    pg.click('#km-schritt-aendern');pg.fill('#km-schritt-feld','Reis 12 Minuten kochen.');pg.click('#km-schritt-form button:not([type])');pg.wait_for_selector('#km-schritt',state='hidden')
    assert pg.inner_text('#km-text')=='Reis 12 Minuten kochen.'
    pg.click('#km-schritt-neu');pg.fill('#km-schritt-feld','Abgießen.');pg.click('#km-schritt-form button:not([type])');pg.wait_for_selector('#km-schritt',state='hidden')
    assert pg.inner_text('#km-nummer')=='Schritt 2 von 3' and pg.inner_text('#km-text')=='Abgießen.'
    pg.click('#km-schritt-aendern');pg.once('dialog',lambda d:d.accept());pg.click('#km-schritt-weg');pg.wait_for_selector('#km-schritt',state='hidden')
    assert pg.inner_text('#km-nummer')=='Schritt 2 von 2' and pg.inner_text('#km-text')=='Anrichten.' and pg.inner_text('#km-weiter')=='Gekocht'
    pg.click('#km-weiter');pg.wait_for_selector('#r-gekocht-dialog[open]');assert 'bleiben 700 g' in pg.inner_text('#g-liste'),pg.inner_text('#g-liste')
    pg.click('#g-ok');pg.wait_for_selector('#km-ergebnis >> text=vom Vorrat abgebucht')
    pg.click('#km-zu');pg.wait_for_selector('#km',state='hidden');pg.wait_for_selector('#p-tage >> text=gekocht')
    if pg.is_visible('#p-weg'): pg.click('#w-nein')
    pg.click('#reiter-rezepte');pg.wait_for_timeout(200)
    if pg.is_visible('#r-zurueck'): pg.click('#r-zurueck')
    pg.locator('#r-liste .artikel',has_text='Reispfanne').click();pg.click('#r-kochen');pg.wait_for_selector('#km[open]');pg.click('#km-zu')
    assert '150 g Reis' in pg.inner_text('#r-zutaten') or pg.input_value('#r-menge')!='2'
    pg.click('#logout');pg.wait_for_selector('#login:not([hidden])')
    r=b.new_page(service_workers='block');r.on('pageerror',lambda e:err.append(str(e)))
    r.route('https://cdn.jsdelivr.net/**',lambda x:x.fulfill(body=STUB,content_type='text/javascript',headers={'access-control-allow-origin':'*'}))
    r.goto('http://127.0.0.1:8765/index.html#type=recovery');r.wait_for_selector('#passwort-dialog[open]')
    r.screenshot(path=os.path.join(BILDER,'passwort.png'));r.fill('#neues-passwort','testwert123');r.click('#passwort-neu button');r.wait_for_selector('#passwort-dialog:not([open])',state='attached')
    assert r.evaluate('window.neu')=='testwert123'
    r.goto('about:blank');r.goto('http://127.0.0.1:8765/index.html#error=access_denied');r.wait_for_selector('text=abgelaufen')
    assert not err,err;print('UI_TEST_OK');b.close()
