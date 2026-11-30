# Manual de recepción — GRAN MONTANA

Entra con un usuario `admin` o `caja` y abre **Hotel**.

## Clientes

1. Ve a Clientes.
2. Escribe el nombre y pulsa **Crear expediente**.
3. DPI, pasaporte, NIT, teléfono y el resto pueden quedar vacíos.
4. Si el documento ya existe, el sistema no crea otro expediente: abre el que ya está.
5. Si el nombre o el teléfono se parecen a otro, pregunta antes de guardar. Puedes continuar si es otra persona.
6. **Desactivar** oculta al cliente de los registros nuevos y conserva sus hospedajes.

## Habitaciones

En Habitaciones se da de alta el número, el tipo, la capacidad y la tarifa. El tablero pinta:

- verde: disponible
- rojo: ocupada
- amarillo: reservada
- azul: limpieza
- gris: mantenimiento

Una reserva de hoy se ve amarilla. Una estadía abierta se ve roja, aunque también exista una reserva futura.

## Reservaciones

1. Elige cliente, habitación, llegada y salida.
2. La tarifa y el anticipo son opcionales. El anticipo no puede pasar del hospedaje estimado.
3. Confirmar no ocupa la habitación.
4. Puedes marcarla como no presentada o cancelarla. Esas dos dejan de bloquear las fechas.

No se puede reservar encima de otra reserva ni de una estadía que cubra los mismos días. El día de la salida sí se puede volver a reservar.

## Check-in

1. Busca al cliente. Si no existe, créalo antes; basta el nombre.
2. Elige una habitación disponible, reservada o una ocupada antigua que todavía no tenga estadía.
3. Completa fechas, tarifa y, si hace falta, un huésped adicional y un anticipo. Si la reserva ya tenía anticipo, el campo viene con ese monto: déjalo para aplicarlo una sola vez, o pon cero si ese dinero no debe entrar a esta estadía.
4. Confirma. Se abre la estadía, la cuenta, el ticket de hospedaje en estado abierto y el contrato. Cerrar ese ticket después no cierra la cuenta ni lo marca como pagado.
5. En la cuenta puedes ver el contrato, imprimirlo o bajar el PDF.

Si la habitación está en limpieza o mantenimiento, la entrada no se permite.

## Cuenta, tickets y pagos

La cuenta muestra todos los tickets de esa estadía: hospedaje, restaurante, bebidas y servicios.

- **Agregar cargo** crea un ticket `TK-` propio.
- **Cerrar ticket** lo deja fijo y no cierra la cuenta.
- **Anular** pide un motivo. Si ese ticket había descontado inventario, lo devuelve una sola vez.
- **Abono, anticipo o pago** no pueden superar el saldo ni ser cero o negativos.
- **Revertir** no borra el movimiento: agrega una reversión con motivo.

En el restaurante, **Cargar a habitación** solo lista habitaciones con estadía abierta. La mesa queda libre cuando la transacción termina. Cobrar la mesa en efectivo sigue igual y no se mezcla con la cuenta del huésped.

## Check-out

1. Abre la cuenta.
2. Revisa noches, tickets, anticipos y saldo.
3. Escribe el pago final. Si las noches reales no coinciden con las del check-in, el sistema agrega un ticket o un crédito antes de cobrar.
4. Confirma.

Con saldo pendiente, caja no puede cerrar. Administración marca la autorización y escribe el motivo. El sistema comprueba el rol en el expediente del usuario, no en el botón. Al cerrar, la habitación pasa a limpieza, nace una tarea y esa estadía ya no acepta cargos.

## Limpieza y personal

El apartado **Limpieza y personal** es el módulo de las habitaciones después de la salida.

1. Recepción registra al trabajador. El nombre es obligatorio. Teléfono, WhatsApp, fecha de ingreso y un UID de usuario son opcionales.
2. Al hacer check-out la habitación queda en limpieza y aparece una tarea pendiente, con la lista de tareas configurada.
3. Recepción asigna responsable, fecha, hora y prioridad.
4. El trabajador, si tiene cuenta con rol limpieza, ve solo sus tareas. Marca el inicio, completa el checklist, anota daños y termina.
5. La habitación queda en revisión. Recepción o administración aprueba. Recién entonces pasa a disponible.
6. Si la revisión no procede, se pide nueva limpieza y la habitación sigue fuera de venta.
7. Si una habitación antigua sigue en limpieza y no tiene tarea, el tablero muestra cuántas son. **Crear tareas de regularización** abre una tarea pendiente por habitación. La habitación no queda disponible en ese momento. Caja o administración la asignan, revisan y aprueban. Volver a pulsar el botón no crea otra tarea.

Mantenimiento se registra en Hotel, con motivo, y no se puede ocupar mientras dure.

## Informes y WhatsApp

En Informes elige la fecha de consulta y luego solo disponibles, solo ocupadas o el general. Una reserva de esa fecha cuenta como reservada, no como disponible. **Compartir por WhatsApp** abre `wa.me` con ese texto para que elijas el contacto allá. También puedes copiarlo o descargarlo.

Ese texto no lleva nombres ni documentos de huéspedes. El detalle con nombres lo ve solo administración y no se manda por ese botón.

## Configuración

Ahí se escriben la dirección, el NIT, el teléfono y las condiciones que deben salir en el contrato. Si se dejan vacíos, el contrato no los inventa: dice que no están configurados. El nombre GRAN MONTANA sí aparece, porque es el nombre del sistema.
