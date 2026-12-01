"""Impresiones y combos con varias fotos (ej: 2 fotos por $15.000, combo 3 fotos + mural) y fotógrafos que venden solo impresas.
Uso: python3 tests/combos.py"""
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP='file://'+ROOT+'/index.html'
MOCK=open(ROOT+'/tests/mock-supabase.js').read()
SEED="""(function(){if(!localStorage.getItem('__galmock'))localStorage.setItem('__galmock',JSON.stringify({users:[
 {id:'u-ana',email:'ana@test.com',password:'clave123'}],access:{},tables:{galeria_estudios:[],galeria_publicas:[],galeria_pedidos:[]},failUploads:0}));})();"""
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
        await ctx.route('**/*',lambda r:r.abort() if r.request.url.startswith('http') else r.continue_())
        errs=[]
        pg=await ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(APP); await pg.wait_for_selector('#lu')
        await pg.fill('#lu','ana@test.com'); await pg.fill('#lp','clave123'); await pg.click('#loginBtn'); await pg.wait_for_selector('#obName')
        await pg.fill('#obName','Ana Fotos'); await pg.fill('#obWa','11 5555 6666'); await pg.click('#obGo'); await pg.wait_for_selector('#panel:not(.hide)')
        # Precios: sin digitales, "2 fotos impresas" y un combo con mural
        await pg.click('[data-t=productos]'); await pg.wait_for_timeout(300)
        while await pg.locator('#digList .del').count(): await pg.click('#digList .del >> nth=0'); await pg.wait_for_timeout(100)
        check(await pg.locator('#digList .prod').count()==0,'se pueden borrar todas las fotos digitales (vende solo impresas)')
        while await pg.locator('#extList .prod').count(): await pg.click('#extList .prod >> nth=0 >> .del'); await pg.wait_for_timeout(100)
        await pg.click('#addExt'); await pg.wait_for_timeout(100)
        r0=pg.locator('#extList .prod').nth(0)
        await r0.locator('[data-k=name]').fill('2 Fotos impresa 15x21'); await r0.locator('[data-k=price]').fill('15000')
        check(await r0.locator('[data-f=max]').input_value()=='2' and await r0.locator('[data-f=min]').input_value()=='2','sin configurar nada, "2 Fotos" en el nombre ya pide 2 fotos')
        await pg.click('#addExt'); await pg.wait_for_timeout(100)
        r1=pg.locator('#extList .prod').nth(1)
        await r1.locator('[data-k=name]').fill('Combo 3 fotos + mural'); await r1.locator('[data-k=price]').fill('30000')
        await r1.locator('[data-f=label]').fill('Foto 15×21'); await r1.locator('[data-f=max]').fill('3'); await r1.locator('[data-f=min]').fill('3')
        await r1.locator('.addpart').click(); await pg.wait_for_timeout(100)
        await r1.locator('.part >> nth=1 >> [data-f=label]').fill('Mural')
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path=OUT+'/combos_01_precios.png',full_page=True)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        ext=st['tables']['galeria_estudios'][0]['datos']['ext']
        check(ext[1]['parts'][0]=={'label':'Foto 15×21','min':3,'max':3} and ext[1]['parts'][1]['label']=='Mural','el combo guarda sus partes (3 fotos + mural)')
        # página con álbum
        await pg.click('[data-t=colegios]'); await pg.fill('#nsName','Jardín Arcoíris'); await pg.click('#nsAdd'); await pg.wait_for_timeout(300)
        await pg.fill('#naTitle','Acto de fin de año')
        await pg.set_input_files('#naFiles',sorted(glob.glob(ROOT+'/tests/fotos/*.jpg')))
        await pg.wait_for_function("document.querySelector('#progTxt').textContent.startsWith('Listo')",timeout=60000)
        await pg.click('#sPublish'); await pg.wait_for_timeout(1500)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        slug=st['tables']['galeria_estudios'][0]['slug']; ps=st['tables']['galeria_publicas'][0]['datos']['pages'][0]['slug']
        # familia
        fam=await ctx.new_page(); fam.on('pageerror',lambda e:errs.append(str(e)))
        await fam.goto(APP+'?e='+slug+'&p='+ps); await fam.wait_for_selector('.act',timeout=15000)
        await fam.click('.act >> nth=0'); await fam.wait_for_selector('.pick')
        for k in (0,1,2,3): await fam.click('.pick >> nth=%d'%k)
        check('impresiones' in (await fam.inner_text('#cbTotal')).lower(),'sin digitales, la barra no muestra $0: invita a elegir impresiones')
        await fam.click('#cbGo'); await fam.wait_for_timeout(300)
        check(await fam.is_disabled('#of button[type=submit]'),'sin impresiones elegidas no deja mandar el pedido')
        await fam.click('#sheetBox [data-p="0"]'); await fam.wait_for_timeout(150)
        await fam.click('#sheetBox [data-p="1"]'); await fam.wait_for_timeout(150)
        n=await fam.locator('#sheetBox select[data-u]').count()
        check(n==6,'2 fotos + combo (3 fotos + mural) = 6 lugares para elegir foto ('+str(n)+')')
        vals=await fam.eval_on_selector_all('#sheetBox select[data-u]','els=>els.map(e=>e.value)')
        check(len(set(vals[:2]))==2,'el combo de 2 fotos arranca con 2 fotos distintas')
        await fam.select_option('#sheetBox select[data-u] >> nth=5',index=3)
        txt=await fam.inner_text('#sheetBox')
        check('Mural' in txt and '1 de 3' in txt,'cada lugar dice qué es (Foto 15×21 · 1 de 3, Mural)')
        check('45.000' in txt.replace(' ',' '),'el total suma $15.000 + $30.000')
        await fam.screenshot(path=OUT+'/combos_02_pedido.png',full_page=True)
        await fam.fill('#oKid','Benja Pérez'); await fam.fill('#oGrade','Sala de 5'); await fam.fill('#oWa','11 2222 3333')
        await fam.click('#of button[type=submit]'); await fam.wait_for_timeout(800)
        msg=await fam.inner_text('#sheetBox .msg')
        check('1 × Combo 3 fotos + mural' in msg and 'Mural: #00' in msg and 'Foto 15×21: #00' in msg,'el WhatsApp detalla las fotos de cada parte del combo')
        check('1 × 2 Fotos impresa 15x21' in msg,'el WhatsApp incluye el producto de 2 fotos')
        await fam.screenshot(path=OUT+'/combos_03_mensaje.png',full_page=True)
        st=json.loads(await pg.evaluate("localStorage.getItem('__galmock')"))
        ped=[r for r in st['tables']['galeria_pedidos'] if r['tipo']=='pedido'][-1]['datos']
        check(len(ped['prints'])==6 and ped['total']==45000,'el pedido guardado tiene las 6 fotos a imprimir y el total')
        check(not errs,'sin errores de JavaScript '+str(errs[:3]))
        await b.close()
    print('\nRESULTADO:', 'TODO OK' if not fails else str(len(fails))+' fallas')
    sys.exit(1 if fails else 0)
asyncio.run(main())
