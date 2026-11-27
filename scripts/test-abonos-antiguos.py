import json
import re
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright

url = 'http://127.0.0.1:8089/v1/projects/demo-chefcita-pruebas/databases/(default)/documents/pedidos/pedido-antiguo-ficticio'
values = {'cliente_nombre': 'Cliente antigua ficticia', 'fecha_entrega': '2026-11-20', 'estado': 'pendiente', 'receta_nombre_snapshot': 'Torta ficticia', 'receta_id': None, 'cantidad_lotes': 1, 'unidades_totales': 1, 'costo_total_estimado': 0, 'precio_venta_total': 10000, 'ganancia_neta': 0, 'seña_pagada': 3000, 'notas': '', 'registro_tipo': 'pedido'}
def field(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, int): return {'integerValue': str(v)}
    return {'stringValue': v}
body = json.dumps({'fields': {k: field(v) for k, v in values.items()}}).encode()
with urlopen(Request(url, data=body, headers={'Content-Type': 'application/json'}, method='PATCH')) as response:
    assert response.status == 200

def red(route):
    if 'localhost:3013' in route.request.url or '127.0.0.1:8089' in route.request.url: route.continue_()
    else: route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context(viewport={'width': 375, 'height': 812})
    context.route('**/*', red)
    page = context.new_page()
    page.goto('http://localhost:3013', wait_until='domcontentloaded', timeout=120000)
    page.add_style_tag(content='nextjs-portal { display: none !important; }')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Cliente antigua ficticia')", timeout=60000)
    page.get_by_role('button', name=re.compile(r'Pedidos')).last.click()
    tarjeta = page.locator('article').filter(has_text='Cliente antigua ficticia')
    tarjeta.get_by_text('Ver historial de abonos').click()
    tarjeta.get_by_text('Saldo anterior sin detalle de fechas: $3.000').wait_for()
    tarjeta.get_by_role('button', name='Registrar abono o pago').click()
    page.get_by_role('dialog').locator('input[inputmode="numeric"]').fill('2.000')
    page.get_by_label('Fecha del pago').fill('2026-10-25')
    page.once('dialog', lambda dialog: dialog.dismiss())
    page.get_by_role('dialog').get_by_role('button', name='Cancelar').click()
    assert page.get_by_role('dialog').locator('input[inputmode="numeric"]').input_value() == '2.000'
    page.get_by_role('button', name='Guardar abono').click()
    tarjeta.get_by_text('25/10/2026 · Abono: $2.000').wait_for()
    tarjeta.get_by_text('Saldo anterior sin detalle de fechas: $3.000').wait_for()
    page.wait_for_function("!localStorage.getItem('chefcita_pendientes_datos_v1') || Object.keys(JSON.parse(localStorage.getItem('chefcita_pendientes_datos_v1'))).length === 0", timeout=60000)
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function("JSON.parse(localStorage.getItem('chefcita_real_pedidos_v3') || '[]').some(p => p.cliente_nombre === 'Cliente antigua ficticia' && p.seña_pagada === 5000 && p.historial_abonos.length === 1 && p.historial_abonos[0].monto === 2000 && p.historial_abonos[0].fecha === '2026-10-25')", timeout=60000)
    print('Pedido antiguo mantiene saldo sin fecha y nuevo abono tras recarga', flush=True)
    browser.close()
