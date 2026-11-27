from playwright.sync_api import sync_playwright
import re

def red(route):
    if 'localhost:3013' in route.request.url or '127.0.0.1:8089' in route.request.url: route.continue_()
    else: route.abort()
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 375, 'height': 812})
    ctx.route('**/*', red)
    page = ctx.new_page()
    page.goto('http://localhost:3013', wait_until='domcontentloaded', timeout=120000)
    page.add_style_tag(content='nextjs-portal { display: none !important; }')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Preparacion ficticia' && p.estado === 'listo')", timeout=60000)
    page.get_by_role('button', name=re.compile(r'Pedidos')).last.click()
    page.locator('article').filter(has_text='Preparacion ficticia').get_by_role('button', name='Marcar entregado').click()
    page.get_by_label('Fecha en que se entregó').fill('2026-10-25')
    page.get_by_text('Ya hay una venta de este producto en esta fecha.', exact=False).wait_for()
    page.get_by_role('dialog').get_by_role('button', name='Cerrar').click()
    assert page.evaluate("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3')).find(p => p.cliente_nombre === 'Preparacion ficticia').estado") == 'listo'
    print('Aviso de venta existente al entregar verificado', flush=True)
    browser.close()
