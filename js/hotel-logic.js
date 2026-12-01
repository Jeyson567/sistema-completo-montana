/**
 * Reglas puras del PMS. Sin Firebase ni DOM, para poder probarlas y
 * reutilizarlas en transacciones y en la interfaz.
 */

export const ESTADOS_HABITACION = ["disponible", "ocupada", "reservada", "limpieza", "mantenimiento"];
export const ESTADOS_RESERVA = ["pendiente", "confirmada", "cancelada", "convertida", "no_presentada"];
export const ESTADOS_TICKET_CARGO = new Set(["abierto", "cerrado", "pagado", "cargado_habitacion"]);
export const TIPOS_PAGO = new Set(["anticipo", "abono", "pago", "liquidacion"]);
export const METODOS_PAGO_BASE = ["efectivo", "transferencia", "tarjeta", "tarjeta_debito", "tarjeta_credito", "deposito"];

export const round2 = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

export const parseISOFecha = (iso) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
};

/** Fecha de calendario. Una hora o un timestamp no alarga la ocupación a otro día. */
export const fechaCampo = (value) => {
  if (!value) return "";
  if (typeof value === "string") {
    const iso = value.trim().slice(0, 10);
    return parseISOFecha(iso) ? iso : "";
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof value === "object" && typeof value.toDate === "function") return fechaCampo(value.toDate());
  if (typeof value === "object" && Number.isFinite(Number(value.seconds))) {
    return fechaCampo(new Date(Number(value.seconds) * 1000));
  }
  return "";
};

export const hoyISO = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const isoATexto = (iso) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!match) return String(iso ?? "");
  return `${match[3]}/${match[2]}/${match[1]}`;
};

export const sumarDiasISO = (iso, dias) => {
  const fecha = parseISOFecha(iso);
  if (!fecha) return "";
  fecha.setUTCDate(fecha.getUTCDate() + Number(dias || 0));
  const y = fecha.getUTCFullYear();
  const m = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const d = String(fecha.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/** Noches entre llegada y salida. El día de salida no se cobra. Misma fecha = 1 (day use). */
/** La salida es la entrada más N noches. Una noche termina al día siguiente. */
export const salidaPorNoches = (entrada, noches) => {
  const cantidad = Number(noches);
  if (!parseISOFecha(entrada) || !Number.isInteger(cantidad) || cantidad < 1) return "";
  return sumarDiasISO(entrada, cantidad);
};

export const resolverFechasEstadia = ({ modo = "noches", entrada, noches, salida } = {}) => {
  const llegada = String(entrada || "").trim();
  if (!parseISOFecha(llegada)) return { ok: false, error: "La fecha de entrada no es válida." };
  if (modo === "fechas") {
    const fin = String(salida || "").trim();
    const cantidad = nochesEntre(llegada, fin);
    if (cantidad === null) return { ok: false, error: "La salida no puede ser anterior a la entrada." };
    return { ok: true, entrada: llegada, salida: fin, noches: cantidad, modo: "fechas" };
  }
  const cantidad = Number(noches);
  if (!Number.isInteger(cantidad) || cantidad < 1) return { ok: false, error: "Indica al menos una noche." };
  return { ok: true, entrada: llegada, salida: sumarDiasISO(llegada, cantidad), noches: cantidad, modo: "noches" };
};

export const nochesEntre = (entrada, salida) => {
  const inicio = parseISOFecha(entrada);
  const fin = parseISOFecha(salida);
  if (!inicio || !fin) return null;
  const diff = Math.round((fin.getTime() - inicio.getTime()) / 86400000);
  if (diff < 0) return null;
  return diff === 0 ? 1 : diff;
};

/** Intervalo [inicio, fin) en ms UTC. La salida es exclusiva. */
export const intervaloHospedaje = (entrada, salida) => {
  const inicio = parseISOFecha(entrada);
  if (!inicio) return null;
  let finIso = salida;
  const noches = nochesEntre(entrada, salida);
  if (noches === null) return null;
  if (noches === 1 && parseISOFecha(salida) && parseISOFecha(salida).getTime() === inicio.getTime()) {
    finIso = sumarDiasISO(entrada, 1);
  }
  const fin = parseISOFecha(finIso);
  if (!fin || fin.getTime() <= inicio.getTime()) return null;
  return [inicio.getTime(), fin.getTime()];
};

export const intervalosSolapan = (a, b) => {
  if (!a || !b) return false;
  return a[0] < b[1] && b[0] < a[1];
};

export const rangoIncluyeFecha = (entrada, salida, iso) => {
  const rango = intervaloHospedaje(entrada, salida);
  const punto = parseISOFecha(iso);
  if (!rango || !punto) return false;
  const t = punto.getTime();
  return t >= rango[0] && t < rango[1];
};

export const normalizarEstadoHabitacion = (estado) => {
  const value = String(estado ?? "").trim().toLowerCase();
  return ESTADOS_HABITACION.includes(value) ? value : "disponible";
};

export const compararNumeroHabitacion = (a, b) =>
  String(a ?? "").localeCompare(String(b ?? ""), "es", { numeric: true, sensitivity: "base" });

export const normalizarDocumento = (value) => String(value ?? "").replace(/[\s-]/g, "").toUpperCase();

export const normalizarTelefono = (value) => String(value ?? "").replace(/\D/g, "");

export const normalizarNombre = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

export const evaluarCliente = (input, existentes = [], excluirId = null) => {
  const nombre = String(input?.nombre ?? input?.nombreCompleto ?? "").trim();
  if (!nombre) return { ok: false, error: "El nombre del cliente es obligatorio." };

  for (const campo of ["dpi", "pasaporte", "nit"]) {
    const valor = normalizarDocumento(input?.[campo]);
    if (!valor) continue;
    const duplicado = existentes.find(
      (cliente) => cliente?.id !== excluirId && normalizarDocumento(cliente?.[campo]) === valor
    );
    if (duplicado) {
      const etiqueta = campo === "dpi" ? "DPI" : campo === "nit" ? "NIT" : "pasaporte";
      return {
        ok: false,
        error: `Ya existe el expediente de ${duplicado.nombre || "otro cliente"} con el mismo ${etiqueta}.`,
        clienteId: duplicado.id
      };
    }
  }

  const advertencias = [];
  const tel = normalizarTelefono(input?.telefono || input?.whatsapp);
  const nom = normalizarNombre(nombre);
  for (const cliente of existentes) {
    if (!cliente || cliente.id === excluirId) continue;
    const telCliente = normalizarTelefono(cliente.telefono || cliente.whatsapp);
    if (tel && telCliente && tel === telCliente) {
      advertencias.push(`El teléfono coincide con ${cliente.nombre || "otro expediente"}.`);
      continue;
    }
    if (nom && normalizarNombre(cliente.nombre) === nom) {
      advertencias.push(`Ya hay un expediente con el nombre ${cliente.nombre}.`);
    }
  }

  return { ok: true, advertencias, nombre };
};

const finEstadia = (estadia, hoy) => {
  if (!estadia) return "";
  const entrada = fechaCampo(estadia.fechaEntrada);
  if (estadia.estado === "abierta") {
    const prevista = fechaCampo(estadia.fechaSalidaPrevista);
    if (prevista && hoy && prevista > hoy) return prevista;
    return sumarDiasISO(hoy || entrada, 1);
  }
  return fechaCampo(estadia.fechaSalidaReal) || fechaCampo(estadia.fechaSalidaPrevista) || entrada;
};

export const conflictosHabitacion = ({
  habitacionId,
  desde,
  hasta,
  hoy,
  estadias = [],
  reservaciones = [],
  excluirEstadiaId = null,
  excluirReservacionId = null
}) => {
  const rango = intervaloHospedaje(desde, hasta);
  if (!rango) return [{ tipo: "fechas", mensaje: "Las fechas de la estadía no son válidas." }];
  const motivos = [];

  for (const estadia of estadias) {
    if (!estadia || estadia.habitacionId !== habitacionId || estadia.id === excluirEstadiaId) continue;
    if (estadia.estado === "cancelada") continue;
    const fin = finEstadia(estadia, hoy);
    if (intervalosSolapan(rango, intervaloHospedaje(estadia.fechaEntrada, fin))) {
      motivos.push({
        tipo: "estadia",
        id: estadia.id,
        mensaje: `La estadía ${estadia.numero || estadia.id} ya ocupa esa habitación en esas fechas.`
      });
    }
  }

  for (const reserva of reservaciones) {
    if (!reserva || reserva.id === excluirReservacionId) continue;
    if (!["pendiente", "confirmada"].includes(reserva.estado)) continue;
    const tramos = tramosDeReserva(reserva, habitacionId);
    for (const tramo of tramos) {
      if (intervalosSolapan(rango, intervaloHospedaje(tramo.desde, tramo.hasta))) {
        motivos.push({
          tipo: "reservacion",
          id: reserva.id,
          desde: tramo.desde,
          hasta: tramo.hasta,
          mensaje: `La reservación ${reserva.numero || reserva.id} ocupa del ${tramo.desde} al ${tramo.hasta}.`
        });
      }
    }
  }

  return motivos;
};

export const puedeAsignarHabitacion = ({
  habitacion,
  desde,
  hasta,
  hoy,
  estadias = [],
  reservaciones = [],
  excluirEstadiaId = null,
  excluirReservacionId = null,
  esCheckIn = false
}) => {
  if (!habitacion?.id) return { ok: false, mensaje: "Habitación no encontrada." };
  const estado = normalizarEstadoHabitacion(habitacion.estado);
  if (estado === "mantenimiento") {
    return { ok: false, mensaje: "La habitación está en mantenimiento." };
  }

  const conflictos = conflictosHabitacion({
    habitacionId: habitacion.id,
    desde,
    hasta,
    hoy,
    estadias,
    reservaciones,
    excluirEstadiaId,
    excluirReservacionId
  });
  if (conflictos.length) return { ok: false, mensaje: conflictos[0].mensaje, conflictos };

  const incluyeHoy = rangoIncluyeFecha(desde, hasta, hoy);
  if (estado === "limpieza" && incluyeHoy) {
    return { ok: false, mensaje: "La habitación está en limpieza. Confírmala como disponible antes de ocuparla." };
  }
  if (esCheckIn && habitacion.estadiaActivaId && habitacion.estadiaActivaId !== excluirEstadiaId && incluyeHoy) {
    const ligada = estadias.some(
      (item) => item?.id === habitacion.estadiaActivaId && item.estado === "abierta" && rangoIncluyeFecha(item.fechaEntrada, finEstadia(item, hoy), hoy)
    );
    if (ligada || estado === "ocupada") {
      return { ok: false, mensaje: "La habitación ya está ligada a otra estadía." };
    }
  }
  return { ok: true, mensaje: "" };
};

const cubreFecha = (desde, hasta, fecha) => !!fecha && rangoIncluyeFecha(desde, hasta, fecha);

/**
 * Estado para una fecha concreta.
 * Hoy respeta limpieza y ocupación física.
 * Una fecha futura no marca disponible una habitación ya reservada o ocupada ese día.
 */
export const estadoHabitacionEnFecha = (habitacion, contexto = {}) => {
  const hoy = contexto.hoy || contexto.fecha || "";
  const fecha = contexto.fecha || hoy;
  const estado = normalizarEstadoHabitacion(habitacion?.estado);
  if (estado === "mantenimiento") return "mantenimiento";
  const esHoy = !fecha || !hoy || fecha === hoy;
  const estadias = contexto.estadias ?? [];
  const reservaciones = contexto.reservaciones ?? [];
  const periodos = Array.isArray(habitacion?.periodos) ? habitacion.periodos : [];

  const estadiaCubre = estadias.some((item) => {
    if (!item || item.habitacionId !== habitacion?.id) return false;
    if (item.estado !== "abierta") return false;
    return cubreFecha(item.fechaEntrada, finEstadia(item, hoy), fecha);
  });
  const periodoEstadia = periodos.some(
    (item) => item?.tipo === "estadia" && item.estado === "abierta" && cubreFecha(item.desde, item.hasta, fecha)
  );
  const reservada =
    reservaciones.some((reserva) => {
      if (!reserva || !["pendiente", "confirmada"].includes(reserva.estado)) return false;
      return tramosDeReserva(reserva, habitacion?.id).some((tramo) => cubreFecha(tramo.desde, tramo.hasta, fecha));
    }) ||
    periodos.some(
      (item) =>
        item?.tipo === "reservacion" &&
        ["pendiente", "confirmada"].includes(item.estado) &&
        cubreFecha(fechaCampo(item.desde), fechaCampo(item.hasta), fecha)
    );

  if (esHoy && estado === "limpieza") return "limpieza";
  if (estadiaCubre || periodoEstadia || (esHoy && estado === "ocupada")) return "ocupada";
  if (reservada) return "reservada";
  return "disponible";
};

export const estadoOperativoHabitacion = (habitacion, contexto = {}) => estadoHabitacionEnFecha(habitacion, contexto);

/** Estado de una habitación para todo el intervalo. La salida no ocupa una noche más. */
export const clasificarHabitacionEnIntervalo = (habitacion, contexto = {}) => {
  const estado = normalizarEstadoHabitacion(habitacion?.estado);
  if (estado === "mantenimiento") return "mantenimiento";
  if (estado === "limpieza" && rangoIncluyeFecha(contexto.desde, contexto.hasta, contexto.hoy)) return "limpieza";
  const conflictos = conflictosHabitacion({
    habitacionId: habitacion?.id,
    desde: contexto.desde,
    hasta: contexto.hasta,
    hoy: contexto.hoy,
    estadias: contexto.estadias || [],
    reservaciones: contexto.reservaciones || [],
    excluirReservacionId: contexto.excluirReservacionId || null,
    excluirEstadiaId: contexto.excluirEstadiaId || null
  });
  if (conflictos.some((item) => item.tipo === "estadia")) return "ocupada";
  if (conflictos.some((item) => item.tipo === "reservacion")) return "reservada";
  if (conflictos.length) return "ocupada";
  return "disponible";
};

const tramosDeReserva = (reserva, habitacionId) => {
  const paralelas = Array.isArray(reserva?.habitaciones) ? reserva.habitaciones.filter((item) => item?.habitacionId === habitacionId) : [];
  const segmentos = Array.isArray(reserva?.segmentos) ? reserva.segmentos.filter((item) => item?.habitacionId === habitacionId) : [];
  const propios = paralelas.length ? paralelas : segmentos;
  if (propios.length) return propios.map((item) => ({ desde: fechaCampo(item.desde) || fechaCampo(reserva.fechaEntrada), hasta: fechaCampo(item.hasta) || fechaCampo(reserva.fechaSalida) }));
  if (reserva?.habitacionId === habitacionId) return [{ desde: fechaCampo(reserva.fechaEntrada), hasta: fechaCampo(reserva.fechaSalida) }];
  return [];
};

/** Noches ocupadas: entra el día de entrada y la salida queda libre. */
export const nochesDelRango = (desde, hasta) => {
  const cantidad = nochesEntre(desde, hasta);
  if (!cantidad) return [];
  if (cantidad === 1 && String(desde) === String(hasta)) return [String(desde)];
  return Array.from({ length: cantidad }, (_, indice) => sumarDiasISO(desde, indice));
};

const bloquesDeHabitacion = (habitacion, contexto = {}) => {
  const id = habitacion?.id;
  const hoy = contexto.hoy || "";
  const bloques = [];
  const vistos = new Set();
  const agregar = (bloque) => {
    const clave = `${bloque.tipo}|${bloque.id || ""}|${bloque.desde}|${bloque.hasta}`;
    if (vistos.has(clave)) return;
    vistos.add(clave);
    bloques.push(bloque);
  };
  for (const estadia of contexto.estadias || []) {
    if (!estadia || estadia.habitacionId !== id || estadia.id === contexto.excluirEstadiaId) continue;
    if (estadia.estado === "cancelada" || estadia.estado === "cerrada") continue;
    if (estadia.estado !== "abierta") continue;
    agregar({
      tipo: "estadia",
      id: estadia.id,
      numero: estadia.numero || "",
      desde: estadia.fechaEntrada,
      hasta: finEstadia(estadia, hoy)
    });
  }
  for (const reserva of contexto.reservaciones || []) {
    if (!reserva || reserva.id === contexto.excluirReservacionId) continue;
    if (!["pendiente", "confirmada"].includes(reserva.estado)) continue;
    for (const tramo of tramosDeReserva(reserva, id)) {
      agregar({ tipo: "reservacion", id: reserva.id, numero: reserva.numero || "", desde: tramo.desde, hasta: tramo.hasta });
    }
  }
  for (const periodo of habitacion?.periodos || []) {
    if (!periodo || ["cancelada", "cerrada", "convertida"].includes(periodo.estado)) continue;
    if (periodo.tipo === "estadia" && periodo.estado === "abierta") {
      agregar({ tipo: "estadia", id: periodo.id, numero: "", desde: fechaCampo(periodo.desde), hasta: fechaCampo(periodo.hasta) });
    }
    if (periodo.tipo === "reservacion" && ["pendiente", "confirmada"].includes(periodo.estado)) {
      agregar({ tipo: "reservacion", id: periodo.id, numero: "", desde: fechaCampo(periodo.desde), hasta: fechaCampo(periodo.hasta) });
    }
  }
  const legadoDesde = fechaCampo(habitacion?.fechaIngreso);
  const legadoHasta = fechaCampo(habitacion?.fechaSalida);
  const estadoPieza = normalizarEstadoHabitacion(habitacion?.estado);
  const hayRegistro =
    (contexto.reservaciones || []).some((reserva) => tramosDeReserva(reserva, id).length) ||
    (contexto.estadias || []).some((estadia) => estadia?.habitacionId === id) ||
    (habitacion?.periodos || []).length > 0;
  if (!hayRegistro && legadoDesde && legadoHasta && (estadoPieza === "ocupada" || estadoPieza === "reservada")) {
    agregar({
      tipo: estadoPieza === "ocupada" ? "estadia" : "reservacion",
      id: "legado",
      numero: "",
      desde: legadoDesde,
      hasta: legadoHasta
    });
  }
  if (estadoPieza === "mantenimiento") {
    agregar({ tipo: "mantenimiento", id: "mantenimiento", numero: "", desde: "1970-01-01", hasta: "9999-12-31" });
  }
  if (normalizarEstadoHabitacion(habitacion?.estado) === "limpieza" && hoy) {
    agregar({ tipo: "limpieza", id: "limpieza", numero: "", desde: hoy, hasta: sumarDiasISO(hoy, 1) });
  }
  return bloques;
};

const nocheBloqueada = (bloques, noche) => bloques.find((bloque) => rangoIncluyeFecha(bloque.desde, bloque.hasta, noche)) || null;

export const analizarHabitacionEnRango = (habitacion, desde, hasta, contexto = {}) => {
  const noches = nochesDelRango(desde, hasta);
  const bloques = bloquesDeHabitacion(habitacion, contexto);
  const detalle = noches.map((noche) => ({ noche, bloqueo: nocheBloqueada(bloques, noche) }));
  const libres = detalle.filter((item) => !item.bloqueo).map((item) => item.noche);
  const bloqueadas = detalle.filter((item) => item.bloqueo);
  let cobertura = "ninguna";
  if (noches.length && libres.length === noches.length) cobertura = "completa";
  else if (libres.length) cobertura = "parcial";
  return { habitacion, noches, libres, bloqueadas, cobertura, bloques };
};

const cubrirNoches = (noches, habitaciones, contexto, forzarPrimera = "") => {
  const segmentos = [];
  let indice = 0;
  while (indice < noches.length) {
    const candidatas = habitaciones.filter((item) => !nocheBloqueada(bloquesDeHabitacion(item, contexto), noches[indice]));
    if (!candidatas.length) return null;
    let elegida = null;
    let fin = indice;
    for (const item of candidatas) {
      if (indice === 0 && forzarPrimera && item.id !== forzarPrimera) continue;
      let cursor = indice;
      const bloques = bloquesDeHabitacion(item, contexto);
      while (cursor < noches.length && !nocheBloqueada(bloques, noches[cursor])) cursor += 1;
      if (!elegida || cursor > fin) {
        elegida = item;
        fin = cursor;
      }
    }
    if (!elegida) return null;
    const ultima = noches[fin - 1];
    segmentos.push({
      habitacionId: elegida.id,
      numero: elegida.numero || "",
      piso: elegida.piso || "",
      tipo: elegida.tipo || "",
      desde: noches[indice],
      hasta: sumarDiasISO(ultima, 1),
      noches: fin - indice,
      tarifa: tarifaParaPersonas(elegida, contexto.personas || 1).tarifa
    });
    indice = fin;
  }
  return segmentos;
};

export const proponerAlternativas = (habitaciones, desde, hasta, contexto = {}) => {
  const noches = nochesDelRango(desde, hasta);
  const lista = (habitaciones || []).filter((item) => item?.id);
  const analisis = lista.map((item) => analizarHabitacionEnRango(item, desde, hasta, contexto));
  const completas = analisis.filter((item) => item.cobertura === "completa");
  const parciales = analisis.filter((item) => item.cobertura === "parcial");
  const firmas = new Set();
  const combinaciones = [];
  const inicios = [""].concat(lista.filter((item) => !nocheBloqueada(bloquesDeHabitacion(item, contexto), noches[0])).map((item) => item.id));
  for (const inicio of inicios) {
    const segmentos = noches.length ? cubrirNoches(noches, lista, contexto, inicio) : null;
    if (!segmentos || segmentos.length < 2) continue;
    const firma = segmentos.map((item) => `${item.habitacionId}:${item.desde}:${item.hasta}`).join("|");
    if (firmas.has(firma)) continue;
    firmas.add(firma);
    combinaciones.push({ segmentos, cambios: segmentos.length - 1 });
  }
  combinaciones.sort((a, b) => a.cambios - b.cambios || a.segmentos.length - b.segmentos.length);
  const descubiertas = noches.filter((noche) => lista.every((item) => nocheBloqueada(bloquesDeHabitacion(item, contexto), noche)));
  return {
    noches,
    completas,
    parciales,
    combinaciones: combinaciones.slice(0, 3),
    descubiertas
  };
};

export const capacidadDe = (habitacion) => {
  const valor = Number(habitacion?.capacidad);
  return Number.isFinite(valor) && valor > 0 ? Math.floor(valor) : 1;
};

const fichaPieza = (habitacion, contexto) => ({
  habitacionId: habitacion.id,
  numero: habitacion.numero || "",
  piso: habitacion.piso || "",
  tipo: habitacion.tipo || "",
  capacidad: capacidadDe(habitacion),
  tarifasPorPersonas: habitacion.tarifasPorPersonas || {},
  tarifa: tarifaParaPersonas(habitacion, contexto.personas || 1).tarifa
});

/** Varias habitaciones libres, las menos posibles, sin tocar reservas confirmadas. */
const combinarPorCapacidad = (completas, personas, contexto) => {
  const piezas = completas
    .map((item) => fichaPieza(item.habitacion, contexto))
    .sort((a, b) => b.capacidad - a.capacidad || String(a.numero).localeCompare(String(b.numero), "es", { numeric: true }));
  const grupos = [];
  const firmas = new Set();
  const buscar = (inicio, elegidas, suma) => {
    if (grupos.length >= 8 || elegidas.length > 4) return;
      if (elegidas.length >= 2 && suma >= personas) {
      const firma = elegidas.map((item) => item.habitacionId).join(",");
      if (!firmas.has(firma)) {
        firmas.add(firma);
        let restan = personas;
        const habitaciones = elegidas.map((pieza) => {
          const asignadas = Math.min(pieza.capacidad, Math.max(restan, 0));
          restan -= asignadas;
          const cotizacion = tarifaParaPersonas({ tarifasPorPersonas: pieza.tarifasPorPersonas }, asignadas);
          return {
            ...pieza,
            personas: asignadas,
            tarifa: asignadas > 0 && cotizacion.ok ? cotizacion.tarifa : null,
            tarifaMotivo: cotizacion.motivo
          };
        });
        if (habitaciones.every((item) => item.personas > 0)) {
          grupos.push({ habitaciones, capacidad: suma, personas });
        }
      }
      return;
    }
    for (let indice = inicio; indice < piezas.length && elegidas.length < 4; indice += 1) {
      buscar(indice + 1, elegidas.concat(piezas[indice]), suma + piezas[indice].capacidad);
    }
  };
  buscar(0, [], 0);
  grupos.sort((a, b) => a.habitaciones.length - b.habitaciones.length || b.capacidad - a.capacidad);
  return grupos.slice(0, 3);
};

export const proponerAlojamiento = (habitaciones, desde, hasta, personas = 1, contexto = {}) => {
  const cantidad = Math.max(1, Number(personas) || 1);
  const base = proponerAlternativas(habitaciones, desde, hasta, { ...contexto, personas: cantidad });
  const conCupo = (item) => ({ ...item, capacidad: capacidadDe(item.habitacion), cabe: capacidadDe(item.habitacion) >= cantidad });
  const completas = base.completas.map(conCupo);
  const parciales = base.parciales.map(conCupo);
  return {
    ...base,
    personas: cantidad,
    completas,
    parciales,
    suficientes: completas.filter((item) => item.cabe),
    pequenas: completas.filter((item) => !item.cabe),
    grupos: combinarPorCapacidad(base.completas, cantidad, { ...contexto, personas: cantidad })
  };
};

/** Si esas noches no alcanzan, propone la misma estancia unos días antes o después. */
export const alternativasDeFecha = (habitaciones, desde, hasta, personas = 1, contexto = {}) => {
  const noches = nochesEntre(desde, hasta);
  if (!noches) return [];
  const hoy = contexto.hoy || "";
  const opciones = [];
  for (const delta of [-3, -2, -1, 1, 2, 3]) {
    const entrada = sumarDiasISO(desde, delta);
    const salida = sumarDiasISO(entrada, noches);
    if (!entrada || !salida || (hoy && entrada < hoy)) continue;
    const plan = proponerAlojamiento(habitaciones, entrada, salida, personas, contexto);
    if (!plan.suficientes.length) continue;
    opciones.push({
      entrada,
      salida,
      noches,
      disponibles: plan.suficientes.length,
      numeros: plan.suficientes.slice(0, 3).map((item) => item.habitacion?.numero || "—")
    });
  }
  return opciones.slice(0, 3);
};

/** La diferencia se calcula solo sobre las noches que faltan. Lo ya cobrado no cambia. */
export const diferenciaTraslado = ({ tarifaActual = 0, tarifaNueva = 0, desde, hasta, hoy }) => {
  const inicio = hoy && desde && hoy > desde ? hoy : desde;
  const noches = nochesEntre(inicio, hasta) || 0;
  const diferenciaNoche = round2(Number(tarifaNueva || 0) - Number(tarifaActual || 0));
  return { noches, diferenciaNoche, total: round2(noches * diferenciaNoche), desde: inicio, hasta };
};

/** Compara la tarifa ya guardada con la tarifa de la nueva cantidad. No modifica cargos. */
export const prepararCambioTarifa = ({ tarifaActual = 0, habitacion, personas, desde, hasta, hoy }) => {
  const cotizacion = tarifaParaPersonas(habitacion, personas);
  if (!cotizacion.ok) return { ok: false, error: cotizacion.motivo, tarifaNueva: null };
  const diff = diferenciaTraslado({ tarifaActual, tarifaNueva: cotizacion.tarifa, desde, hasta, hoy });
  return {
    ok: true,
    error: "",
    tarifaAnterior: round2(Number(tarifaActual) || 0),
    tarifaNueva: cotizacion.tarifa,
    excede: Math.floor(Number(personas)) > capacidadDe(habitacion),
    ...diff
  };
};

export const resumenEstadoHabitacion = (habitacion, contexto = {}) => {
  const hoy = contexto.hoy || "";
  const operativo = estadoHabitacionEnFecha(habitacion, { ...contexto, fecha: hoy, hoy });
  const bloques = bloquesDeHabitacion(habitacion, contexto).filter((item) => item.tipo === "reservacion" || item.tipo === "estadia");
  const futuras = bloques
    .filter((item) => item.tipo === "reservacion" && item.desde && hoy && item.desde > hoy)
    .sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
  const actual = bloques.find((item) => rangoIncluyeFecha(item.desde, item.hasta, hoy));
  let estado = operativo;
  if (operativo === "disponible" && futuras.length) estado = "reservada_proxima";
  const referencia = estado === "reservada_proxima" ? futuras[0] : actual || futuras[0];
  return {
    estado,
    proximaEntrada: referencia?.desde || "",
    proximaSalida: referencia?.hasta || "",
    reservaFutura: futuras.length > 0,
    bloqueoHoy: actual || null
  };
};

export const describirBloqueo = (habitacion, fecha, contexto = {}) => {
  const bloqueo = nocheBloqueada(bloquesDeHabitacion(habitacion, contexto), fecha);
  if (!bloqueo) return { tipo: "disponible", texto: "Esa noche está libre." };
  const nombres = { estadia: "Ocupada", reservacion: "Reservada", mantenimiento: "Mantenimiento", limpieza: "Limpieza" };
  const codigo = bloqueo.numero ? ` ${bloqueo.numero}` : "";
  return {
    tipo: bloqueo.tipo,
    desde: bloqueo.desde,
    hasta: bloqueo.hasta,
    texto: `${nombres[bloqueo.tipo] || bloqueo.tipo}${codigo}. Del ${bloqueo.desde} al ${bloqueo.hasta}.`
  };
};

export const cuentaComoCargoHotel = (venta) => {
  if (!venta?.estadiaId) return false;
  const estado = String(venta.estado ?? "");
  if (estado === "anulado" || estado === "reembolsado" || estado === "cancelado") return false;
  if (!estado) return true;
  return ESTADOS_TICKET_CARGO.has(estado);
};

/** Venta de restaurante cobrada en caja. No incluye cargos de una estadía. */
export const esIngresoRestauranteCobrado = (venta) => {
  if (!venta || venta.estadiaId) return false;
  const estado = String(venta.estado ?? "");
  if (estado === "cargado_habitacion" || estado === "abierto" || estado === "cerrado" || estado === "anulado" || estado === "reembolsado") {
    return false;
  }
  return !estado || estado === "pagado";
};

/**
 * Une ventas y el arreglo legado `consumos` sin contar dos veces el mismo id.
 * Los consumos sin estadiaId no entran a una cuenta nueva.
 */
export const cargosUnicosEstadia = (estadiaId, ventas = [], consumos = []) => {
  const propios = (ventas ?? []).filter((venta) => venta?.estadiaId === estadiaId && cuentaComoCargoHotel(venta));
  const ids = new Set(propios.map((venta) => venta.id).filter(Boolean));
  const legado = (consumos ?? []).filter((consumo) => {
    if (!consumo || consumo.estado === "anulado") return false;
    if (consumo.estadiaId !== estadiaId) return false;
    if (consumo.id && ids.has(consumo.id)) return false;
    return true;
  });
  return [
    ...propios.map((venta) => ({ ...venta, origenCuenta: "ventas" })),
    ...legado.map((consumo) => ({ ...consumo, origenCuenta: "consumo_legado", estado: consumo.estado || "cargado_habitacion" }))
  ];
};

export const pagosEfectivos = (movimientos = [], estadiaId = null, anticiposIds = []) => {
  const extra = new Set(anticiposIds ?? []);
  const lista = (movimientos ?? []).filter((mov) => !estadiaId || mov?.estadiaId === estadiaId || extra.has(mov?.id));
  const reversados = new Set(
    lista.filter((mov) => mov?.tipo === "reversion" && mov.movimientoOriginalId).map((mov) => mov.movimientoOriginalId)
  );
  return lista.filter((mov) => TIPOS_PAGO.has(mov?.tipo) && !reversados.has(mov.id));
};

export const creditosEfectivos = (movimientos = [], estadiaId = null) => {
  const lista = (movimientos ?? []).filter((mov) => !estadiaId || mov?.estadiaId === estadiaId);
  const reversados = new Set(
    lista.filter((mov) => mov?.tipo === "reversion" && mov.movimientoOriginalId).map((mov) => mov.movimientoOriginalId)
  );
  return lista.filter((mov) => mov?.tipo === "ajuste_credito" && !reversados.has(mov.id));
};

export const calcularCuenta = ({ estadiaId, ventas = [], movimientos = [], consumos = [], anticiposIds = [] }) => {
  const cargos = cargosUnicosEstadia(estadiaId, ventas, consumos);
  const pagos = pagosEfectivos(movimientos, estadiaId, anticiposIds);
  const creditos = creditosEfectivos(movimientos, estadiaId);
  const totalCargos = round2(cargos.reduce((sum, item) => sum + Number(item.total || 0), 0));
  const totalPagado = round2(pagos.reduce((sum, item) => sum + Number(item.monto || 0), 0));
  const totalCreditos = round2(creditos.reduce((sum, item) => sum + Number(item.monto || 0), 0));
  const saldoPendiente = round2(totalCargos - totalCreditos - totalPagado);
  return { cargos, pagos, creditos, totalCargos, totalPagado, totalCreditos, saldoPendiente };
};

export const cuentaEstadoPorSaldo = ({ saldoPendiente, totalCargos, totalPagado, cerrada }) => {
  if (cerrada) return "cerrada";
  if (round2(saldoPendiente) > 0) return "pendiente_pago";
  if (round2(totalCargos) === 0 && round2(totalPagado) === 0) return "abierta";
  return "pagada";
};

export const validarMontoPago = (monto, saldo) => {
  const valor = round2(monto);
  const pendiente = round2(saldo);
  if (!(valor > 0)) throw new Error("El monto debe ser mayor a cero.");
  if (valor > pendiente + 0.001) throw new Error("El monto supera el saldo pendiente.");
  return valor;
};

export const validarLineasMesa = (carrito, claves = []) => {
  const actual = Array.isArray(carrito) ? carrito : [];
  if (!claves?.length) {
    if (!actual.length) throw new Error("Esta cuenta ya fue cobrada o la mesa ya no tiene consumo.");
    return { cobradas: actual, restantes: [] };
  }

  const usados = new Set();
  const cobradas = [];
  for (const clave of claves) {
    const index = actual.findIndex((linea, i) => {
      if (usados.has(i)) return false;
      if (clave?.lineaId && linea?.lineaId) return linea.lineaId === clave.lineaId;
      return i === Number(clave?.index);
    });
    if (index < 0) throw new Error("El pedido cambió o ya fue registrado. No se volvió a cobrar.");
    const linea = actual[index];
    if (clave?.nombre && String(linea?.nombre ?? "") !== String(clave.nombre)) {
      throw new Error("El pedido cambió. Actualiza la pantalla antes de reintentar.");
    }
    const subtotal = round2(linea?.subtotal ?? 0);
    const esperado = round2(clave?.subtotal ?? subtotal);
    if (claves.length && Number.isFinite(Number(clave?.subtotal)) && subtotal !== esperado) {
      throw new Error("El total del pedido cambió. Actualiza la pantalla antes de reintentar.");
    }
    usados.add(index);
    cobradas.push(linea);
  }

  return { cobradas, restantes: actual.filter((_, i) => !usados.has(i)) };
};

export const tipoConsumoDesdeOrigen = (origen = "") => {
  const texto = String(origen).toLowerCase();
  if (texto.includes("bebida") || texto.includes("bar")) return "bebidas";
  if (texto.includes("servicio")) return "servicio";
  if (texto.includes("hosped")) return "hospedaje";
  return "restaurante";
};

export const resumirHabitaciones = (habitaciones, contexto) => {
  const grupos = { disponible: [], ocupada: [], reservada: [], limpieza: [], mantenimiento: [] };
  const ordenadas = [...(habitaciones ?? [])].sort((a, b) => compararNumeroHabitacion(a?.numero, b?.numero));
  for (const habitacion of ordenadas) {
    const estado = estadoOperativoHabitacion(habitacion, contexto);
    (grupos[estado] ?? grupos.disponible).push(habitacion);
  }
  return {
    grupos,
    totales: {
      total: ordenadas.length,
      disponible: grupos.disponible.length,
      ocupada: grupos.ocupada.length,
      reservada: grupos.reservada.length,
      limpieza: grupos.limpieza.length,
      mantenimiento: grupos.mantenimiento.length
    }
  };
};

const lineaHabitacion = (habitacion) => {
  const tipo = String(habitacion?.tipo ?? "").trim();
  const numero = habitacion?.numero ?? "—";
  return tipo ? `Habitación ${numero} — ${tipo}` : `Habitación ${numero}`;
};

export const textoInformeHabitaciones = ({ habitaciones = [], tipo = "general", fechaTexto, horaTexto, contexto }) => {
  const resumen = resumirHabitaciones(habitaciones, contexto);
  const titulo =
    tipo === "disponibles" ? "HABITACIONES DISPONIBLES" : tipo === "ocupadas" ? "HABITACIONES OCUPADAS" : "REPORTE DE HABITACIONES";
  const bloques = [];
  const agregar = (etiqueta, lista) => {
    bloques.push(etiqueta);
    bloques.push(lista.length ? lista.map(lineaHabitacion).join("\n") : "Ninguna");
    bloques.push("");
  };

  if (tipo === "disponibles") agregar("DISPONIBLES", resumen.grupos.disponible);
  else if (tipo === "ocupadas") agregar("OCUPADAS", resumen.grupos.ocupada);
  else {
    agregar("DISPONIBLES", resumen.grupos.disponible);
    agregar("OCUPADAS", resumen.grupos.ocupada);
    agregar("RESERVADAS", resumen.grupos.reservada);
    agregar("LIMPIEZA", resumen.grupos.limpieza);
    agregar("MANTENIMIENTO", resumen.grupos.mantenimiento);
  }

  const t = resumen.totales;
  return [
    "GRAN MONTANA",
    titulo,
    `Fecha del informe: ${fechaTexto}`,
    `Hora: ${horaTexto}`,
    `Consulta de disponibilidad: ${isoATexto(contexto?.fecha || contexto?.hoy || "")}`,
    "",
    ...bloques,
    "RESUMEN",
    `Total habitaciones: ${t.total}`,
    `Disponibles: ${t.disponible}`,
    `Ocupadas: ${t.ocupada}`,
    `Reservadas: ${t.reservada}`,
    `Limpieza: ${t.limpieza}`,
    `Mantenimiento: ${t.mantenimiento}`
  ].join("\n");
};

export const urlWhatsapp = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

/** Abre el chat de una persona. No confirma que el mensaje se haya entregado. */
export const enlaceWhatsappContacto = (telefono, texto) => {
  const tel = normalizarTelefono(telefono);
  if (tel.length < 8) return "";
  const internacional = tel.startsWith("502") ? tel : `502${tel}`;
  return `https://wa.me/${internacional}?text=${encodeURIComponent(String(texto || ""))}`;
};

export const textoRecordatorioReserva = ({ nombre = "", entrada = "", salida = "", habitacion = "", tipo = "confirmacion_reserva" } = {}) => {
  const persona = String(nombre || "").trim() || "buenos días";
  const textos = {
    confirmacion_reserva: `Hola ${persona}. Te confirmamos tu reservación en GRAN MONTANA.`,
    recordatorio_reserva: `Hola ${persona}. Te recordamos tu reservación próxima en GRAN MONTANA.`,
    cambio_fecha: `Hola ${persona}. Te escribimos por un cambio de fechas en tu reservación.`,
    cambio_habitacion: `Hola ${persona}. Te escribimos por un cambio de habitación.`,
    cancelacion: `Hola ${persona}. Tu reservación en GRAN MONTANA quedó cancelada.`,
    anticipo: `Hola ${persona}. Registramos el anticipo de tu reservación.`,
    llegada: `Hola ${persona}. Te esperamos en GRAN MONTANA. Confirma si mantienes tu llegada.`,
    hora_checkin: `Hola ${persona}. El ingreso se atiende en recepción a la hora acordada.`,
    checkout: `Hola ${persona}. Te recordamos la hora de salida de tu habitación.`,
    saldo: `Hola ${persona}. Queda un saldo pendiente de tu estadía. Podemos ayudarte a revisarlo.`,
    personalizado: `Hola ${persona}. `
  };
  const base = textos[tipo] || textos.personalizado;
  const fechas = entrada && salida ? ` Entrada ${entrada}, salida ${salida}.` : "";
  const pieza = habitacion ? ` Habitación ${habitacion}.` : "";
  return `${base}${fechas}${pieza}`.trim();
};

export const prepararRecordatorio = ({ nombre, telefono, mensaje, cuando = "ahora", fecha = "", hora = "" } = {}) => {
  const destinatario = String(nombre || "").trim();
  const texto = String(mensaje || "").trim();
  if (!destinatario) return { ok: false, error: "Falta el nombre del destinatario." };
  if (texto.length < 3) return { ok: false, error: "Escribe el mensaje." };
  const programado = cuando === "despues";
  if (programado && !parseISOFecha(fecha)) return { ok: false, error: "Indica la fecha del recordatorio." };
  if (programado && !/^\d{2}:\d{2}$/.test(String(hora || ""))) return { ok: false, error: "Indica la hora del recordatorio." };
  const enlace = enlaceWhatsappContacto(telefono, texto);
  const estado = !enlace ? "fallido" : programado ? "programado" : "preparado";
  const resultado =
    estado === "fallido"
      ? "El celular no permite abrir WhatsApp."
      : estado === "programado"
        ? "Quedó guardado para esa fecha. No hay un proveedor que lo envíe solo."
        : "Listo para abrir WhatsApp. El sistema no lo marca como enviado.";
  return {
    ok: true,
    estado,
    enlace,
    nombre: destinatario,
    telefono: normalizarTelefono(telefono),
    mensaje: texto,
    fechaProgramada: programado ? `${fecha}T${hora}` : "",
    resultado
  };
};

export const puedeCancelarRecordatorio = (estado) => ["borrador", "programado", "preparado", "pendiente"].includes(estado);

export const claveIndiceDocumento = (tipo, valor) => {
  const limpio = normalizarDocumento(valor).replace(/[^A-Z0-9]/g, "");
  if (!limpio) return "";
  return `${tipo}_${limpio}`.slice(0, 700);
};

/**
 * Un anticipo escrito en cero no hereda el de la reservación.
 * Si el monto coincide o lo supera, el depósito ya registrado se aplica una sola vez.
 */
export const resolverAnticipoCheckIn = ({ anticipoFormulario, reserva }) => {
  const explicito = anticipoFormulario != null && typeof anticipoFormulario === "object";
  const montoFormulario = explicito ? round2(anticipoFormulario.monto || 0) : 0;
  const deposito = round2(reserva?.anticipoMonto || 0);
  const disponible = Boolean(
    reserva && deposito > 0 && reserva.anticipoMovimientoId && !reserva.anticipoAplicadoA && !reserva.anticipoReversionId
  );
  if (!disponible || montoFormulario <= 0) {
    return { montoNuevo: montoFormulario, aplicarDeposito: false, deposito: 0 };
  }
  if (Math.abs(montoFormulario - deposito) < 0.001 || montoFormulario > deposito) {
    return { montoNuevo: round2(Math.max(0, montoFormulario - deposito)), aplicarDeposito: true, deposito };
  }
  return { montoNuevo: montoFormulario, aplicarDeposito: false, deposito: 0 };
};

export const saldoTrasCargo = (estadia, total) => {
  const totalCargos = round2(Number(estadia?.totalCargos || 0) + round2(total));
  const totalCreditos = round2(estadia?.totalCreditos || 0);
  const totalPagado = round2(estadia?.totalPagado || 0);
  return {
    totalCargos,
    totalCreditos,
    totalPagado,
    saldoPendiente: round2(totalCargos - totalCreditos - totalPagado)
  };
};

export const saldoTrasAnulacion = (estadia, totalTicket) => {
  const total = round2(totalTicket);
  const actual = round2(estadia?.totalCargos || 0);
  if (total > actual + 0.001) {
    throw new Error("El ticket no coincide con los cargos de la cuenta.");
  }
  const totalCargos = round2(actual - total);
  const totalCreditos = round2(estadia?.totalCreditos || 0);
  const totalPagado = round2(estadia?.totalPagado || 0);
  return {
    totalCargos,
    totalCreditos,
    totalPagado,
    saldoPendiente: round2(totalCargos - totalCreditos - totalPagado)
  };
};

export const resumirMovimientos = (movimientos = []) => {
  const lista = movimientos ?? [];
  const reversiones = lista.filter((mov) => mov?.tipo === "reversion");
  const revertidos = new Set(reversiones.map((mov) => mov.movimientoOriginalId).filter(Boolean));
  const pagos = lista.filter((mov) => TIPOS_PAGO.has(mov?.tipo) && !revertidos.has(mov.id));
  const creditos = lista.filter((mov) => mov?.tipo === "ajuste_credito" && !revertidos.has(mov.id));
  const recibido = round2(pagos.reduce((sum, mov) => sum + Number(mov.monto || 0), 0));
  const devoluciones = round2(
    reversiones.filter((mov) => mov.tipoOriginal !== "ajuste_credito").reduce((sum, mov) => sum + Number(mov.monto || 0), 0)
  );
  const totalCreditos = round2(creditos.reduce((sum, mov) => sum + Number(mov.monto || 0), 0));
  return { recibido, devoluciones, creditos: totalCreditos, netoRecibido: round2(recibido - devoluciones) };
};

export const ESTADOS_LIMPIEZA = ["pendiente", "asignada", "en_proceso", "en_revision", "terminada", "requiere_nueva_limpieza"];

export const CHECKLIST_LIMPIEZA_INICIAL = [
  ["sabanas", "Cambiar sábanas"],
  ["fundas", "Cambiar fundas"],
  ["bano", "Limpiar baño"],
  ["superficies", "Desinfectar superficies"],
  ["espejos", "Limpiar espejos"],
  ["pisos", "Limpiar pisos"],
  ["toallas", "Revisar toallas"],
  ["papel", "Revisar papel higiénico"],
  ["cortesia", "Reponer artículos de cortesía"],
  ["television", "Revisar televisión"],
  ["clima", "Revisar aire acondicionado"],
  ["iluminacion", "Revisar iluminación"],
  ["grifos", "Verificar funcionamiento de grifos"],
  ["mobiliario", "Revisar mobiliario"],
  ["olvidados", "Verificar que no queden objetos olvidados"],
  ["lista", "Confirmar que la habitación esté lista"]
];

export const normalizarChecklist = (tareas) => {
  const origen = Array.isArray(tareas) && tareas.length
    ? tareas
    : CHECKLIST_LIMPIEZA_INICIAL.map(([id, nombre]) => ({ id, nombre }));
  return origen
    .map((item) => {
      if (Array.isArray(item)) return { id: item[0], nombre: item[1], lista: false };
      return {
        id: String(item?.id || "")
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, ""),
        nombre: String(item?.nombre || "").trim(),
        lista: !!item?.lista
      };
    })
    .filter((item) => item.id && item.nombre);
};

export const siguienteEstadoLimpieza = (estado, accion) => {
  const actual = String(estado || "");
  const mapa = {
    asignar: { desde: ["pendiente", "requiere_nueva_limpieza"], hacia: "asignada" },
    iniciar: { desde: ["pendiente", "asignada", "requiere_nueva_limpieza"], hacia: "en_proceso" },
    terminar: { desde: ["en_proceso"], hacia: "en_revision" },
    aprobar: { desde: ["en_revision"], hacia: "terminada" },
    rechazar: { desde: ["en_revision"], hacia: "requiere_nueva_limpieza" }
  };
  const paso = mapa[accion];
  if (!paso?.desde.includes(actual)) {
    return { ok: false, error: "Esa habitación no está en un paso que permita esta acción." };
  }
  return { ok: true, estado: paso.hacia };
};

export const puedeMarcarDisponible = (habitacion) => {
  if (normalizarEstadoHabitacion(habitacion?.estado) !== "limpieza") return true;
  return String(habitacion?.limpiezaEstado || "") === "terminada";
};

export const validarCantidadInventario = (cantidad) => {
  const valor = Number(cantidad);
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new Error("La cantidad de inventario debe ser mayor a cero.");
  }
  return valor;
};

export const idMovimientoInventario = ({ ventaId, indice, tipo }) => {
  const base = String(ventaId || "").trim();
  const n = Number(indice);
  if (!base || !Number.isInteger(n) || n < 0) {
    throw new Error("La referencia del movimiento de inventario no es válida.");
  }
  if (tipo === "venta") return `stk_${base}_${n}`;
  if (tipo === "reembolso") return `dev_${base}_${n}`;
  throw new Error("Tipo de movimiento de inventario no válido.");
};

export const puedeDevolverInventario = (venta) =>
  Boolean(venta) && venta.inventarioRevertido !== true && venta.estado !== "anulado" && venta.estado !== "reembolsado";

export const idTareaRegularizacion = (habitacionId) => {
  const id = String(habitacionId || "").trim();
  if (!id) throw new Error("La habitación no tiene una referencia válida.");
  return `reg_${id}`;
};

/** Habitaciones en limpieza sin una tarea abierta y sin una regularización previa. */
export const planRegularizacionLimpieza = (habitaciones = [], tareas = []) => {
  const tareasPorId = new Map((tareas || []).filter((tarea) => tarea?.id).map((tarea) => [tarea.id, tarea]));
  const conTareaAbierta = new Set(
    (tareas || []).filter((tarea) => tarea?.habitacionId && tarea.estado !== "terminada").map((tarea) => tarea.habitacionId)
  );
  const crear = [];
  const omitidas = [];
  for (const habitacion of habitaciones || []) {
    if (habitacion?.estado !== "limpieza" || !habitacion.id) continue;
    if (habitacion.estadiaActivaId) {
      omitidas.push({ habitacionId: habitacion.id, tareaId: "" });
      continue;
    }
    const tareaId = idTareaRegularizacion(habitacion.id);
    if (conTareaAbierta.has(habitacion.id) || tareasPorId.has(tareaId)) {
      omitidas.push({ habitacionId: habitacion.id, tareaId });
      continue;
    }
    crear.push({ habitacionId: habitacion.id, tareaId, numero: habitacion.numero || "" });
  }
  return { crear, omitidas };
};

export const minutosEntre = (inicio, fin) => {
  const a = Number(inicio);
  const b = Number(fin);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 60000);
};

export const formatearCorrelativo = (numero, prefijo, ancho = 5) =>
  `${prefijo}${String(numero).padStart(ancho, "0")}`;

/** Precio de esa cantidad. No multiplica la tarifa de una persona ni rellena un precio vacío. */
export const tarifaParaPersonas = (habitacion, personas) => {
  const cantidad = Math.floor(Number(personas));
  if (!Number.isInteger(cantidad) || cantidad < 1) {
    return { ok: false, tarifa: null, motivo: "Indica la cantidad de huéspedes." };
  }
  const mapa = habitacion?.tarifasPorPersonas;
  const crudo = mapa && typeof mapa === "object" ? mapa[String(cantidad)] : undefined;
  const numero = crudo === "" || crudo === undefined || crudo === null ? null : Number(crudo);
  if (numero === null || !Number.isFinite(numero) || numero < 0) {
    return {
      ok: false,
      tarifa: null,
      motivo: `Falta configurar el precio para ${cantidad} ${cantidad === 1 ? "persona" : "personas"}.`
    };
  }
  return { ok: true, tarifa: round2(numero), motivo: "" };
};

export const totalPorNoches = (tarifa, noches) => round2(Number(tarifa || 0) * (Number(noches) || 0));

/** La tarifa de apertura sigue en estadia.tarifa. Las noches aún no liquidadas usan el último cambio confirmado. */
export const tarifaVigenteEstadia = (estadia) => {
  const cambios = Array.isArray(estadia?.cambiosHuespedes) ? estadia.cambiosHuespedes : [];
  const ultima = cambios.length ? Number(cambios[cambios.length - 1]?.tarifaNueva) : Number(estadia?.tarifa);
  return Number.isFinite(ultima) && ultima >= 0 ? round2(ultima) : 0;
};

export const tarifaDeHabitacion = (habitacion, tarifasPorTipo = {}) => {
  if (habitacion && habitacion.tarifaPersonalizada !== undefined && habitacion.tarifaPersonalizada !== null && habitacion.tarifaPersonalizada !== "") {
    const personal = Number(habitacion.tarifaPersonalizada);
    if (Number.isFinite(personal) && personal >= 0) return round2(personal);
  }
  const propia = Number(habitacion?.tarifa);
  if (Number.isFinite(propia) && propia > 0) return round2(propia);
  const tipo = String(habitacion?.tipo || "").trim().toLowerCase();
  const delTipo = Number(tarifasPorTipo?.[tipo] ?? tarifasPorTipo?.[habitacion?.tipo]);
  return Number.isFinite(delTipo) && delTipo > 0 ? round2(delTipo) : 0;
};

export const agruparHabitacionesPorPiso = (habitaciones = []) => {
  const grupos = new Map();
  for (const habitacion of habitaciones || []) {
    const piso = String(habitacion?.piso || "").trim() || "Sin piso";
    if (!grupos.has(piso)) grupos.set(piso, []);
    grupos.get(piso).push(habitacion);
  }
  return [...grupos.entries()]
    .sort((a, b) => compararNumeroHabitacion(a[0] === "Sin piso" ? "9999" : a[0], b[0] === "Sin piso" ? "9999" : b[0]))
    .map(([piso, items]) => ({
      piso,
      habitaciones: [...items].sort((a, b) => compararNumeroHabitacion(a.numero, b.numero))
    }));
};

export const buscarRecepcion = (texto, fuentes = {}) => {
  const crudo = String(texto || "").trim();
  const q = normalizarNombre(crudo);
  const doc = normalizarDocumento(crudo);
  const tel = normalizarTelefono(crudo);
  if (crudo.length < 2) return [];
  const salida = [];
  const agregar = (tipo, id, titulo, detalle) => {
    if (salida.length < 12) salida.push({ tipo, id, titulo, detalle });
  };
  for (const cliente of fuentes.clientes || []) {
    const nombre = normalizarNombre(`${cliente.nombre || ""} ${cliente.nombreCompleto || ""}`);
    const documentos = [cliente.dpi, cliente.pasaporte, cliente.nit].map(normalizarDocumento).filter(Boolean);
    const telefonos = normalizarTelefono(`${cliente.telefono || ""}${cliente.whatsapp || ""}`);
    const coincide =
      (q && nombre.includes(q)) ||
      (doc.length >= 3 && documentos.some((valor) => valor.includes(doc))) ||
      (tel.length >= 4 && telefonos.includes(tel));
    if (coincide) agregar("cliente", cliente.id, cliente.nombre || "Cliente", cliente.dpi || cliente.telefono || "Expediente");
  }
  for (const habitacion of fuentes.habitaciones || []) {
    if (q && normalizarNombre(String(habitacion.numero || "")).includes(q)) {
      agregar("habitacion", habitacion.id, `Habitación ${habitacion.numero || ""}`, habitacion.tipo || habitacion.piso || "");
    }
  }
  for (const estadia of fuentes.estadias || []) {
    const codigo = normalizarNombre(estadia.numero || "");
    if (q && codigo && codigo.includes(q)) agregar("estadia", estadia.id, estadia.numero, estadia.clienteNombre || estadia.habitacionNumero || "");
  }
  for (const reserva of fuentes.reservaciones || []) {
    const codigo = normalizarNombre(reserva.numero || "");
    const nombre = normalizarNombre(`${reserva.contactoNombre || ""} ${reserva.clienteNombre || ""}`);
    const tel = normalizarTelefono(reserva.contactoTelefono || "");
    const buscado = normalizarTelefono(crudo);
    const coincide =
      (q && codigo && codigo.includes(q)) ||
      (q.length >= 2 && nombre.includes(q)) ||
      (buscado.length >= 4 && tel.includes(buscado));
    if (coincide) agregar("reservacion", reserva.id, reserva.numero || reserva.contactoNombre || "Reservación", reserva.clienteId ? reserva.estado || "" : "Sin expediente");
  }
  return salida;
};

/** Antecedentes solo de un expediente real. Una reserva sin cliente no fabrica historial. */
export const expedienteCliente = (cliente, { estadias = [], reservaciones = [], movimientos = [] } = {}) => {
  if (!cliente?.id) return null;
  const reservas = (reservaciones || []).filter((item) => item?.clienteId === cliente.id);
  const hospedajes = (estadias || []).filter((item) => item?.clienteId === cliente.id);
  const incidencias = (Array.isArray(cliente.incidencias) ? cliente.incidencias : []).filter(Boolean);
  const deudas = hospedajes
    .filter((item) => item.estado === "cerrada" && Number(item.saldoPendiente) > 0.009 && Number(item.totalCargos) > 0)
    .map((item) => ({
      estadiaId: item.id,
      numero: item.numero || "",
      saldo: round2(item.saldoPendiente),
      movimientos: (movimientos || []).filter((mov) => mov?.estadiaId === item.id).length
    }));
  const alertas = [];
  if (String(cliente.observaciones || "").trim()) alertas.push({ nivel: "observacion", texto: "Hay una observación en el expediente." });
  if (incidencias.some((item) => !["resuelta", "descartada"].includes(item.estado))) {
    alertas.push({ nivel: "incidente", texto: "Hay un incidente pendiente." });
  }
  if (deudas.length) alertas.push({ nivel: "deuda", texto: "Hay una deuda de una estadía cerrada, con cargos registrados." });
  if (!alertas.length && incidencias.some((item) => item.estado === "resuelta")) {
    alertas.push({ nivel: "resuelto", texto: "Los incidentes registrados están resueltos." });
  }
  return { reservas, hospedajes, incidencias, deudas, alertas, observaciones: String(cliente.observaciones || "").trim() };
};

export const contactosSinExpediente = (texto, { reservaciones = [], clientes = [] } = {}) => {
  const q = normalizarNombre(texto);
  const tel = normalizarTelefono(texto);
  if (q.length < 2 && tel.length < 4) return [];
  const telefonos = new Set((clientes || []).map((item) => normalizarTelefono(item.telefono || item.whatsapp)).filter((item) => item.length >= 8));
  return (reservaciones || [])
    .filter((item) => !item?.clienteId)
    .filter((item) => {
      const nombre = normalizarNombre(item.contactoNombre || item.clienteNombre || "");
      const propio = normalizarTelefono(item.contactoTelefono || "");
      return (q.length >= 2 && nombre.includes(q)) || (tel.length >= 4 && propio.includes(tel));
    })
    .filter((item) => !telefonos.has(normalizarTelefono(item.contactoTelefono || "")))
    .slice(0, 8);
};

export const alertaCliente = (cliente, { estadias = [] } = {}) => {
  const incidencias = Array.isArray(cliente?.incidencias) ? cliente.incidencias : [];
  const abiertas = incidencias.filter((item) => item && !["resuelta", "descartada"].includes(item.estado));
  const deuda = (estadias || []).some(
    (item) => item?.clienteId === cliente?.id && item.estado === "cerrada" && Number(item.saldoPendiente) > 0.009
  );
  if (deuda) return { nivel: "deuda", texto: "Tiene una estadía cerrada con saldo pendiente." };
  if (abiertas.some((item) => item.estado === "confirmada")) return { nivel: "confirmada", texto: "Tiene una incidencia confirmada." };
  if (abiertas.some((item) => item.estado === "en_revision" || item.estado === "pendiente")) {
    return { nivel: "revision", texto: "Tiene una incidencia en revisión." };
  }
  if (String(cliente?.observaciones || "").trim()) return { nivel: "observacion", texto: "Tiene observaciones en el expediente." };
  return { nivel: "limpia", texto: "Sin incidencias pendientes." };
};

export const separarCuentasEstadia = ({ estadia, ventas = [], movimientos = [] } = {}) => {
  const cargos = (ventas || []).filter(
    (venta) => venta?.estadiaId === estadia?.id && !["anulado", "reembolsado", "cancelado"].includes(String(venta.estado || ""))
  );
  const suma = (lista) => round2(lista.reduce((total, venta) => total + Number(venta.total || 0), 0));
  const hospedaje = suma(cargos.filter((venta) => venta.tipoConsumo === "hospedaje"));
  const restaurante = suma(cargos.filter((venta) => venta.tipoConsumo !== "hospedaje"));
  const pagos = (movimientos || []).filter((mov) => mov?.estadiaId === estadia?.id);
  const revertidos = new Set(pagos.filter((mov) => mov.tipo === "reversion").map((mov) => mov.movimientoOriginalId).filter(Boolean));
  const validos = pagos.filter((mov) => TIPOS_PAGO.has(mov.tipo) && !revertidos.has(mov.id));
  const pagado = (cuenta) =>
    round2(validos.filter((mov) => mov.cuentaAplicada === cuenta).reduce((total, mov) => total + Number(mov.monto || 0), 0));
  const sinClasificar = round2(validos.filter((mov) => !mov.cuentaAplicada).reduce((total, mov) => total + Number(mov.monto || 0), 0));
  const pagadoH = pagado("hospedaje");
  const pagadoR = pagado("restaurante");
  return {
    hospedaje: { cargos: hospedaje, pagado: pagadoH, saldo: round2(hospedaje - pagadoH) },
    restaurante: { cargos: restaurante, pagado: pagadoR, saldo: round2(restaurante - pagadoR) },
    sinClasificar,
    consolidado: round2(hospedaje + restaurante - pagadoH - pagadoR - sinClasificar)
  };
};
