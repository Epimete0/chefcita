# Chefcita

Aplicación personal para registrar compras, ingredientes, recetas, ventas y pedidos de una pastelería casera en Chile. Los montos se muestran en pesos chilenos.

## Datos

La fuente de datos es **Firebase Firestore**. La aplicación conserva una copia en el dispositivo y envía los cambios pendientes cuando vuelve la conexión. Si quedan cambios por sincronizar, muestra un aviso. La lista de compras manual se guarda en el documento `pedidos/lista-compras` y se comparte entre dispositivos. Los cambios independientes se combinan en una transacción; si dos dispositivos modifican el mismo elemento, prevalece la última transacción confirmada.

Supabase y sus migraciones son restos de una alternativa anterior; la aplicación no las utiliza como fuente de datos. No cambies ni borres datos del proyecto Firebase real para probar.

## Desarrollo

Instala las dependencias con `npm install` y ejecuta `npm run dev`. Las variables de Firebase están descritas en `.env.example`. El archivo `docs/CONTEXTO-CHEFCITA.md` contiene el contexto y las necesidades de la usuaria.

Para pruebas aisladas, usa un proyecto Firebase de prueba y un origen local distinto; nunca uses datos de prueba en el proyecto real. El documento de contexto contiene instrucciones adicionales.

## Verificación

```sh
npx tsc --noEmit -p .
npm run lint
node scripts/test-costos.cjs
node scripts/test-decimales.cjs
node scripts/test-pendientes.cjs
node scripts/test-lista-compras.cjs
node scripts/test-sincronizacion.cjs
```

Los tests de costos incluyen preparaciones base, escala de compras y protección ante referencias circulares. Los de sincronización comprueban la conciliación de cambios y el orden de escrituras usando Firestore simulado.

`scripts/test-ui-emulador.py` prueba dos navegadores contra el emulador de Firestore. Requiere una copia de la aplicación en el puerto 3013 conectada al emulador en `127.0.0.1:8089`, con el proyecto ficticio `demo-chefcita-pruebas`; borra los datos de ese proyecto **en el emulador** antes de empezar y bloquea las conexiones externas. No ejecutarlo contra datos que se quieran conservar.
