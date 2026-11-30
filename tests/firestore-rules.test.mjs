import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

let testEnv;

const db = (uid) => testEnv.authenticatedContext(uid).firestore();

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-gran-montana",
    firestore: {
      rules: readFileSync(resolve("firestore.rules"), "utf8"),
      host: "127.0.0.1",
      port: 8080
    }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const admin = context.firestore();
    await setDoc(doc(admin, "usuarios/admin1"), { rol: "admin", activo: true, nombre: "Admin" });
    await setDoc(doc(admin, "usuarios/caja1"), { rol: "caja", activo: true, nombre: "Caja" });
    await setDoc(doc(admin, "usuarios/mesero1"), { rol: "mesero", activo: true, nombre: "Mesero" });
    await setDoc(doc(admin, "usuarios/cocina1"), { rol: "cocina", activo: true, nombre: "Cocina" });
    await setDoc(doc(admin, "usuarios/limpieza1"), { rol: "limpieza", activo: true, nombre: "Limpieza" });
    await setDoc(doc(admin, "habitaciones/h1"), { numero: "101", estado: "disponible" });
    await setDoc(doc(admin, "estadias/e1"), {
      estado: "abierta",
      clienteId: "c1",
      habitacionId: "h1",
      totalCargos: 100,
      totalCreditos: 0,
      totalPagado: 0,
      saldoPendiente: 100,
      numero: "H-00001"
    });
    await setDoc(doc(admin, "estadias/cerrada"), {
      estado: "cerrada",
      cuentaEstado: "cerrada",
      clienteId: "c1",
      habitacionId: "h1",
      totalCargos: 100,
      totalCreditos: 0,
      totalPagado: 100,
      saldoPendiente: 0,
      numero: "H-00002"
    });
    await setDoc(doc(admin, "movimientos_hotel/m1"), {
      tipo: "anticipo",
      monto: 10,
      estadiaId: "e1",
      usuarioId: "caja1"
    });
    await setDoc(doc(admin, "clientes/c1"), { nombre: "Ana" });
    await setDoc(doc(admin, "configuracion/tickets"), { ultimoTicket: 4 });
    await setDoc(doc(admin, "limpieza_habitaciones/t1"), {
      estado: "asignada",
      habitacionId: "h1",
      estadiaId: "cerrada",
      responsableUsuarioId: "limpieza1",
      responsableNombre: "Limpieza"
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test("caja lee una estadía y no puede alterar un movimiento", async () => {
  const caja = db("caja1");
  await assertSucceeds(getDoc(doc(caja, "estadias/e1")));
  await assertFails(updateDoc(doc(caja, "movimientos_hotel/m1"), { monto: 1 }));
});

test("caja no simula la configuración de administración ni cierra una estadía ya cerrada", async () => {
  const caja = db("caja1");
  await assertFails(setDoc(doc(caja, "configuracion/hotel"), { nombreComercial: "Otro" }));
  await assertFails(updateDoc(doc(caja, "estadias/cerrada"), { saldoPendiente: 0 }));
});

test("un pago negativo queda rechazado", async () => {
  const caja = db("caja1");
  await assertFails(
    setDoc(doc(caja, "movimientos_hotel/negativo"), {
      tipo: "pago",
      monto: -20,
      estadiaId: "e1",
      usuarioId: "caja1"
    })
  );
});

test("mesero no reescribe habitaciones, saldos ni el correlativo", async () => {
  const mesero = db("mesero1");
  await assertFails(updateDoc(doc(mesero, "habitaciones/h1"), { estado: "disponible", estadiaActivaId: "" }));
  await assertFails(updateDoc(doc(mesero, "estadias/e1"), { saldoPendiente: 0, totalCargos: 0 }));
  await assertFails(updateDoc(doc(mesero, "configuracion/tickets"), { ultimoTicket: 0 }));
  await assertSucceeds(updateDoc(doc(mesero, "configuracion/tickets"), { ultimoTicket: 5 }));
});

test("cocina no lee expedientes y limpieza no lee cuentas", async () => {
  await assertFails(getDoc(doc(db("cocina1"), "clientes/c1")));
  await assertFails(getDoc(doc(db("cocina1"), "estadias/e1")));
  await assertFails(getDoc(doc(db("limpieza1"), "estadias/e1")));
  await assertFails(getDoc(doc(db("limpieza1"), "movimientos_hotel/m1")));
});

test("limpieza solo avanza su tarea y no la aprueba", async () => {
  const limpieza = db("limpieza1");
  await assertSucceeds(getDoc(doc(limpieza, "limpieza_habitaciones/t1")));
  await assertSucceeds(updateDoc(doc(limpieza, "limpieza_habitaciones/t1"), { estado: "en_proceso", inicio: "hoy" }));
  await assertFails(updateDoc(doc(limpieza, "limpieza_habitaciones/t1"), { estado: "terminada" }));
});

test("administración sí guarda la configuración del hotel", async () => {
  const admin = db("admin1");
  await assertSucceeds(setDoc(doc(admin, "configuracion/hotel"), { nombreComercial: "GRAN MONTANA", condiciones: "" }));
  assert.equal(true, true);
});

test("un visitante no lee cuentas ni inventario", async () => {
  const anonimo = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anonimo, "estadias/e1")));
  await assertFails(getDoc(doc(anonimo, "inventario/cafe")));
  await assertFails(getDoc(doc(anonimo, "clientes/c1")));
});

test("nadie escribe el stock sin un movimiento de la misma operación", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "inventario/cafe"), {
      nombre: "Café",
      stock: 10,
      ultimoMovimientoId: ""
    });
  });
  await assertFails(updateDoc(doc(db("mesero1"), "inventario/cafe"), { stock: 0 }));
  await assertFails(updateDoc(doc(db("caja1"), "inventario/cafe"), { stock: 9 }));
  await assertFails(updateDoc(doc(db("admin1"), "inventario/cafe"), { stock: 999 }));
  await assertFails(updateDoc(doc(db("cocina1"), "inventario/cafe"), { stock: 0 }));
  await assertFails(updateDoc(doc(db("limpieza1"), "inventario/cafe"), { stock: 0 }));
  await assertSucceeds(updateDoc(doc(db("admin1"), "inventario/cafe"), { nombre: "Café molido" }));
  await assertSucceeds(getDoc(doc(db("cocina1"), "inventario/cafe")));
});
