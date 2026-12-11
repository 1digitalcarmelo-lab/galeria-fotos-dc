"""Prueba de punta a punta de la Galería con el simulador de Supabase.
Uso: python3 tests/e2e.py   (necesita playwright; usa las fotos de tests/fotos)"""
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP='file://'+ROOT+'/index.html'
MOCK=open(ROOT+'/tests/mock-supabase.js').read()
SEED="""(function(){if(!localStorage.getItem('__galmock'))localStorage.setItem('__galmock',JSON.stringify({users:[
 {id:'u-aurora',email:'aurora@test.com',password:'clave123'},{id:'u-vencido',email:'vencido@test.com',password:'clave123'}],
 access:{'u-vencido':'trial_expired'},tables:{galeria_estudios:[],galeria_publicas:[],galeria_pedidos:[]},failUploads:0}));})();"""
OUT=os.environ.get('OUT','/home/claude/shots')
os.makedirs(OUT,exist_ok=True)
fails=[]
def check(cond,msg):
    print(('OK   ' if cond else 'FALLA')+' '+msg)
    if not cond: fails.append(msg)

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':844})
        await ctx.add_init_script(SEED); await ctx.add_init_script(MOCK)
        # sin internet: la librería y las tipografías externas no hacen falta con el simulador y a veces tardan
        await ctx.route('**/*',lambda r:r.abort() if r.request.url.startswith('http') else r.continue_())
        errs=[]
        pg=await ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(APP); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#login'),'arranca en el ingreso')
        await pg.screenshot(path=OUT+'/01_login.png')
        # contraseña mal
        await pg.fill('#lu','aurora@test.com'); await pg.fill('#lp','mal'); await pg.click('#loginBtn'); await pg.wait_for_timeout(300)
        check('no coinciden' in await pg.inner_text('#loginErr'),'avisa contraseña incorrecta')
        await pg.fill('#lp','clave123'); await pg.click('#loginBtn'); await pg.wait_for_timeout(600)
        check(await pg.is_visible('#obF'),'primer ingreso: pide nombre del estudio')
        await pg.screenshot(path=OUT+'/02_bienvenida.png')
        await pg.fill('#obName','Estudio Aurora'); await pg.fill('#obWa','11 2345 6789'); await pg.click('#obGo'); await pg.wait_for_timeout(800)
        check(await pg.is_visible('#panel'),'entra al panel')
        check('Prueba gratis activa' in await pg.inner_text('#acctNote'),'muestra la prueba activa')
        await pg.screenshot(path=OUT+'/03_panel_vacio.png',full_page=True)
        # nueva página
        await pg.fill('#nsName','Escuela N.º 3 José de San Martín'); await pg.fill('#nsLoc','Moreno'); await pg.click('#nsAdd'); await pg.wait_for_timeout(300)
        check(await pg.is_visible('#tSchool'),'abre la página nueva')
        link=await pg.inner_text('#sLink b'); print('     link:',link)
        check(link.endswith('/estudio-aurora/escuela-n-3-jose-de-san-martin'),'arma el link con estudio y página')
        await pg.fill('#naTitle','Acto 25 de Mayo'); await pg.fill('#naTurno','Turno mañana')
        await pg.set_input_files('#naFiles',sorted(glob.glob(ROOT+'/tests/fotos/*.jpg')))
        await pg.wait_for_function("document.querySelector('#progTxt').textContent.startsWith('Listo')",timeout=60000)
        check('6 fotos subidas' in await pg.inner_text('#progTxt'),'sube las 6 fotos')
        await pg.screenshot(path=OUT+'/04_album_subido.png',full_page=True)
        await pg.click('#sPublish'); await pg.wait_for_timeout(1500)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        pub=st['tables']['galeria_publicas'][0]['datos']
        check(len(pub['pages'][0]['acts'])==1 and len(pub['pages'][0]['acts'][0]['photos'])==6,'la copia publicada tiene el álbum con 6 fotos')
        check('files' not in pub['pages'][0]['acts'][0],'la copia pública no expone la lista de archivos')
        check([x.get('c') for x in pub['pages'][0]['acts'][0]['photos']][:2]==['foto1','foto2'],'cada foto publica el código de su archivo original')
        keys=await pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('__galmock_f:u-aurora/'))");nf=len(keys);check(nf==12,'hay 12 archivos en el bucket (vista previa + miniatura)')
        check('Todo guardado' in await pg.inner_text('#saveSt'),'muestra "Todo guardado"')
        # cobro con alias
        await pg.click('[data-t=cobro]'); await pg.check('[name=cobro][value=alias]'); await pg.fill('#mAlias','aurora.fotos'); await pg.wait_for_timeout(1500)
        # familia
        slug=st['tables']['galeria_estudios'][0]['slug']; ps=pub['pages'][0]['slug']
        fam=await ctx.new_page(); fam.on('pageerror',lambda e:errs.append(str(e)))
        await fam.goto(APP+'?e='+slug+'&p='+ps); await fam.wait_for_selector('#pSchool:has-text("Escuela")',timeout=15000)
        check(await fam.is_visible('#pub') and 'Escuela' in await fam.inner_text('#pSchool'),'la familia ve la página del colegio')
        await fam.screenshot(path=OUT+'/05_familia_colegio.png',full_page=True)
        await fam.click('.act >> nth=0'); await fam.wait_for_timeout(1200)
        check(await fam.locator('.ph').count()==6,'la familia ve las 6 fotos')
        await fam.click('.ph .open >> nth=0'); await fam.wait_for_timeout(400)
        check(await fam.is_visible('#viewer') and not await fam.evaluate("document.querySelector('#frame').classList.contains('clear')"),'la foto grande tiene el efecto borroso con la franja (marca que no es Mínima)')
        await fam.click('#vClose'); await fam.wait_for_timeout(300)
        await fam.click('.pick >> nth=0'); await fam.click('.pick >> nth=2')
        await fam.screenshot(path=OUT+'/06_familia_album.png',full_page=True)
        await fam.click('#cbGo'); await fam.wait_for_timeout(300)
        await fam.fill('#oKid','Mateo Suárez'); await fam.fill('#oGrade','4.º B'); await fam.fill('#oWa','1155551234')
        check('aurora.fotos' in await fam.inner_text('#sheetBox'),'muestra el alias guardado')
        await fam.click('#of button[type=submit]'); await fam.wait_for_timeout(800)
        msg=await fam.inner_text('#sheetBox .msg'); print('     '+msg.replace('\n','\n     '))
        check('foto1, foto3' in msg,'el mensaje lleva los códigos originales de las fotos')
        href=await fam.get_attribute('#sheetBox a.wa','href')
        check(href.startswith('https://wa.me/5491123456789'),'el WhatsApp va al número del fotógrafo')
        await fam.screenshot(path=OUT+'/07_pedido_listo.png')
        # inexistente
        await fam.goto(APP+'?e=no-existe'); await fam.wait_for_timeout(600)
        check('No encontramos' in await fam.inner_text('#pActs'),'link inexistente avisa')
        # estudio sin página: lista
        await fam.goto(APP+'?e='+slug); await fam.wait_for_selector('.act',timeout=15000)
        check(await fam.locator('.act').count()==1,'el link del estudio lista sus páginas')
        # panel: pedido guardado
        await pg.reload(); await pg.wait_for_selector('#panel:not(.hide)',timeout=15000); await pg.wait_for_function("document.querySelector('#pcount').textContent=='1'",timeout=15000)
        check(await pg.is_visible('#panel'),'al recargar sigue adentro (sesión guardada)')
        check(await pg.inner_text('#pcount')=='1','el pedido aparece en el contador')
        await pg.click('[data-t=pedidos]'); await pg.wait_for_timeout(500)
        txt=await pg.inner_text('#orderList')
        check('Mateo Suárez' in txt and 'foto1.jpg' in txt,'el pedido muestra el nombre y los archivos originales')
        await pg.screenshot(path=OUT+'/08_pedidos.png',full_page=True)
        await pg.click('[data-a=paid]'); await pg.wait_for_timeout(600)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        check(st['tables']['galeria_pedidos'][0]['estado']=='pagado','marcar pagado queda guardado')
        # pedido a mano
        await pg.fill('#moCodes','foto2, 5'); await pg.fill('#moName','Sofía'); await pg.click('#moAdd'); await pg.wait_for_timeout(800)
        check(await pg.locator('.order').count()==2,'agrega un pedido a mano')
        # marca: nombre se guarda y se publica
        await pg.click('[data-t=marca]'); await pg.fill('#mName','Aurora Fotografía'); await pg.wait_for_timeout(1500)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        check(st['tables']['galeria_publicas'][0]['datos']['studio']=='Aurora Fotografía','el nombre nuevo llega a la página pública')
        await pg.screenshot(path=OUT+'/09_marca.png',full_page=True)
        # precios propios por página: no tocan los generales
        await pg.click('[data-t=productos]'); await pg.wait_for_timeout(300)
        est=lambda st:st['tables']['galeria_estudios'][0]['datos']
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')")); gen=est(st)['dig'][0]['price']
        await pg.select_option('#scopeSel',index=1); await pg.wait_for_timeout(200)
        check(not await pg.is_visible('#digList'),'una página sin precios propios no muestra listas para editar')
        await pg.check('#scopeOwn'); await pg.wait_for_timeout(300)
        await pg.fill('#digList .prod >> nth=0 >> [data-k=price]','777'); await pg.wait_for_timeout(1600)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        check(est(st)['dig'][0]['price']==gen and est(st)['schools'][0]['dig'][0]['price']==777,'cambiar los precios de una página no cambia los generales')
        pp=st['tables']['galeria_publicas'][0]['datos']['pages'][0]
        check(pp.get('dig') and pp['dig'][0]['price']==777,'la página publica sus propios precios')
        await pg.screenshot(path=OUT+'/09b_precios_pagina.png',full_page=True)
        await fam.goto(APP+'?e='+slug+'&p='+ps); await fam.wait_for_selector('.act'); await fam.click('.act >> nth=0'); await fam.wait_for_timeout(800)
        await fam.click('.pick >> nth=0'); await fam.wait_for_timeout(200)
        check('777' in await fam.inner_text('#cbTotal'),'la familia ve el precio propio de esa página')
        await fam.click('.pick >> nth=0')
        # selección por secciones
        await pg.click('[data-t=colegios]'); await pg.click('[data-a=open] >> nth=0'); await pg.wait_for_timeout(300)
        await pg.click('.actbtns button:has-text("selección")'); await pg.click('[data-pre=xv]'); await pg.click('#secSave'); await pg.wait_for_timeout(1500)
        await fam.goto(APP+'?e='+slug+'&p='+ps); await fam.wait_for_selector('.act'); await fam.click('.act >> nth=0'); await fam.wait_for_timeout(800)
        check(await fam.is_visible('#secBar'),'la familia ve las secciones de selección')
        check('entre 1 y 3' in await fam.inner_text('#secBar'),'las secciones muestran el rango (entre 1 y 3)')
        await fam.click('.pick >> nth=1'); await fam.click('#sheetBox [data-i="0"]'); await fam.click('#secOk')
        await fam.click('#cbGo'); await fam.fill('#sName','Martina')
        check(await fam.is_disabled('#sf button[type=submit]') and 'te falta elegir' in (await fam.inner_text('#sheetBox')).lower(),'no deja mandar la selección sin llegar al mínimo')
        await fam.click('#sBack2')
        await fam.click('.pick >> nth=2'); await fam.click('#sheetBox [data-i="1"]'); await fam.click('#sheetBox [data-i="2"]'); await fam.click('#secOk')
        await fam.click('#cbGo'); await fam.click('#sf button[type=submit]'); await fam.wait_for_timeout(800)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        check(any(r['tipo']=='seleccion' for r in st['tables']['galeria_pedidos']),'la selección queda guardada')
        # borrar álbum
        await pg.click('.actbtns .danger'); await pg.click('#dGo'); await pg.wait_for_timeout(1500)
        keys=await pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('__galmock_f:')&&!k.includes('/logo'))")
        check(len(keys)==0,'borrar el álbum borra sus fotos del bucket')
        # salir
        await pg.click('#toLogin'); await pg.wait_for_timeout(800)
        check(await pg.is_visible('#login'),'salir vuelve al ingreso')
        # usuario sin acceso
        await pg.fill('#lu','vencido@test.com'); await pg.fill('#lp','clave123'); await pg.click('#loginBtn'); await pg.wait_for_timeout(800)
        check('Terminó tu prueba' in await pg.inner_text('#gateBox'),'cuenta vencida ve el aviso para escribir a DC')
        await pg.screenshot(path=OUT+'/10_vencido.png')
        check(not errs,'sin errores de JavaScript '+str(errs[:3]))
        await b.close()
    print('\nRESULTADO:', 'TODO OK' if not fails else str(len(fails))+' fallas')
    sys.exit(1 if fails else 0)
asyncio.run(main())
