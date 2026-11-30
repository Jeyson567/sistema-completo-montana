# Documentación técnica — Hotel GRAN MONTANA

El hotel funciona dentro del sistema actual: HTML, CSS, JavaScript modular y Firebase `car-wash-edad9`. No hay un segundo proyecto ni un framework nuevo.

## Qué se conserva

- Autenticación y documentos `usuarios/{uid}`.
- Roles `admin`, `mesero`, `cocina` y `caja`. Se agregó `limpieza`, limitado al módulo de habitaciones.
- Restaurante, cocina, caja, inventario y el contador `configuracion/tickets`.
- Los documentos ya guardados. Las ventas antiguas siguen en `ventas`. Los consumos ya embebidos en `habitaciones.consumos` no se borran.

## Dónde vive cada cosa

| Función | Lugar |
|---|---|
| Reglas de fechas, saldos, líneas de mesa e informes | `js/hotel-logic.js` |
| Transacciones del hotel | `firebase/hotel.js` |
| Cobro de mesa, cargo a habitación y anulación con inventario | `firebase/firestore.js` |
| Recepción | `modules/hotel/hotel.html` |
| Limpieza y personal | `modules/limpieza/limpieza.html` |
| Contrato carta y PDF | `modules/hotel/contrato.js` |
| Permisos de pantalla | `firebase/permissions.js` |
| Reglas de Firestore (archivo local, hay que publicarlas) | `firestore.rules` |

Caja y administración abren Hotel desde el menú. Cocina no entra. El mesero sigue en mesas y caja; puede cargar una mesa a una habitación, pero no abre el módulo de recepción ni registra pagos de hospedaje.

## Flujos

1. **Cliente.** Se crea con el nombre. DPI, pasaporte o NIT, si se escriben, no pueden repetirse. Un nombre o teléfono parecido avisa y deja continuar. Desactivar no borra el expediente ni las estadías.
2. **Habitación.** La ficha guarda número, descripción, tipo, capacidad, tarifa, características y observaciones. El color del tablero sale de la estadía y las reservas de hoy, no solo del texto guardado.
3. **Reservación.** No pone la habitación en ocupada. Si la reserva cubre el día de hoy y la habitación está libre, pasa a reservada. Dos reservas de la misma habitación no pueden cruzar fechas. El día de salida queda libre para la siguiente llegada.
4. **Check-in.** En una sola transacción crea la estadía `H-#####`, el contrato `CTO-#####`, el ticket de hospedaje `TK-######` en estado abierto, el anticipo nuevo si el monto escrito es mayor que cero, y marca la habitación ocupada. Un anticipo de cero no copia el de la reservación. Si el monto coincide con el anticipo ya registrado de la reserva, se aplica ese movimiento y no se crea otro. Reintentar el mismo identificador no duplica la estadía.
5. **Cargo de restaurante.** Solo si hay `estadiaActivaId` y la estadía está abierta. Exige que las líneas sigan en la mesa. Asigna el siguiente `TK-`, descuenta inventario una vez y suma el total a la cuenta. No marca la venta como pagada.
6. **Pagos.** Anticipo, abono, pago, liquidación y crédito viven en `movimientos_hotel`. No se editan. Una corrección es otra reversión.
7. **Check-out.** Ajusta noches de más con otro ticket abierto y noches de menos con un crédito. Cobra la liquidación. Si queda saldo, la transacción lee `usuarios/{uid}` y solo continúa cuando ese documento dice `admin` y hay un motivo. El rol enviado por la pantalla no autoriza el cierre. La habitación pasa a limpieza y se crea la tarea.
8. **Limpieza.** El módulo `Limpieza y personal` registra trabajadores, asigna habitaciones, lleva checklist y exige el paso pendiente → asignada → en proceso → en revisión → terminada. Solo la aprobación deja la habitación disponible. Mantenimiento se opera aparte y bloquea check-in.

## Transacciones

Todas las operaciones que mueven dinero, inventario o la ocupación de una habitación usan `runTransaction`. La habitación guarda `periodos` y `ocupacionVersion`: dos recepcionistas que tomen la misma habitación al mismo tiempo se serializan sobre ese documento.

El cargo y el cobro de mesa comparan las líneas enviadas con el carrito real. Si otro clic ya las retiró, la segunda transacción se aborta.

La anulación de una venta de restaurante devuelve el inventario dentro de la misma transacción y marca `inventarioRevertido`. Una segunda anulación no vuelve a sumar stock. La anulación de un ticket de estadía además rebaja `totalCargos`.

Cada cambio de `inventario.stock` escribe `ultimoMovimientoId` y el documento de `movimientos_inventario` en la misma operación. Una venta descuenta solo si esa venta nace en la operación y trae `inventarioCantidades`. Una entrada o salida manual queda reservada a administración y exige motivo. Caja y mesero ya no pueden escribir el stock por su cuenta. El ingreso de un producto nuevo con existencia genera un movimiento `entrada`.

Las habitaciones que ya estaban en limpieza sin tarea se regularizan desde Limpieza y personal. El procedimiento crea `reg_{habitacionId}` en estado pendiente, no las pasa a disponible y no toca estadías ni consumos. Si se ejecuta otra vez, no crea una segunda tarea.

## Informes

El informe de WhatsApp lista números y tipos, la fecha consultada y los conteos. Una habitación reservada en esa fecha no sale como disponible. No incluye huésped, DPI ni teléfono. El informe con nombres está en Informes y solo lo ve el admin; no tiene botón de WhatsApp. El dinero recibido resta las reversiones.

El dashboard y el reporte de administración solo suman ventas de restaurante cobradas en caja (`esIngresoRestauranteCobrado`). Un cargo con `estadiaId` no entra como ingreso cobrado. El dinero del hotel se cuenta en `movimientos_hotel`.

## Publicación

Las reglas nuevas están en `firestore.rules` y **no se publicaron**. Hasta publicarlas, Firestore rechaza las colecciones del hotel.

No se agregaron Cloud Functions. Cada cargo, pago, reversión, anulación y cierre exige, en las reglas, un documento creado en la misma operación y el rol leído de `usuarios/{uid}`. Un movimiento confirmado no se edita ni se borra. Una estadía cerrada no acepta cargos. El mesero solo puede sumar un cargo ligado a una venta nueva y no puede cambiar habitaciones ni el contador salvo incrementarlo en uno al cobrar. Cocina no lee el hotel. El rol `limpieza` solo ve sus tareas y su expediente.

## Matriz de permisos

| Acción | Admin | Caja / recepción | Mesero | Cocina | Limpieza |
|---|---|---|---|---|---|
| Operar hotel, clientes, reservas, cuentas, pagos y check-out | Sí | Sí | No | No | No |
| Cerrar con saldo y configurar el hotel | Sí | No | No | No | No |
| Cobrar mesas y cargar consumos a una estadía abierta | Sí | Sí | Sí | No | No |
| Cambiar saldos, cerrar estadías o fijar el correlativo | Sí, con las reglas de monto | Sí, sin cierre en saldo ni configuración | No | No | No |
| Ver cocina | Sí | No | No | Sí | No |
| Limpieza: asignar, revisar y personal | Sí | Sí | No | No | Solo sus tareas |
| Expedientes, contratos y movimientos | Sí | Sí | No | No | No |
