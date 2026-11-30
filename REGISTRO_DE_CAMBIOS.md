# Registro de cambios — módulo hotel

## Seguridad de inventario y regularización — 29 de noviembre de 2026

No se publicó nada, no se desplegaron reglas y no se escribió en `car-wash-edad9`. No se instaló Java ni se cambió la configuración del equipo.

### Archivos modificados

- `firestore.rules` — caja, mesero, cocina y limpieza no pueden fijar `inventario.stock`. El cambio exige un movimiento de la misma operación: venta nueva, anulación que todavía no devolvió inventario, o entrada/salida de administración con motivo. Una habitación en limpieza solo pasa a disponible si su tarea queda `terminada` en la misma operación.
- `firebase/firestore.js` — cobro, cargo a habitación, anulación, alta de producto y ajuste escriben stock y movimiento juntos. Un movimiento suelto queda rechazado en el código.
- `firebase/hotel.js` — la anulación de un ticket de estadía usa el mismo movimiento. `regularizarHabitacionesLimpieza` crea tareas pendientes sin tocar estadías ni consumos.
- `js/hotel-logic.js` — identificadores estables de movimiento y plan de regularización.
- `js/inventory.js`, `js/inventario-refund.js` — dejan de descontar o devolver inventario fuera de la venta.
- `modules/caja/caja.js`, `modules/admin/inventario.js` — envían el uid de la sesión y separan la ficha del producto del cambio de stock.
- `modules/limpieza/limpieza.js` — botón de regularización para caja y administración.
- `modules/hotel/contrato.js` — el PDF ya no agrega una cláusula que no esté en la configuración.
- `tests/hotel-logic.test.mjs`, `tests/flujo-hotel.test.mjs`, `tests/firestore-rules.test.mjs`.

### Migración preparada

`regularizarHabitacionesLimpieza` detecta habitaciones en limpieza sin tarea abierta, sin estadía activa y sin documento `reg_{habitacionId}`. Crea esa tarea en pendiente. No marca la habitación disponible. No modifica estadías ni `consumos`. Una segunda ejecución no crea otra tarea. Si una habitación falla, las demás siguen. No se ejecutó contra la base real. En producción solo podrá correr después de publicar las reglas, porque la colección de limpieza todavía no está permitida por las reglas vigentes.

### Pruebas

Pasaron las pruebas de lógica, incluida la regularización y un recorrido ficticio de estadía. `npm run test:rules` sigue pendiente: esta computadora no tiene Java y no se instaló. El flujo de los quince pasos contra el emulador tampoco se ejecutó.

### Publicación, cuando se autorice

1. Confirmar que la CLI está autenticada en `car-wash-edad9`.
2. Desde la carpeta del sistema: `firebase deploy --only firestore:rules --project car-wash-edad9`.
3. Entrar como caja o administración a Limpieza y personal y ejecutar la regularización.
4. Revisar esas tareas. Aprobarlas solo cuando la habitación esté realmente lista.
5. No hay Cloud Functions que desplegar. No hay hosting en `firebase.json`.

## Corrección previa a producción — 29 de noviembre de 2026

No se publicaron reglas, no se desplegaron funciones y no se escribieron datos en `car-wash-edad9`.

### Archivos creados

- `modules/limpieza/limpieza.html`
- `modules/limpieza/limpieza.js`
- `firebase.json`
- `tests/firestore-rules.test.mjs`

### Archivos modificados

- `firestore.rules` — rol real en `usuarios/{uid}`; caja opera el hotel; admin conserva configuración y cierre con saldo; mesero solo carga un consumo ligado a una venta; cocina sin hotel; limpieza solo sus tareas; montos positivos; movimientos inmutables; estadía cerrada sin cargos; correlativo solo +1.
- `js/hotel-logic.js` — anticipo explícito, saldo al anular, dinero neto, disponibilidad por fecha, flujo de limpieza.
- `firebase/hotel.js` — transacciones de reserva, check-in, tickets abiertos, cierre de ticket, check-out con rol de Firestore, personal y tareas de limpieza.
- `firebase/firestore.js` — el cargo a habitación no reescribe la habitación y deja el ticket abierto.
- `modules/hotel/hotel.js`, `modules/hotel/contrato.js` — informes por fecha, sin cláusula fija, sin recálculo desde el navegador.
- `firebase/permissions.js`, `js/roles.js`, `js/auth-session.js`, `components/sidebar.js` — rol `limpieza` y acceso de caja al módulo.
- Documentación de hotel, estructura, manual y este registro.

### Colecciones nuevas

- `personal_limpieza`
- `indices_documentos`
- `configuracion/limpieza`

`limpieza_habitaciones` se amplía; no se borra su historial.

### Cloud Functions

No se agregaron. Las reglas comprueban el documento financiero creado en la misma operación con `getAfter()` y el rol del expediente. No hay una función que desplegar.

Las 16 pruebas de `tests/hotel-logic.test.mjs` pasaron. El emulador de reglas no arrancó porque esta computadora no tiene Java. `tests/firestore-rules.test.mjs` queda listo para `npm run test:rules` cuando Java esté instalado. No se usó la base real.

### Publicación, cuando se autorice

Desde la carpeta del sistema, con la CLI autenticada en `car-wash-edad9`:

`firebase deploy --only firestore:rules --project car-wash-edad9`

No incluye hosting ni datos. Después hay que probar un huésped ficticio: reserva con anticipo, check-in con anticipo en cero, cargo de restaurante, cierre de ticket, abono, check-out, asignación de limpieza y aprobación.

---


Fecha de trabajo: 29 de noviembre de 2026. No se publicaron reglas ni datos a Firebase.

## Archivos creados

- `js/hotel-logic.js`
- `firebase/hotel.js`
- `modules/hotel/hotel.html`
- `modules/hotel/hotel.js`
- `modules/hotel/contrato.js`
- `css/hotel.css`
- `tests/hotel-logic.test.mjs`
- `firestore.indexes.json`
- `DOCUMENTACION_HOTEL.md`
- `ESTRUCTURA_FIRESTORE.md`
- `MANUAL_DE_USUARIO_HOTEL.md`
- `REGISTRO_DE_CAMBIOS.md`

## Archivos modificados

- `firebase/firestore.js` — la edición de habitación ya no pisa `consumos`; el cobro y el cargo comparan las líneas; el cargo exige estadía, asigna `TK-` y suma la cuenta; la anulación de caja devuelve inventario en la misma transacción.
- `firebase/permissions.js` — caja puede abrir Hotel. Siguen los cuatro roles.
- `firestore.rules` — colecciones del hotel y límites del mesero. Archivo local, sin desplegar.
- `components/sidebar.js` — enlace Hotel para admin y caja.
- `modules/caja/caja.js` — cargo solo a estadía abierta, claves de líneas y anulación transaccional.
- `modules/admin/habitaciones.js` y `admin.html` — ficha más completa y aviso de que la liquidación está en Hotel.
- `modules/admin/reportes.js` y `js/app.js` — el ingreso del restaurante no suma cargos de estadía.
- `modules/reimpresion/reimpresion.js` y `components/ticket-template.js` — el ticket puede mostrar habitación y estadía.

## Colecciones

Usadas, sin duplicar tickets: `ventas`, `habitaciones`, `configuracion/tickets`.

Nuevas en el código: `clientes`, `estadias`, `reservaciones`, `movimientos_hotel`, `limpieza_habitaciones`.

Contadores nuevos, dentro de `configuracion`: `estadias`, `reservaciones`, `hotel`.

## Reglas e índices

`firestore.rules` niega borrar clientes, estadías, reservas, movimientos y limpiezas. Los movimientos no se pueden editar. El mesero solo puede aumentar el cargo de una estadía abierta. Cocina no tiene esas colecciones.

No hace falta un índice compuesto. Las búsquedas son de un solo campo o escuchan la colección completa, igual que el resto del sistema.

## Pruebas

`node --test tests/hotel-logic.test.mjs`: 11 pruebas, todas pasaron.

Cubren cliente solo con nombre, cliente completo, DPI duplicado, aviso por nombre igual, reserva cruzada, turno el día de salida, mantenimiento, limpieza, varios tickets en una cuenta, anticipo y abono, cierre de ticket sin cambiar el saldo, anulación que sí lo cambia, segundo cobro de las mismas líneas, cargos de habitación fuera del ingreso de restaurante, informe sin datos del huésped y la diferencia entre ocupada y reservada.

`node --check` pasó en los módulos nuevos y en caja, reportes, habitaciones y Firestore.

No se escribieron datos de prueba en `car-wash-edad9`. No hay emulador configurado en el proyecto y no se instaló uno contra producción. Por eso el check-in real, la impresión en el navegador con sesión iniciada y el permiso de cada rol contra Firestore desplegado quedan pendientes de la publicación de reglas y de una prueba con usuarios de recepción. La pantalla de Hotel no se puede operar sin sesión; el guardia redirige a `login.html`.

## Correcciones respecto de la auditoría

- Un segundo clic ya no cobra ni carga líneas que salieron del carrito.
- La cuenta nueva no suma dos veces el arreglo `consumos` y la venta.
- Editar la habitación no reemplaza `consumos` con una copia vieja.
- Anular una venta de caja devuelve el inventario en la misma transacción que cambia el estado.
- Los cargos con `estadiaId` no entran al total cobrado del restaurante.
- El cargo a habitación ahora sí lleva número `TK-` y queda en la estadía.

## Pendiente antes de operar

1. Publicar `firestore.rules` en `car-wash-edad9`. Sin eso, las colecciones nuevas se rechazan.
2. Entrar como admin o caja, crear un cliente de prueba que no sea un huésped real, hacer check-in en una habitación de prueba y recorrer cargo, abono y check-out.
3. Completar en Configuración la dirección, el NIT y las condiciones si deben imprimirse. El sistema no las inventa.
4. Las habitaciones que hoy están ocupadas solo con un nombre necesitan un check-in para recibir cargos del restaurante. Sus consumos viejos no se borran.
5. No hay foto de documento. Hace falta Firebase Storage y sus reglas; no se activó para no abrir archivos sin permiso.

## Cómo publicar las reglas

Desde la carpeta del sistema, con la CLI de Firebase ya autenticada en este proyecto:

```
firebase deploy --only firestore:rules
```

Eso es un cambio en producción. No se ejecutó en este trabajo.
