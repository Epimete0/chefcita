import json
import re
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright

def red(route):
    if 'localhost:3013' in route.request.url or '127.0.0.1:8089' in route.request.url: route.continue_()
    else: route.abort()

def field(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, (int, float)): return {'doubleValue': v}
    return {'stringValue': v}

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 375, 'height': 812})
    ctx.route('**/*', red)
    page = ctx.new_page()
    page.goto('http://localhost:3013', wait_until='domcontentloaded', timeout=120000)
    page.add_style_tag(content='nextjs-portal { display: none !important; }')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_recetas_v3') || '[]').some(r => r.nombre === 'Receta incompleta ficticia')", timeout=60000)
    recipe_id = page.evaluate("JSON.parse(localStorage.getItem('chefcita_real_recetas_v3')).find(r => r.nombre === 'Receta incompleta ficticia').id")
    values = {'cliente_nombre': 'Preparacion ficticia', 'fecha_entrega': '2026-11-27', 'estado': 'en_preparacion', 'receta_nombre_snapshot': 'Receta incompleta ficticia', 'receta_id': recipe_id, 'cantidad_lotes': 1, 'unidades_totales': 1, 'costo_total_estimado': 0, 'precio_venta_total': 10000, 'ganancia_neta': 0, 'seña_pagada': 0, 'notas': '', 'registro_tipo': 'pedido'}
    body = json.dumps({'fields': {k: field(v) for k, v in values.items()}}).encode()
    url = 'http://127.0.0.1:8089/v1/projects/demo-chefcita-pruebas/databases/(default)/documents/pedidos/preparacion-ficticia'
    with urlopen(Request(url, data=body, headers={'Content-Type': 'application/json'}, method='PATCH')) as response: assert response.status == 200
    page.reload(wait_until='domcontentloaded')
    page.add_style_tag(content='nextjs-portal { display: none !important; }')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Preparacion ficticia')", timeout=60000)
    page.get_by_role('button', name=re.compile(r'Pedidos')).last.click()
    card = page.locator('article').filter(has_text='Preparacion ficticia')
    card.get_by_role('button', name='Ya está listo').click()
    cantidad = page.get_by_label('Cantidad usada de Harina ficticia')
    cantidad.fill('99')
    page.get_by_role('button', name='Descontar y marcar listo').click()
    page.get_by_text('Revisa las cantidades:', exact=False).wait_for()
    cantidad.fill('0,5')
    ctx.set_offline(True)
    page.get_by_role('button', name='Descontar y marcar listo').click()
    page.get_by_text('Conéctate y espera', exact=False).wait_for()
    assert page.evaluate("JSON.parse(localStorage.getItem('chefcita_real_insumos_v3')).find(i => i.nombre === 'Harina ficticia').stock_actual") == 9.5
    ctx.set_offline(False)
    page.get_by_role('button', name='Descontar y marcar listo').click()
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_insumos_v3')).find(i => i.nombre === 'Harina ficticia').stock_actual === 9", timeout=30000)
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Preparacion ficticia' && p.estado === 'listo' && p.stock_descontado)", timeout=60000)
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_insumos_v3') || '[]').some(i => i.nombre === 'Harina ficticia' && i.stock_actual === 9)", timeout=60000)
    print('Validaciones de stock y conexión, descuento único y recuperación verificados', flush=True)
    browser.close()
