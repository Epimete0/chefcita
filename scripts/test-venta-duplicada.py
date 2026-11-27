from playwright.sync_api import sync_playwright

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
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Cliente ficticia' && p.estado === 'entregado')", timeout=60000)
    page.get_by_role('button', name='Productos', exact=True).first.click()
    page.get_by_role('button', name='Receta incompleta ficticia').click()
    page.get_by_role('main').get_by_role('button', name='Anotar venta', exact=True).click()
    page.get_by_role('dialog').locator('input[type="date"]').fill('2026-10-25')
    page.get_by_role('dialog').locator('input[inputmode="numeric"]').first.fill('10000')
    antes = page.evaluate("JSON.parse(localStorage.getItem('chefcita_real_ventas_v3') || '[]').length")
    mensajes = []
    def cancelar(dialog):
        mensajes.append(dialog.message)
        dialog.dismiss()
    page.once('dialog', cancelar)
    page.get_by_role('button', name='Guardar venta', exact=True).click()
    assert mensajes and 'pedido registrado' in mensajes[0]
    assert page.evaluate("JSON.parse(localStorage.getItem('chefcita_real_ventas_v3') || '[]').length") == antes
    page.once('dialog', lambda dialog: dialog.accept())
    page.get_by_role('button', name='Guardar venta', exact=True).click()
    page.wait_for_function("n => JSON.parse(localStorage.getItem('chefcita_real_ventas_v3') || '[]').length === n + 1", arg=antes, timeout=30000)
    page.wait_for_function("!localStorage.getItem('chefcita_pendientes_datos_v1') || Object.keys(JSON.parse(localStorage.getItem('chefcita_pendientes_datos_v1'))).length === 0", timeout=60000)
    print('Aviso de posible duplicado permite cancelar o guardar una venta distinta', flush=True)
    browser.close()
