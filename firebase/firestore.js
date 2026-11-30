import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./config.js";
import {
  cuentaEstadoPorSaldo,
  idMovimientoInventario,
  round2,
  tipoConsumoDesdeOrigen,
  validarCantidadInventario,
  validarLineasMesa
} from "../js/hotel-logic.js";

export const colecciones = {
  usuarios: "usuarios",
  mesas: "mesas",
  pedidos: "pedidos",
  productos: "productos",
  categorias: "categorias",
  ventas: "ventas",
  cierresCaja: "cierres_caja",
  configuracion: "configuracion",
  notificaciones: "notificaciones",
  inventario: "inventario",
  movimientosInventario: "movimientos_inventario",
  habitaciones: "habitaciones"
};

export const getUsuario = async (uid) => {
  if (!uid) {
    console.error("[firestore] getUsuario: uid vacío");
    return null;
  }

  const ref = doc(db, colecciones.usuarios, uid);
  console.log("[firestore] getDoc →", `${colecciones.usuarios}/${uid}`);

  try {
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      console.warn("[firestore] Documento no encontrado:", uid);
      return null;
    }

    const data = { id: snap.id, ...snap.data() };
    console.log("[firestore] Perfil leído:", { uid, rol: data.rol, activo: data.activo });
    return data;
  } catch (error) {
    console.error("[firestore] Error getDoc usuarios:", {
      code: error?.code,
      message: error?.message
    });
    throw error;
  }
};

export const upsertUsuario = async (uid, payload) =>
  setDoc(doc(db, colecciones.usuarios, uid), { ...payload, fechaCreacion: payload.fechaCreacion ?? serverTimestamp() }, { merge: true });

const snapshotListener = (label, q, callback) =>
  onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs
        .map((d) => {
          const data = d.data();
          if (!data || typeof data !== "object") {
            console.warn(`[firestore] ${label}: doc sin data`, d.id);
            return null;
          }
          return { id: d.id, ...data };
        })
        .filter(Boolean);
      callback(docs);
    },
    (error) => console.error(`[firestore] Error listener ${label}:`, error.code, error.message)
  );

export const listenMesas = (callback) =>
  snapshotListener("mesas", query(collection(db, colecciones.mesas), orderBy("orden", "asc")), callback);

export const saveMesa = async (id, payload) => {
  if (id) {
    await updateDoc(doc(db, colecciones.mesas, id), payload);
    return id;
  }
  const created = await addDoc(collection(db, colecciones.mesas), payload);
  return created.id;
};

export const removeMesa = async (id) => deleteDoc(doc(db, colecciones.mesas, id));

export const listenHabitaciones = (callback) =>
  snapshotListener("habitaciones", query(collection(db, colecciones.habitaciones), orderBy("numero", "asc")), callback);

export const saveHabitacion = async (id, payload) => {
  const { consumos, totalConsumos, estadiaActivaId, clienteId, ...safe } = payload ?? {};
  if (id) {
    const ref = doc(db, colecciones.habitaciones, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("Habitación no encontrada");
    const current = snap.data() ?? {};
    if (current.estado === "limpieza" && safe.estado === "disponible" && current.limpiezaEstado && current.limpiezaEstado !== "terminada") {
      throw new Error("La habitación sigue en limpieza. La revisión se aprueba en Limpieza y personal.");
    }
    if (current.estadiaActivaId && safe.estado && safe.estado !== current.estado) {
      throw new Error("Hay una estadía abierta. El check-out se hace en el módulo Hotel.");
    }
    if (current.estadiaActivaId) {
      delete safe.estado;
      delete safe.huesped;
      delete safe.fechaIngreso;
      delete safe.fechaSalida;
    }
    await updateDoc(ref, { ...safe, fechaActualizacion: serverTimestamp() });
    return id;
  }
  const created = await addDoc(collection(db, colecciones.habitaciones), {
    ...safe,
    consumos: consumos ?? [],
    totalConsumos: totalConsumos ?? 0,
    fechaCreacion: serverTimestamp(),
    fechaActualizacion: serverTimestamp()
  });
  return created.id;
};

export const removeHabitacion = async (id) => deleteDoc(doc(db, colecciones.habitaciones, id));

/** Cocina: pendiente, preparando, listo (excluye entregado y cancelado) */
export const listenPedidosCocina = (callback) => {
  const estadosActivos = new Set(["pendiente", "preparando", "listo"]);
  return snapshotListener("pedidos", collection(db, colecciones.pedidos), (items) => {
    const activos = items
      .filter((p) => estadosActivos.has(p.estado))
      .sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
    callback(activos);
  });
};

export const listenPedidos = (callback) =>
  snapshotListener("pedidos", collection(db, colecciones.pedidos), callback);

export const savePedido = async (payload) =>
  addDoc(collection(db, colecciones.pedidos), {
    ...payload,
    timestamp: payload.timestamp ?? Date.now(),
    fechaRegistro: serverTimestamp()
  });

export const updateMesa = async (mesaId, payload) =>
  updateDoc(doc(db, colecciones.mesas, mesaId), payload);

export const getMesa = async (mesaId) => {
  const snap = await getDoc(doc(db, colecciones.mesas, mesaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

export const updatePedidoEstado = async (pedidoId, estado) => {
  const pedidoRef = doc(db, colecciones.pedidos, pedidoId);
  const pedidoSnap = await getDoc(pedidoRef);

  const extra =
    estado === "listo"
      ? {
          horaListo: new Date().toLocaleTimeString("es-GT"),
          fechaListo: new Date().toLocaleDateString("es-GT"),
          timestampListo: Date.now()
        }
      : estado === "entregado"
        ? {
            horaEntregado: new Date().toLocaleTimeString("es-GT"),
            fechaEntregado: new Date().toLocaleDateString("es-GT")
          }
        : {};

  await updateDoc(pedidoRef, { estado, ...extra });

  if (!pedidoSnap.exists()) return;

  const pedido = pedidoSnap.data();
  const mesaId = pedido?.mesaId;
  const lineaIds =
    pedido?.lineaIds ??
    (pedido?.productos ?? []).map((p) => p.lineaId).filter(Boolean);

  if (!mesaId || !lineaIds?.length) return;

  const mesaRef = doc(db, colecciones.mesas, mesaId);
  const mesaSnap = await getDoc(mesaRef);
  if (!mesaSnap.exists()) return;

  const carrito = mesaSnap.data()?.carrito ?? [];
  const estadoLinea =
    estado === "entregado" ? "entregado" : estado === "listo" ? "listo" : estado;

  const idsSet = new Set(lineaIds);
  const carritoActualizado = carrito.map((linea) =>
    idsSet.has(linea.lineaId) ? { ...linea, estadoCocina: estadoLinea } : linea
  );

  await updateDoc(mesaRef, { carrito: carritoActualizado });
};

export const cancelarPedidosActivosMesa = async (mesaId, motivo) => {
  const snap = await getDocs(query(collection(db, colecciones.pedidos), where("mesaId", "==", mesaId)));
  const activos = new Set(["pendiente", "preparando", "listo"]);
  const updates = snap.docs
    .filter((d) => activos.has(d.data()?.estado))
    .map((d) =>
      updateDoc(d.ref, {
        estado: "cancelado",
        motivoCancelacion: motivo,
        canceladoEn: new Date().toISOString()
      })
    );
  await Promise.all(updates);
};

export const cancelarMesa = async ({ mesaId, motivo, usuario }) => {
  const mesa = await getMesa(mesaId);
  if (!mesa) throw new Error("Mesa no encontrada");

  await cancelarPedidosActivosMesa(mesaId, motivo);

  const ahora = new Date();
  await updateMesa(mesaId, {
    estado: "libre",
    carrito: [],
    total: 0,
    meseroAsignado: "",
    notasPedido: "",
    fechaApertura: null,
    ultimoEnvioCocina: null,
    cancelacion: {
      motivo,
      usuario,
      fecha: ahora.toLocaleDateString("es-GT"),
      hora: ahora.toLocaleTimeString("es-GT")
    }
  });
};

export const anularVenta = async ({ ventaId, motivo, usuario }) => {
  const venta = await getVentaById(ventaId);
  if (!venta) throw new Error("Venta no encontrada");
  if (venta.estado === "reembolsado") throw new Error("Esta venta ya fue reembolsada");
  if (venta.estado === "anulado") throw new Error("Esta venta ya está anulada");

  const ahora = new Date();
  await updateDoc(doc(db, colecciones.ventas, ventaId), {
    estado: "reembolsado",
    motivoReembolso: motivo,
    reembolsadoPor: usuario,
    fechaReembolso: ahora.toLocaleDateString("es-GT"),
    horaReembolso: ahora.toLocaleTimeString("es-GT")
  });

  return venta;
};

export const getProductosDisponibles = async () => {
  const snap = await getDocs(query(collection(db, colecciones.productos), where("disponible", "==", true), orderBy("nombre", "asc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

const normalizeInventoryDiscounts = (items = []) => {
  const map = new Map();
  for (const item of items) {
    const inventarioId = String(item?.inventarioId ?? "").trim();
    const cantidad = Number(item?.cantidad ?? 0);
    if (!inventarioId || !Number.isFinite(cantidad) || cantidad <= 0) continue;

    const prev = map.get(inventarioId) ?? {
      inventarioId,
      cantidad: 0,
      nombre: item?.nombre ?? item?.producto ?? inventarioId,
      tipoInventario: item?.tipoInventario ?? null
    };
    prev.cantidad += cantidad;
    map.set(inventarioId, prev);
  }
  return [...map.values()];
};

const buildStockError = ({ item, data, disponible }) => {
  const requerido = Number(item.cantidad ?? 0);
  const nombre = data?.nombre ?? item.nombre ?? item.inventarioId;
  const unidad = data?.unidad ? ` ${data.unidad}` : "";
  return `Stock insuficiente de ${nombre}. Disponible: ${disponible}${unidad}. Requerido: ${requerido}${unidad}.`;
};

const mapaCantidadesInventario = (descuentos) =>
  Object.fromEntries(descuentos.map((item) => [item.inventarioId, Number(item.cantidad)]));

const exigirUsuarioInventario = (usuarioId, hayDescuentos) => {
  if (hayDescuentos && !String(usuarioId || "").trim()) {
    throw new Error("La sesión no tiene usuario para registrar el movimiento de inventario.");
  }
};

export const aplicarMovimientosStock = (tx, { snaps, tipoMovimiento, motivo, usuarioNombre, usuarioId, ventaId, ticket }) => {
  const ahora = new Date();
  const uid = String(usuarioId || "").trim();
  if (!uid) throw new Error("La sesión no tiene usuario para registrar el movimiento de inventario.");
  snaps.forEach((entry, index) => {
    const data = entry.snap.data() || {};
    const cantidad = validarCantidadInventario(entry.item.cantidad);
    const stockAnterior = Number(data.stock ?? 0);
    const sube = tipoMovimiento === "entrada" || tipoMovimiento === "reembolso";
    const stockNuevo = sube ? stockAnterior + cantidad : stockAnterior - cantidad;
    if (!Number.isFinite(stockNuevo) || stockNuevo < 0) {
      throw new Error(buildStockError({ item: entry.item, data, disponible: stockAnterior }));
    }
    const movimientoId = idMovimientoInventario({ ventaId, indice: index, tipo: tipoMovimiento });
    tx.update(entry.ref, { stock: stockNuevo, ultimoMovimientoId: movimientoId });
    tx.set(doc(db, colecciones.movimientosInventario, movimientoId), {
      inventarioId: entry.item.inventarioId,
      producto: data.nombre ?? entry.item.nombre ?? entry.item.inventarioId,
      cantidad,
      tipoMovimiento,
      motivo,
      usuario: usuarioNombre || "sistema",
      usuarioId: uid,
      ventaId,
      ticket: ticket || "",
      tipoInventario: data.tipoInventario ?? entry.item.tipoInventario ?? "cocina",
      stockAnterior,
      stockNuevo,
      fecha: ahora.toLocaleDateString("es-GT"),
      hora: ahora.toLocaleTimeString("es-GT"),
      fechaRegistro: serverTimestamp()
    });
  });
};

export const cobrarMesaConTicket = async ({ mesaId, ventaPayload, inventarioDescuentos }) => {
  const ticketRef = doc(db, colecciones.configuracion, "tickets");
  const mesaRef = doc(db, colecciones.mesas, mesaId);
  const ventaRef = doc(collection(db, colecciones.ventas));
  const descuentos = normalizeInventoryDiscounts(inventarioDescuentos ?? ventaPayload?.inventarioDescuentos ?? []);

  return runTransaction(db, async (tx) => {
    const ticketSnap = await tx.get(ticketRef);
    const mesaSnap = await tx.get(mesaRef);
    if (!mesaSnap.exists()) throw new Error("Mesa no encontrada");

    const inventarioSnaps = [];
    for (const item of descuentos) {
      const ref = doc(db, colecciones.inventario, item.inventarioId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error(`Producto de inventario no encontrado: ${item.nombre ?? item.inventarioId}`);
      inventarioSnaps.push({ item, ref, snap });
    }

    for (const entry of inventarioSnaps) {
      const data = entry.snap.data();
      const disponible = Number(data?.stock ?? 0);
      if (disponible < Number(entry.item.cantidad ?? 0)) {
        throw new Error(buildStockError({ item: entry.item, data, disponible }));
      }
    }

    const ultimoTicket = ticketSnap.exists() ? ticketSnap.data().ultimoTicket ?? 0 : 0;
    const correlativo = ultimoTicket + 1;
    const ticket = `TK-${String(correlativo).padStart(6, "0")}`;
    const ahora = new Date();
    const usuarioMovimiento = ventaPayload?.cobradoPor ?? ventaPayload?.usuario ?? ventaPayload?.mesero ?? "caja";
    const usuarioId = ventaPayload?.usuarioId || "";
    exigirUsuarioInventario(usuarioId, descuentos.length > 0);
    const mesaData = mesaSnap.data();
    const carritoActual = Array.isArray(mesaData?.carrito) ? mesaData.carrito : [];
    const { restantes: carritoRestante, cobradas } = validarLineasMesa(carritoActual, ventaPayload?.lineasClave ?? []);
    const subtotalLineas = round2(cobradas.reduce((sum, linea) => sum + Number(linea?.subtotal ?? 0), 0));
    if (round2(ventaPayload?.subtotal ?? subtotalLineas) !== subtotalLineas) {
      throw new Error("El total del pedido cambió. Actualiza la pantalla antes de reintentar.");
    }
    const totalRestante = round2(carritoRestante.reduce((sum, linea) => sum + Number(linea?.subtotal ?? 0), 0));

    tx.set(ticketRef, { ultimoTicket: correlativo }, { merge: true });
    tx.set(ventaRef, {
      ...ventaPayload,
      usuarioId,
      inventarioDescuentos: descuentos,
      inventarioCantidades: mapaCantidadesInventario(descuentos),
      inventarioAplicado: descuentos.length > 0,
      inventarioRevertido: false,
      ticket,
      correlativo,
      fechaRegistro: serverTimestamp()
    });

    aplicarMovimientosStock(tx, {
      snaps: inventarioSnaps,
      tipoMovimiento: "venta",
      motivo: `Venta ${ticket}`,
      usuarioNombre: usuarioMovimiento,
      usuarioId,
      ventaId: ventaRef.id,
      ticket
    });

    tx.update(
      mesaRef,
      carritoRestante.length
        ? {
            estado: "ocupada",
            total: totalRestante,
            carrito: carritoRestante,
            ultimoCobroParcial: {
              ticket,
              total: ventaPayload?.total ?? 0,
              fecha: ahora.toISOString()
            }
          }
        : {
            estado: "libre",
            total: 0,
            carrito: [],
            meseroAsignado: "",
            notasPedido: "",
            fechaApertura: null
          }
    );

    return { ticket, correlativo, ventaId: ventaRef.id };
  });
};

export const cargarMesaAHabitacion = async ({ mesaId, habitacionId, consumoPayload, inventarioDescuentos, lineasClave }) => {
  const mesaRef = doc(db, colecciones.mesas, mesaId);
  const habitacionRef = doc(db, colecciones.habitaciones, habitacionId);
  const cargoRef = doc(collection(db, colecciones.ventas));
  const ticketRef = doc(db, colecciones.configuracion, "tickets");
  const descuentos = normalizeInventoryDiscounts(inventarioDescuentos ?? consumoPayload?.inventarioDescuentos ?? []);
  const claves = lineasClave?.length ? lineasClave : consumoPayload?.lineasClave ?? [];

  return runTransaction(db, async (tx) => {
    const mesaSnap = await tx.get(mesaRef);
    const habitacionSnap = await tx.get(habitacionRef);
    const ticketSnap = await tx.get(ticketRef);
    if (!mesaSnap.exists()) throw new Error("Mesa no encontrada");
    if (!habitacionSnap.exists()) throw new Error("Habitación no encontrada");
    const habitacion = habitacionSnap.data();
    const estadiaId = habitacion?.estadiaActivaId || "";
    if (!estadiaId) throw new Error("La habitación no tiene una estadía abierta. Haz el check-in en Hotel.");
    const estadiaRef = doc(db, "estadias", estadiaId);
    const estadiaSnap = await tx.get(estadiaRef);
    if (!estadiaSnap.exists() || estadiaSnap.data()?.estado !== "abierta") {
      throw new Error("La estadía de esa habitación no está abierta.");
    }
    const estadia = estadiaSnap.data();
    const { cobradas, restantes } = validarLineasMesa(mesaSnap.data()?.carrito, claves);
    const productos = cobradas.map((linea) => ({
      nombre: linea.esAdicional ? `${linea.nombre} [Adicional]` : linea.nombre,
      cantidad: linea.cantidad ?? 1,
      precio: round2(linea.precio ?? linea.subtotal ?? 0),
      subtotal: round2(linea.subtotal ?? linea.precio ?? 0),
      notas: linea.notas ?? "",
      esAdicional: !!linea.esAdicional
    }));
    const total = round2(productos.reduce((sum, linea) => sum + Number(linea.subtotal || 0), 0));
    if (!(total > 0)) throw new Error("El consumo no tiene un total para cargar.");

    const inventarioSnaps = [];
    for (const item of descuentos) {
      const ref = doc(db, colecciones.inventario, item.inventarioId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error(`Producto de inventario no encontrado: ${item.nombre ?? item.inventarioId}`);
      inventarioSnaps.push({ item, ref, snap });
    }
    for (const entry of inventarioSnaps) {
      const data = entry.snap.data();
      const disponible = Number(data?.stock ?? 0);
      if (disponible < Number(entry.item.cantidad ?? 0)) {
        throw new Error(buildStockError({ item: entry.item, data, disponible }));
      }
    }

    const ahora = new Date();
    const ultimoTicket = ticketSnap.exists() ? ticketSnap.data().ultimoTicket ?? 0 : 0;
    const correlativo = ultimoTicket + 1;
    const ticket = `TK-${String(correlativo).padStart(6, "0")}`;
    const usuario = consumoPayload?.usuario ?? "caja";
    const usuarioId = consumoPayload?.usuarioId || "";
    exigirUsuarioInventario(usuarioId, descuentos.length > 0);
    const tipoConsumo = tipoConsumoDesdeOrigen(consumoPayload?.origen);
    const cargo = {
      id: cargoRef.id,
      estadiaId,
      origen: consumoPayload?.origen ?? "Restaurante",
      mesa: consumoPayload?.mesa ?? mesaSnap.data()?.numero ?? mesaId,
      productos,
      subtotal: total,
      total,
      fecha: ahora.toLocaleDateString("es-GT"),
      hora: ahora.toLocaleTimeString("es-GT"),
      usuario,
      ticket,
      estado: "abierto"
    };

    tx.set(ticketRef, { ultimoTicket: correlativo }, { merge: true });
    tx.set(cargoRef, {
      origen: cargo.origen,
      mesa: cargo.mesa,
      mesaId,
      mesero: consumoPayload?.mesero ?? "",
      usuario,
      productos,
      usuarioId,
      inventarioDescuentos: descuentos,
      inventarioCantidades: mapaCantidadesInventario(descuentos),
      inventarioAplicado: descuentos.length > 0,
      inventarioRevertido: false,
      subtotal: total,
      descuento: 0,
      total,
      fecha: cargo.fecha,
      hora: cargo.hora,
      habitacionId,
      habitacionNumero: habitacion.numero ?? "",
      estadiaId,
      estadiaNumero: estadia.numero ?? "",
      clienteId: estadia.clienteId ?? "",
      clienteNombre: estadia.clienteNombre ?? habitacion.huesped ?? "",
      tipoConsumo,
      ticket,
      correlativo,
      responsable: usuario,
      cobradoPor: usuario,
      estado: "abierto",
      fechaRegistro: serverTimestamp()
    });

    const totalCargos = round2(Number(estadia.totalCargos || 0) + total);
    const saldoPendiente = round2(Number(estadia.saldoPendiente || 0) + total);
    tx.update(estadiaRef, {
      totalCargos,
      saldoPendiente,
      ultimoCargoId: cargoRef.id,
      cuentaEstado: cuentaEstadoPorSaldo({
        saldoPendiente,
        totalCargos,
        totalPagado: estadia.totalPagado || 0,
        cerrada: false
      }),
      fechaActualizacion: serverTimestamp()
    });

    aplicarMovimientosStock(tx, {
      snaps: inventarioSnaps,
      tipoMovimiento: "venta",
      motivo: `Cargo habitación ${habitacion.numero ?? ""} ${ticket}`,
      usuarioNombre: usuario,
      usuarioId,
      ventaId: cargoRef.id,
      ticket
    });

    const totalRestante = round2(restantes.reduce((sum, linea) => sum + Number(linea?.subtotal ?? 0), 0));
    tx.update(
      mesaRef,
      restantes.length
        ? { estado: "ocupada", total: totalRestante, carrito: restantes }
        : { estado: "libre", total: 0, carrito: [], meseroAsignado: "", notasPedido: "", fechaApertura: null }
    );

    return { cargoId: cargoRef.id, ticket, correlativo, estadiaId };
  });
};

export const anularVentaConInventario = async ({ ventaId, motivo, usuario, usuarioId }) => {
  const ventaRef = doc(db, colecciones.ventas, ventaId);
  const motivoLimpio = String(motivo ?? "").trim();
  if (!motivoLimpio) throw new Error("Indica el motivo de la anulación.");

  return runTransaction(db, async (tx) => {
    const ventaSnap = await tx.get(ventaRef);
    if (!ventaSnap.exists()) throw new Error("Venta no encontrada");
    const venta = ventaSnap.data();
    if (venta.estadiaId) throw new Error("Este cargo pertenece a una estadía. Anúlalo desde la cuenta del hotel.");
    if (venta.estado === "reembolsado" || venta.estado === "anulado") throw new Error("Esta venta ya fue anulada.");
    if (venta.estado && venta.estado !== "pagado" && venta.estado !== "cargado_habitacion") {
      throw new Error("Esta venta no se puede anular.");
    }

    const devolver = venta.inventarioRevertido !== true;
    const descuentos = devolver ? normalizeInventoryDiscounts(venta.inventarioDescuentos ?? []) : [];
    exigirUsuarioInventario(usuarioId, descuentos.length > 0);
    const inventarioSnaps = [];
    for (const item of descuentos) {
      const ref = doc(db, colecciones.inventario, item.inventarioId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error(`Producto de inventario no encontrado: ${item.nombre ?? item.inventarioId}`);
      inventarioSnaps.push({ item, ref, snap });
    }

    let habitacionRef = null;
    let habitacionSnap = null;
    if (venta.habitacionId) {
      habitacionRef = doc(db, colecciones.habitaciones, venta.habitacionId);
      habitacionSnap = await tx.get(habitacionRef);
    }

    const ahora = new Date();
    tx.update(ventaRef, {
      estado: "reembolsado",
      motivoReembolso: motivoLimpio,
      reembolsadoPor: usuario,
      fechaReembolso: ahora.toLocaleDateString("es-GT"),
      horaReembolso: ahora.toLocaleTimeString("es-GT"),
      inventarioRevertido: true
    });

    aplicarMovimientosStock(tx, {
      snaps: inventarioSnaps,
      tipoMovimiento: "reembolso",
      motivo: `Anulación ${venta.ticket || ventaId}: ${motivoLimpio}`,
      usuarioNombre: usuario,
      usuarioId,
      ventaId,
      ticket: venta.ticket ?? ""
    });

    if (habitacionSnap?.exists()) {
      const habitacion = habitacionSnap.data();
      tx.update(habitacionRef, {
        consumos: (habitacion.consumos ?? []).map((consumo) =>
          consumo?.id === ventaId ? { ...consumo, estado: "anulado" } : consumo
        ),
        totalConsumos: Math.max(0, round2(Number(habitacion.totalConsumos ?? 0) - Number(venta.total ?? 0)))
      });
    }

    return { ventaId };
  });
};

export const registrarMovimientoInventario = async () => {
  throw new Error("El inventario solo cambia junto con su venta, su anulación o un ajuste de administración.");
};

// ——— Categorías ———
export const listenCategorias = (callback) =>
  snapshotListener("categorias", query(collection(db, colecciones.categorias), orderBy("nombre", "asc")), callback);

export const saveCategoria = async (id, payload) => {
  if (id) {
    await updateDoc(doc(db, colecciones.categorias, id), payload);
    return id;
  }
  const created = await addDoc(collection(db, colecciones.categorias), {
    ...payload,
    fechaCreacion: serverTimestamp()
  });
  return created.id;
};

export const removeCategoria = async (id) => deleteDoc(doc(db, colecciones.categorias, id));

// ——— Productos ———
export const listenProductos = (callback) =>
  snapshotListener("productos", query(collection(db, colecciones.productos), orderBy("nombre", "asc")), callback);

export const saveProducto = async (id, payload) => {
  if (id) {
    await updateDoc(doc(db, colecciones.productos, id), payload);
    return id;
  }
  const created = await addDoc(collection(db, colecciones.productos), {
    ...payload,
    fechaCreacion: serverTimestamp()
  });
  return created.id;
};

export const removeProducto = async (id) => deleteDoc(doc(db, colecciones.productos, id));

// ——— Inventario ———
export const listenInventario = (callback) =>
  snapshotListener("inventario", query(collection(db, colecciones.inventario), orderBy("nombre", "asc")), callback);

export const listenMovimientosInventario = (callback) =>
  snapshotListener("movimientos_inventario", collection(db, colecciones.movimientosInventario), (items) => {
    const sorted = [...items].sort((a, b) => {
      const ta = a.fechaRegistro?.seconds ?? 0;
      const tb = b.fechaRegistro?.seconds ?? 0;
      return tb - ta;
    });
    callback(sorted.slice(0, 300));
  });

export const saveInventarioItem = async (id, payload, usuario = {}) => {
  const nombre = String(payload?.nombre ?? "").trim();
  if (!nombre) throw new Error("El nombre del producto es obligatorio.");
  if (id) {
    const { stock, ultimoMovimientoId, fechaCreacion, ...resto } = payload ?? {};
    await updateDoc(doc(db, colecciones.inventario, id), { ...resto, nombre });
    return id;
  }
  const stock = Number(payload?.stock ?? 0);
  if (!Number.isFinite(stock) || stock < 0) throw new Error("El stock inicial no puede ser negativo.");
  const itemRef = doc(collection(db, colecciones.inventario));
  const usuarioId = String(usuario.uid || usuario.id || "").trim();
  const movimientoId = stock > 0 ? `ini_${itemRef.id}` : "";
  if (stock > 0 && !usuarioId) {
    throw new Error("La sesión no tiene usuario para registrar el ingreso de inventario.");
  }
  const ahora = new Date();
  await runTransaction(db, async (tx) => {
    if (stock > 0) {
      tx.set(doc(db, colecciones.movimientosInventario, movimientoId), {
        inventarioId: itemRef.id,
        producto: nombre,
        cantidad: stock,
        tipoMovimiento: "entrada",
        motivo: "Ingreso inicial",
        usuario: usuario.nombre || "admin",
        usuarioId,
        ventaId: "",
        ticket: "",
        tipoInventario: payload?.tipoInventario ?? "cocina",
        stockAnterior: 0,
        stockNuevo: stock,
        fecha: ahora.toLocaleDateString("es-GT"),
        hora: ahora.toLocaleTimeString("es-GT"),
        fechaRegistro: serverTimestamp()
      });
    }
    const { stock: stockCampo, ultimoMovimientoId: movCampo, ...resto } = payload ?? {};
    tx.set(itemRef, {
      ...resto,
      nombre,
      stock,
      ultimoMovimientoId: movimientoId,
      fechaCreacion: serverTimestamp()
    });
  });
  return itemRef.id;
};

export const removeInventarioItem = async (id) => deleteDoc(doc(db, colecciones.inventario, id));

export const ajustarStockInventario = async ({
  inventarioId,
  cantidad,
  tipoMovimiento,
  motivo,
  usuario,
  usuarioId
}) => {
  const motivoLimpio = String(motivo ?? "").trim();
  if (motivoLimpio.length < 3) throw new Error("Escribe el motivo del movimiento de inventario.");
  const uid = String(usuarioId || "").trim();
  if (!uid) throw new Error("La sesión no tiene usuario para registrar el movimiento de inventario.");
  if (tipoMovimiento === "venta" || tipoMovimiento === "reembolso") {
    throw new Error("Ese cambio de inventario tiene que hacerse dentro de la venta o de su anulación.");
  }
  const ref = doc(db, colecciones.inventario, inventarioId);
  const movimientoRef = doc(collection(db, colecciones.movimientosInventario));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      console.error("[firestore] Inventario no existe:", inventarioId);
      throw new Error("Producto de inventario no encontrado");
    }

    const snapData = snap.data();
    if (!snapData) throw new Error("Documento de inventario sin datos");

    const actual = Number(snapData.stock ?? 0);
    const cantidadNum = Number(cantidad ?? 0);
    if (!Number.isFinite(cantidadNum) || cantidadNum < 0) {
      throw new Error("La cantidad de inventario debe ser mayor a cero.");
    }
    let tipo = tipoMovimiento;
    let delta = cantidadNum;
    if (tipo === "ajuste") {
      if (cantidadNum === actual) return actual;
      tipo = cantidadNum > actual ? "entrada" : "salida";
      delta = Math.abs(cantidadNum - actual);
    }
    if (tipo !== "entrada" && tipo !== "salida") {
      throw new Error("Tipo de movimiento de inventario no válido.");
    }
    if (!(delta > 0)) throw new Error("La cantidad de inventario debe ser mayor a cero.");
    const nuevo = tipo === "entrada" ? actual + delta : actual - delta;
    if (nuevo < 0) throw new Error("El stock no puede quedar negativo");

    const ahora = new Date();
    tx.update(ref, { stock: nuevo, ultimoMovimientoId: movimientoRef.id });
    tx.set(movimientoRef, {
      inventarioId,
      producto: snapData.nombre ?? inventarioId,
      cantidad: delta,
      tipoMovimiento: tipo,
      motivo: motivoLimpio,
      usuario: usuario || "admin",
      usuarioId: uid,
      ventaId: "",
      ticket: "",
      tipoInventario: snapData.tipoInventario ?? "cocina",
      stockAnterior: actual,
      stockNuevo: nuevo,
      fecha: ahora.toLocaleDateString("es-GT"),
      hora: ahora.toLocaleTimeString("es-GT"),
      fechaRegistro: serverTimestamp()
    });
    return nuevo;
  });
};

// ——— Usuarios ———
export const listenUsuarios = (callback) =>
  snapshotListener("usuarios", query(collection(db, colecciones.usuarios), orderBy("nombre", "asc")), callback);

export const saveUsuarioDoc = async (uid, payload) =>
  setDoc(
    doc(db, colecciones.usuarios, uid),
    { ...payload, fechaCreacion: payload.fechaCreacion ?? serverTimestamp() },
    { merge: true }
  );

export const removeUsuarioDoc = async (uid) => deleteDoc(doc(db, colecciones.usuarios, uid));

// ——— Ventas / historial ———
export const listenVentas = (callback, limitCount = 200) =>
  snapshotListener("ventas", query(collection(db, colecciones.ventas)), (items) => {
    const sorted = [...items].sort((a, b) => {
      const ta = a.fechaRegistro?.seconds ?? a.fechaRegistro ?? 0;
      const tb = b.fechaRegistro?.seconds ?? b.fechaRegistro ?? 0;
      return tb > ta ? 1 : -1;
    });
    callback(sorted.slice(0, limitCount));
  });

export const getVentaById = async (ventaId) => {
  const snap = await getDoc(doc(db, colecciones.ventas, ventaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};
