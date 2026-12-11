import sys
from playwright.sync_api import sync_playwright
ARGS=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
ids=sys.argv[1:]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS)
    pg=b.new_page(viewport={'width':1280,'height':800},reduced_motion='reduce')
    errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text[:200]))
    pg.goto('http://127.0.0.1:8766/index.html'); pg.wait_for_timeout(10000)
    pg.evaluate("document.querySelector('#barrio').scrollIntoView()"); pg.wait_for_timeout(800)
    pg.screenshot(path='n_todo.png')
    for i in ids:
        pg.evaluate(f"window.barrio.ir('{i}')"); pg.wait_for_timeout(5500)
        pg.screenshot(path=f'n_{i}.png')
    print(errs[:4]); b.close()
