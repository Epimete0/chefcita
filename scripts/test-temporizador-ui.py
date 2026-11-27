from playwright.sync_api import sync_playwright

def red(route):
    if 'localhost:3013' in route.request.url or '127.0.0.1:8089' in route.request.url:
        route.continue_()
    else:
        route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 375, 'height': 812})
    ctx.route('**/*', red)
    page = ctx.new_page()
    page.goto('http://localhost:3013', wait_until='domcontentloaded', timeout=120000)
    page.add_style_tag(content='nextjs-portal { display: none !important; }')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_recetas_v3') || '[]').some(r => r.nombre === 'Torta ficticia')", timeout=60000)
    page.evaluate("""() => { const r = JSON.parse(localStorage.getItem('chefcita_real_recetas_v3')).find(r => r.nombre === 'Torta ficticia'); localStorage.setItem('chefcita-temporizador-' + r.id, JSON.stringify({pasoId:'paso-ficticio', terminaEn: Date.now()+120000, segundosPausados:0})); }""")
    page.get_by_role('button', name='Productos', exact=True).first.click()
    page.get_by_role('button', name='Torta ficticia').click()
    page.get_by_role('tab', name='Preparar').click()
    page.get_by_role('button', name='Pausar').click()
    page.get_by_role('button', name='Seguir').wait_for()
    valor = page.evaluate("""() => { const k = Object.keys(localStorage).find(k => k.startsWith('chefcita-temporizador-')); return JSON.parse(localStorage.getItem(k)); }""")
    assert valor['terminaEn'] is None and 110 <= valor['segundosPausados'] <= 120
    page.get_by_role('button', name='Productos', exact=True).first.click()
    page.get_by_role('button', name='Torta ficticia').click()
    page.get_by_role('tab', name='Preparar').click()
    page.get_by_role('button', name='Seguir').wait_for()
    page.get_by_role('button', name='Seguir').click()
    page.get_by_role('button', name='Pausar').wait_for()
    page.get_by_role('button', name='Cerrar temporizador').click()
    print('Temporizador recuperado, pausado y reanudado en navegador', flush=True)
    browser.close()
