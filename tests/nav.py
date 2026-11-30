"""Navegación con la flecha de atrás, vista previa del fotógrafo, copiar link y marca de agua Mínima.
Usa un servidor web local (el historial del navegador no funciona con file://).
Uso: python3 tests/nav.py"""
import asyncio, glob, json, os, sys, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOCK=open(ROOT+'/tests/mock-supabase.js').read()
SEED="""(function(){if(!localStorage.getItem('__galmock'))localStorage.setItem('__galmock',JSON.stringify({users:[
 {id:'u-aurora',email:'aurora@test.com',password:'clave123'}],access:{},tables:{galeria_estudios:[],galeria_publicas:[],galeria_pedidos:[]},failUploads:0}));})();"""
OUT=os.environ.get('OUT','/home/claude/shots')
os.makedirs(OUT,exist_ok=True)
fails=[]
def check(cond,msg):
    print(('OK   ' if cond else 'FALLA')+' '+msg)
    if not cond: fails.append(msg)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
async def main():
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT))
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    APP='http://127.0.0.1:%d/index.html'%srv.server_address[1]
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':844})
        await ctx.grant_permissions(['clipboard-read','clipboard-write'])
        await ctx.add_init_script(SEED); await ctx.add_init_script(MOCK)
        # sin internet: la librería y las tipografías externas no hacen falta con el simulador y a veces tardan
        await ctx.route('**/*',lambda r:r.continue_() if '127.0.0.1' in r.request.url else r.abort())
        errs=[]
        pg=await ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(APP); await pg.wait_for_timeout(500)
        await pg.fill('#lu','aurora@test.com'); await pg.fill('#lp','clave123'); await pg.click('#loginBtn'); await pg.wait_for_timeout(600)
        await pg.fill('#obName','Filmarte Audiovisuales'); await pg.fill('#obWa','11 2345 6789'); await pg.click('#obGo'); await pg.wait_for_timeout(800)
        # página nueva con álbum en marca Mínima
        await pg.select_option('#nsType','evento'); await pg.fill('#nsName','XV de Sofi'); await pg.click('#nsAdd'); await pg.wait_for_timeout(300)
        check(await pg.is_visible('#naWm'),'al sumar un álbum se elige su marca de agua')
        src0=await pg.get_attribute('#naWmPrev','src')
        await pg.select_option('#naWm','minima'); await pg.wait_for_timeout(200)
        src1=await pg.get_attribute('#naWmPrev','src')
        check(src0 and src0.startswith('data:image') and src1!=src0,'al elegir la marca se ve una vista previa chiquita que cambia')
        await pg.locator('.wmpick').screenshot(path=OUT+'/nav_wmpick_minima.png')
        await pg.select_option('#naWm','suave'); await pg.wait_for_timeout(200); await pg.locator('.wmpick').screenshot(path=OUT+'/nav_wmpick_suave.png')
        await pg.select_option('#naWm','fuerte'); await pg.wait_for_timeout(200); await pg.locator('.wmpick').screenshot(path=OUT+'/nav_wmpick_fuerte.png')
        await pg.select_option('#naWm','minima'); await pg.fill('#naTitle','Fiesta')
        await pg.set_input_files('#naFiles',sorted(glob.glob(ROOT+'/tests/fotos/*.jpg')))
        await pg.wait_for_function("document.querySelector('#progTxt').textContent.startsWith('Listo')",timeout=60000)
        await pg.click('#sPublish'); await pg.wait_for_timeout(1500)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        check(st['tables']['galeria_publicas'][0]['datos']['pages'][0]['acts'][0].get('wmL')=='minima','el álbum guarda su marca Mínima')
        # atrás: de la página del evento a "Mis páginas"
        await pg.go_back(); await pg.wait_for_timeout(400)
        check(await pg.is_visible('#tColegios') and not await pg.is_visible('#tSchool'),'atrás desde la página vuelve a "Mis páginas"')
        check(await pg.locator('[data-a=copy]').count()==1,'cada página tiene su botón "Copiar link"')
        await pg.click('[data-a=copy]'); await pg.wait_for_timeout(300)
        clip=await pg.evaluate('navigator.clipboard.readText()')
        check(clip.endswith('/filmarte-audiovisuales/xv-de-sofi'),'"Copiar link" copia el link de la página ('+clip+')')
        # vista previa y vuelta
        await pg.click('[data-a=view]'); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#prevBar') and await pg.is_visible('#pub'),'"Ver página" muestra la vista previa con la barra para volver')
        await pg.screenshot(path=OUT+'/nav_01_vista_previa.png')
        await pg.click('.act >> nth=0'); await pg.wait_for_timeout(800)
        await pg.click('.ph .open >> nth=0'); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#viewer'),'abre una foto grande')
        sharp=await pg.evaluate("document.querySelector('#frame').classList.contains('clear')")
        check(sharp,'en marca Mínima la foto grande se ve nítida, sin el efecto borroso')
        await pg.screenshot(path=OUT+'/nav_02_visor_minima.png')
        await pg.go_back(); await pg.wait_for_timeout(400)
        check(not await pg.is_visible('#viewer') and await pg.is_visible('#vAct'),'atrás cierra la foto grande y queda en el álbum')
        await pg.go_back(); await pg.wait_for_timeout(400)
        check(await pg.is_visible('#vSchool') and await pg.is_visible('#pub'),'atrás desde el álbum vuelve a la lista de álbumes')
        await pg.go_back(); await pg.wait_for_timeout(400)
        check(await pg.is_visible('#panel') and not await pg.is_visible('#pub'),'atrás desde la vista previa vuelve al panel')
        # botón Volver al panel
        await pg.click('[data-a=view]'); await pg.wait_for_timeout(400); await pg.click('#prevBack'); await pg.wait_for_timeout(400)
        check(await pg.is_visible('#tColegios') and not await pg.is_visible('#prevBar'),'"← Volver al panel" vuelve a donde estaba')
        # desde la página del evento: vista previa y vuelta al mismo lugar
        await pg.click('[data-a=open]'); await pg.wait_for_timeout(300)
        await pg.click('[data-t=marca]'); await pg.wait_for_timeout(300)
        check('Mínima' in await pg.inner_text('#mWmL'),'"Mi marca" ofrece la marca Mínima')
        await pg.select_option('#mWmL','minima'); await pg.wait_for_timeout(400)
        await pg.locator('#wmPrev').screenshot(path=OUT+'/nav_03_marca_minima.png')
        await pg.select_option('#mWmL','media'); await pg.wait_for_timeout(400)
        await pg.locator('#wmPrev').screenshot(path=OUT+'/nav_04_marca_media.png')
        await pg.go_back(); await pg.wait_for_timeout(400)
        check(await pg.is_visible('#tSchool'),'atrás desde "Mi marca" vuelve a la página que estaba abierta')
        # familia en el celu: atrás desde el álbum no se va del sitio
        fam=await ctx.new_page(); fam.on('pageerror',lambda e:errs.append(str(e)))
        slug=st['tables']['galeria_estudios'][0]['slug']
        await fam.goto(APP+'?e='+slug+'&p=xv-de-sofi'); await fam.wait_for_selector('.act')
        await fam.click('.act >> nth=0'); await fam.wait_for_timeout(800)
        await fam.click('.pick >> nth=0'); await fam.wait_for_timeout(200)
        await fam.go_back(); await fam.wait_for_timeout(400)
        check(await fam.is_visible('#vSchool') and 'xv-de-sofi' in fam.url,'familia: atrás desde el álbum vuelve a los álbumes, sin salir del sitio')
        check(not await fam.is_visible('#prevBar'),'familia: no ve la barra de vista previa')
        await fam.click('.act >> nth=0'); await fam.wait_for_timeout(600)
        check(await fam.locator('.ph.on').count()==1,'familia: no pierde la foto que ya había elegido')
        # el fotógrafo abre su página pública con su sesión: ve la barra para ir a su panel
        await pg.goto(APP+'?e='+slug+'&p=xv-de-sofi'); await pg.wait_for_selector('.act'); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#prevBar') and 'Ir a mi panel' in await pg.inner_text('#prevBack'),'el dueño que abre su página pública ve "Ir a mi panel"')
        await pg.click('#prevBack'); await pg.wait_for_timeout(1200)
        check(await pg.is_visible('#panel'),'"Ir a mi panel" lo lleva a su panel')
        await pg.click('[data-t=marca]'); await pg.wait_for_timeout(300)
        for lv in ['suave','media','fuerte']:
            await pg.select_option('#mWmL',lv); await pg.wait_for_timeout(400)
            await pg.locator('#wmPrev').screenshot(path=OUT+'/nav_marca_'+lv+'.png')
        check(not errs,'sin errores de JavaScript '+str(errs[:3]))
        await b.close()
    srv.shutdown()
    print('\nRESULTADO:', 'TODO OK' if not fails else str(len(fails))+' fallas')
    sys.exit(1 if fails else 0)
asyncio.run(main())
