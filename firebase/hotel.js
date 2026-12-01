import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  deleteField
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./config.js";
import { aplicarMovimientosStock, colecciones } from "./firestore.js";
import {
  calcularCuenta,
  claveIndiceDocumento,
  cuentaEstadoPorSaldo,
  evaluarCliente,
  formatearCorrelativo,
  hoyISO,
  nochesEntre,
  idTareaRegularizacion,
  normalizarChecklist,
  planRegularizacionLimpieza,
  normalizarTelefono,
  prepararRecordatorio,
  puedeCancelarRecordatorio,
  puedeAsignarHabitacion,
  intervaloHospedaje,
  intervalosSolapan,
  diferenciaTraslado,
  rangoIncluyeFecha,
  resolverAnticipoCheckIn,
  round2,
  saldoTrasAnulacion,
  siguienteEstadoLimpieza,
  tarifaParaPersonas,
  tarifaVigenteEstadia,
  validarMontoPago
} from "../js/hotel-logic.js";

export const COLECCIONES_HOTEL = {
  clientes: "clientes",
  estadias: "estadias",
  reservaciones: "reservaciones",
  movimientos: "movimientos_hotel",
  limpieza: "limpieza_habitaciones",
  personal: "personal_limpieza",
  indices: "indices_documentos",
  recordatorios: "recordatorios_hotel"
};

const col = (nombre) => collection(db, nombre);
const ref = (nombre, id) => doc(db, nombre, id);

const ahoraPartes = () => {
  const fecha = new Date();
  return {
    fecha: fecha.toLocaleDateString("es-GT"),
    hora: fecha.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" }),
    iso: hoyISO(fecha)
  };
};

const exigir = (condicion, mensaje) => {
  if (!condicion) throw new Error(mensaje);
};

const periodosDe = (habitacion) => (Array.isArray(habitacion?.periodos) ? habitacion.periodos : []);

const periodosComoOcupacion = (habitacionId, periodos) => ({
  estadias: periodos
    .filter((item) => item?.tipo === "estadia")
    .map((item) => ({
      id: item.id,
      habitacionId,
      estado: item.estado,
      fechaEntrada: item.desde,
      fechaSalidaPrevista: item.hasta,
      fechaSalidaReal: item.estado === "cerrada" ? item.hasta : ""
    })),
  reservaciones: periodos
    .filter((item) => item?.tipo === "reservacion")
    .map((item) => ({
      id: item.id,
      habitacionId,
      estado: item.estado,
      fechaEntrada: item.desde,
      fechaSalida: item.hasta
    }))
});

const estadoTrasPeriodos = (estadoActual, habitacionId, periodos, hoy) => {
  if (estadoActual === "mantenimiento" || estadoActual === "limpieza") return estadoActual;
  const ocupacion = periodosComoOcupacion(habitacionId, periodos);
  if (
    ocupacion.estadias.some(
      (item) => item.estado === "abierta" && rangoIncluyeFecha(item.fechaEntrada, item.fechaSalidaPrevista, hoy)
    )
  ) {
    return "ocupada";
  }
  const reservaHoy = ocupacion.reservaciones.some(
    (item) => ["pendiente", "confirmada"].includes(item.estado) && rangoIncluyeFecha(item.fechaEntrada, item.fechaSalida, hoy)
  );
  if (reservaHoy) return "reservada";
  return "disponible";
};

const siguienteCorrelativo = (snap) => (snap.exists() ? Number(snap.data()?.ultimo ?? snap.data()?.ultimoTicket ?? 0) : 0) + 1;

const documentoCliente = (cliente) =>
  [cliente?.dpi, cliente?.pasaporte, cliente?.nit]
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .join(" · ");

const snapshotEstablecimiento = (config = {}) => ({
  nombre: String(config.nombreComercial || "GRAN MONTANA").trim() || "GRAN MONTANA",
  direccion: String(config.direccion || "").trim(),
  nit: String(config.nit || "").trim(),
  telefono: String(config.telefono || "").trim(),
  correo: String(config.correo || "").trim()
});

const escuchar = (nombre, consulta, callback) =>
  onSnapshot(
    consulta,
    (snap) => callback(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
    (error) => {
      console.error(`[hotel] ${nombre}:`, error.code, error.message);
      callback([]);
    }
  );

export const listenRecordatorios = (callback) => escuchar("recordatorios", col(COLECCIONES_HOTEL.recordatorios), callback);

export const guardarRecordatorio = async ({ requestId, datos, usuario }) => {
  const preparado = prepararRecordatorio(datos || {});
  if (!preparado.ok) throw new Error(preparado.error);
  exigir(requestId, "Falta el identificador del recordatorio.");
  const docRef = ref(COLECCIONES_HOTEL.recordatorios, requestId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(docRef);
    const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
    if (snap.exists()) return { id: requestId, duplicado: true, estado: snap.data().estado, enlace: preparado.enlace };
    const perfil = perfilSnap.exists() ? perfilSnap.data() : {};
    exigir(perfil.activo === true && ["admin", "caja"].includes(perfil.rol), "No tienes permiso para registrar recordatorios.");
    const partes = ahoraPartes();
    tx.set(docRef, {
      nombre: preparado.nombre,
      telefono: preparado.telefono,
      mensaje: preparado.mensaje,
      tipo: String(datos?.tipo || "personalizado"),
      estado: preparado.estado,
      resultado: preparado.resultado,
      fechaProgramada: preparado.fechaProgramada,
      fechaEnvio: "",
      reservacionId: String(datos?.reservacionId || ""),
      estadiaId: String(datos?.estadiaId || ""),
      creadoPorUid: usuario?.uid || "",
      creadoPor: perfil.nombre || usuario?.nombre || "hotel",
      fecha: partes.fecha,
      hora: partes.hora,
      fechaRegistro: serverTimestamp()
    });
    return { id: requestId, duplicado: false, estado: preparado.estado, enlace: preparado.enlace, resultado: preparado.resultado };
  });
};

export const actualizarRecordatorio = async ({ id, accion, usuario }) => {
  exigir(id, "Falta el recordatorio.");
  const docRef = ref(COLECCIONES_HOTEL.recordatorios, id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(docRef);
    const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
    exigir(snap.exists(), "El recordatorio no existe.");
    const perfil = perfilSnap.exists() ? perfilSnap.data() : {};
    exigir(perfil.activo === true && ["admin", "caja"].includes(perfil.rol), "No tienes permiso para cambiar recordatorios.");
    const actual = snap.data();
    if (accion === "cancelar") {
      exigir(puedeCancelarRecordatorio(actual.estado), "Ese recordatorio ya no se puede cancelar.");
      tx.update(docRef, { estado: "cancelado", resultado: "Cancelado por recepción.", fechaActualizacion: serverTimestamp() });
      return { estado: "cancelado" };
    }
    if (accion === "preparar") {
      exigir(["borrador", "programado", "preparado"].includes(actual.estado), "Ese recordatorio no se puede abrir.");
      tx.update(docRef, {
        estado: "preparado",
        resultado: "Recepción abrió WhatsApp. No hay confirmación de entrega.",
        fechaActualizacion: serverTimestamp()
      });
      return { estado: "preparado" };
    }
    throw new Error("Acción de recordatorio no válida.");
  });
};
export const listenClientes = (callback) => escuchar("clientes", col(COLECCIONES_HOTEL.clientes), callback);
export const listenEstadias = (callback) => escuchar("estadias", col(COLECCIONES_HOTEL.estadias), callback);
export const listenReservaciones = (callback) => escuchar("reservaciones", col(COLECCIONES_HOTEL.reservaciones), callback);
export const listenMovimientosHotel = (callback) => escuchar("movimientos", col(COLECCIONES_HOTEL.movimientos), callback);
export const listenLimpieza = (callback) => escuchar("limpieza", col(COLECCIONES_HOTEL.limpieza), callback);
export const listenLimpiezaAsignada = (uid, callback) =>
  escuchar(
    "limpieza-propia",
    query(col(COLECCIONES_HOTEL.limpieza), where("responsableUsuarioId", "==", uid)),
    callback
  );
export const listenPersonalLimpieza = (callback) => escuchar("personal", col(COLECCIONES_HOTEL.personal), callback);
export const listenPersonalPropio = (uid, callback) =>
  escuchar("personal-propio", query(col(COLECCIONES_HOTEL.personal), where("usuarioId", "==", uid)), callback);
export const listenConfigLimpieza = (callback) =>
  onSnapshot(ref(colecciones.configuracion, "limpieza"), (snap) => callback(snap.exists() ? snap.data() : {}), (error) => {
    console.error("[hotel] limpieza:", error.message);
    callback({});
  });
export const listenVentasHotel = (callback) =>
  escuchar("ventas-hotel", query(col(colecciones.ventas), where("estadiaId", ">", "")), callback);
export const listenConfigHotel = (callback) =>
  onSnapshot(ref(colecciones.configuracion, "hotel"), (snap) => callback(snap.exists() ? snap.data() : {}), (error) => {
    console.error("[hotel] config:", error.message);
    callback({});
  });

export const guardarCliente = async ({ id = null, datos, usuario, existentes = [] }) => {
  const evaluacion = evaluarCliente(datos, existentes, id);
  if (!evaluacion.ok) {
    const error = new Error(evaluacion.error);
    error.clienteId = evaluacion.clienteId;
    throw error;
  }
  const clienteId = id || doc(col(COLECCIONES_HOTEL.clientes)).id;
  const indices = ["dpi", "pasaporte", "nit"]
    .map((tipo) => {
      const valor = String(datos?.[tipo] || "").trim();
      const clave = claveIndiceDocumento(tipo, valor);
      return clave ? { tipo, valor, clave } : null;
    })
    .filter(Boolean);
  const payload = {
    nombre: evaluacion.nombre,
    nombreCompleto: String(datos.nombreCompleto || evaluacion.nombre).trim(),
    tipoDocumento: String(datos.tipoDocumento || "").trim(),
    dpi: String(datos.dpi || "").trim(),
    pasaporte: String(datos.pasaporte || "").trim(),
    nit: String(datos.nit || "").trim(),
    telefono: String(datos.telefono || "").trim(),
    whatsapp: String(datos.whatsapp || "").trim(),
    correo: String(datos.correo || "").trim(),
    direccion: String(datos.direccion || "").trim(),
    procedencia: String(datos.procedencia || "").trim(),
    fechaNacimiento: String(datos.fechaNacimiento || "").trim(),
    observaciones: String(datos.observaciones || "").trim(),
    activo: datos.activo !== false,
    fechaActualizacion: serverTimestamp(),
    actualizadoPor: usuario?.nombre || "hotel"
  };

  return runTransaction(db, async (tx) => {
    const clienteRef = ref(COLECCIONES_HOTEL.clientes, clienteId);
    const clienteSnap = id ? await tx.get(clienteRef) : null;
    const indiceSnaps = [];
    for (const indice of indices) {
      const indiceRef = ref(COLECCIONES_HOTEL.indices, indice.clave);
      indiceSnaps.push({ indice, indiceRef, snap: await tx.get(indiceRef) });
    }
    if (id) exigir(clienteSnap?.exists(), "El cliente no existe.");
    for (const item of indiceSnaps) {
      if (item.snap.exists() && item.snap.data()?.clienteId !== clienteId) {
        throw new Error(`Ese ${item.indice.tipo.toUpperCase()} ya está registrado en otro expediente.`);
      }
    }
    if (!id) {
      tx.set(clienteRef, {
        ...payload,
        activo: true,
        fechaCreacion: serverTimestamp(),
        creadoPor: usuario?.nombre || "hotel"
      });
    } else {
      tx.update(clienteRef, payload);
    }
    for (const item of indiceSnaps) {
      if (!item.snap.exists()) {
        tx.set(item.indiceRef, {
          clienteId,
          tipo: item.indice.tipo,
          valor: item.indice.valor,
          fechaRegistro: serverTimestamp()
        });
      }
    }
    return { id: clienteId, advertencias: evaluacion.advertencias };
  });
};

export const cambiarActivoCliente = async (id, activo) =>
  updateDoc(ref(COLECCIONES_HOTEL.clientes, id), { activo: !!activo, fechaActualizacion: serverTimestamp() });

export const registrarIncidenciaCliente = async ({ clienteId, datos, usuario }) => {
  const motivo = String(datos?.motivo || "").trim();
  const descripcion = String(datos?.descripcion || "").trim();
  exigir(clienteId, "Falta el cliente.");
  exigir(motivo.length >= 3 && descripcion.length >= 3, "La incidencia necesita motivo y descripción.");
  const clienteRef = ref(COLECCIONES_HOTEL.clientes, clienteId);
  const incidencia = {
    id: datos?.id || doc(col(COLECCIONES_HOTEL.clientes)).id,
    estadiaId: String(datos?.estadiaId || ""),
    motivo,
    tipo: ["dano", "objeto_olvidado", "reclamo", "otro"].includes(datos?.tipo) ? datos.tipo : "otro",
    descripcion,
    monto: Number(datos?.monto || 0) > 0 ? round2(datos.monto) : 0,
    estado: "pendiente",
    fecha: ahoraPartes().fecha,
    hora: ahoraPartes().hora,
    usuarioId: usuario?.uid || "",
    usuarioNombre: usuario?.nombre || "hotel"
  };
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(clienteRef);
    exigir(snap.exists(), "El cliente no existe.");
    const previas = Array.isArray(snap.data().incidencias) ? snap.data().incidencias : [];
    if (previas.some((item) => item.id === incidencia.id)) return { id: incidencia.id, duplicado: true };
    tx.update(clienteRef, { incidencias: [...previas, incidencia], fechaActualizacion: serverTimestamp() });
    return { id: incidencia.id, duplicado: false };
  });
};

export const resolverIncidenciaCliente = async ({ clienteId, incidenciaId, estado, resolucion, usuario }) => {
  const siguiente = String(estado || "");
  exigir(["en_revision", "confirmada", "resuelta", "descartada"].includes(siguiente), "Estado de incidencia no válido.");
  const nota = String(resolucion || "").trim();
  exigir(nota.length >= 3, "Escribe la resolución o el motivo del cambio.");
  const clienteRef = ref(COLECCIONES_HOTEL.clientes, clienteId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(clienteRef);
    exigir(snap.exists(), "El cliente no existe.");
    const previas = Array.isArray(snap.data().incidencias) ? snap.data().incidencias : [];
    const actual = previas.find((item) => item.id === incidenciaId);
    exigir(actual, "La incidencia no está en el expediente.");
    const partes = ahoraPartes();
    const historial = Array.isArray(actual.historial) ? actual.historial : [];
    const renovada = {
      ...actual,
      estado: siguiente,
      resolucion: nota,
      historial: [...historial, { estado: actual.estado, nota, fecha: partes.fecha, hora: partes.hora, usuarioId: usuario?.uid || "", usuarioNombre: usuario?.nombre || "hotel" }],
      resueltoPor: usuario?.nombre || "hotel",
      resueltoPorUid: usuario?.uid || ""
    };
    tx.update(clienteRef, {
      incidencias: previas.map((item) => (item.id === incidenciaId ? renovada : item)),
      fechaActualizacion: serverTimestamp()
    });
    return { id: incidenciaId };
  });
};

export const guardarConfigHotel = async (datos) =>
  setDoc(
    ref(colecciones.configuracion, "hotel"),
    {
      nombreComercial: String(datos.nombreComercial || "GRAN MONTANA").trim(),
      direccion: String(datos.direccion || "").trim(),
      nit: String(datos.nit || "").trim(),
      telefono: String(datos.telefono || "").trim(),
      correo: String(datos.correo || "").trim(),
      condiciones: String(datos.condiciones || "").trim(),
      metodosPago: Array.isArray(datos.metodosPago) && datos.metodosPago.length ? datos.metodosPago : ["efectivo", "transferencia", "tarjeta"],
      limpiezaObligatoria: datos.limpiezaObligatoria !== false,
      fechaActualizacion: serverTimestamp()
    },
    { merge: true }
  );

const validarRango = (habitacion, desde, hasta, hoy, esCheckIn, excluir = {}) => {
  const ocupacion = periodosComoOcupacion(habitacion.id, periodosDe(habitacion));
  return puedeAsignarHabitacion({
    habitacion,
    desde,
    hasta,
    hoy,
    estadias: ocupacion.estadias,
    reservaciones: ocupacion.reservaciones,
    esCheckIn,
    ...excluir
  });
};

export const crearReservacion = async ({
  requestId,
  clienteId = "",
  contactoNombre = "",
  contactoTelefono = "",
  habitacionId,
  fechaEntrada,
  fechaSalida,
  cantidadHuespedes = 1,
  tarifa = 0,
  anticipo = null,
  observaciones = "",
  huespedesAdicionales = [],
  segmentos = [],
  habitaciones = [],
  estado = "confirmada",
  usuario
}) => {
  exigir(requestId, "Falta el identificador de la reservación.");
  const clienteVinculado = String(clienteId || "").trim();
  const nombreContacto = String(contactoNombre || "").trim();
  const telefonoContacto = String(contactoTelefono || "").trim();
  if (!clienteVinculado) {
    exigir(nombreContacto, "Escribe el nombre del responsable.");
    exigir(normalizarTelefono(telefonoContacto).length >= 8, "Escribe el celular del responsable.");
  }
  const reservaRef = ref(COLECCIONES_HOTEL.reservaciones, requestId);
  const roomRef = ref(colecciones.habitaciones, habitacionId);
  const clienteRef = clienteVinculado ? ref(COLECCIONES_HOTEL.clientes, clienteVinculado) : null;
  const contadorRef = ref(colecciones.configuracion, "reservaciones");
  const anticipoPrevisto = round2(anticipo?.monto || 0);
  const movRef = anticipoPrevisto > 0 ? ref(COLECCIONES_HOTEL.movimientos, `antres_${requestId}`) : null;
  const hoy = hoyISO();

  return runTransaction(db, async (tx) => {
    const reservaSnap = await tx.get(reservaRef);
    const roomSnap = await tx.get(roomRef);
    const clienteSnap = clienteRef ? await tx.get(clienteRef) : null;
    const contadorSnap = await tx.get(contadorRef);
    const movSnap = movRef ? await tx.get(movRef) : null;
    if (reservaSnap.exists()) return { id: requestId, duplicado: true, numero: reservaSnap.data().numero };
    exigir(roomSnap.exists(), "Habitación no encontrada.");
    if (clienteVinculado) exigir(clienteSnap?.exists() && clienteSnap.data()?.activo !== false, "El cliente no está disponible.");
    const habitacion = { id: habitacionId, ...roomSnap.data() };
    const tramosPrevios = (Array.isArray(segmentos) ? segmentos : []).filter((item) => item?.habitacionId && item.desde && item.hasta);
    const varios = tramosPrevios.length > 1;
    const grupoPrevio = !varios
      ? (Array.isArray(habitaciones) ? habitaciones : []).filter((item) => item?.habitacionId)
      : [];
    const grupo = grupoPrevio.length > 1;
    if (!varios) {
      const disponibilidad = validarRango(habitacion, fechaEntrada, fechaSalida, hoy, false);
      exigir(disponibilidad.ok, disponibilidad.mensaje);
    }
    const noches = nochesEntre(fechaEntrada, fechaSalida);
    exigir(noches, "La fecha de salida no puede ser anterior a la llegada.");
    const tarifaNum = round2(tarifa);
    exigir(tarifaNum >= 0, "La tarifa no puede ser negativa.");
    const anticipoNum = round2(anticipo?.monto || 0);
    if (anticipoNum > 0) exigir(!movSnap?.exists(), "Ese anticipo ya estaba registrado.");
    const personasReserva = Math.max(1, Number(cantidadHuespedes) || 1);
    const precioDe = (pieza, cantidad) => {
      const cotizacion = tarifaParaPersonas(pieza, cantidad);
      exigir(cotizacion.ok, `${pieza.numero ? `Habitación ${pieza.numero}: ` : ""}${cotizacion.motivo}`);
      return cotizacion.tarifa;
    };

    const correlativo = siguienteCorrelativo(contadorSnap);
    const numero = formatearCorrelativo(correlativo, "R-");
    const cliente = clienteSnap?.exists() ? clienteSnap.data() : null;
    const nombreGuardado = cliente?.nombre || nombreContacto;
    const telefonoGuardado = telefonoContacto || cliente?.telefono || cliente?.whatsapp || "";
    exigir(nombreGuardado, "Escribe el nombre del responsable.");
    if (!clienteVinculado) exigir(normalizarTelefono(telefonoGuardado).length >= 8, "Escribe el celular del responsable.");
    const partes = ahoraPartes();
    const tramos = tramosPrevios;
    const habitacionesTramo = new Map();
    if (varios) {
      for (const tramo of tramos) {
        if (habitacionesTramo.has(tramo.habitacionId)) continue;
        const snap = tramo.habitacionId === habitacionId ? roomSnap : await tx.get(ref(colecciones.habitaciones, tramo.habitacionId));
        exigir(snap.exists(), "No se encontró una habitación de la alternativa.");
        habitacionesTramo.set(tramo.habitacionId, snap);
      }
      for (const tramo of tramos) {
        const snap = habitacionesTramo.get(tramo.habitacionId);
        const pieza = { id: snap.id, ...snap.data() };
        const libre = validarRango(pieza, tramo.desde, tramo.hasta, hoy, false);
        exigir(libre.ok, libre.mensaje || "Una habitación de la alternativa ya no está libre.");
      }
    }
    const segmentosGuardados = varios
      ? tramos.map((tramo) => {
          const snap = habitacionesTramo.get(tramo.habitacionId);
          const pieza = { id: snap.id, ...snap.data() };
          const cantidad = nochesEntre(tramo.desde, tramo.hasta);
          return {
            habitacionId: tramo.habitacionId,
            habitacionNumero: pieza.numero || "",
            desde: tramo.desde,
            hasta: tramo.hasta,
            noches: cantidad,
            tarifa: precioDe(pieza, personasReserva)
          };
        })
      : [];
    const totalSegmentos = round2(segmentosGuardados.reduce((suma, item) => suma + item.noches * item.tarifa, 0));
    if (varios && anticipoNum > totalSegmentos) exigir(false, "El anticipo supera el hospedaje de la alternativa.");
    const habitacionesGrupo = [];
    if (grupo) {
      const idsGrupo = [...new Set(grupoPrevio.map((item) => item.habitacionId))];
      for (const id of idsGrupo) {
        if (habitacionesTramo.has(id)) continue;
        const snap = id === habitacionId ? roomSnap : await tx.get(ref(colecciones.habitaciones, id));
        exigir(snap.exists(), "No se encontró una habitación del grupo.");
        habitacionesTramo.set(id, snap);
      }
      for (const id of idsGrupo) {
        const snap = habitacionesTramo.get(id);
        const pieza = { id: snap.id, ...snap.data() };
        const libre = validarRango(pieza, fechaEntrada, fechaSalida, hoy, false);
        exigir(libre.ok, libre.mensaje || "Una habitación del grupo ya no está libre en esas noches.");
        habitacionesGrupo.push({
          habitacionId: id,
          habitacionNumero: pieza.numero || "",
          desde: fechaEntrada,
          hasta: fechaSalida,
          noches,
          capacidad: Math.max(1, Number(pieza.capacidad) || 1),
          pieza
        });
      }
      let restan = personasReserva;
      for (const item of habitacionesGrupo) {
        const asignadas = Math.min(item.capacidad, Math.max(restan, 0));
        restan -= asignadas;
        exigir(asignadas >= 1, `La habitación ${item.habitacionNumero || ""} no recibe huéspedes en este grupo.`);
        item.personas = asignadas;
        item.tarifa = precioDe(item.pieza, asignadas);
        delete item.pieza;
      }
      const cupo = habitacionesGrupo.reduce((suma, item) => suma + Math.max(1, Number(item.capacidad) || 1), 0);
      const personas = Math.max(1, Number(cantidadHuespedes) || 1);
      if (personas > cupo) {
        const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
        exigir(perfilSnap.exists() && perfilSnap.data()?.activo === true && perfilSnap.data()?.rol === "admin", "La capacidad no alcanza. Solo administración puede autorizar la excepción.");
        exigir(String(observaciones || "").includes("Autorización de capacidad"), "La autorización necesita un motivo.");
      }
    }
    const totalGrupo = round2(habitacionesGrupo.reduce((suma, item) => suma + item.noches * item.tarifa, 0));
    if (grupo && anticipoNum > totalGrupo) exigir(false, "El anticipo supera el hospedaje del grupo.");
    let tarifaAplicada = tarifaNum;
    if (!varios && !grupo) {
      const cotizacion = tarifaParaPersonas(habitacion, personasReserva);
      const perfilDe = async () => tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
      const esAdministrador = async (mensaje) => {
        const perfilSnap = await perfilDe();
        exigir(perfilSnap.exists() && perfilSnap.data()?.activo === true && perfilSnap.data()?.rol === "admin", mensaje);
      };
      if (!cotizacion.ok) {
        exigir(tarifaNum > 0, cotizacion.motivo);
        await esAdministrador(cotizacion.motivo);
        tarifaAplicada = tarifaNum;
      } else if (tarifaNum > 0 && tarifaNum !== cotizacion.tarifa) {
        await esAdministrador("Esa cantidad tiene un precio configurado. Solo administración puede usar otro.");
        tarifaAplicada = tarifaNum;
      } else {
        tarifaAplicada = cotizacion.tarifa;
      }
      const cupoSimple = Math.max(1, Number(habitacion.capacidad) || 1);
      if (personasReserva > cupoSimple) {
        await esAdministrador("La capacidad no alcanza. Solo administración puede autorizar la excepción.");
        exigir(String(observaciones || "").includes("Autorización de capacidad"), "La autorización necesita un motivo.");
      }
      if (tarifaAplicada === 0) exigir(anticipoNum === 0, "No registres anticipo si la tarifa es cero.");
      if (anticipoNum > 0) exigir(anticipoNum <= round2(noches * tarifaAplicada), "El anticipo supera el hospedaje estimado.");
    }
    const periodo = { id: requestId, tipo: "reservacion", desde: fechaEntrada, hasta: fechaSalida, estado };
    const periodos = [...periodosDe(habitacion), periodo];

    tx.set(contadorRef, { ultimo: correlativo }, { merge: true });
    tx.set(reservaRef, {
      numero,
      correlativo,
      clienteId: clienteVinculado,
      clienteNombre: nombreGuardado,
      contactoNombre: nombreGuardado,
      contactoTelefono: telefonoGuardado,
      habitacionId,
      habitacionNumero: habitacion.numero ?? "",
      fechaEntrada,
      fechaSalida,
      cantidadHuespedes: personasReserva,
      tarifa: varios ? segmentosGuardados[0].tarifa : grupo ? habitacionesGrupo[0].tarifa : tarifaAplicada,
      noches: varios ? segmentosGuardados.reduce((suma, item) => suma + item.noches, 0) : noches,
      totalEstimado: varios ? totalSegmentos : grupo ? totalGrupo : round2(noches * tarifaAplicada),
      ...(varios ? { segmentos: segmentosGuardados } : {}),
      ...(grupo ? { habitaciones: habitacionesGrupo } : {}),
      anticipoMonto: anticipoNum,
      anticipoMetodo: anticipoNum ? String(anticipo?.metodo || "efectivo") : "",
      anticipoReferencia: anticipoNum ? String(anticipo?.referencia || "") : "",
      anticipoMovimientoId: anticipoNum ? movRef.id : "",
      anticipoAplicadoA: "",
      anticipoReversionId: "",
      observaciones: String(observaciones || "").trim(),
      huespedesAdicionales: (huespedesAdicionales || [])
        .map((item) => ({ nombre: String(item?.nombre || item || "").trim() }))
        .filter((item) => item.nombre),
      estado,
      creadoPor: usuario?.nombre || "hotel",
      creadoPorUid: usuario?.uid || "",
      fecha: partes.fecha,
      hora: partes.hora,
      fechaRegistro: serverTimestamp()
    });
    if (movRef) {
      tx.set(movRef, {
        tipo: "anticipo",
        estadiaId: "",
        reservacionId: requestId,
        cuentaId: "",
        monto: anticipoNum,
        metodoPago: String(anticipo?.metodo || "efectivo"),
        referencia: String(anticipo?.referencia || ""),
        observaciones: "Anticipo de reservación",
        usuarioId: usuario?.uid || "",
        usuarioNombre: usuario?.nombre || "hotel",
        fecha: partes.fecha,
        hora: partes.hora,
        fechaRegistro: serverTimestamp()
      });
    }
    if (!varios && !grupo) {
      tx.update(roomRef, {
        periodos,
        estado: estadoTrasPeriodos(habitacion.estado, habitacionId, periodos, hoy),
        ocupacionVersion: Number(habitacion.ocupacionVersion || 0) + 1,
        fechaActualizacion: serverTimestamp()
      });
    } else if (grupo) {
      for (const item of habitacionesGrupo) {
        const snap = habitacionesTramo.get(item.habitacionId);
        const pieza = snap.data();
        const periodosHabitacion = [
          ...periodosDe(pieza),
          { id: requestId, tipo: "reservacion", desde: item.desde, hasta: item.hasta, estado }
        ];
        tx.update(ref(colecciones.habitaciones, item.habitacionId), {
          periodos: periodosHabitacion,
          estado: estadoTrasPeriodos(pieza.estado, item.habitacionId, periodosHabitacion, hoy),
          ocupacionVersion: Number(pieza.ocupacionVersion || 0) + 1,
          fechaActualizacion: serverTimestamp()
        });
      }
    } else {
      const porHabitacion = new Map();
      for (const tramo of segmentosGuardados) {
        if (!porHabitacion.has(tramo.habitacionId)) porHabitacion.set(tramo.habitacionId, []);
        porHabitacion.get(tramo.habitacionId).push(tramo);
      }
      for (const [id, lista] of porHabitacion) {
        const snap = habitacionesTramo.get(id);
        const pieza = snap.data();
        let periodosHabitacion = periodosDe(pieza);
        for (const tramo of lista) {
          periodosHabitacion = [...periodosHabitacion, { id: requestId, tipo: "reservacion", desde: tramo.desde, hasta: tramo.hasta, estado }];
        }
        tx.update(ref(colecciones.habitaciones, id), {
          periodos: periodosHabitacion,
          estado: estadoTrasPeriodos(pieza.estado, id, periodosHabitacion, hoy),
          ocupacionVersion: Number(pieza.ocupacionVersion || 0) + 1,
          fechaActualizacion: serverTimestamp()
        });
      }
    }
    return { id: requestId, numero, duplicado: false };
  });
};

export const cambiarEstadoReservacion = async ({ reservacionId, estado, usuario }) => {
  exigir(["confirmada", "cancelada", "no_presentada"].includes(estado), "Estado de reservación no válido.");
  const reservaRef = ref(COLECCIONES_HOTEL.reservaciones, reservacionId);
  const hoy = hoyISO();
  return runTransaction(db, async (tx) => {
    const reservaSnap = await tx.get(reservaRef);
    exigir(reservaSnap.exists(), "Reservación no encontrada.");
    const reserva = reservaSnap.data();
    exigir(["pendiente", "confirmada"].includes(reserva.estado), "Esa reservación ya no se puede cambiar.");
    if (estado === "no_presentada") exigir(reserva.fechaEntrada <= hoy, "Aún no llega la fecha de esta reservación.");
    const roomRef = ref(colecciones.habitaciones, reserva.habitacionId);
    const roomSnap = await tx.get(roomRef);
    exigir(roomSnap.exists(), "Habitación no encontrada.");
    const habitacion = { id: reserva.habitacionId, ...roomSnap.data() };
    const periodos = periodosDe(habitacion).map((item) => (item.id === reservacionId ? { ...item, estado } : item));
    const debeRevertir =
      ["cancelada", "no_presentada"].includes(estado) &&
      reserva.anticipoMovimientoId &&
      !reserva.anticipoReversionId &&
      !reserva.anticipoAplicadoA &&
      round2(reserva.anticipoMonto) > 0;
    const revRef = debeRevertir ? ref(COLECCIONES_HOTEL.movimientos, `revres_${reservacionId}`) : null;
    const originalRef = debeRevertir ? ref(COLECCIONES_HOTEL.movimientos, reserva.anticipoMovimientoId) : null;
    const revSnap = revRef ? await tx.get(revRef) : null;
    const originalSnap = originalRef ? await tx.get(originalRef) : null;
    if (debeRevertir) {
      exigir(originalSnap.exists(), "No se encontró el anticipo de la reservación.");
      exigir(!revSnap.exists(), "Ese anticipo ya fue reversado.");
    }
    const idsHabitacion = [
      ...new Set([
        reserva.habitacionId,
        ...(Array.isArray(reserva.segmentos) ? reserva.segmentos.map((item) => item.habitacionId) : []),
        ...(Array.isArray(reserva.habitaciones) ? reserva.habitaciones.map((item) => item.habitacionId) : [])
      ])
    ].filter(Boolean);
    const otras = [];
    for (const id of idsHabitacion) {
      if (id === reserva.habitacionId) continue;
      const snap = await tx.get(ref(colecciones.habitaciones, id));
      if (snap.exists()) otras.push(snap);
    }
    const partes = ahoraPartes();
    tx.update(reservaRef, {
      estado,
      ...(debeRevertir ? { anticipoReversionId: revRef.id } : {}),
      actualizadoPor: usuario?.nombre || "hotel",
      fechaActualizacion: serverTimestamp()
    });
    if (debeRevertir) {
      tx.set(revRef, {
        tipo: "reversion",
        tipoOriginal: "anticipo",
        estadiaId: "",
        reservacionId,
        cuentaId: "",
        movimientoOriginalId: reserva.anticipoMovimientoId,
        monto: round2(originalSnap.data().monto || reserva.anticipoMonto),
        metodoPago: reserva.anticipoMetodo || "",
        referencia: reserva.anticipoReferencia || "",
        observaciones: "Reversión por cancelación de reservación",
        usuarioId: usuario?.uid || "",
        usuarioNombre: usuario?.nombre || "hotel",
        fecha: partes.fecha,
        hora: partes.hora,
        fechaRegistro: serverTimestamp()
      });
    }
    tx.update(roomRef, {
      periodos,
      estado: estadoTrasPeriodos(habitacion.estado === "reservada" ? "disponible" : habitacion.estado, habitacion.id, periodos, hoy),
      ocupacionVersion: Number(habitacion.ocupacionVersion || 0) + 1,
      fechaActualizacion: serverTimestamp()
    });
    for (const snap of otras) {
      const pieza = snap.data();
      const periodosOtros = periodosDe(pieza).map((item) => (item.id === reservacionId ? { ...item, estado } : item));
      tx.update(snap.ref, {
        periodos: periodosOtros,
        estado: estadoTrasPeriodos(pieza.estado === "reservada" ? "disponible" : pieza.estado, snap.id, periodosOtros, hoy),
        ocupacionVersion: Number(pieza.ocupacionVersion || 0) + 1,
        fechaActualizacion: serverTimestamp()
      });
    }
    return { id: reservacionId, estado };
  });
};

export const realizarCheckIn = async (input) => {
  const requestId = input.requestId;
  const usuario = input.usuario || {};
  exigir(requestId, "Falta el identificador del check-in.");
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, requestId);
  const roomRef = ref(colecciones.habitaciones, input.habitacionId);
  const clienteVinculado = String(input.clienteId || "").trim();
  const clienteRef = clienteVinculado ? ref(COLECCIONES_HOTEL.clientes, clienteVinculado) : null;
  const ticketRef = ref(colecciones.configuracion, "tickets");
  const contadorRef = ref(colecciones.configuracion, "estadias");
  const configRef = ref(colecciones.configuracion, "hotel");
  const ventaRef = ref(colecciones.ventas, `hos_${requestId}`);
  const reservaRef = input.reservacionId ? ref(COLECCIONES_HOTEL.reservaciones, input.reservacionId) : null;
  const hoy = hoyISO();

  return runTransaction(db, async (tx) => {
    const estadiaSnap = await tx.get(estadiaRef);
    const roomSnap = await tx.get(roomRef);
    const clienteSnap = clienteRef ? await tx.get(clienteRef) : null;
    const ticketSnap = await tx.get(ticketRef);
    const contadorSnap = await tx.get(contadorRef);
    const configSnap = await tx.get(configRef);
    const ventaSnap = await tx.get(ventaRef);
    const reservaSnap = reservaRef ? await tx.get(reservaRef) : null;
    if (estadiaSnap.exists()) return { id: requestId, duplicado: true, numero: estadiaSnap.data().numero };

    exigir(roomSnap.exists(), "Habitación no encontrada.");
    if (clienteVinculado) exigir(clienteSnap?.exists() && clienteSnap.data()?.activo !== false, "Selecciona un cliente activo.");
    const habitacion = { id: input.habitacionId, ...roomSnap.data() };
    if (habitacion.estadiaActivaId && habitacion.estadiaActivaId !== requestId) {
      const activaSnap = await tx.get(ref(COLECCIONES_HOTEL.estadias, habitacion.estadiaActivaId));
      if (activaSnap.exists() && activaSnap.data()?.estado === "abierta") {
        const activa = activaSnap.data();
        const cruza = intervalosSolapan(
          intervaloHospedaje(input.fechaEntrada, input.fechaSalidaPrevista),
          intervaloHospedaje(activa.fechaEntrada, activa.fechaSalidaPrevista)
        );
        const sigueHoy = rangoIncluyeFecha(activa.fechaEntrada, activa.fechaSalidaPrevista, hoy);
        if (cruza || (sigueHoy && rangoIncluyeFecha(input.fechaEntrada, input.fechaSalidaPrevista, hoy))) {
          throw new Error("Esa habitación sigue ocupada en esas noches. Una reserva de otras fechas puede crearse; el check-in espera a que termine la estadía actual.");
        }
      }
    }
    const disponibilidad = validarRango(habitacion, input.fechaEntrada, input.fechaSalidaPrevista, hoy, true, {
      excluirReservacionId: input.reservacionId || null
    });
    exigir(disponibilidad.ok, disponibilidad.mensaje);
    const noches = nochesEntre(input.fechaEntrada, input.fechaSalidaPrevista);
    exigir(noches, "Revisa las fechas de entrada y salida.");
    let tarifa = round2(input.tarifa);
    exigir(tarifa >= 0, "La tarifa no puede ser negativa.");
    const config = configSnap.exists() ? configSnap.data() : {};
    const cliente = clienteSnap?.exists() ? clienteSnap.data() : null;
    const reserva = reservaSnap?.exists() ? reservaSnap.data() : null;
    const nombreHuesped = cliente?.nombre || input.contactoNombre || reserva?.contactoNombre || reserva?.clienteNombre || "";
    const telefonoHuesped = input.contactoTelefono || reserva?.contactoTelefono || cliente?.telefono || cliente?.whatsapp || "";
    exigir(String(nombreHuesped).trim(), "Falta el nombre del responsable.");
    if (reservaSnap) {
      exigir(reservaSnap.exists(), "La reservación no existe.");
      exigir(["pendiente", "confirmada"].includes(reserva.estado), "La reservación no está vigente.");
    }
    if (!reserva) {
      const personasWalk = Math.max(1, Number(input.cantidadHuespedes) || 1);
      const cotizacion = tarifaParaPersonas(habitacion, personasWalk);
      const exigirAdmin = async (mensaje) => {
        const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
        exigir(perfilSnap.exists() && perfilSnap.data()?.activo === true && perfilSnap.data()?.rol === "admin", mensaje);
      };
      if (!cotizacion.ok) {
        exigir(tarifa > 0, cotizacion.motivo);
        await exigirAdmin(cotizacion.motivo);
      } else if (tarifa === 0 || tarifa === cotizacion.tarifa) {
        tarifa = cotizacion.tarifa;
      } else {
        await exigirAdmin("Esa cantidad tiene un precio configurado. Solo administración puede usar otro.");
      }
    }
    const totalHospedaje = round2(noches * tarifa);
    const cambiaHabitacion = Boolean(reserva && reserva.habitacionId !== input.habitacionId);
    const cambianFechas = Boolean(
      reserva && (reserva.fechaEntrada !== input.fechaEntrada || reserva.fechaSalida !== input.fechaSalidaPrevista)
    );
    const cambiaTarifa = Boolean(reserva && round2(reserva.tarifa || 0) !== round2(input.tarifa));
    if (cambiaHabitacion || cambianFechas || cambiaTarifa) {
      exigir(input.cambiosConfirmados === true, "Confirma los cambios de la reservación antes de hacer el check-in.");
    }
    const anteriorSnap = cambiaHabitacion ? await tx.get(ref(colecciones.habitaciones, reserva.habitacionId)) : null;
    if (cambiaHabitacion) exigir(anteriorSnap.exists(), "No se encontró la habitación original de la reservación.");
    if (cambiaTarifa) {
      const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
      const rolReal = perfilSnap.exists() ? perfilSnap.data()?.rol : "";
      exigir(perfilSnap.exists() && perfilSnap.data()?.activo === true && rolReal === "admin", "Solo administración puede cambiar la tarifa acordada.");
    }
    const formularioAnticipo = input.anticipo && typeof input.anticipo === "object" ? input.anticipo : { monto: 0 };
    const decision = resolverAnticipoCheckIn({ anticipoFormulario: formularioAnticipo, reserva });
    const anticipoNuevo = decision.montoNuevo;
    const depositoAplicado = decision.aplicarDeposito ? decision.deposito : 0;
    const anticipo = round2(anticipoNuevo + depositoAplicado);
    const metodoAnticipo = String(formularioAnticipo.metodo || reserva?.anticipoMetodo || "efectivo");
    const referenciaAnticipo = String(formularioAnticipo.referencia || "");
    if (anticipo > 0) validarMontoPago(anticipo, totalHospedaje || anticipo);
    if (totalHospedaje === 0) exigir(anticipo === 0, "No hay saldo para aplicar un anticipo.");

    const correlativoEstadia = siguienteCorrelativo(contadorSnap);
    const numero = formatearCorrelativo(correlativoEstadia, "H-");
    const numeroContrato = formatearCorrelativo(correlativoEstadia, "CTO-");
    const ticketCorrelativo = (ticketSnap.exists() ? Number(ticketSnap.data()?.ultimoTicket ?? 0) : 0) + 1;
    const ticket = `TK-${String(ticketCorrelativo).padStart(6, "0")}`;
    const partes = ahoraPartes();
    const adicionales = (input.huespedesAdicionales ?? []).map((item) => ({ nombre: String(item?.nombre || "").trim() })).filter((item) => item.nombre);
    const cantidadHuespedes = Math.max(1, Number(input.cantidadHuespedes) || adicionales.length + 1);
    const movRef = anticipoNuevo > 0 ? ref(COLECCIONES_HOTEL.movimientos, `ant_${requestId}`) : null;
    const movSnap = movRef ? await tx.get(movRef) : null;
    if (movSnap?.exists()) throw new Error("Ese anticipo ya estaba registrado.");

    const totalPagado = anticipo;
    const saldoPendiente = round2(totalHospedaje - totalPagado);
    const cuentaEstado = cuentaEstadoPorSaldo({ saldoPendiente, totalCargos: totalHospedaje, totalPagado, cerrada: false });
    const contrato = {
      numero: numeroContrato,
      estadiaNumero: numero,
      emitidoEn: new Date().toISOString(),
      fechaEmision: partes.fecha,
      horaEmision: partes.hora,
      huespedNombre: nombreHuesped,
      documento: documentoCliente(cliente),
      telefono: telefonoHuesped,
      habitacionNumero: habitacion.numero ?? "",
      cantidadHuespedes,
      fechaEntrada: input.fechaEntrada,
      horaEntrada: input.horaEntrada || partes.hora,
      fechaSalida: input.fechaSalidaPrevista,
      horaSalida: input.horaSalidaPrevista || "",
      tarifa,
      noches,
      totalHospedaje,
      anticipo,
      condiciones: String(config.condiciones || "").trim(),
      establecimiento: snapshotEstablecimiento(config)
    };
    const periodos = periodosDe(habitacion).map((item) =>
      item.id === input.reservacionId ? { ...item, estado: "convertida" } : item
    );
    periodos.push({ id: requestId, tipo: "estadia", desde: input.fechaEntrada, hasta: input.fechaSalidaPrevista, estado: "abierta" });

    tx.set(contadorRef, { ultimo: correlativoEstadia }, { merge: true });
    tx.set(ticketRef, { ultimoTicket: ticketCorrelativo }, { merge: true });
    tx.set(ventaRef, {
      estadiaId: requestId,
      estadiaNumero: numero,
      habitacionId: input.habitacionId,
      habitacionNumero: habitacion.numero ?? "",
      clienteId: clienteVinculado,
      clienteNombre: nombreHuesped,
      tipoConsumo: "hospedaje",
      ticket,
      correlativo: ticketCorrelativo,
      fecha: partes.fecha,
      hora: input.horaEntrada || partes.hora,
      productos: [{ nombre: `Hospedaje habitación ${habitacion.numero ?? ""}`, cantidad: noches, precio: tarifa, subtotal: totalHospedaje }],
      subtotal: totalHospedaje,
      descuento: 0,
      total: totalHospedaje,
      estado: "abierto",
      responsable: usuario?.nombre || "hotel",
      cobradoPor: usuario?.nombre || "hotel",
      inventarioAplicado: false,
      inventarioDescuentos: [],
      fechaRegistro: serverTimestamp()
    });
    if (movRef) {
      tx.set(movRef, {
        tipo: "anticipo",
        estadiaId: requestId,
        reservacionId: input.reservacionId || "",
        cuentaId: requestId,
        monto: anticipoNuevo,
        metodoPago: metodoAnticipo,
        referencia: referenciaAnticipo,
        observaciones: String(input.anticipo?.observaciones || "Anticipo de check-in"),
        usuarioId: usuario?.uid || "",
        usuarioNombre: usuario?.nombre || "hotel",
        fecha: partes.fecha,
        hora: partes.hora,
        fechaRegistro: serverTimestamp()
      });
    }
    tx.set(estadiaRef, {
      numero,
      correlativo: correlativoEstadia,
      clienteId: clienteVinculado,
      clienteNombre: nombreHuesped,
      clienteDocumento: documentoCliente(cliente),
      clienteTelefono: telefonoHuesped,
      contactoNombre: nombreHuesped,
      contactoTelefono: telefonoHuesped,
      habitacionId: input.habitacionId,
      habitacionNumero: habitacion.numero ?? "",
      habitacionPiso: habitacion.piso || "",
      reservacionId: input.reservacionId || "",
      huespedesAdicionales: adicionales,
      cantidadHuespedes,
      fechaEntrada: input.fechaEntrada,
      horaEntrada: input.horaEntrada || partes.hora,
      fechaSalidaPrevista: input.fechaSalidaPrevista,
      horaSalidaPrevista: input.horaSalidaPrevista || "",
      fechaSalidaReal: "",
      horaSalidaReal: "",
      tarifa,
      noches,
      totalHospedaje,
      observaciones: String(input.observaciones || "").trim(),
      alertaRevisada: input.alertaRevisada === true,
      estado: "abierta",
      cuentaEstado,
      totalCargos: totalHospedaje,
      totalCreditos: 0,
      totalPagado,
      saldoPendiente,
      anticipoReservacionMonto: depositoAplicado,
      anticipoReservacionMovimientoId: depositoAplicado ? reserva?.anticipoMovimientoId || "" : "",
      anticiposIds: depositoAplicado && reserva?.anticipoMovimientoId ? [reserva.anticipoMovimientoId] : [],
      movimientosRevertidos: [],
      contrato,
      creadoPor: usuario?.nombre || "hotel",
      creadoPorUid: usuario?.uid || "",
      fechaRegistro: serverTimestamp()
    });
    if (reservaRef) {
      const historial = Array.isArray(reserva.historial) ? reserva.historial : [];
      const cambio =
        cambiaHabitacion || cambianFechas || cambiaTarifa
          ? {
              fecha: partes.fecha,
              hora: partes.hora,
              usuarioId: usuario?.uid || "",
              usuarioNombre: usuario?.nombre || "hotel",
              habitacionAnteriorId: reserva.habitacionId || "",
              habitacionAnteriorNumero: reserva.habitacionNumero || "",
              habitacionNuevaId: input.habitacionId,
              fechaEntradaAnterior: reserva.fechaEntrada || "",
              fechaSalidaAnterior: reserva.fechaSalida || "",
              fechaEntradaNueva: input.fechaEntrada,
              fechaSalidaNueva: input.fechaSalidaPrevista,
              tarifaAnterior: round2(reserva.tarifa || 0),
              tarifaNueva: tarifa
            }
          : null;
      tx.update(reservaRef, {
        estado: "convertida",
        estadiaId: requestId,
        ...(depositoAplicado ? { anticipoAplicadoA: requestId } : {}),
        ...(cambio ? { historial: [...historial, cambio] } : {}),
        fechaActualizacion: serverTimestamp()
      });
    }
    if (cambiaHabitacion) {
      const anterior = anteriorSnap.data();
      const periodosAnteriores = periodosDe(anterior).map((item) =>
        item.id === input.reservacionId ? { ...item, estado: "convertida" } : item
      );
      tx.update(ref(colecciones.habitaciones, reserva.habitacionId), {
        periodos: periodosAnteriores,
        estado: estadoTrasPeriodos(
          anterior.estado === "reservada" ? "disponible" : anterior.estado,
          reserva.habitacionId,
          periodosAnteriores,
          hoy
        ),
        ocupacionVersion: Number(anterior.ocupacionVersion || 0) + 1,
        fechaActualizacion: serverTimestamp()
      });
    }
    tx.update(roomRef, {
      estado: "ocupada",
      estadiaActivaId: requestId,
      clienteId: clienteVinculado,
      huesped: nombreHuesped,
      fechaIngreso: input.fechaEntrada,
      fechaSalida: input.fechaSalidaPrevista,
      periodos,
      ocupacionVersion: Number(habitacion.ocupacionVersion || 0) + 1,
      fechaActualizacion: serverTimestamp()
    });
    return { id: requestId, numero, ticket, duplicado: false };
  });
};

const totalesEstadia = (estadia, ventas, movimientos) => {
  const cuenta = calcularCuenta({ estadiaId: estadia.id, ventas, movimientos, consumos: [] });
  return cuenta;
};

export const registrarCargoManual = async ({ requestId, estadiaId, descripcion, cantidad = 1, precio, tipoConsumo = "servicio", usuario }) => {
  exigir(requestId && estadiaId, "Faltan datos del cargo.");
  const ventaRef = ref(colecciones.ventas, `man_${requestId}`);
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  const ticketRef = ref(colecciones.configuracion, "tickets");
  return runTransaction(db, async (tx) => {
    const ventaSnap = await tx.get(ventaRef);
    const estadiaSnap = await tx.get(estadiaRef);
    const ticketSnap = await tx.get(ticketRef);
    if (ventaSnap.exists()) return { id: ventaRef.id, duplicado: true, ticket: ventaSnap.data().ticket };
    exigir(estadiaSnap.exists() && estadiaSnap.data().estado === "abierta", "La estadía no está abierta.");
    const estadia = estadiaSnap.data();
    const cant = Math.max(1, Number(cantidad) || 1);
    const unitario = round2(precio);
    exigir(unitario >= 0, "El precio no puede ser negativo.");
    const total = round2(cant * unitario);
    exigir(total > 0, "El cargo debe tener un total mayor a cero.");
    const correlativo = (ticketSnap.exists() ? Number(ticketSnap.data()?.ultimoTicket ?? 0) : 0) + 1;
    const ticket = `TK-${String(correlativo).padStart(6, "0")}`;
    const partes = ahoraPartes();
    const totalCargos = round2(Number(estadia.totalCargos || 0) + total);
    const saldoPendiente = round2(Number(estadia.saldoPendiente || 0) + total);
    tx.set(ticketRef, { ultimoTicket: correlativo }, { merge: true });
    tx.set(ventaRef, {
      estadiaId,
      estadiaNumero: estadia.numero ?? "",
      habitacionId: estadia.habitacionId,
      habitacionNumero: estadia.habitacionNumero ?? "",
      clienteId: estadia.clienteId ?? "",
      clienteNombre: estadia.clienteNombre ?? "",
      tipoConsumo,
      ticket,
      correlativo,
      fecha: partes.fecha,
      hora: partes.hora,
      productos: [{ nombre: String(descripcion || "Cargo manual").trim(), cantidad: cant, precio: unitario, subtotal: total }],
      subtotal: total,
      descuento: 0,
      total,
      estado: "abierto",
      responsable: usuario?.nombre || "hotel",
      cobradoPor: usuario?.nombre || "hotel",
      inventarioAplicado: false,
      inventarioDescuentos: [],
      fechaRegistro: serverTimestamp()
    });
    tx.update(estadiaRef, {
      totalCargos,
      saldoPendiente,
      ultimoCargoId: ventaRef.id,
      cuentaEstado: cuentaEstadoPorSaldo({ saldoPendiente, totalCargos, totalPagado: estadia.totalPagado || 0, cerrada: false }),
      fechaActualizacion: serverTimestamp()
    });
    return { id: ventaRef.id, ticket, duplicado: false };
  });
};

export const registrarMovimientoHotel = async ({
  movimientoId,
  estadiaId,
  tipo,
  monto,
  metodoPago,
  referencia = "",
  observaciones = "",
  cuentaAplicada = "",
  usuario
}) => {
  exigir(movimientoId && estadiaId, "Faltan datos del pago.");
  exigir(["anticipo", "abono", "pago", "liquidacion", "ajuste_credito"].includes(tipo), "Tipo de movimiento no válido.");
  const movRef = ref(COLECCIONES_HOTEL.movimientos, movimientoId);
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  return runTransaction(db, async (tx) => {
    const movSnap = await tx.get(movRef);
    const estadiaSnap = await tx.get(estadiaRef);
    if (movSnap.exists()) return { id: movimientoId, duplicado: true };
    exigir(estadiaSnap.exists() && estadiaSnap.data().estado === "abierta", "La estadía no está abierta.");
    const estadia = estadiaSnap.data();
    const valor = validarMontoPago(monto, estadia.saldoPendiente || 0);
    const partes = ahoraPartes();
    const totalPagado = round2(Number(estadia.totalPagado || 0) + (tipo === "ajuste_credito" ? 0 : valor));
    const totalCreditos = round2(Number(estadia.totalCreditos || 0) + (tipo === "ajuste_credito" ? valor : 0));
    const saldoPendiente = round2(Number(estadia.totalCargos || 0) - totalCreditos - totalPagado);
    tx.set(movRef, {
      tipo,
      estadiaId,
      cuentaId: estadiaId,
      reservacionId: estadia.reservacionId || "",
      monto: valor,
      metodoPago: String(metodoPago || "efectivo"),
      referencia: String(referencia || "").trim(),
      observaciones: String(observaciones || "").trim(),
      cuentaAplicada: ["hospedaje", "restaurante"].includes(cuentaAplicada) ? cuentaAplicada : "",
      usuarioId: usuario?.uid || "",
      usuarioNombre: usuario?.nombre || "hotel",
      fecha: partes.fecha,
      hora: partes.hora,
      fechaRegistro: serverTimestamp()
    });
    tx.update(estadiaRef, {
      totalPagado,
      totalCreditos,
      saldoPendiente,
      ultimoMovimientoId: movimientoId,
      cuentaEstado: cuentaEstadoPorSaldo({
        saldoPendiente,
        totalCargos: estadia.totalCargos || 0,
        totalPagado,
        cerrada: false
      }),
      fechaActualizacion: serverTimestamp()
    });
    return { id: movimientoId, duplicado: false, saldoPendiente };
  });
};

export const revertirMovimientoHotel = async ({ requestId, estadiaId, movimientoId, motivo, usuario }) => {
  exigir(requestId && movimientoId, "Faltan datos de la reversión.");
  const motivoLimpio = String(motivo || "").trim();
  exigir(motivoLimpio.length >= 3, "Escribe el motivo de la reversión.");
  const reversionRef = ref(COLECCIONES_HOTEL.movimientos, requestId);
  const originalRef = ref(COLECCIONES_HOTEL.movimientos, movimientoId);
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  return runTransaction(db, async (tx) => {
    const reversionSnap = await tx.get(reversionRef);
    const originalSnap = await tx.get(originalRef);
    const estadiaSnap = await tx.get(estadiaRef);
    if (reversionSnap.exists()) return { id: requestId, duplicado: true };
    exigir(originalSnap.exists(), "El movimiento no existe.");
    exigir(estadiaSnap.exists() && estadiaSnap.data().estado === "abierta", "La estadía no está abierta.");
    const original = originalSnap.data();
    exigir(original.estadiaId === estadiaId, "El movimiento es de otra estadía.");
    exigir(original.tipo !== "reversion", "No se puede revertir una reversión. Registra el movimiento correcto.");
    const estadia = estadiaSnap.data();
    const revertidos = Array.isArray(estadia.movimientosRevertidos) ? estadia.movimientosRevertidos : [];
    exigir(!revertidos.includes(movimientoId), "Ese movimiento ya fue revertido.");
    const monto = round2(original.monto || 0);
    const esCredito = original.tipo === "ajuste_credito";
    const totalPagado = round2(Number(estadia.totalPagado || 0) - (esCredito ? 0 : monto));
    const totalCreditos = round2(Number(estadia.totalCreditos || 0) - (esCredito ? monto : 0));
    exigir(totalPagado >= -0.001 && totalCreditos >= -0.001, "La reversión dejaría un total negativo.");
    const saldoPendiente = round2(Number(estadia.totalCargos || 0) - totalCreditos - totalPagado);
    const partes = ahoraPartes();
    tx.set(reversionRef, {
      tipo: "reversion",
      tipoOriginal: original.tipo,
      estadiaId,
      cuentaId: estadiaId,
      movimientoOriginalId: movimientoId,
      monto,
      metodoPago: original.metodoPago || "",
      referencia: original.referencia || "",
      observaciones: motivoLimpio,
      usuarioId: usuario?.uid || "",
      usuarioNombre: usuario?.nombre || "hotel",
      fecha: partes.fecha,
      hora: partes.hora,
      fechaRegistro: serverTimestamp()
    });
    tx.update(estadiaRef, {
      totalPagado: Math.max(0, totalPagado),
      totalCreditos: Math.max(0, totalCreditos),
      saldoPendiente,
      ultimoMovimientoId: requestId,
      movimientosRevertidos: [...revertidos, movimientoId],
      cuentaEstado: cuentaEstadoPorSaldo({ saldoPendiente, totalCargos: estadia.totalCargos || 0, totalPagado, cerrada: false }),
      fechaActualizacion: serverTimestamp()
    });
    return { id: requestId, duplicado: false };
  });
};

export const anularTicketHotel = async ({ ventaId, motivo, usuario }) => {
  const motivoLimpio = String(motivo || "").trim();
  exigir(motivoLimpio.length >= 3, "Escribe el motivo de la anulación.");
  const ventaRef = ref(colecciones.ventas, ventaId);
  return runTransaction(db, async (tx) => {
    const ventaSnap = await tx.get(ventaRef);
    exigir(ventaSnap.exists(), "Ticket no encontrado.");
    const venta = ventaSnap.data();
    exigir(venta.estadiaId, "Este ticket no pertenece a una estadía.");
    exigir(venta.estado !== "anulado" && venta.estado !== "reembolsado", "El ticket ya está anulado.");
    const estadiaRef = ref(COLECCIONES_HOTEL.estadias, venta.estadiaId);
    const estadiaSnap = await tx.get(estadiaRef);
    exigir(estadiaSnap.exists() && estadiaSnap.data().estado === "abierta", "La estadía no está abierta.");
    const roomRef = ref(colecciones.habitaciones, venta.habitacionId);
    const roomSnap = venta.habitacionId ? await tx.get(roomRef) : null;
    const descuentos = venta.inventarioRevertido === true ? [] : venta.inventarioDescuentos ?? [];
    const inventario = [];
    for (const item of descuentos) {
      if (!item?.inventarioId || !(Number(item.cantidad) > 0)) continue;
      const invRef = ref(colecciones.inventario, item.inventarioId);
      const invSnap = await tx.get(invRef);
      exigir(invSnap.exists(), `No se encontró el inventario ${item.nombre || item.inventarioId}.`);
      inventario.push({ item, ref: invRef, snap: invSnap });
    }
    if (inventario.length && !usuario?.uid) {
      throw new Error("La sesión no tiene usuario para registrar el movimiento de inventario.");
    }
    const estadia = estadiaSnap.data();
    const total = round2(venta.total || 0);
    const totales = saldoTrasAnulacion(estadia, total);
    const { totalCargos, saldoPendiente } = totales;
    const partes = ahoraPartes();
    tx.update(ventaRef, {
      estado: "anulado",
      motivoAnulacion: motivoLimpio,
      anuladoPor: usuario?.nombre || "hotel",
      fechaAnulacion: partes.fecha,
      horaAnulacion: partes.hora,
      inventarioRevertido: true
    });
    aplicarMovimientosStock(tx, {
      snaps: inventario,
      tipoMovimiento: "reembolso",
      motivo: `Anulación ${venta.ticket || ventaId}: ${motivoLimpio}`,
      usuarioNombre: usuario?.nombre || "hotel",
      usuarioId: usuario?.uid || "",
      ventaId,
      ticket: venta.ticket ?? ""
    });
    tx.update(estadiaRef, {
      totalCargos,
      saldoPendiente,
      ventaAnuladaId: ventaId,
      cuentaEstado: cuentaEstadoPorSaldo({
        saldoPendiente,
        totalCargos,
        totalPagado: estadia.totalPagado || 0,
        cerrada: false
      }),
      fechaActualizacion: serverTimestamp()
    });
    if (roomSnap?.exists()) {
      const habitacion = roomSnap.data();
      tx.update(roomRef, {
        consumos: (habitacion.consumos ?? []).map((consumo) => (consumo?.id === ventaId ? { ...consumo, estado: "anulado" } : consumo)),
        totalConsumos: Math.max(0, round2(Number(habitacion.totalConsumos || 0) - total))
      });
    }
    return { ventaId };
  });
};

export const cerrarTicketHotel = async (ventaId) => {
  const ventaRef = ref(colecciones.ventas, ventaId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ventaRef);
    exigir(snap.exists() && snap.data()?.estadiaId, "Ticket de estadía no encontrado.");
    if (snap.data().estado === "cerrado") return { duplicado: true };
    exigir(snap.data().estado === "abierto", "Solo un ticket abierto se puede cerrar.");
    tx.update(ventaRef, { estado: "cerrado", fechaCierreTicket: serverTimestamp() });
    return { duplicado: false };
  });
};

export const realizarCheckout = async ({
  estadiaId,
  fechaSalidaReal,
  horaSalidaReal,
  pagoFinal = 0,
  metodoPago = "efectivo",
  referencia = "",
  autorizarSaldo = false,
  motivoSaldo = "",
  usuario
}) => {
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  const ticketRef = ref(colecciones.configuracion, "tickets");
  const configRef = ref(colecciones.configuracion, "hotel");
  const ajusteRef = ref(colecciones.ventas, `adj_${estadiaId}`);
  const creditoRef = ref(COLECCIONES_HOTEL.movimientos, `cred_${estadiaId}`);
  const pagoRef = ref(COLECCIONES_HOTEL.movimientos, `liq_${estadiaId}`);
  const limpiezaRef = ref(COLECCIONES_HOTEL.limpieza, `lim_${estadiaId}`);

  return runTransaction(db, async (tx) => {
    const estadiaSnap = await tx.get(estadiaRef);
    const ticketSnap = await tx.get(ticketRef);
    const configSnap = await tx.get(configRef);
    const ajusteSnap = await tx.get(ajusteRef);
    const creditoSnap = await tx.get(creditoRef);
    const pagoSnap = await tx.get(pagoRef);
    const limpiezaSnap = await tx.get(limpiezaRef);
    exigir(estadiaSnap.exists(), "Estadía no encontrada.");
    const estadia = { id: estadiaId, ...estadiaSnap.data() };
    if (estadia.estado === "cerrada") return { duplicado: true, numero: estadia.numero };
    exigir(estadia.estado === "abierta", "La estadía no está abierta.");
    const roomRef = ref(colecciones.habitaciones, estadia.habitacionId);
    const roomSnap = await tx.get(roomRef);
    const uid = String(usuario?.uid || "");
    exigir(uid, "La sesión no tiene un usuario válido.");
    const perfilSnap = await tx.get(ref(colecciones.usuarios, uid));
    const checklistSnap = await tx.get(ref(colecciones.configuracion, "limpieza"));
    exigir(roomSnap.exists(), "Habitación no encontrada.");
    const rolReal = String(perfilSnap.exists() ? perfilSnap.data()?.rol || "" : "");
    const nombreReal = String((perfilSnap.exists() && perfilSnap.data()?.nombre) || usuario?.nombre || "hotel");
    const habitacion = roomSnap.data();
    const nochesReales = nochesEntre(estadia.fechaEntrada, fechaSalidaReal);
    exigir(nochesReales, "La fecha de salida no es válida.");
    const diff = nochesReales - Number(estadia.noches || 0);
    const tarifa = tarifaVigenteEstadia(estadia);
    let totalCargos = round2(estadia.totalCargos || 0);
    let totalCreditos = round2(estadia.totalCreditos || 0);
    let totalPagado = round2(estadia.totalPagado || 0);
    let ultimoTicket = ticketSnap.exists() ? Number(ticketSnap.data()?.ultimoTicket ?? 0) : 0;
    const partes = ahoraPartes();
    let ticketAjuste = "";

    if (diff > 0 && !ajusteSnap.exists()) {
      const extra = round2(diff * tarifa);
      if (extra > 0) {
        ultimoTicket += 1;
        ticketAjuste = `TK-${String(ultimoTicket).padStart(6, "0")}`;
        totalCargos = round2(totalCargos + extra);
      }
    }
    let creditoMonto = 0;
    if (diff < 0 && !creditoSnap.exists()) {
      creditoMonto = round2(Math.abs(diff) * tarifa);
      if (creditoMonto > 0) totalCreditos = round2(totalCreditos + creditoMonto);
    }
    let saldo = round2(totalCargos - totalCreditos - totalPagado);
    const pago = round2(pagoFinal || 0);
    if (pago > 0) {
      if (pagoSnap.exists()) throw new Error("La liquidación ya estaba registrada.");
      validarMontoPago(pago, saldo);
      totalPagado = round2(totalPagado + pago);
      saldo = round2(saldo - pago);
    }
    if (saldo > 0.009) {
      exigir(rolReal === "admin", "Hay saldo pendiente. Solo un administrador puede autorizar esta salida.");
      exigir(String(motivoSaldo || "").trim().length >= 3, "Escribe la justificación del saldo pendiente.");
    }

    const checklist = normalizarChecklist(checklistSnap.exists() ? checklistSnap.data()?.tareas : null).map((item) => ({
      id: item.id,
      nombre: item.nombre,
      lista: false
    }));
    const periodos = periodosDe(habitacion).map((item) =>
      item.id === estadiaId ? { ...item, estado: "cerrada", hasta: fechaSalidaReal } : item
    );
    const hora = horaSalidaReal || partes.hora;

    if (ticketAjuste) {
      const extra = round2(diff * tarifa);
      tx.set(ticketRef, { ultimoTicket }, { merge: true });
      tx.set(ajusteRef, {
        estadiaId,
        estadiaNumero: estadia.numero ?? "",
        habitacionId: estadia.habitacionId,
        habitacionNumero: estadia.habitacionNumero ?? "",
        clienteId: estadia.clienteId ?? "",
        clienteNombre: estadia.clienteNombre ?? "",
        tipoConsumo: "hospedaje",
        ticket: ticketAjuste,
        correlativo: ultimoTicket,
        fecha: partes.fecha,
        hora,
        productos: [{ nombre: `Ajuste hospedaje ${diff} noche(s)`, cantidad: diff, precio: tarifa, subtotal: extra }],
        subtotal: extra,
        descuento: 0,
        total: extra,
        estado: "abierto",
        responsable: nombreReal,
        inventarioAplicado: false,
        inventarioDescuentos: [],
        fechaRegistro: serverTimestamp()
      });
    }
    if (creditoMonto > 0) {
      tx.set(creditoRef, {
        tipo: "ajuste_credito",
        estadiaId,
        cuentaId: estadiaId,
        monto: creditoMonto,
        metodoPago: "ajuste",
        referencia: "",
        observaciones: `Salida anticipada: ${Math.abs(diff)} noche(s)`,
        usuarioId: uid,
        usuarioNombre: nombreReal,
        fecha: partes.fecha,
        hora,
        fechaRegistro: serverTimestamp()
      });
    }
    if (pago > 0) {
      tx.set(pagoRef, {
        tipo: "liquidacion",
        estadiaId,
        cuentaId: estadiaId,
        monto: pago,
        metodoPago,
        referencia: String(referencia || "").trim(),
        observaciones: "Liquidación de check-out",
        usuarioId: uid,
        usuarioNombre: nombreReal,
        fecha: partes.fecha,
        hora,
        fechaRegistro: serverTimestamp()
      });
    }
    tx.update(estadiaRef, {
      estado: "cerrada",
      cuentaEstado: "cerrada",
      fechaSalidaReal,
      horaSalidaReal: hora,
      nochesReales,
      totalCargos,
      totalCreditos,
      totalPagado,
      saldoPendiente: saldo,
      cierreConSaldoAutorizado: saldo > 0.009,
      motivoCierreSaldo: saldo > 0.009 ? String(motivoSaldo).trim() : "",
      cerradoPor: nombreReal,
      cerradoPorUid: uid,
      fechaCierre: serverTimestamp()
    });
    tx.update(roomRef, {
      estado: "limpieza",
      limpiezaEstado: "pendiente",
      limpiezaTareaId: limpiezaRef.id,
      estadiaActivaId: deleteField(),
      clienteId: deleteField(),
      huesped: "",
      fechaIngreso: "",
      fechaSalida: "",
      periodos,
      ocupacionVersion: Number(habitacion.ocupacionVersion || 0) + 1,
      fechaActualizacion: serverTimestamp()
    });
    if (!limpiezaSnap.exists()) {
      tx.set(limpiezaRef, {
        habitacionId: estadia.habitacionId,
        habitacionNumero: estadia.habitacionNumero ?? "",
        estadiaId,
        estado: "pendiente",
        responsableId: "",
        responsableNombre: "",
        responsableUsuarioId: "",
        prioridad: "normal",
        observaciones: "",
        checklist,
        danos: "",
        inicio: "",
        fin: "",
        inicioMillis: 0,
        finMillis: 0,
        fecha: partes.fecha,
        hora,
        creadoPor: nombreReal,
        fechaRegistro: serverTimestamp()
      });
    }
    return { duplicado: false, saldo, limpieza: true, ticketAjuste };
  });
};

export const trasladarHabitacion = async ({ estadiaId, habitacionNuevaId, motivo, motivoTipo = "", destino = "limpieza", usuario }) => {
  exigir(estadiaId && habitacionNuevaId, "Indica la estadía y la habitación nueva.");
  exigir(String(motivo || "").trim().length >= 3, "Escribe el motivo del traslado.");
  const destinoAnterior = destino === "mantenimiento" ? "mantenimiento" : "limpieza";
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  const nuevaRef = ref(colecciones.habitaciones, habitacionNuevaId);
  return runTransaction(db, async (tx) => {
    const estadiaSnap = await tx.get(estadiaRef);
    exigir(estadiaSnap.exists(), "La estadía no existe.");
    const estadia = estadiaSnap.data();
    exigir(estadia.estado === "abierta", "Solo se traslada una estadía abierta.");
    exigir(estadia.habitacionId !== habitacionNuevaId, "El huésped ya está en esa habitación.");
    const anteriorRef = ref(colecciones.habitaciones, estadia.habitacionId);
    const [anteriorSnap, nuevaSnap, usuarioSnap] = await Promise.all([
      tx.get(anteriorRef),
      tx.get(nuevaRef),
      tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"))
    ]);
    exigir(anteriorSnap.exists() && nuevaSnap.exists(), "No se encontró una de las habitaciones.");
    const perfil = usuarioSnap.exists() ? usuarioSnap.data() : {};
    exigir(perfil.activo === true && ["admin", "caja"].includes(perfil.rol), "No tienes permiso para trasladar.");
    const nueva = { id: nuevaSnap.id, ...nuevaSnap.data() };
    const hoy = hoyISO();
    const desde = String(estadia.fechaEntrada || "") > hoy ? estadia.fechaEntrada : hoy;
    const disponibilidad = puedeAsignarHabitacion({
      habitacion: nueva,
      desde,
      hasta: estadia.fechaSalidaPrevista,
      hoy,
      estadias: [],
      reservaciones: [],
      esCheckIn: true
    });
    exigir(disponibilidad.ok, disponibilidad.mensaje || "La habitación nueva no está disponible.");
    const rango = intervaloHospedaje(desde, estadia.fechaSalidaPrevista);
    const ocupada = periodosDe(nueva).some((item) => {
      if (!item || item.id === estadiaId || ["cerrada", "cancelada"].includes(item.estado)) return false;
      return intervalosSolapan(rango, intervaloHospedaje(item.desde, item.hasta));
    });
    exigir(!ocupada, "La habitación nueva ya tiene una ocupación en esas fechas.");
    const personasTraslado = Math.max(1, Number(estadia.cantidadHuespedes) || 1);
    const cotizacionTraslado = tarifaParaPersonas(nueva, personasTraslado);
    exigir(cotizacionTraslado.ok, cotizacionTraslado.motivo);
    if (personasTraslado > Math.max(1, Number(nueva.capacidad) || 1)) {
      exigir(perfil.rol === "admin", "Esa habitación admite menos personas. Solo administración puede autorizar el traslado.");
      exigir(String(motivo).includes("Autorización de capacidad"), "La autorización necesita un motivo.");
    }
    const tarifaNueva = cotizacionTraslado.tarifa;
    const tarifaAnterior = round2(estadia.tarifa || 0);
    const marca = `tras_${estadiaId}_${habitacionNuevaId}`;
    if (estadia.ultimoTrasladoId === marca) return { duplicado: true, id: estadiaId };
    const partes = ahoraPartes();
    const limpiezaId = `limtras_${estadiaId}_${habitacionNuevaId}`;
    const limpiezaRef = ref(COLECCIONES_HOTEL.limpieza, limpiezaId);
    const limpiezaSnap = await tx.get(limpiezaRef);
    const checklistSnap = await tx.get(ref(colecciones.configuracion, "limpieza"));
    const checklist = normalizarChecklist(checklistSnap.exists() ? checklistSnap.data()?.tareas : null).map((item) => ({
      id: item.id,
      nombre: item.nombre,
      lista: false
    }));
    const anterior = anteriorSnap.data();
    const periodosAnteriores = periodosDe(anterior).map((item) =>
      item.id === estadiaId ? { ...item, estado: "cerrada", hasta: desde } : item
    );
    const periodosNuevos = [
      ...periodosDe(nueva).filter((item) => item.id !== estadiaId),
      { id: estadiaId, tipo: "estadia", desde, hasta: estadia.fechaSalidaPrevista, estado: "abierta" }
    ];
    const historial = Array.isArray(estadia.traslados) ? estadia.traslados : [];
    tx.update(estadiaRef, {
      habitacionId: habitacionNuevaId,
      habitacionNumero: nueva.numero || "",
      ultimoTrasladoId: marca,
      traslados: [
        ...historial,
        {
          id: marca,
          habitacionAnteriorId: estadia.habitacionId,
          habitacionAnteriorNumero: estadia.habitacionNumero || "",
          habitacionNuevaId,
          habitacionNuevaNumero: nueva.numero || "",
          tarifaAnterior,
          tarifaNueva,
          motivo: String(motivo).trim(),
          motivoTipo: String(motivoTipo || "").trim(),
          destinoAnterior,
          fecha: partes.fecha,
          hora: partes.hora,
          usuarioId: usuario?.uid || "",
          usuarioNombre: perfil.nombre || usuario?.nombre || "hotel"
        }
      ],
      fechaActualizacion: serverTimestamp()
    });
    tx.update(anteriorRef, {
      estado: destinoAnterior,
      limpiezaEstado: destinoAnterior === "limpieza" ? "pendiente" : "",
      limpiezaTareaId: destinoAnterior === "limpieza" ? limpiezaId : "",
      estadiaActivaId: deleteField(),
      clienteId: deleteField(),
      huesped: "",
      fechaIngreso: "",
      fechaSalida: "",
      periodos: periodosAnteriores,
      ocupacionVersion: Number(anterior.ocupacionVersion || 0) + 1,
      fechaActualizacion: serverTimestamp()
    });
    tx.update(nuevaRef, {
      estado: "ocupada",
      estadiaActivaId: estadiaId,
      clienteId: estadia.clienteId || "",
      huesped: estadia.clienteNombre || "",
      fechaIngreso: estadia.fechaEntrada || "",
      fechaSalida: estadia.fechaSalidaPrevista || "",
      periodos: periodosNuevos,
      ocupacionVersion: Number(nueva.ocupacionVersion || 0) + 1,
      fechaActualizacion: serverTimestamp()
    });
    if (destinoAnterior === "limpieza" && !limpiezaSnap.exists()) {
      tx.set(limpiezaRef, {
        habitacionId: estadia.habitacionId,
        habitacionNumero: estadia.habitacionNumero || "",
        estadiaId,
        estado: "pendiente",
        responsableId: "",
        responsableNombre: "",
        responsableUsuarioId: "",
        prioridad: "normal",
        observaciones: "Traslado de huésped",
        checklist,
        danos: "",
        inicio: "",
        fin: "",
        inicioMillis: 0,
        finMillis: 0,
        fecha: partes.fecha,
        hora: partes.hora,
        creadoPor: perfil.nombre || usuario?.nombre || "hotel",
        fechaRegistro: serverTimestamp()
      });
    }
    return { duplicado: false, id: estadiaId, tarifaAnterior, tarifaNueva, destinoAnterior };
  });
};

export const cambiarCantidadHuespedes = async ({
  reservacionId = "",
  estadiaId = "",
  cantidad,
  tarifaEsperada,
  motivoCapacidad = "",
  usuario
}) => {
  const personas = Math.floor(Number(cantidad));
  exigir(Number.isInteger(personas) && personas >= 1, "Indica la cantidad de huéspedes.");
  const motivo = String(motivoCapacidad || "").trim();
  if (reservacionId) {
    const reservaRef = ref(COLECCIONES_HOTEL.reservaciones, reservacionId);
    return runTransaction(db, async (tx) => {
      const reservaSnap = await tx.get(reservaRef);
      exigir(reservaSnap.exists(), "La reservación no existe.");
      const reserva = reservaSnap.data();
      exigir(["pendiente", "confirmada"].includes(reserva.estado), "Esa reservación ya no se puede modificar.");
      exigir(!(Array.isArray(reserva.segmentos) && reserva.segmentos.length > 1), "Esta reservación cambia de habitación. Ajusta cada tramo al confirmarla.");
      exigir(!(Array.isArray(reserva.habitaciones) && reserva.habitaciones.length > 1), "En un grupo, la cantidad se reparte al crear la reservación.");
      if (Math.max(1, Number(reserva.cantidadHuespedes) || 1) === personas) return { duplicado: true, id: reservacionId };
      const roomSnap = await tx.get(ref(colecciones.habitaciones, reserva.habitacionId));
      const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
      exigir(roomSnap.exists(), "No se encontró la habitación.");
      const perfil = perfilSnap.exists() ? perfilSnap.data() : {};
      exigir(perfil.activo === true && ["admin", "caja"].includes(perfil.rol), "No tienes permiso para cambiar la cantidad.");
      const habitacion = { id: roomSnap.id, ...roomSnap.data() };
      const cotizacion = tarifaParaPersonas(habitacion, personas);
      exigir(cotizacion.ok, cotizacion.motivo);
      exigir(round2(tarifaEsperada) === cotizacion.tarifa, "El precio cambió. Vuelve a revisar la diferencia antes de confirmar.");
      const cupo = Math.max(1, Number(habitacion.capacidad) || 1);
      let observaciones = String(reserva.observaciones || "");
      if (personas > cupo) {
        exigir(perfil.rol === "admin", "La capacidad no alcanza. Solo administración puede autorizar la excepción.");
        exigir(motivo.length >= 3, "La autorización necesita un motivo.");
        const nota = `Autorización de capacidad: ${personas} personas. Motivo: ${motivo}.`;
        if (!observaciones.includes(nota)) observaciones = `${observaciones} ${nota}`.trim();
      }
      const tarifaAnterior = round2(reserva.tarifa || 0);
      const diff = diferenciaTraslado({
        tarifaActual: tarifaAnterior,
        tarifaNueva: cotizacion.tarifa,
        desde: reserva.fechaEntrada,
        hasta: reserva.fechaSalida,
        hoy: hoyISO()
      });
      const partes = ahoraPartes();
      const historial = Array.isArray(reserva.historialTarifas) ? reserva.historialTarifas : [];
      const noches = nochesEntre(reserva.fechaEntrada, reserva.fechaSalida) || reserva.noches || diff.noches;
      tx.update(reservaRef, {
        cantidadHuespedes: personas,
        tarifa: cotizacion.tarifa,
        noches,
        totalEstimado: round2(noches * cotizacion.tarifa),
        observaciones,
        historialTarifas: [
          ...historial,
          {
            cantidadAnterior: Math.max(1, Number(reserva.cantidadHuespedes) || 1),
            cantidadNueva: personas,
            tarifaAnterior,
            tarifaNueva: cotizacion.tarifa,
            diferenciaNoche: diff.diferenciaNoche,
            noches: diff.noches,
            total: diff.total,
            fecha: partes.fecha,
            hora: partes.hora,
            usuarioId: usuario?.uid || "",
            usuarioNombre: perfil.nombre || usuario?.nombre || "hotel"
          }
        ],
        fechaActualizacion: serverTimestamp()
      });
      return { duplicado: false, tipo: "reservacion", id: reservacionId, tarifaAnterior, tarifaNueva: cotizacion.tarifa, ...diff };
    });
  }
  exigir(estadiaId, "Falta la reservación o la estadía.");
  const estadiaRef = ref(COLECCIONES_HOTEL.estadias, estadiaId);
  return runTransaction(db, async (tx) => {
    const estadiaSnap = await tx.get(estadiaRef);
    exigir(estadiaSnap.exists(), "La estadía no existe.");
    const estadia = estadiaSnap.data();
    exigir(estadia.estado === "abierta", "Solo se cambia la cantidad en una estadía abierta.");
    if (Math.max(1, Number(estadia.cantidadHuespedes) || 1) === personas) return { duplicado: true, id: estadiaId };
    const roomSnap = await tx.get(ref(colecciones.habitaciones, estadia.habitacionId));
    const perfilSnap = await tx.get(ref(colecciones.usuarios, usuario?.uid || "sin-usuario"));
    exigir(roomSnap.exists(), "No se encontró la habitación.");
    const perfil = perfilSnap.exists() ? perfilSnap.data() : {};
    exigir(perfil.activo === true && ["admin", "caja"].includes(perfil.rol), "No tienes permiso para cambiar la cantidad.");
    const habitacion = { id: roomSnap.id, ...roomSnap.data() };
    const cotizacion = tarifaParaPersonas(habitacion, personas);
    exigir(cotizacion.ok, cotizacion.motivo);
    exigir(round2(tarifaEsperada) === cotizacion.tarifa, "El precio cambió. Vuelve a revisar la diferencia antes de confirmar.");
    const cupo = Math.max(1, Number(habitacion.capacidad) || 1);
    if (personas > cupo) {
      exigir(perfil.rol === "admin", "La capacidad no alcanza. Solo administración puede autorizar la excepción.");
      exigir(motivo.length >= 3, "La autorización necesita un motivo.");
    }
    const tarifaAnterior = round2(estadia.tarifa || 0);
    const diff = diferenciaTraslado({
      tarifaActual: tarifaAnterior,
      tarifaNueva: cotizacion.tarifa,
      desde: estadia.fechaEntrada,
      hasta: estadia.fechaSalidaPrevista,
      hoy: hoyISO()
    });
    const partes = ahoraPartes();
    const historial = Array.isArray(estadia.cambiosHuespedes) ? estadia.cambiosHuespedes : [];
    const marca = `per_${estadiaId}_${historial.length + 1}`;
    tx.update(estadiaRef, {
      cantidadHuespedes: personas,
      cambiosHuespedes: [
        ...historial,
        {
          id: marca,
          cantidadAnterior: Math.max(1, Number(estadia.cantidadHuespedes) || 1),
          cantidadNueva: personas,
          tarifaAnterior,
          tarifaNueva: cotizacion.tarifa,
          diferenciaNoche: diff.diferenciaNoche,
          noches: diff.noches,
          total: diff.total,
          motivo: motivo,
          fecha: partes.fecha,
          hora: partes.hora,
          usuarioId: usuario?.uid || "",
          usuarioNombre: perfil.nombre || usuario?.nombre || "hotel"
        }
      ],
      fechaActualizacion: serverTimestamp()
    });
    return {
      duplicado: false,
      tipo: "estadia",
      id: estadiaId,
      marca,
      tarifaAnterior,
      tarifaNueva: cotizacion.tarifa,
      ...diff
    };
  });
};

export const guardarPersonalLimpieza = async ({ id = null, datos, usuario }) => {
  const nombre = String(datos?.nombre || "").trim();
  exigir(nombre, "El nombre es obligatorio.");
  const personalId = id || doc(col(COLECCIONES_HOTEL.personal)).id;
  const payload = {
    nombre,
    telefono: String(datos?.telefono || "").trim(),
    whatsapp: String(datos?.whatsapp || "").trim(),
    usuarioId: String(datos?.usuarioId || "").trim(),
    activo: datos?.activo !== false,
    fechaIngreso: String(datos?.fechaIngreso || "").trim(),
    observaciones: String(datos?.observaciones || "").trim(),
    fechaActualizacion: serverTimestamp(),
    actualizadoPor: usuario?.nombre || "hotel"
  };
  const personalRef = ref(COLECCIONES_HOTEL.personal, personalId);
  if (!id) {
    await setDoc(personalRef, { ...payload, fechaCreacion: serverTimestamp(), creadoPor: usuario?.nombre || "hotel" });
  } else {
    await updateDoc(personalRef, payload);
  }
  return { id: personalId };
};

export const guardarChecklistLimpieza = async (lineas) => {
  const tareas = normalizarChecklist(
    String(lineas || "")
      .split("\n")
      .map((linea) => linea.trim())
      .filter(Boolean)
      .map((nombre) => ({ id: nombre.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), nombre }))
  ).map(({ id, nombre }) => ({ id, nombre }));
  exigir(tareas.length, "Agrega al menos una tarea.");
  await setDoc(ref(colecciones.configuracion, "limpieza"), { tareas, fechaActualizacion: serverTimestamp() }, { merge: true });
  return { tareas };
};

export const asignarLimpieza = async ({ tareaId, personalId, prioridad = "normal", observaciones = "", usuario }) => {
  const tareaRef = ref(COLECCIONES_HOTEL.limpieza, tareaId);
  const personalRef = ref(COLECCIONES_HOTEL.personal, personalId);
  return runTransaction(db, async (tx) => {
    const tareaSnap = await tx.get(tareaRef);
    const personalSnap = await tx.get(personalRef);
    exigir(tareaSnap.exists(), "No hay una tarea de limpieza.");
    exigir(personalSnap.exists() && personalSnap.data()?.activo !== false, "Selecciona un trabajador activo.");
    const tarea = tareaSnap.data();
    const personal = personalSnap.data();
    let estado = tarea.estado;
    if (estado !== "asignada") {
      const paso = siguienteEstadoLimpieza(estado, "asignar");
      exigir(paso.ok, paso.error);
      estado = paso.estado;
    }
    const roomRef = ref(colecciones.habitaciones, tarea.habitacionId);
    const roomSnap = await tx.get(roomRef);
    const partes = ahoraPartes();
    tx.update(tareaRef, {
      estado,
      responsableId: personalId,
      responsableNombre: personal.nombre || "",
      responsableUsuarioId: personal.usuarioId || "",
      prioridad: ["alta", "normal", "baja"].includes(prioridad) ? prioridad : "normal",
      observaciones: String(observaciones || tarea.observaciones || "").trim(),
      fechaAsignacion: partes.fecha,
      horaAsignacion: partes.hora,
      asignadoPor: usuario?.nombre || "hotel"
    });
    if (roomSnap.exists()) {
      tx.update(roomRef, { limpiezaEstado: estado, limpiezaTareaId: tareaId, fechaActualizacion: serverTimestamp() });
    }
    return { estado };
  });
};

export const avanzarLimpieza = async ({ tareaId, accion, checklist, danos = "", observaciones = "", usuario }) => {
  const tareaRef = ref(COLECCIONES_HOTEL.limpieza, tareaId);
  return runTransaction(db, async (tx) => {
    const tareaSnap = await tx.get(tareaRef);
    exigir(tareaSnap.exists(), "No hay una tarea de limpieza.");
    const tarea = tareaSnap.data();
    const paso = siguienteEstadoLimpieza(tarea.estado, accion);
    exigir(paso.ok, paso.error);
    const partes = ahoraPartes();
    const ahora = Date.now();
    const lista = Array.isArray(checklist) ? checklist : tarea.checklist || [];
    tx.update(tareaRef, {
      estado: paso.estado,
      checklist: lista,
      danos: String(danos || tarea.danos || "").trim(),
      observaciones: String(observaciones || tarea.observaciones || "").trim(),
      ...(accion === "iniciar"
        ? { inicio: `${partes.fecha} ${partes.hora}`, inicioMillis: ahora, iniciadoPor: usuario?.nombre || "limpieza" }
        : { fin: `${partes.fecha} ${partes.hora}`, finMillis: ahora, terminadoPor: usuario?.nombre || "limpieza" })
    });
    return { estado: paso.estado };
  });
};

export const revisarLimpieza = async ({ tareaId, accion, observaciones = "", usuario }) => {
  const tareaRef = ref(COLECCIONES_HOTEL.limpieza, tareaId);
  return runTransaction(db, async (tx) => {
    const tareaSnap = await tx.get(tareaRef);
    exigir(tareaSnap.exists(), "No hay una tarea de limpieza.");
    const tarea = tareaSnap.data();
    const paso = siguienteEstadoLimpieza(tarea.estado, accion);
    exigir(paso.ok, paso.error);
    const roomRef = ref(colecciones.habitaciones, tarea.habitacionId);
    const roomSnap = await tx.get(roomRef);
    exigir(roomSnap.exists(), "Habitación no encontrada.");
    const habitacion = { id: tarea.habitacionId, ...roomSnap.data() };
    exigir(!habitacion.estadiaActivaId, "Hay una estadía activa en esa habitación.");
    const partes = ahoraPartes();
    tx.update(tareaRef, {
      estado: paso.estado,
      observaciones: String(observaciones || tarea.observaciones || "").trim(),
      revisadoPor: usuario?.nombre || "hotel",
      revisadoPorUid: usuario?.uid || "",
      fechaRevision: `${partes.fecha} ${partes.hora}`
    });
    tx.update(roomRef, {
      limpiezaEstado: paso.estado,
      limpiezaTareaId: tareaId,
      estado: accion === "aprobar" ? estadoTrasPeriodos("disponible", habitacion.id, periodosDe(habitacion), partes.iso) : "limpieza",
      fechaActualizacion: serverTimestamp()
    });
    return { estado: paso.estado };
  });
};

export const actualizarLimpieza = async () => {
  throw new Error("La limpieza se opera desde Limpieza y personal. Una habitación no pasa a disponible sin revisión.");
};

export const cambiarMantenimiento = async ({ habitacionId, activo, observaciones = "", responsable = "", usuario }) => {
  const roomRef = ref(colecciones.habitaciones, habitacionId);
  return runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    exigir(roomSnap.exists(), "Habitación no encontrada.");
    const habitacion = { id: habitacionId, ...roomSnap.data() };
    const partes = ahoraPartes();
    if (activo) {
      exigir(!habitacion.estadiaActivaId, "No se puede mandar a mantenimiento una habitación con estadía abierta.");
      exigir(habitacion.estado !== "ocupada", "La habitación está ocupada.");
      tx.update(roomRef, {
        estado: "mantenimiento",
        mantenimiento: {
          observaciones: String(observaciones || "").trim(),
          responsable: String(responsable || usuario?.nombre || "").trim(),
          inicio: `${partes.fecha} ${partes.hora}`
        },
        fechaActualizacion: serverTimestamp()
      });
      return { estado: "mantenimiento" };
    }
    exigir(habitacion.estado === "mantenimiento", "La habitación no está en mantenimiento.");
    tx.update(roomRef, {
      estado: estadoTrasPeriodos("disponible", habitacionId, periodosDe(habitacion), partes.iso),
      mantenimientoFin: `${partes.fecha} ${partes.hora}`,
      fechaActualizacion: serverTimestamp()
    });
    return { estado: "disponible" };
  });
};

export const recalcularSaldoEstadia = async () => {
  throw new Error("El saldo solo cambia con un cargo, un pago, una anulación o una reversión. No se recalcula desde la pantalla.");
};

export const regularizarHabitacionesLimpieza = async ({ habitaciones = [], tareas = [], usuario }) => {
  const plan = planRegularizacionLimpieza(habitaciones, tareas);
  const checklistSnap = await getDoc(ref(colecciones.configuracion, "limpieza"));
  const checklist = normalizarChecklist(checklistSnap.exists() ? checklistSnap.data()?.tareas : null);
  const creadas = [];
  const fallos = [];
  for (const item of plan.crear) {
    const tareaRef = ref(COLECCIONES_HOTEL.limpieza, item.tareaId);
    const roomRef = ref(colecciones.habitaciones, item.habitacionId);
    let creada = false;
    try {
      creada = await runTransaction(db, async (tx) => {
      const tareaSnap = await tx.get(tareaRef);
      const roomSnap = await tx.get(roomRef);
      if (tareaSnap.exists() || !roomSnap.exists()) return false;
      const habitacion = roomSnap.data();
      if (habitacion.estado !== "limpieza" || habitacion.estadiaActivaId) return false;
      const partes = ahoraPartes();
      tx.set(tareaRef, {
        habitacionId: item.habitacionId,
        habitacionNumero: habitacion.numero ?? item.numero ?? "",
        estadiaId: "",
        origen: "regularizacion",
        estado: "pendiente",
        responsableId: "",
        responsableNombre: "",
        responsableUsuarioId: "",
        prioridad: "normal",
        observaciones: "Regularización de una habitación que estaba en limpieza sin tarea.",
        checklist,
        danos: "",
        inicio: "",
        fin: "",
        inicioMillis: 0,
        finMillis: 0,
        fecha: partes.fecha,
        hora: partes.hora,
        creadoPor: usuario?.nombre || "hotel",
        fechaRegistro: serverTimestamp()
      });
      tx.update(roomRef, {
        limpiezaTareaId: item.tareaId,
        limpiezaEstado: "pendiente",
        fechaActualizacion: serverTimestamp()
      });
      return true;
    });
    } catch (error) {
      console.error("[hotel] No se pudo regularizar", item.habitacionId, error);
      fallos.push({ habitacionId: item.habitacionId, mensaje: error?.message || "No se pudo crear la tarea." });
    }
    if (creada) creadas.push(item.tareaId);
  }
  return { creadas, omitidas: plan.omitidas.map((item) => item.habitacionId), fallos, plan };
};

export { idTareaRegularizacion, planRegularizacionLimpieza };
