# Estructura Firestore — GRAN MONTANA

Proyecto: `car-wash-edad9`. Misma base de siempre.

No se creó la colección `tickets`. El ticket sigue siendo un documento de `ventas`.
No se creó `pagos_hotel`: el anticipo, el abono, el pago, la liquidación, el crédito y la reversión son documentos de `movimientos_hotel`. Separarlos habría duplicado el mismo movimiento.

## Colecciones que ya existían

Se siguen usando `usuarios`, `mesas`, `pedidos`, `productos`, `categorias`, `inventario`, `movimientos_inventario`, `ventas`, `habitaciones`, `configuracion`, `cierres_caja` y `notificaciones`.

### Inventario

`inventario.stock` ya no se edita solo. El documento guarda `ultimoMovimientoId`. El movimiento correspondiente lleva `inventarioId`, `cantidad`, `stockAnterior`, `stockNuevo`, `usuarioId` y, si viene de una venta, `ventaId`. La venta guarda `inventarioCantidades`, `inventarioAplicado` e `inventarioRevertido`. Una venta antigua sin `inventarioCantidades` puede devolver stock una sola vez; una venta nueva tiene que devolver la cantidad registrada. Un ajuste de administración usa `entrada` o `salida`, con motivo, y sin `ventaId`.

La tarea de regularización usa el id fijo `reg_{habitacionId}` en `limpieza_habitaciones`, con `origen: regularizacion`, `estadiaId` vacío y `estado: pendiente`. La habitación solo recibe `limpiezaTareaId` y `limpiezaEstado`.

`cierres_caja` y `notificaciones` siguen sin uso en el código. No se reciclaron como cuenta de hospedaje.

### `habitaciones/{id}`

Campos previos, intactos si ya existían: `numero`, `huesped`, `estado`, `fechaIngreso`, `fechaSalida`, `consumos[]`, `totalConsumos`, `fechaCreacion`.

Campos agregados, solo cuando se guarda desde el hotel o el admin:

- `descripcion`, `tipo`, `capacidad`, `tarifa`, `caracteristicas`, `observaciones`
- `estadiaActivaId`, `clienteId`
- `periodos[]`: `{ id, tipo: estadia|reservacion, desde, hasta, estado }`
- `ocupacionVersion`, `fechaActualizacion`
- `mantenimiento`, `mantenimientoFin` cuando aplica

`consumos[]` queda como copia histórica. La cuenta no lo suma si el mismo `id` ya está en `ventas`, ni si el consumo no trae `estadiaId`. Editar la habitación ya no reescribe ese arreglo.

### `ventas/{id}`

Venta de restaurante cobrada, como antes: `mesa`, `mesaId`, `productos`, `subtotal`, `propina`, `total`, `metodoPago`, `estado: pagado`, `ticket`, `correlativo`, `fechaRegistro`.

Cargo de hotel, campos nuevos y compatibles:

- `estadiaId`, `estadiaNumero`, `habitacionId`, `habitacionNumero`
- `clienteId`, `clienteNombre`
- `tipoConsumo`: `restaurante`, `bebidas`, `servicio`, `hospedaje` o `cargo_manual`
- `ticket`, `correlativo`, `fecha`, `hora`, `responsable`
- `productos[]` con `nombre`, `cantidad`, `precio`, `subtotal`
- `estado`: `abierto`, `cerrado` o `anulado`

`cerrado` significa que el ticket ya no se modifica. No significa que la cuenta de la estadía esté pagada. El contador sigue siendo `configuracion/tickets.ultimoTicket`.

Un cargo viejo con `estado: cargado_habitacion` y sin `estadiaId` no se convierte solo. Sigue visible en el historial y no entra al ingreso cobrado del restaurante.

### `configuracion/tickets`

`{ ultimoTicket: number }`. Sin otro contador de tickets.

### `configuracion/estadias` y `configuracion/reservaciones`

`{ ultimo: number }`. Generan `H-#####` y `R-#####`. El contrato usa el mismo correlativo de la estadía con prefijo `CTO-`.

### `configuracion/hotel`

Datos opcionales del contrato: `nombreComercial`, `direccion`, `nit`, `telefono`, `correo`, `condiciones`, `metodosPago[]`, `limpiezaObligatoria`.

## Colecciones nuevas

### `clientes/{id}`

`nombre` obligatorio. Opcionales: `nombreCompleto`, `tipoDocumento`, `dpi`, `pasaporte`, `nit`, `telefono`, `whatsapp`, `correo`, `direccion`, `procedencia`, `fechaNacimiento`, `observaciones`. También `activo`, `fechaCreacion`, `fechaActualizacion`, `creadoPor`, `actualizadoPor`.

No hay fotografía: Storage no está configurado en este proyecto y subir archivos sin reglas sería inseguro.

### `estadias/{id}`

El id es el identificador de la operación de check-in, para que un reintento no cree otra estadía.

`numero`, `correlativo`, `clienteId`, `clienteNombre`, `clienteDocumento`, `clienteTelefono`, `habitacionId`, `habitacionNumero`, `reservacionId`, `huespedesAdicionales[]`, `cantidadHuespedes`, `fechaEntrada`, `horaEntrada`, `fechaSalidaPrevista`, `horaSalidaPrevista`, `fechaSalidaReal`, `horaSalidaReal`, `tarifa`, `noches`, `nochesReales`, `totalHospedaje`, `observaciones`, `estado` (`abierta` o `cerrada`), `cuentaEstado` (`abierta`, `pendiente_pago`, `pagada`, `cerrada`), `totalCargos`, `totalCreditos`, `totalPagado`, `saldoPendiente`, `movimientosRevertidos[]`, `contrato` (copia fija), `cierreConSaldoAutorizado`, `motivoCierreSaldo`, `creadoPor`, `cerradoPor`.

El contrato guardado dentro de la estadía no cambia si después se edita el cliente.

### `reservaciones/{id}`

`numero`, `clienteId`, `clienteNombre`, `habitacionId`, `habitacionNumero`, `fechaEntrada`, `fechaSalida`, `cantidadHuespedes`, `tarifa`, `noches`, `totalEstimado`, `anticipoMonto`, `anticipoMetodo`, `anticipoReferencia`, `anticipoMovimientoId`, `anticipoAplicadoA`, `anticipoReversionId`, `observaciones`, `estado` (`pendiente`, `confirmada`, `cancelada`, `convertida`, `no_presentada`), `estadiaId` cuando se convierte.

### `movimientos_hotel/{id}`

`tipo` (`anticipo`, `abono`, `pago`, `liquidacion`, `ajuste_credito`, `reversion`), `tipoOriginal` en una reversión, `estadiaId`, `cuentaId`, `reservacionId`, `monto` mayor que cero, `metodoPago`, `referencia`, `observaciones`, `usuarioId` igual al uid autenticado, `usuarioNombre`, `fecha`, `hora`, `movimientoOriginalId` en una reversión.

El anticipo de una reservación usa el id `antres_{reservacionId}`. Su reversión, si se cancela antes del check-in, usa `revres_{reservacionId}`. El anticipo nuevo del check-in usa `ant_{estadiaId}`. No se copia el mismo dinero en un segundo movimiento.

No hay update ni delete en las reglas. El id del movimiento lo genera la pantalla y la transacción lo respeta: un segundo envío encuentra el mismo documento y no vuelve a sumar.

### `limpieza_habitaciones/{id}`

`habitacionId`, `habitacionNumero`, `estadiaId`, `estado` (`pendiente`, `asignada`, `en_proceso`, `en_revision`, `terminada`, `requiere_nueva_limpieza`), `responsableId`, `responsableNombre`, `responsableUsuarioId`, `prioridad`, `observaciones`, `checklist`, `danos`, `inicio`, `fin`, `inicioMillis`, `finMillis`, `creadoPor`, `revisadoPor`.

### `personal_limpieza/{id}`

`nombre` obligatorio, `telefono`, `whatsapp`, `usuarioId`, `activo`, `fechaIngreso`, `observaciones`. No se borra: se desactiva.

### `indices_documentos/{tipo_valor}`

`clienteId`, `tipo` (`dpi`, `pasaporte` o `nit`), `valor`. Se crea una sola vez. Dos altas simultáneas con el mismo documento no pueden ocupar el mismo id.

### `configuracion/limpieza`

`tareas`: lista `{ id, nombre }` que el check-out copia en cada tarea. La escribe solo administración.

## Relaciones

- `estadias.clienteId` → `clientes`
- `estadias.habitacionId` → `habitaciones`
- `estadias.reservacionId` → `reservaciones`
- `ventas.estadiaId` → `estadias`
- `movimientos_hotel.estadiaId` → `estadias`
- `movimientos_hotel.movimientoOriginalId` → otro movimiento
- `limpieza_habitaciones.estadiaId` → `estadias`
- `habitaciones.estadiaActivaId` → estadía abierta

El número de habitación y el nombre del huésped se copian para imprimir. La relación real es el id.

## Consultas e índices

Las consultas usan un solo campo (`estadiaId`, `habitacionId` no se consulta en lista; el tablero escucha la colección). Firestore crea solo esos índices. `firestore.indexes.json` no declara índices compuestos porque el código no los necesita.

`where("estadiaId", ">", "")` trae únicamente las ventas del hotel.

## Permisos en reglas

- El rol sale de `usuarios/{uid}`, con `activo == true`.
- Admin y caja operan el hotel. Solo admin escribe `configuracion/hotel`, `configuracion/limpieza` y cierra una estadía con saldo.
- Mesero puede leer la estadía y aumentar cargos únicamente si en la misma operación crea una venta del mismo monto, en estado abierto y que no sea hospedaje. No crea pagos, no edita habitaciones y solo puede subir `configuracion/tickets` en uno.
- Cocina no lee clientes, estadías, ventas, movimientos, reservas ni limpieza.
- Limpieza solo lee y avanza sus tareas (`responsableUsuarioId` igual a su uid) y su expediente. No aprueba ni pone la habitación disponible.
- Nadie borra clientes, estadías, reservas, movimientos, limpiezas ni personal.
- Nadie modifica un movimiento ya creado.
- Una estadía cerrada no acepta update. Un cargo exige que siga abierta.

## Saldo

```
saldo = totalCargos - totalCreditos - totalPagado
```

Entran como cargo los tickets de esa `estadiaId` que no estén anulados ni reembolsados. Cerrar el ticket no lo quita. Anularlo sí, y devuelve inventario si ese ticket lo había descontado.

Un pago revertido deja de contar porque existe una `reversion` apuntando a su id. El original no se edita.

## Recuperación

El saldo no se recalcula desde las listas del navegador. Cada operación escribe el total dentro de la misma transacción que crea el ticket, el pago o la reversión, y las reglas rechazan un total que no coincida con ese documento.

Si una habitación vieja figura ocupada y no tiene estadía, el restaurante no puede cargarle consumos. Hay que hacerle check-in en Hotel; eso no borra `consumos` ni `totalConsumos`.
