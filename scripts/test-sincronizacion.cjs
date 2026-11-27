/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpile(fs.readFileSync(filename, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }), filename);
const storage = new Map();
global.window = { dispatchEvent() {} };
global.localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key) };
const escrituras = [];
const transacciones = [];
const firestore = {
  doc: (_db, collection, id) => ({ collection, id }),
  collection: (_db, name) => name,
  getDocs: async () => ({ docs: [] }),
  setDoc: (ref, data) => new Promise((resolve) => escrituras.push({ ref, data, resolve })),
  deleteDoc: () => Promise.resolve(),
  onSnapshot: () => () => {},
  runTransaction: (_db, callback) => {
    transacciones.push(callback);
    return new Promise(() => {});
  },
};
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'firebase/firestore') return firestore;
  if (request === './firebase' && parent?.filename.endsWith('supabase.ts')) return { firestoreDb: {}, initFirebaseAnalytics: async () => null };
  return load.call(this, request, parent, isMain);
};
const db = require('../src/lib/supabase.ts');
const espera = () => new Promise((resolve) => setImmediate(resolve));

(async () => {
  const insumo = { id: 'prueba', nombre: 'Harina', tipo: 'ingrediente', categoria: '', precio_compra: 1000, cantidad_paquete: 1, unidad: 'kg', stock_actual: 0, stock_minimo: 0, proveedor: '', notas: '' };
  await db.guardarInsumoDB(insumo);
  await db.guardarInsumoDB({ ...insumo, precio_compra: 2000 });
  assert.equal(escrituras.length, 1, 'Las escrituras de un registro no se envían en paralelo');
  escrituras[0].resolve();
  await espera();
  assert.equal(escrituras.length, 2, 'La edición más reciente se envía después de la primera');
  assert.equal(escrituras[1].data.precio_compra, 2000);
  assert.equal(db.hayCambiosPendientes(), true, 'Una confirmación antigua no borra la nueva');
  const datos = await db.cargarDatosChefcita();
  assert.equal(datos.insumos[0].precio_compra, 2000, 'La lectura no reemplaza una edición pendiente');
  escrituras[1].resolve();
  await espera();
  assert.equal(db.hayCambiosPendientes(), false);
  const despuesDeBorrarEnOtroDispositivo = await db.cargarDatosChefcita();
  assert.deepEqual(despuesDeBorrarEnOtroDispositivo.insumos, [], 'Una colección vacía confirmada no revive la copia antigua');
  await db.guardarRecetaCompletaDB({ nombre: 'Torta ficticia', categoria: '', descripcion: '', rendimiento_cantidad: 1, rendimiento_unidad: 'unidad', unidades_por_pack: 1, nombre_pack: 'Unidad', porcentaje_gastos_extras: 0, costo_mano_obra_lote: 0, margen_objetivo_porcentaje: 60, precio_venta_unidad: 0, precio_venta_pack: 0, precio_venta_lote: 0, tiempo_preparacion_min: 30, tiempo_horneado_min: 0, temperatura_horno_c: 0, metodo_coccion: '', notas_chefcita: '', color_tag: '', favorita: false }, [{ insumo_id: 'harina', seccion: 'masa', cantidad: 0, unidad: 'g', nota: '', orden: 1 }], []);
  assert.equal(db.leerCacheLocal().recetas[0].items[0].cantidad, 0, 'Una cantidad pendiente no se convierte en uno');
  db.guardarListaComprasLocal({ manuales: [{ id: 'uno', nombre: 'Caja', cantidad: '', hecho: false }], marcados: {} });
  assert.equal(transacciones.length, 1, 'La lista debe combinar sus cambios con la nube mediante una transacción');
  console.log('Sincronización por registro: OK');
})().catch((error) => { console.error(error); process.exitCode = 1; });
