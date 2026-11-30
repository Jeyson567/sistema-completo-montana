import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluarCliente,
  resolverAnticipoCheckIn,
  saldoTrasCargo,
  calcularCuenta,
  validarMontoPago,
  siguienteEstadoLimpieza,
  normalizarChecklist,
  puedeMarcarDisponible,
  estadoHabitacionEnFecha,
  textoInformeHabitaciones,
  idMovimientoInventario,
  puedeDevolverInventario,
  planRegularizacionLimpieza,
  round2
} from "../js/hotel-logic.js";

const registrar = (libro, id) => {
  if (libro.has(id)) throw new Error(`Movimiento duplicado: ${id}`);
  libro.add(id);
};

test("flujo de una estadía ficticia sin movimientos duplicados", () => {
  const libro = new Set();
  const hoy = "2026-11-29";

  const cliente = evaluarCliente({ nombre: "Ana Pérez", dpi: "1234567890101", telefono: "55551212" }, []);
  assert.equal(cliente.ok, true);

  const reserva = {
    id: "r1",
    anticipoMonto: 200,
    anticipoMovimientoId: "antres_r1",
    anticipoAplicadoA: "",
    anticipoReversionId: ""
  };
  registrar(libro, reserva.anticipoMovimientoId);
  assert.throws(() => registrar(libro, "antres_r1"));

  const anticipo = resolverAnticipoCheckIn({ anticipoFormulario: { monto: 0, metodo: "efectivo" }, reserva });
  assert.equal(anticipo.montoNuevo, 0);
  assert.equal(anticipo.aplicarDeposito, false);
  assert.equal(libro.has("ant_estadia1"), false);

  const contrato = readFileSync(new URL("../modules/hotel/contrato.js", import.meta.url), "utf8");
  assert.match(contrato, /El establecimiento no ha configurado condiciones adicionales/);
  assert.equal(contrato.includes("El huésped responde por los daños"), false);

  const cargoId = "venta-restaurante-1";
  const movInventario = idMovimientoInventario({ ventaId: cargoId, indice: 0, tipo: "venta" });
  registrar(libro, movInventario);
  assert.equal(idMovimientoInventario({ ventaId: cargoId, indice: 0, tipo: "venta" }), movInventario);
  let estadia = { totalCargos: 300, totalCreditos: 0, totalPagado: 0, saldoPendiente: 300 };
  estadia = { ...estadia, ...saldoTrasCargo(estadia, 80) };
  const venta = {
    id: cargoId,
    estadiaId: "estadia1",
    total: 80,
    estado: "abierto",
    inventarioAplicado: true,
    inventarioRevertido: false
  };
  venta.estado = "cerrado";
  assert.equal(estadia.saldoPendiente, 380);

  assert.equal(validarMontoPago(100, estadia.saldoPendiente), 100);
  registrar(libro, "abono_1");
  estadia = {
    ...estadia,
    totalPagado: 100,
    saldoPendiente: round2(estadia.saldoPendiente - 100)
  };
  const cuenta = calcularCuenta({
    estadiaId: "estadia1",
    ventas: [{ ...venta, estado: "cerrado" }, { id: "hos_estadia1", estadiaId: "estadia1", total: 300, estado: "abierto" }],
    movimientos: [{ id: "abono_1", tipo: "abono", monto: 100, estadiaId: "estadia1" }]
  });
  assert.equal(cuenta.saldoPendiente, estadia.saldoPendiente);
  assert.equal(validarMontoPago(cuenta.saldoPendiente, cuenta.saldoPendiente), cuenta.saldoPendiente);
  registrar(libro, "liq_estadia1");
  estadia = { ...estadia, totalPagado: round2(estadia.totalPagado + cuenta.saldoPendiente), saldoPendiente: 0, estado: "cerrada" };

  const tareaId = "lim_estadia1";
  registrar(libro, tareaId);
  let tarea = { id: tareaId, estado: "pendiente", checklist: normalizarChecklist(null) };
  tarea = { ...tarea, estado: siguienteEstadoLimpieza(tarea.estado, "asignar").estado, responsableUsuarioId: "limpieza1" };
  tarea = { ...tarea, estado: siguienteEstadoLimpieza(tarea.estado, "iniciar").estado };
  tarea.checklist = tarea.checklist.map((item) => ({ ...item, lista: true }));
  tarea = { ...tarea, estado: siguienteEstadoLimpieza(tarea.estado, "terminar").estado };
  assert.equal(tarea.checklist.every((item) => item.lista), true);
  tarea = { ...tarea, estado: siguienteEstadoLimpieza(tarea.estado, "aprobar").estado };
  let habitacion = { id: "h1", numero: "101", tipo: "Doble", estado: "limpieza", limpiezaEstado: "en_revision", limpiezaTareaId: tareaId };
  assert.equal(puedeMarcarDisponible(habitacion), false);
  habitacion = { ...habitacion, estado: "disponible", limpiezaEstado: "terminada" };
  assert.equal(puedeMarcarDisponible({ ...habitacion, estado: "limpieza", limpiezaEstado: "terminada" }), true);

  const texto = textoInformeHabitaciones({
    habitaciones: [habitacion],
    tipo: "disponibles",
    fechaTexto: "29/11/2026",
    horaTexto: "22:00",
    contexto: { hoy, fecha: hoy, estadias: [], reservaciones: [] }
  });
  assert.equal(estadoHabitacionEnFecha(habitacion, { hoy, fecha: hoy, estadias: [], reservaciones: [] }), "disponible");
  assert.match(texto, /Habitación 101/);
  assert.equal(texto.includes("Ana"), false);
  assert.equal(texto.includes("1234567890101"), false);

  assert.equal(puedeDevolverInventario(venta), true);
  venta.estado = "anulado";
  venta.inventarioRevertido = true;
  registrar(libro, idMovimientoInventario({ ventaId: cargoId, indice: 0, tipo: "reembolso" }));
  assert.equal(puedeDevolverInventario(venta), false);
  assert.throws(() => registrar(libro, idMovimientoInventario({ ventaId: cargoId, indice: 0, tipo: "reembolso" })));

  const plan = planRegularizacionLimpieza([{ id: "h1", estado: "limpieza", numero: "101" }], []);
  const repetido = planRegularizacionLimpieza(
    [{ id: "h1", estado: "limpieza", numero: "101" }],
    [{ id: plan.crear[0].tareaId, habitacionId: "h1", estado: "pendiente" }]
  );
  assert.equal(repetido.crear.length, 0);
  assert.equal(libro.size, 6);
});
