import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluarCliente,
  nochesEntre,
  conflictosHabitacion,
  puedeAsignarHabitacion,
  calcularCuenta,
  validarMontoPago,
  validarLineasMesa,
  esIngresoRestauranteCobrado,
  textoInformeHabitaciones,
  cuentaEstadoPorSaldo,
  estadoOperativoHabitacion,
  estadoHabitacionEnFecha,
  resolverAnticipoCheckIn,
  saldoTrasAnulacion,
  resumirMovimientos,
  siguienteEstadoLimpieza,
  puedeMarcarDisponible,
  claveIndiceDocumento,
  idMovimientoInventario,
  puedeDevolverInventario,
  planRegularizacionLimpieza,
  validarCantidadInventario,
  resolverFechasEstadia,
  buscarRecepcion,
  tarifaDeHabitacion,
  tarifaParaPersonas,
  totalPorNoches,
  prepararCambioTarifa,
  tarifaVigenteEstadia,
  clasificarHabitacionEnIntervalo,
  contactosSinExpediente,
  enlaceWhatsappContacto,
  expedienteCliente,
  diferenciaTraslado,
  prepararRecordatorio,
  textoRecordatorioReserva,
  puedeCancelarRecordatorio,
  alternativasDeFecha,
  proponerAlojamiento,
  proponerAlternativas,
  resumenEstadoHabitacion,
  separarCuentasEstadia,
  alertaCliente,
  round2
} from "../js/hotel-logic.js";

const hoy = "2026-11-29";
const ctx = { estadias: [], reservaciones: [], hoy };

test("cliente solo con nombre", () => {
  const r = evaluarCliente({ nombre: "Ana" }, []);
  assert.equal(r.ok, true);
  assert.equal(r.advertencias.length, 0);
});

test("cliente completo y DPI duplicado", () => {
  const existentes = [{ id: "c1", nombre: "Ana", dpi: "1234 5678 90101", telefono: "555" }];
  const dup = evaluarCliente({ nombre: "Otra", dpi: "1234567890101" }, existentes);
  assert.equal(dup.ok, false);
  assert.equal(dup.clienteId, "c1");
  const completo = evaluarCliente(
    {
      nombre: "Luis",
      dpi: "999",
      pasaporte: "P1",
      nit: "1",
      telefono: "111",
      whatsapp: "111",
      correo: "a@b.c",
      direccion: "Zona 1",
      procedencia: "Xela",
      fechaNacimiento: "1990-01-01",
      observaciones: ""
    },
    existentes
  );
  assert.equal(completo.ok, true);
});

test("mismo nombre advierte y no bloquea", () => {
  const r = evaluarCliente({ nombre: "Ana" }, [{ id: "c1", nombre: "Ana" }]);
  assert.equal(r.ok, true);
  assert.equal(r.advertencias.length, 1);
});

test("no reserva dos veces la misma habitación y permite el día de salida", () => {
  const reservas = [
    { id: "r1", habitacionId: "h1", estado: "confirmada", fechaEntrada: "2026-11-29", fechaSalida: "2026-11-30", numero: "R-1" }
  ];
  const chocan = conflictosHabitacion({
    habitacionId: "h1",
    desde: "2026-11-29",
    hasta: "2026-11-30",
    hoy,
    reservaciones: reservas
  });
  assert.equal(chocan.length, 1);
  const sigue = conflictosHabitacion({
    habitacionId: "h1",
    desde: "2026-11-30",
    hasta: "2026-12-01",
    hoy,
    reservaciones: reservas
  });
  assert.equal(sigue.length, 0);
  assert.equal(nochesEntre("2026-11-29", "2026-11-29"), 1);
  assert.equal(nochesEntre("2026-11-29", "2026-12-01"), 2);
});

test("mantenimiento y limpieza bloquean la entrada de hoy", () => {
  const mant = puedeAsignarHabitacion({
    habitacion: { id: "h1", estado: "mantenimiento" },
    desde: hoy,
    hasta: "2026-11-30",
    hoy,
    esCheckIn: true
  });
  assert.equal(mant.ok, false);
  const limpia = puedeAsignarHabitacion({
    habitacion: { id: "h1", estado: "limpieza" },
    desde: hoy,
    hasta: "2026-11-30",
    hoy,
    esCheckIn: true
  });
  assert.equal(limpia.ok, false);
});

test("cuenta con varios tickets, anticipo y abono", () => {
  const cuenta = calcularCuenta({
    estadiaId: "e1",
    ventas: [
      { id: "v1", estadiaId: "e1", estado: "cerrado", total: 125, tipoConsumo: "restaurante" },
      { id: "v2", estadiaId: "e1", estado: "cerrado", total: 45, tipoConsumo: "bebidas" },
      { id: "v3", estadiaId: "e1", estado: "cerrado", total: 350, tipoConsumo: "hospedaje" },
      { id: "v4", estadiaId: "e1", estado: "anulado", total: 999 },
      { id: "v9", estadiaId: "otra", estado: "pagado", total: 80 }
    ],
    consumos: [{ id: "v1", estadiaId: "e1", total: 125, estado: "cerrado" }],
    movimientos: [
      { id: "m1", estadiaId: "e1", tipo: "anticipo", monto: 100 },
      { id: "m2", estadiaId: "e1", tipo: "abono", monto: 50 }
    ]
  });
  assert.equal(cuenta.cargos.length, 3);
  assert.equal(cuenta.totalCargos, 520);
  assert.equal(cuenta.totalPagado, 150);
  assert.equal(cuenta.saldoPendiente, 370);
  assert.throws(() => validarMontoPago(371, cuenta.saldoPendiente), /supera/);
  assert.equal(validarMontoPago(370, cuenta.saldoPendiente), 370);
});

test("cerrar ticket no cambia el saldo y anularlo sí", () => {
  const base = { id: "v1", estadiaId: "e1", total: 100 };
  const abierto = calcularCuenta({ estadiaId: "e1", ventas: [{ ...base, estado: "abierto" }] });
  const cerrado = calcularCuenta({ estadiaId: "e1", ventas: [{ ...base, estado: "cerrado" }] });
  const anulado = calcularCuenta({ estadiaId: "e1", ventas: [{ ...base, estado: "anulado" }] });
  assert.equal(abierto.saldoPendiente, cerrado.saldoPendiente);
  assert.equal(anulado.saldoPendiente, 0);
});

test("no cobra dos veces las mismas líneas", () => {
  const carrito = [
    { lineaId: "a", nombre: "Sopa", subtotal: 30 },
    { lineaId: "b", nombre: "Agua", subtotal: 10 }
  ];
  const claves = carrito.map((l, index) => ({ ...l, index }));
  const primero = validarLineasMesa(carrito, claves);
  assert.equal(primero.restantes.length, 0);
  assert.throws(() => validarLineasMesa([], claves), /ya fue/);
  const parcial = validarLineasMesa(carrito, [claves[0]]);
  assert.equal(parcial.restantes.length, 1);
  assert.throws(() => validarLineasMesa(parcial.restantes, [claves[0]]), /ya fue/);
});

test("restaurante cobrado no incluye cargos de habitación", () => {
  assert.equal(esIngresoRestauranteCobrado({ estado: "pagado", total: 40 }), true);
  assert.equal(esIngresoRestauranteCobrado({ estado: "pagado", estadiaId: "e1", total: 40 }), false);
  assert.equal(esIngresoRestauranteCobrado({ estado: "cargado_habitacion", total: 40 }), false);
  assert.equal(esIngresoRestauranteCobrado({ estado: "cerrado", estadiaId: "e1", total: 40 }), false);
});

test("informe de WhatsApp no lleva datos del huésped", () => {
  const texto = textoInformeHabitaciones({
    habitaciones: [
      { id: "1", numero: "101", estado: "disponible", tipo: "Doble", huesped: "Juan Perez", dpi: "1234567890101" },
      { id: "2", numero: "102", estado: "ocupada", huesped: "Maria Lopez", telefono: "55551212" },
      { id: "3", numero: "103", estado: "limpieza" }
    ],
    tipo: "general",
    fechaTexto: "29/11/2026",
    horaTexto: "21:00",
    contexto: ctx
  });
  assert.match(texto, /GRAN MONTANA/);
  assert.match(texto, /Habitación 101/);
  assert.equal(texto.includes("Juan"), false);
  assert.equal(texto.includes("Maria"), false);
  assert.equal(texto.includes("1234567890101"), false);
  assert.equal(texto.includes("55551212"), false);
  assert.match(texto, /Disponibles: 1/);
  assert.match(texto, /Ocupadas: 1/);
});

test("estado operativo no confunde ocupada con reservada", () => {
  const habitacion = { id: "h1", estado: "disponible" };
  const ocupada = estadoOperativoHabitacion(habitacion, {
    hoy,
    estadias: [{ id: "e1", habitacionId: "h1", estado: "abierta", fechaEntrada: hoy, fechaSalidaPrevista: "2026-11-30" }],
    reservaciones: []
  });
  const reservada = estadoOperativoHabitacion(habitacion, {
    hoy,
    estadias: [],
    reservaciones: [{ id: "r1", habitacionId: "h1", estado: "confirmada", fechaEntrada: hoy, fechaSalida: "2026-11-30" }]
  });
  assert.equal(ocupada, "ocupada");
  assert.equal(reservada, "reservada");
  assert.equal(cuentaEstadoPorSaldo({ saldoPendiente: 10, totalCargos: 10, totalPagado: 0, cerrada: false }), "pendiente_pago");
  assert.equal(cuentaEstadoPorSaldo({ saldoPendiente: 0, totalCargos: 10, totalPagado: 10, cerrada: true }), "cerrada");
  assert.equal(round2(1.005), 1.01);
});

test("anticipo en cero no hereda el de la reservación", () => {
  const reserva = { anticipoMonto: 100, anticipoMovimientoId: "antres_1" };
  const cero = resolverAnticipoCheckIn({ anticipoFormulario: { monto: 0 }, reserva });
  assert.equal(cero.aplicarDeposito, false);
  assert.equal(cero.montoNuevo, 0);
  const igual = resolverAnticipoCheckIn({ anticipoFormulario: { monto: 100 }, reserva });
  assert.equal(igual.aplicarDeposito, true);
  assert.equal(igual.montoNuevo, 0);
  const extra = resolverAnticipoCheckIn({ anticipoFormulario: { monto: 150 }, reserva });
  assert.equal(extra.aplicarDeposito, true);
  assert.equal(extra.montoNuevo, 50);
});

test("anular no fabrica un crédito por un cargo mayor al saldo", () => {
  assert.throws(() => saldoTrasAnulacion({ totalCargos: 40, totalCreditos: 0, totalPagado: 0 }, 100), /no coincide/);
  const saldo = saldoTrasAnulacion({ totalCargos: 100, totalCreditos: 0, totalPagado: 40 }, 100);
  assert.equal(saldo.totalCargos, 0);
  assert.equal(saldo.saldoPendiente, -40);
});

test("un pago revertido no cuenta como dinero recibido", () => {
  const resumen = resumirMovimientos([
    { id: "m1", tipo: "anticipo", monto: 100 },
    { id: "m2", tipo: "abono", monto: 50 },
    { id: "r1", tipo: "reversion", tipoOriginal: "anticipo", movimientoOriginalId: "m1", monto: 100 },
    { id: "c1", tipo: "ajuste_credito", monto: 20 }
  ]);
  assert.equal(resumen.recibido, 50);
  assert.equal(resumen.devoluciones, 100);
  assert.equal(resumen.creditos, 20);
  assert.equal(resumen.netoRecibido, -50);
});

test("una reserva futura no aparece como disponible ese día", () => {
  const habitacion = { id: "h1", estado: "disponible", numero: "101" };
  const contexto = {
    hoy,
    fecha: "2026-12-05",
    estadias: [],
    reservaciones: [{ id: "r1", habitacionId: "h1", estado: "confirmada", fechaEntrada: "2026-12-05", fechaSalida: "2026-12-08" }]
  };
  assert.equal(estadoHabitacionEnFecha(habitacion, contexto), "reservada");
  assert.equal(estadoHabitacionEnFecha(habitacion, { ...contexto, fecha: hoy }), "disponible");
  const texto = textoInformeHabitaciones({
    habitaciones: [habitacion],
    tipo: "general",
    fechaTexto: "05/12/2026",
    horaTexto: "10:00",
    contexto
  });
  assert.match(texto, /Consulta de disponibilidad: 05\/12\/2026/);
  assert.match(texto, /Reservadas: 1/);
  assert.match(texto, /Disponibles: 0/);
  assert.equal(texto.includes("huesped"), false);
});

test("la limpieza no se salta la revisión", () => {
  assert.equal(siguienteEstadoLimpieza("pendiente", "iniciar").estado, "en_proceso");
  assert.equal(siguienteEstadoLimpieza("en_proceso", "terminar").estado, "en_revision");
  assert.equal(siguienteEstadoLimpieza("en_revision", "aprobar").estado, "terminada");
  assert.equal(siguienteEstadoLimpieza("pendiente", "aprobar").ok, false);
  assert.equal(puedeMarcarDisponible({ estado: "limpieza", limpiezaEstado: "en_revision" }), false);
  assert.equal(puedeMarcarDisponible({ estado: "limpieza", limpiezaEstado: "terminada" }), true);
  assert.equal(claveIndiceDocumento("dpi", "1234 5678"), "dpi_12345678");
});

test("el inventario exige cantidad y una referencia estable", () => {
  assert.equal(validarCantidadInventario(2), 2);
  assert.throws(() => validarCantidadInventario(0));
  const venta = idMovimientoInventario({ ventaId: "v1", indice: 0, tipo: "venta" });
  const repetido = idMovimientoInventario({ ventaId: "v1", indice: 0, tipo: "venta" });
  const devolucion = idMovimientoInventario({ ventaId: "v1", indice: 0, tipo: "reembolso" });
  assert.equal(venta, repetido);
  assert.notEqual(venta, devolucion);
  assert.equal(puedeDevolverInventario({ estado: "pagado", inventarioRevertido: false }), true);
  assert.equal(puedeDevolverInventario({ estado: "reembolsado", inventarioRevertido: true }), false);
});

test("tres noches cruzan de mes y una noche sale al día siguiente", () => {
  const tres = resolverFechasEstadia({ modo: "noches", entrada: "2026-11-29", noches: 3 });
  assert.equal(tres.ok, true);
  assert.equal(tres.salida, "2026-12-02");
  assert.equal(resolverFechasEstadia({ modo: "noches", entrada: "2026-11-30", noches: 3 }).salida, "2026-12-03");
  assert.equal(tres.noches, 3);
  const una = resolverFechasEstadia({ modo: "noches", entrada: "2026-12-31", noches: 1 });
  assert.equal(una.salida, "2027-01-01");
  const exactas = resolverFechasEstadia({ modo: "fechas", entrada: "2026-11-29", salida: "2026-12-02" });
  assert.equal(exactas.noches, 3);
  assert.equal(resolverFechasEstadia({ modo: "fechas", entrada: "2026-12-02", salida: "2026-11-29" }).ok, false);
  assert.equal(tarifaDeHabitacion({ tarifa: 250, tarifaPersonalizada: 380 }), 380);
  assert.equal(tarifaDeHabitacion({ tipo: "doble", tarifa: 0 }, { doble: 250 }), 250);
});

test("una ocupación parcial no deja la habitación disponible", () => {
  const base = { id: "h1", estado: "disponible", numero: "101" };
  const contexto = {
    desde: "2026-11-30",
    hasta: "2026-12-03",
    hoy: "2026-11-30",
    estadias: [{ id: "e1", habitacionId: "h1", estado: "abierta", fechaEntrada: "2026-11-28", fechaSalidaPrevista: "2026-12-01" }],
    reservaciones: []
  };
  assert.equal(clasificarHabitacionEnIntervalo(base, contexto), "ocupada");
  assert.equal(
    clasificarHabitacionEnIntervalo(base, {
      ...contexto,
      estadias: [],
      reservaciones: [{ id: "r1", habitacionId: "h1", estado: "confirmada", fechaEntrada: "2026-12-02", fechaSalida: "2026-12-04" }]
    }),
    "reservada"
  );
  assert.equal(clasificarHabitacionEnIntervalo({ ...base, estado: "limpieza" }, { ...contexto, estadias: [], reservaciones: [] }), "limpieza");
  assert.equal(clasificarHabitacionEnIntervalo(base, { ...contexto, estadias: [], reservaciones: [] }), "disponible");
  assert.equal(
    clasificarHabitacionEnIntervalo(base, {
      desde: "2026-12-01",
      hasta: "2026-12-03",
      hoy: "2026-11-30",
      estadias: [{ id: "e1", habitacionId: "h1", estado: "abierta", fechaEntrada: "2026-11-28", fechaSalidaPrevista: "2026-12-01" }],
      reservaciones: []
    }),
    "disponible"
  );
});

test("la disponibilidad propone un cambio y distingue reserva, ocupación y salida", () => {
  const h102 = { id: "h102", numero: "102", estado: "disponible", tarifa: 250 };
  const h103 = { id: "h103", numero: "103", estado: "disponible", tarifa: 280 };
  const contexto = {
    hoy: "2026-12-01",
    estadias: [],
    reservaciones: [{ id: "r1", numero: "R-00001", habitacionId: "h102", estado: "confirmada", fechaEntrada: "2026-12-05", fechaSalida: "2026-12-07" }]
  };
  const plan = proponerAlternativas([h102, h103], "2026-12-04", "2026-12-09", contexto);
  assert.equal(plan.noches.join(","), "2026-12-04,2026-12-05,2026-12-06,2026-12-07,2026-12-08");
  assert.equal(plan.completas.some((item) => item.habitacion.id === "h103"), true);
  assert.equal(plan.parciales.some((item) => item.habitacion.id === "h102"), true);
  const cambio = plan.combinaciones.find((item) => item.segmentos[0].habitacionId === "h102" && item.segmentos[1].habitacionId === "h103");
  assert.ok(cambio);
  assert.equal(cambio.segmentos[0].hasta, "2026-12-05");
  assert.equal(cambio.segmentos[1].desde, "2026-12-05");
  assert.equal(cambio.segmentos[1].hasta, "2026-12-09");
  const bloqueada = proponerAlternativas([h102], "2026-12-05", "2026-12-07", contexto);
  assert.equal(bloqueada.completas.length, 0);
  const salidaLibre = proponerAlternativas([h102], "2026-12-07", "2026-12-09", contexto);
  assert.equal(salidaLibre.completas.length, 1);
  const cancelada = proponerAlternativas([h102], "2026-12-05", "2026-12-07", {
    hoy: "2026-12-01",
    estadias: [],
    reservaciones: [{ id: "r2", habitacionId: "h102", estado: "cancelada", fechaEntrada: "2026-12-05", fechaSalida: "2026-12-07" }]
  });
  assert.equal(cancelada.completas.length, 1);
  assert.equal(resumenEstadoHabitacion(h102, contexto).estado, "reservada_proxima");
  assert.equal(resumenEstadoHabitacion(h102, { ...contexto, hoy: "2026-12-05" }).estado, "reservada");
  assert.equal(
    resumenEstadoHabitacion(
      { ...h102, estado: "ocupada" },
      { hoy: "2026-12-04", reservaciones: [], estadias: [{ id: "e1", habitacionId: "h102", estado: "abierta", fechaEntrada: "2026-12-04", fechaSalidaPrevista: "2026-12-06" }] }
    ).estado,
    "ocupada"
  );
  assert.equal(resumenEstadoHabitacion({ ...h102, estado: "limpieza" }, { hoy: "2026-12-04", estadias: [], reservaciones: [] }).estado, "limpieza");
  assert.equal(resumenEstadoHabitacion({ ...h102, estado: "mantenimiento" }, { hoy: "2026-12-04", estadias: [], reservaciones: [] }).estado, "mantenimiento");
});

test("una reserva de principios de mes no bloquea el resto, y el grupo usa la capacidad", () => {
  const hab = {
    id: "h101",
    numero: "101",
    estado: "reservada",
    capacidad: 2,
    tarifa: 200,
    fechaIngreso: "2026-12-02",
    fechaSalida: "2026-12-05"
  };
  const otra = { id: "h102", numero: "102", estado: "ocupada", capacidad: 2, tarifa: 180 };
  const grande = { id: "h201", numero: "201", estado: "disponible", capacidad: 4, tarifa: 350 };
  const contexto = {
    hoy: "2026-12-01",
    estadias: [],
    reservaciones: [
      { id: "r1", habitacionId: "h101", estado: "confirmada", fechaEntrada: "2026-12-02", fechaSalida: "2026-12-05" },
      { id: "r2", habitacionId: "h101", estado: "confirmada", fechaEntrada: "2026-12-20", fechaSalida: "2026-12-23" }
    ]
  };
  const medio = proponerAlojamiento([hab], "2026-12-10", "2026-12-15", 1, contexto);
  assert.equal(medio.suficientes.length, 1);
  const finalMes = proponerAlojamiento([hab], "2026-12-24", "2026-12-28", 1, contexto);
  assert.equal(finalMes.suficientes.length, 1);
  const cruce = proponerAlojamiento([hab, otra], "2026-12-04", "2026-12-08", 1, contexto);
  assert.equal(cruce.suficientes.some((item) => item.habitacion.id === "h101"), false);
  assert.equal(cruce.parciales.some((item) => item.habitacion.id === "h101"), true);
  assert.ok(cruce.parciales.find((item) => item.habitacion.id === "h101").bloqueadas.some((noche) => noche.noche === "2026-12-04"));
  const seguida = puedeAsignarHabitacion({
    habitacion: hab,
    desde: "2026-12-05",
    hasta: "2026-12-08",
    hoy: "2026-12-01",
    reservaciones: contexto.reservaciones
  });
  assert.equal(seguida.ok, true);
  const cancelada = proponerAlojamiento([hab], "2026-12-02", "2026-12-05", 1, {
    hoy: "2026-12-01",
    estadias: [],
    reservaciones: [{ id: "rx", habitacionId: "h101", estado: "cancelada", fechaEntrada: "2026-12-02", fechaSalida: "2026-12-05" }]
  });
  assert.equal(cancelada.suficientes.length, 1);
  const unaPersona = proponerAlojamiento([hab, grande], "2026-12-10", "2026-12-12", 1, contexto);
  assert.equal(unaPersona.suficientes.length, 2);
  const cuatro = proponerAlojamiento([hab, grande], "2026-12-10", "2026-12-12", 4, contexto);
  assert.equal(cuatro.suficientes.some((item) => item.habitacion.id === "h201"), true);
  assert.equal(cuatro.pequenas.some((item) => item.habitacion.id === "h101"), true);
  const familia = proponerAlojamiento(
    [
      { id: "a", numero: "1", estado: "disponible", capacidad: 2, tarifa: 100 },
      { id: "b", numero: "2", estado: "disponible", capacidad: 2, tarifa: 100 }
    ],
    "2026-12-10",
    "2026-12-12",
    4,
    { hoy: "2026-12-01", estadias: [], reservaciones: [] }
  );
  assert.equal(familia.suficientes.length, 0);
  assert.equal(familia.grupos.length, 1);
  assert.equal(familia.grupos[0].capacidad, 4);
  const diff = diferenciaTraslado({ tarifaActual: 200, tarifaNueva: 280, desde: "2026-12-01", hasta: "2026-12-06", hoy: "2026-12-03" });
  assert.equal(diff.noches, 3);
  assert.equal(diff.total, 240);
  assert.equal(clasificarHabitacionEnIntervalo({ id: "h101", estado: "limpieza" }, { desde: "2026-12-10", hasta: "2026-12-12", hoy: "2026-12-01", estadias: [], reservaciones: [] }), "disponible");
});

test("el expediente no se inventa y el recordatorio no se marca enviado", () => {
  assert.equal(expedienteCliente(null, {}), null);
  const suelto = contactosSinExpediente("Luis", {
    reservaciones: [{ id: "r1", clienteId: "", contactoNombre: "Luis Gómez", contactoTelefono: "55554444", numero: "R-9" }],
    clientes: []
  });
  assert.equal(suelto.length, 1);
  const expediente = expedienteCliente(
    { id: "c1", nombre: "Ana", observaciones: "Llegó tarde", incidencias: [{ estado: "resuelta", motivo: "ruido" }] },
    {
      estadias: [{ id: "e1", clienteId: "c1", estado: "cerrada", saldoPendiente: 40, totalCargos: 100, numero: "H-1" }],
      reservaciones: [{ id: "r2", clienteId: "", contactoNombre: "Ana" }, { id: "r3", clienteId: "c1", numero: "R-1", estado: "confirmada" }],
      movimientos: [{ estadiaId: "e1", tipo: "abono", monto: 60 }]
    }
  );
  assert.equal(expediente.reservas.length, 1);
  assert.equal(expediente.deudas.length, 1);
  assert.equal(expediente.alertas.some((item) => item.nivel === "deuda"), true);
  assert.equal(expediente.alertas.some((item) => item.nivel === "observacion"), true);
  const texto = textoRecordatorioReserva({ nombre: "Ana", entrada: "1 dic", salida: "3 dic", habitacion: "101", tipo: "confirmacion_reserva" });
  assert.match(texto, /Ana/);
  assert.match(texto, /101/);
  assert.equal(texto.includes("enviado"), false);
  const ahora = prepararRecordatorio({ nombre: "Ana", telefono: "55551234", mensaje: texto, cuando: "ahora" });
  assert.equal(ahora.estado, "preparado");
  assert.equal(ahora.estado === "enviado", false);
  assert.ok(enlaceWhatsappContacto("55551234", "Hola").includes("wa.me/50255551234"));
  const luego = prepararRecordatorio({ nombre: "Ana", telefono: "55551234", mensaje: "Mañana", cuando: "despues", fecha: "2026-12-10", hora: "09:00" });
  assert.equal(luego.estado, "programado");
  const roto = prepararRecordatorio({ nombre: "Ana", telefono: "12", mensaje: "Hola", cuando: "ahora" });
  assert.equal(roto.estado, "fallido");
  assert.equal(roto.enlace, "");
  assert.equal(puedeCancelarRecordatorio("programado"), true);
  assert.equal(puedeCancelarRecordatorio("enviado"), false);
});

test("el buscador y las cuentas separadas usan los datos reales", () => {
  const resultados = buscarRecepcion("ana", {
    clientes: [{ id: "c1", nombre: "Ana Pérez", dpi: "123" }],
    habitaciones: [{ id: "h1", numero: "101" }],
    estadias: [{ id: "e1", numero: "H-00001", clienteNombre: "Ana" }],
    reservaciones: []
  });
  assert.equal(resultados[0].tipo, "cliente");
  const cuentas = separarCuentasEstadia({
    estadia: { id: "e1" },
    ventas: [
      { estadiaId: "e1", tipoConsumo: "hospedaje", total: 300, estado: "abierto" },
      { estadiaId: "e1", tipoConsumo: "restaurante", total: 80, estado: "abierto" }
    ],
    movimientos: [{ estadiaId: "e1", tipo: "abono", monto: 100, cuentaAplicada: "hospedaje" }]
  });
  assert.equal(cuentas.hospedaje.saldo, 200);
  assert.equal(cuentas.restaurante.saldo, 80);
  assert.equal(alertaCliente({ id: "c1", observaciones: "" }, { estadias: [] }).nivel, "limpia");
  assert.equal(alertaCliente({ id: "c1", observaciones: "Llegó tarde" }, { estadias: [] }).nivel, "observacion");
});

test("la regularización no duplica tareas ni toca habitaciones libres", () => {
  const habitaciones = [
    { id: "h9", estado: "limpieza", numero: "109" },
    { id: "h2", estado: "disponible", numero: "102" }
  ];
  const primero = planRegularizacionLimpieza(habitaciones, []);
  assert.deepEqual(primero.crear, [{ habitacionId: "h9", tareaId: "reg_h9", numero: "109" }]);
  const segundo = planRegularizacionLimpieza(habitaciones, [{ id: "reg_h9", habitacionId: "h9", estado: "pendiente" }]);
  assert.equal(segundo.crear.length, 0);
  assert.equal(segundo.omitidas.length, 1);
  const conTarea = planRegularizacionLimpieza(habitaciones, [{ id: "lim_x", habitacionId: "h9", estado: "en_proceso" }]);
  assert.equal(conTarea.crear.length, 0);
  const conEstadia = planRegularizacionLimpieza([{ id: "h9", estado: "limpieza", estadiaActivaId: "e1" }], []);
  assert.equal(conEstadia.crear.length, 0);
});

test("la tarifa depende de la cantidad y no se inventa", () => {
  const individual = { id: "h101", numero: "101", estado: "disponible", capacidad: 2, tarifa: 999, tarifasPorPersonas: { "1": 150, "2": 200 } };
  const triple = { id: "h102", numero: "102", estado: "disponible", capacidad: 3, tarifa: 999, tarifasPorPersonas: { "1": 180, "2": 240, "3": 280 } };
  const libre = { hoy: "2026-12-01", estadias: [], reservaciones: [] };

  assert.equal(tarifaParaPersonas(individual, 1).tarifa, 150);
  assert.equal(tarifaParaPersonas(individual, 2).tarifa, 200);
  assert.notEqual(tarifaParaPersonas(individual, 2).tarifa, 300);
  assert.equal(tarifaParaPersonas(triple, 3).tarifa, 280);

  const sinDoble = tarifaParaPersonas({ capacidad: 3, tarifa: 180, tarifasPorPersonas: { "1": 180 } }, 2);
  assert.equal(sinDoble.ok, false);
  assert.equal(sinDoble.tarifa, null);
  assert.match(sinDoble.motivo, /Falta configurar el precio para 2/);

  const buscaDos = proponerAlojamiento([individual], "2026-12-01", "2026-12-04", 2, libre);
  assert.equal(buscaDos.suficientes.length, 1);
  assert.equal(tarifaParaPersonas(buscaDos.suficientes[0].habitacion, buscaDos.personas).tarifa, 200);
  assert.equal(buscaDos.noches.length, 3);
  assert.equal(totalPorNoches(200, buscaDos.noches.length), 600);

  const sube = prepararCambioTarifa({ tarifaActual: 150, habitacion: individual, personas: 2, desde: "2026-12-01", hasta: "2026-12-04", hoy: "2026-12-01" });
  assert.equal(sube.ok, true);
  assert.equal(sube.tarifaAnterior, 150);
  assert.equal(sube.tarifaNueva, 200);
  assert.equal(sube.diferenciaNoche, 50);
  assert.equal(sube.noches, 3);
  assert.equal(sube.total, 150);

  const baja = prepararCambioTarifa({ tarifaActual: 200, habitacion: individual, personas: 1, desde: "2026-12-01", hasta: "2026-12-04", hoy: "2026-12-01" });
  assert.equal(baja.tarifaNueva, 150);
  assert.equal(baja.diferenciaNoche, -50);
  assert.equal(baja.total, -150);

  const traslado = prepararCambioTarifa({ tarifaActual: 200, habitacion: triple, personas: 2, desde: "2026-12-01", hasta: "2026-12-05", hoy: "2026-12-01" });
  assert.equal(traslado.tarifaNueva, 240);
  assert.equal(traslado.noches, 4);
  assert.equal(traslado.total, 160);
  assert.equal(traslado.excede, false);

  const enEstadia = prepararCambioTarifa({ tarifaActual: 150, habitacion: individual, personas: 2, desde: "2026-12-01", hasta: "2026-12-05", hoy: "2026-12-03" });
  assert.equal(enEstadia.noches, 2);
  assert.equal(enEstadia.diferenciaNoche, 50);
  assert.equal(enEstadia.total, 100);

  const reservaAnterior = { tarifa: 100, cantidadHuespedes: 1 };
  assert.equal(reservaAnterior.tarifa, 100);
  assert.notEqual(reservaAnterior.tarifa, tarifaParaPersonas(individual, 1).tarifa);
  const estadiaAbierta = {
    tarifa: 150,
    cambiosHuespedes: [{ tarifaAnterior: 150, tarifaNueva: 200 }]
  };
  assert.equal(estadiaAbierta.tarifa, 150);
  assert.equal(tarifaVigenteEstadia(estadiaAbierta), 200);
  assert.equal(tarifaVigenteEstadia({ tarifa: 150 }), 150);
  const ocupada = {
    id: "h1",
    numero: "101",
    estado: "disponible",
    capacidad: 2,
    tarifasPorPersonas: { "1": 150, "2": 200 }
  };
  const bloqueo = {
    hoy: "2026-12-01",
    estadias: [],
    reservaciones: [{ id: "r1", habitacionId: "h1", estado: "confirmada", fechaEntrada: "2026-12-01", fechaSalida: "2026-12-04" }]
  };
  assert.equal(proponerAlojamiento([ocupada], "2026-12-01", "2026-12-04", 2, bloqueo).suficientes.length, 0);
  const cercanas = alternativasDeFecha([ocupada], "2026-12-01", "2026-12-04", 2, bloqueo);
  assert.ok(cercanas.length >= 1);
  const siguiente = proponerAlojamiento([ocupada], cercanas[0].entrada, cercanas[0].salida, 2, bloqueo);
  assert.equal(siguiente.suficientes.length, 1);
  assert.equal(tarifaParaPersonas(siguiente.suficientes[0].habitacion, 2).tarifa, 200);

  const falta = prepararCambioTarifa({ tarifaActual: 150, habitacion: individual, personas: 3, desde: "2026-12-01", hasta: "2026-12-03", hoy: "2026-12-01" });
  assert.equal(falta.ok, false);
  assert.equal(falta.tarifaNueva, null);
});
