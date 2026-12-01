import { listenHabitaciones } from "../../firebase/firestore.js";
import {
  anularTicketHotel,
  cambiarActivoCliente,
  cambiarEstadoReservacion,
  cambiarMantenimiento,
  cerrarTicketHotel,
  crearReservacion,
  guardarCliente,
  registrarIncidenciaCliente,
  resolverIncidenciaCliente,
  guardarChecklistLimpieza,
  guardarConfigHotel,
  listenClientes,
  listenRecordatorios,
  guardarRecordatorio,
  actualizarRecordatorio,
  listenConfigHotel,
  listenConfigLimpieza,
  listenEstadias,
  listenLimpieza,
  listenMovimientosHotel,
  listenReservaciones,
  listenVentasHotel,
  realizarCheckIn,
  cambiarCantidadHuespedes,
  trasladarHabitacion,
  realizarCheckout,
  registrarCargoManual,
  registrarMovimientoHotel,
  revertirMovimientoHotel
} from "../../firebase/hotel.js";
import { protectModule } from "../../js/guard.js";
import { buildSidebar } from "../../components/sidebar.js";
import { alertError, alertSuccess } from "../../js/alerts.js";
import { escapeHtml, formatCurrency, safeText } from "../../js/helpers.js";
import { printTicket } from "../../js/print-ticket.js";
import { descargarPdfContrato, htmlContrato, imprimirContrato } from "./contrato.js";
import {
  agruparHabitacionesPorPiso,
  alertaCliente,
  buscarRecepcion,
  contactosSinExpediente,
  enlaceWhatsappContacto,
  expedienteCliente,
  calcularCuenta,
  clasificarHabitacionEnIntervalo,
  capacidadDe,
  describirBloqueo,
  diferenciaTraslado,
  normalizarTelefono,
  alternativasDeFecha,
  proponerAlojamiento,
  proponerAlternativas,
  resumenEstadoHabitacion,
  compararNumeroHabitacion,
  estadoOperativoHabitacion,
  evaluarCliente,
  hoyISO,
  isoATexto,
  METODOS_PAGO_BASE,
  nochesEntre,
  puedeAsignarHabitacion,
  resolverFechasEstadia,
  round2,
  resumirHabitaciones,
  sumarDiasISO,
  resumirMovimientos,
  separarCuentasEstadia,
  tarifaDeHabitacion,
  tarifaParaPersonas,
  textoRecordatorioReserva,
  totalPorNoches,
  prepararCambioTarifa,
  textoInformeHabitaciones,
  urlWhatsapp
} from "../../js/hotel-logic.js";

const state = {
  profile: null,
  vista: "tablero",
  clientes: [],
  habitaciones: [],
  estadias: [],
  reservaciones: [],
  movimientos: [],
  recordatorios: [],
  ventas: [],
  limpiezas: [],
  config: {},
  filtroHabitacion: "todas",
  busqueda: "",
  consulta: "",
  vistaPlano: "tarjetas",
  fechaConsulta: "",
  habitacionSeleccionada: "",
  editarCheckin: false,
  precheck: null,
  propuesta: null,
  seleccionReserva: null,
  reservaForm: { modo: "noches", entrada: "", noches: 1, salida: "", personas: 1, contactoNombre: "", contactoTelefono: "" },
  reservaPaso: "buscar",
  modoReserva: "rapido",
  habitacionEdicion: null,
  tarifaManual: false,
  disponibilidad: { modo: "noches", entrada: "", noches: 1, salida: "", personas: 1, piso: "", tipo: "", capacidad: "", tarifa: "", calendario: false },
  estadiaId: "",
  clienteId: "",
  borradorContacto: null,
  fechaInforme: ""
};

const root = () => document.getElementById("hotel-root");
const esAdmin = () => state.profile?.rol === "admin";
const usuario = () => ({
  uid: state.profile?.id || "",
  nombre: state.profile?.nombre || state.profile?.correo || "hotel",
  rol: state.profile?.rol || ""
});
const nuevoId = () => crypto.randomUUID?.() || `id_${Date.now()}_${Math.random().toString(36).slice(2)}`;
const hoy = () => hoyISO();
const metodos = () => (state.config?.metodosPago?.length ? state.config.metodosPago : METODOS_PAGO_BASE);
const contexto = () => ({ estadias: state.estadias, reservaciones: state.reservaciones, hoy: hoy() });

const ocupacion = (habitacion) => resumenEstadoHabitacion(habitacion, contexto()).estado;
const nombreEstado = (estado) =>
  ({
    disponible: "Disponible",
    reservada: "Reservada",
    reservada_proxima: "Reservada próximamente",
    ocupada: "Ocupada",
    limpieza: "Limpieza",
    mantenimiento: "Mantenimiento"
  })[estado] || estado;
const habitacionPorId = (id) => state.habitaciones.find((item) => item.id === id);
const estadiaPorId = (id) => state.estadias.find((item) => item.id === id);
const clientePorId = (id) => state.clientes.find((item) => item.id === id);

const opcionesMetodo = (seleccionado = "efectivo") =>
  metodos()
    .map((metodo) => `<option value="${escapeHtml(metodo)}" ${metodo === seleccionado ? "selected" : ""}>${escapeHtml(metodo)}</option>`)
    .join("");

const opcionesTraslado = (estadia) => {
  const desde = hoy() > estadia.fechaEntrada ? hoy() : estadia.fechaEntrada;
  return state.habitaciones
    .filter(
      (item) =>
        item.id !== estadia.habitacionId &&
        puedeAsignarHabitacion({
          habitacion: item,
          desde,
          hasta: estadia.fechaSalidaPrevista,
          hoy: hoy(),
          estadias: state.estadias,
          reservaciones: state.reservaciones,
          excluirEstadiaId: estadia.id
        }).ok
    )
    .sort((a, b) => compararNumeroHabitacion(a.numero, b.numero))
    .map((item) => {
      const personas = Math.max(1, Number(estadia.cantidadHuespedes) || 1);
      const cotizacion = tarifaParaPersonas(item, personas);
      const diff = cotizacion.ok
        ? diferenciaTraslado({
            tarifaActual: estadia.tarifa,
            tarifaNueva: cotizacion.tarifa,
            desde: estadia.fechaEntrada,
            hasta: estadia.fechaSalidaPrevista,
            hoy: hoy()
          })
        : null;
      const signo = !cotizacion.ok ? cotizacion.motivo : diff.total === 0 ? "misma tarifa" : diff.total > 0 ? `+${formatCurrency(diff.total)}` : formatCurrency(diff.total);
      return `<option value="${item.id}">${escapeHtml(item.numero || "—")} · ${escapeHtml(item.tipo || "Sin tipo")} · capacidad ${capacidadDe(item)} · ${personas} huéspedes · ${escapeHtml(signo)}</option>`;
    })
    .join("");
};

const opcionesHabitacion = (filtro) =>
  state.habitaciones
    .filter(filtro)
    .sort((a, b) => compararNumeroHabitacion(a.numero, b.numero))
    .map((item) => `<option value="${item.id}">${escapeHtml(textoHabitacion(item))} · ${escapeHtml(nombreEstado(ocupacion(item)))}</option>`)
    .join("");

const renderNav = () => {
  const nav = document.getElementById("hotel-nav");
  const vistas = [
    ["tablero", "Recepción"],
    ["clientes", "Clientes"],
    ["habitaciones", "Habitaciones"],
    ["disponibilidad", "Disponibilidad"],
    ["reservaciones", "Reservar"],
    ["checkin", "Check-in"],
    ["cuentas", "Cuentas"],
    ["limpieza", "Limpieza"],
    ["recordatorios", "Recordatorios"],
    ["informes", "Informes"],
    ["config", "Configuración"]
  ].filter(([id]) => id !== "config" || esAdmin());
  nav.innerHTML = vistas
    .map(
      ([id, label]) =>
        `<button type="button" class="${state.vista === id ? "btn-primary" : "btn-secondary"}" data-vista="${id}">${label}</button>`
    )
    .join("");
};

const tarjeta = (titulo, cuerpo) =>
  `<article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft mb-4"><h2 class="font-bold mb-3">${titulo}</h2>${cuerpo}</article>`;

const tarjetaHabitacion = (item) => {
  const ficha = resumenEstadoHabitacion(item, contexto());
  const estadia = item.estadiaActivaId ? estadiaPorId(item.estadiaActivaId) : null;
  const tarifas = textoTarifasConfiguradas(item);
  const fechas = [
    ficha.proximaEntrada ? `Entrada ${isoATexto(ficha.proximaEntrada)}` : "",
    ficha.proximaSalida ? `Salida ${isoATexto(ficha.proximaSalida)}` : ""
  ].filter(Boolean).join(" · ");
  return `<button type="button" class="room-card room-${ficha.estado}" data-abrir-hab="${item.id}">
    <span class="room-status">${escapeHtml(nombreEstado(ficha.estado))}</span>
    <strong class="room-number">${escapeHtml(item.numero || "—")}</strong>
    <span class="room-type">${escapeHtml(item.tipo || "Sin tipo")} · piso ${escapeHtml(item.piso || "—")}</span>
    <span class="room-meta">${item.capacidad ? `${escapeHtml(String(item.capacidad))} personas · ` : ""}${escapeHtml(tarifas)}</span>
    ${fechas ? `<span class="room-meta">${escapeHtml(fechas)}</span>` : ""}
    ${ficha.reservaFutura && ficha.estado !== "reservada_proxima" ? `<span class="room-meta">Tiene una reserva futura</span>` : ""}
    <p>${escapeHtml(ficha.estado === "ocupada" ? estadia?.clienteNombre || item.huesped || "" : "")}</p>
  </button>`;
};

const renderTablero = () => {
  const dia = hoy();
  const llegadas = state.reservaciones.filter((item) => item.estado === "confirmada" && item.fechaEntrada === dia);
  const salidas = state.estadias.filter((item) => item.estado === "abierta" && item.fechaSalidaPrevista === dia);
  const pendientes = state.estadias.filter((item) => item.estado === "abierta" && Number(item.saldoPendiente) > 0.009);
  const revision = state.limpiezas.filter((item) => item.estado === "en_revision");
  const resultados = buscarRecepcion(state.consulta, state);
  const pisos = agruparHabitacionesPorPiso([...state.habitaciones].sort((a, b) => compararNumeroHabitacion(a.numero, b.numero)));
  const pendiente = (texto, vista) => `<button type="button" class="btn-secondary" data-ir="${vista}">${texto}</button>`;
  root().innerHTML = `
    <div class="flex flex-wrap gap-2 mb-4">
      <button type="button" class="btn-primary" data-ir="disponibilidad">Disponibilidad</button>
      <button type="button" class="btn-primary" data-ir="checkin">Check-in</button>
      <button type="button" class="btn-secondary" data-ir="cuentas">Check-out</button>
    </div>
    ${etiquetaCampo("Buscar", `<input id="buscar-global" class="input-base" placeholder="Nombre, DPI, habitación o código" value="${escapeHtml(state.consulta)}" />`)}
    ${resultados.length ? `<div class="flex flex-wrap gap-2 mb-3">${resultados.map((item) => `<button type="button" class="btn-secondary" data-resultado="${item.tipo}" data-id="${item.id}">${escapeHtml(item.titulo)}</button>`).join("")}</div>` : ""}
    <p class="mb-3">${llegadas.length} llegadas · ${salidas.length} salidas hoy</p>
    <div class="flex flex-wrap gap-2 mb-4">
      ${llegadas.length ? pendiente(`Llegadas (${llegadas.length})`, "reservaciones") : ""}
      ${salidas.length ? pendiente(`Salidas (${salidas.length})`, "cuentas") : ""}
      ${revision.length ? pendiente(`Limpieza por revisar (${revision.length})`, "limpieza") : ""}
      ${pendientes.length ? pendiente(`Cuentas con saldo (${pendientes.length})`, "cuentas") : ""}
    </div>
    ${pisos.map((grupo) => `<h2 class="text-xl mb-2">${escapeHtml(grupo.piso)}</h2><div class="hotel-grid mb-4">${grupo.habitaciones.map((item) => tarjetaHabitacion(item)).join("")}</div>`).join("") || `<p class="gm-empty">No hay habitaciones configuradas.</p>`}
  `;
};

const fechasDisponibilidad = () => {
  const datos = state.disponibilidad;
  const entrada = datos.entrada || hoy();
  return resolverFechasEstadia({
    modo: datos.modo || "noches",
    entrada,
    noches: Number(datos.noches || 1),
    salida: datos.salida
  });
};

const habitacionesConsulta = (fechas) => {
  const filtros = state.disponibilidad;
  return state.habitaciones.filter((item) => {
    if (filtros.piso && String(item.piso || "Sin piso") !== filtros.piso) return false;
    if (filtros.tipo && String(item.tipo || "").toLowerCase() !== filtros.tipo.toLowerCase()) return false;
    if (filtros.capacidad && Number(item.capacidad || 0) < Number(filtros.capacidad)) return false;
    if (filtros.tarifa) {
      const cotizacion = tarifaParaPersonas(item, Math.max(1, Number(filtros.personas) || 1));
      if (!cotizacion.ok || cotizacion.tarifa > Number(filtros.tarifa)) return false;
    }
    return true;
  }).map((item) => ({
    item,
    estado: fechas.ok
      ? clasificarHabitacionEnIntervalo(item, {
          desde: fechas.entrada,
          hasta: fechas.salida,
          hoy: hoy(),
          estadias: state.estadias,
          reservaciones: state.reservaciones
        })
      : "disponible"
  }));
};

const contextoDisponibilidad = () => ({
  ...contexto(),
  personas: Math.max(1, Number(state.disponibilidad.personas) || 1),
  tarifasPorTipo: state.config?.tarifasPorTipo || {}
});

const textoTarifasConfiguradas = (habitacion) => {
  const mapa = habitacion?.tarifasPorPersonas;
  const partes = mapa && typeof mapa === "object"
    ? Object.keys(mapa)
        .map((clave) => Number(clave))
        .filter((cantidad) => Number.isInteger(cantidad) && cantidad > 0 && Number.isFinite(Number(mapa[String(cantidad)])))
        .sort((a, b) => a - b)
        .map((cantidad) => `${cantidad}: ${formatCurrency(mapa[String(cantidad)])}`)
    : [];
  if (partes.length) return partes.join(" · ");
  const referencia = Number(habitacion?.tarifa) > 0 ? ` Referencia anterior ${formatCurrency(habitacion.tarifa)}.` : "";
  return `Sin precio por cantidad.${referencia}`;
};

const htmlCamposTarifa = (mapa = {}) => {
  const campos = [];
  for (let cantidad = 1; cantidad <= 8; cantidad += 1) {
    const valor = mapa?.[String(cantidad)];
    const escrito = valor === undefined || valor === null || valor === "" ? "" : escapeHtml(String(valor));
    campos.push(
      etiquetaCampo(
        `Tarifa para ${cantidad} ${cantidad === 1 ? "persona" : "personas"}`,
        `<input name="tarifaPersona${cantidad}" type="number" min="0" step="0.01" class="input-base" value="${escrito}" placeholder="Sin precio" />`,
        "Vacío: esa cantidad no tiene precio. No se calcula multiplicando."
      )
    );
  }
  return campos.join("");
};

const tarifasDesdeFormulario = (data) => {
  const capacidad = Math.max(1, Math.floor(Number(data.capacidad) || 1));
  const mapa = {};
  for (let cantidad = 1; cantidad <= Math.min(capacidad, 8); cantidad += 1) {
    const crudo = data[`tarifaPersona${cantidad}`];
    if (crudo === undefined || crudo === "") continue;
    const numero = Number(crudo);
    if (Number.isFinite(numero) && numero >= 0) mapa[String(cantidad)] = round2(numero);
  }
  return mapa;
};

const textoTramo = (item) => {
  const noches = Number(item.noches) || 0;
  const precio = item.tarifa === null || item.tarifa === undefined ? " · falta configurar el precio" : ` · ${formatCurrency(item.tarifa)} por noche`;
  return `Hab. ${item.numero || item.habitacionNumero || "—"} del ${isoATexto(item.desde)} al ${isoATexto(item.hasta)} · ${noches} ${noches === 1 ? "noche" : "noches"}${precio}`;
};

const htmlDisponibilidad = () => {
  const fechas = fechasDisponibilidad();
  if (!fechas.ok) return `<p>${escapeHtml(fechas.error)}</p>`;
  const personas = Math.max(1, Number(state.disponibilidad.personas) || 1);
  const propuesta = proponerAlojamiento(
    habitacionesConsulta(fechas).map((fila) => fila.item),
    fechas.entrada,
    fechas.salida,
    personas,
    contextoDisponibilidad()
  );
  state.planes = propuesta.combinaciones;
  const filaHabitacion = (analisis, accion) => {
    const item = analisis.habitacion;
    const cotizacion = tarifaParaPersonas(item, personas);
    const precio = cotizacion.ok
      ? `${formatCurrency(cotizacion.tarifa)} por noche · ${personas} ${personas === 1 ? "persona" : "personas"}${analisis.cobertura === "completa" ? ` · total ${formatCurrency(totalPorNoches(cotizacion.tarifa, analisis.libres.length))}` : ""}`
      : cotizacion.motivo;
    const vistos = new Set();
    const conflictos = [];
    for (const noche of analisis.bloqueadas || []) {
      const bloqueo = noche.bloqueo;
      const clave = `${bloqueo.tipo}|${bloqueo.desde}|${bloqueo.hasta}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      conflictos.push(`${bloqueo.tipo} del ${isoATexto(bloqueo.desde)} al ${isoATexto(bloqueo.hasta)}`);
    }
    const nota = analisis.cobertura === "parcial"
      ? ` Libre ${analisis.libres.map((noche) => isoATexto(noche)).join(", ")}. Conflicto: ${conflictos.join("; ")}.`
      : "";
    return `<p>${escapeHtml(item.numero || "—")} · ${escapeHtml(item.tipo || "Sin tipo")} · piso ${escapeHtml(item.piso || "—")} · capacidad ${item.capacidad || "—"} · ${escapeHtml(precio)}${escapeHtml(nota)}${
      accion && cotizacion.ok
        ? ` <button type="button" class="btn-secondary" data-usar="${item.id}" data-accion="reserva">Reservar</button> <button type="button" class="btn-secondary" data-usar="${item.id}" data-accion="checkin">Check-in</button>`
        : ""
    }</p>`;
  };
  const seleccion = state.disponibilidad.seleccion;
  const detalle = seleccion
    ? describirBloqueo(habitacionPorId(seleccion.habitacionId), seleccion.fecha, contextoDisponibilidad())
    : null;
  const dias = propuesta.noches.length ? propuesta.noches : [fechas.entrada];
  const calendario = `<div class="gm-cal mt-4" style="grid-template-columns: 92px repeat(${dias.length}, minmax(28px, 1fr))"><b>Hab.</b>${dias.map((dia) => `<b>${isoATexto(dia).slice(0, 5)}</b>`).join("")}${habitacionesConsulta(fechas)
    .map(({ item }) => item)
    .sort((a, b) => compararNumeroHabitacion(a.numero, b.numero))
    .map(
      (item) =>
        `<b>${escapeHtml(item.numero || "—")}</b>${dias
          .map((dia) => {
            const estado = estadoOperativoHabitacion(item, { ...contexto(), fecha: dia, hoy: hoy() });
            return `<button type="button" class="gm-dia room-${estado}" data-dia="${item.id}|${dia}" title="${escapeHtml(nombreEstado(estado))}"></button>`;
          })
          .join("")}`
    )
    .join("")}</div>`;
  const alternativas = propuesta.combinaciones
    .map(
      (plan, indice) =>
        `<p>${plan.segmentos.map((item) => escapeHtml(textoTramo(item))).join(" · ")} · cambio el ${isoATexto(plan.segmentos[1].desde)} <button type="button" class="btn-secondary" data-propuesta="${indice}">Revisar alternativa</button></p>`
    )
    .join("");
  return `
    <p class="gm-help">Precios para ${personas} ${personas === 1 ? "persona" : "personas"}. Una tarifa de otra cantidad no se muestra.</p>
    <h3 class="mt-3 mb-1">Disponibles con capacidad suficiente (${propuesta.suficientes.length})</h3>
    ${propuesta.suficientes.map((item) => filaHabitacion(item, true)).join("") || "<p>Ninguna habitación cubre todas las noches y esa cantidad de huéspedes.</p>"}
    <h3 class="mt-3 mb-1">Libres, con menos capacidad (${propuesta.pequenas.length})</h3>
    ${propuesta.pequenas.map((item) => filaHabitacion(item, false)).join("") || "<p>Ninguna.</p>"}
    <h3 class="mt-3 mb-1">Disponibles solo una parte (${propuesta.parciales.length})</h3>
    ${propuesta.parciales.map((item) => filaHabitacion(item, false)).join("") || "<p>Ninguna.</p>"}
    <h3 class="mt-3 mb-1">Alternativas con cambio de habitación (${propuesta.combinaciones.length})</h3>
    ${alternativas || `<p>${propuesta.descubiertas.length ? `No hay combinación. Nadie cubre ${propuesta.descubiertas.map((noche) => isoATexto(noche)).join(", ")}.` : "No hace falta cambiar de habitación, o no hay dos habitaciones que cubran el hueco."}</p>`}
    <p class="gm-help">Una alternativa no reserva nada hasta que recepción la confirme con el cliente.</p>
    ${detalle ? `<p class="gm-resumen">Habitación ${escapeHtml(habitacionPorId(seleccion.habitacionId)?.numero || "")} · ${isoATexto(seleccion.fecha)} · ${escapeHtml(detalle.texto)}</p>` : ""}
    ${calendario}`;
};

const renderDisponibilidad = () => {
  const datos = state.disponibilidad;
  const entrada = datos.entrada || hoy();
  const pisos = [...new Set(state.habitaciones.map((item) => String(item.piso || "Sin piso")))];
  const tipos = [...new Set(state.habitaciones.map((item) => String(item.tipo || "")).filter(Boolean))];
  root().innerHTML = `
    <form id="form-disponibilidad" class="hotel-form">
      <div class="cols-2">
        ${etiquetaCampo("Modalidad", `<select name="modo" class="input-base"><option value="noches" ${datos.modo !== "fechas" ? "selected" : ""}>Por noches</option><option value="fechas" ${datos.modo === "fechas" ? "selected" : ""}>Fechas exactas</option></select>`)}
        ${etiquetaCampo("Entrada", `<input name="entrada" type="date" class="input-base" value="${escapeHtml(entrada)}" />`)}
        ${etiquetaCampo("Noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="${escapeHtml(String(datos.noches || 1))}" />`)}
        ${etiquetaCampo("Salida", `<input name="salida" type="date" class="input-base" value="${escapeHtml(datos.salida || "")}" />`, "En la modalidad por noches se calcula sola.")}
        ${etiquetaCampo("Piso", `<select name="piso" class="input-base"><option value="">Todos</option>${pisos.map((item) => `<option ${datos.piso === item ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}</select>`)}
        ${etiquetaCampo("Tipo", `<select name="tipo" class="input-base"><option value="">Todos</option>${tipos.map((item) => `<option ${datos.tipo === item ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}</select>`)}
        ${etiquetaCampo("Huéspedes", `<input name="personas" type="number" min="1" class="input-base" value="${escapeHtml(String(datos.personas || 1))}" />`, "El precio que se muestra es el de esta cantidad.")}
        ${etiquetaCampo("Capacidad mínima", `<input name="capacidad" type="number" min="1" class="input-base" value="${escapeHtml(datos.capacidad || "")}" placeholder="Sin mínimo" />`)}
        ${etiquetaCampo("Tarifa máxima", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="${escapeHtml(datos.tarifa || "")}" placeholder="Sin máximo" />`)}
      </div>
      <button type="button" class="btn-secondary" id="ver-calendario">${datos.calendario ? "Ocultar calendario" : "Ver 7 días"}</button>
    </form>
    <div id="disp-resultado" class="mt-4">${htmlDisponibilidad()}</div>
  `;
};

const renderClientes = () => {
  const q = state.busqueda.toLowerCase();
  const lista = state.clientes.filter((item) =>
    `${item.nombre} ${item.dpi || ""} ${item.telefono || ""} ${item.pasaporte || ""} ${item.nit || ""}`.toLowerCase().includes(q)
  );
  const elegido = clientePorId(state.clienteId);
  const expediente = elegido ? expedienteCliente(elegido, state) : null;
  const sueltos = contactosSinExpediente(state.busqueda, state);
  root().innerHTML = `
    ${tarjeta(
      "Expediente",
      `<form id="form-cliente" class="hotel-form">
        <p class="text-sm">Solo el nombre es obligatorio.</p>
        ${etiquetaCampo("Nombre", `<input name="nombre" class="input-base" required value="${escapeHtml(elegido?.nombre || state.borradorContacto?.nombre || "")}" placeholder="Ejemplo: Ana Pérez" />`)}
        <details class="gm-fold" ${elegido ? "open" : ""}>
          <summary>Documento y contacto</summary>
          <div class="cols-2 mt-3">
          ${etiquetaCampo("Nombre completo", `<input name="nombreCompleto" class="input-base" value="${escapeHtml(elegido?.nombreCompleto || "")}" />`)}
          ${etiquetaCampo("Tipo de documento", `<select name="tipoDocumento" class="input-base"><option value="">Sin documento por ahora</option>${["dpi", "pasaporte", "nit", "otro"].map((item) => `<option value="${item}" ${elegido?.tipoDocumento === item ? "selected" : ""}>${item.toUpperCase()}</option>`).join("")}</select>`, "Opcional. Elige el documento principal.")}
          ${etiquetaCampo("DPI", `<input name="dpi" class="input-base" inputmode="numeric" value="${escapeHtml(elegido?.dpi || "")}" placeholder="Ejemplo: 1234567890101" />`, "Si ya existe, se abre ese expediente y no se crea otro.")}
          ${etiquetaCampo("Pasaporte", `<input name="pasaporte" class="input-base" value="${escapeHtml(elegido?.pasaporte || "")}" placeholder="Ejemplo: AB123456" />`)}
          ${etiquetaCampo("NIT", `<input name="nit" class="input-base" value="${escapeHtml(elegido?.nit || "")}" placeholder="Ejemplo: 1234567-8" />`)}
          ${etiquetaCampo("Teléfono", `<input name="telefono" class="input-base" inputmode="tel" value="${escapeHtml(elegido?.telefono || state.borradorContacto?.telefono || "")}" placeholder="Ejemplo: 55551234" />`)}
          ${etiquetaCampo("WhatsApp", `<input name="whatsapp" class="input-base" inputmode="tel" value="${escapeHtml(elegido?.whatsapp || "")}" placeholder="Ejemplo: 55551234" />`)}
          ${etiquetaCampo("Correo", `<input name="correo" type="email" class="input-base" value="${escapeHtml(elegido?.correo || "")}" placeholder="Ejemplo: ana@correo.com" />`)}
          ${etiquetaCampo("Lugar de procedencia", `<input name="procedencia" class="input-base" value="${escapeHtml(elegido?.procedencia || "")}" placeholder="Ejemplo: Antigua Guatemala" />`)}
          ${etiquetaCampo("Fecha de nacimiento", `<input name="fechaNacimiento" type="date" class="input-base" value="${escapeHtml(elegido?.fechaNacimiento || "")}" />`)}
          ${etiquetaCampo("Dirección", `<input name="direccion" class="input-base" value="${escapeHtml(elegido?.direccion || "")}" />`)}
          ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base">${escapeHtml(elegido?.observaciones || "")}</textarea>`, "Una observación no crea una deuda.")}
          </div>
        </details>
        <div class="flex flex-wrap gap-2">
          <button class="btn-primary" type="submit">${elegido ? "Guardar cambios" : "Crear expediente"}</button>
          <button class="btn-secondary" type="button" id="cliente-nuevo">Nuevo</button>
          ${elegido ? `<button class="btn-secondary" type="button" id="cliente-activo" data-activo="${elegido.activo === false ? "1" : "0"}">${elegido.activo === false ? "Reactivar" : "Desactivar"}</button>` : ""}
        </div>
      </form>`
    )}
    ${etiquetaCampo("Buscar expediente", `<input id="buscar-cliente" class="input-base" value="${escapeHtml(state.busqueda)}" placeholder="Nombre, DPI o teléfono" />`, "Toca una fila para abrir el historial.")}
    <div class="table-scroll-wrap">
      <table class="hotel-table">
        <thead><tr><th>Nombre</th><th>Documento</th><th>Teléfono</th><th>Estado</th></tr></thead>
        <tbody>
          ${lista
            .map(
              (item) => `<tr data-cliente="${item.id}" class="cursor-pointer">
                <td>${escapeHtml(item.nombre)}</td>
                <td>${escapeHtml(item.dpi || item.pasaporte || item.nit || "—")}</td>
                <td>${escapeHtml(item.telefono || item.whatsapp || "—")}</td>
                <td>${item.activo === false ? "Inactivo" : "Activo"}</td>
              </tr>`
            )
            .join("") || `<tr><td colspan="4">Sin clientes.</td></tr>`}
        </tbody>
      </table>
    </div>
    ${sueltos.length ? tarjeta("Reservaciones sin expediente", sueltos.map((item) => `<p>${escapeHtml(item.contactoNombre || item.clienteNombre || "Sin nombre")} · ${escapeHtml(item.contactoTelefono || "sin celular")} · ${escapeHtml(item.numero || "")} <button type="button" class="btn-secondary" data-usar-contacto="${item.id}">Usar estos datos</button></p>`).join("") + `<p class="gm-help">Esto no crea un cliente. Solo llena el formulario para que recepción decida guardarlo.</p>`) : ""}
    ${
      elegido && expediente
        ? tarjeta(
            `Antecedentes de ${escapeHtml(elegido.nombre)}`,
            `${expediente.alertas.map((item) => `<p>${escapeHtml(item.texto)} La alerta no impide reservar.</p>`).join("") || "<p>Sin alertas.</p>"}
            <h3 class="mt-3">Reservas</h3>
            ${expediente.reservas.map((item) => `<p>${escapeHtml(item.numero || "")} · ${isoATexto(item.fechaEntrada)} · ${escapeHtml(item.estado || "")}</p>`).join("") || "<p>Sin reservas vinculadas.</p>"}
            <h3 class="mt-3">Estadías</h3>
            ${expediente.hospedajes.map((item) => `<p>${escapeHtml(item.numero || "")} · hab. ${escapeHtml(item.habitacionNumero || "")} · ${isoATexto(item.fechaEntrada)} · ${escapeHtml(item.estado || "")}</p>`).join("") || "<p>Sin estadías vinculadas.</p>"}
            <h3 class="mt-3">Deudas con cargos registrados</h3>
            ${expediente.deudas.map((item) => `<p>${escapeHtml(item.numero)} · ${formatCurrency(item.saldo)} · ${item.movimientos} movimientos</p>`).join("") || "<p>Sin saldo pendiente respaldado.</p>"}
            ${expediente.observaciones ? `<h3 class="mt-3">Observaciones</h3><p>${escapeHtml(expediente.observaciones)}</p>` : ""}`
          )
        : ""
    }
    ${
      elegido
        ? tarjeta(
            "Incidentes",
            `${(elegido.incidencias || []).map((item) => `<p>${escapeHtml(item.fecha || "")} · ${escapeHtml(item.tipo || "otro")} · ${escapeHtml(item.estado)} · ${escapeHtml(item.motivo)} — ${escapeHtml(item.descripcion)} · registró ${escapeHtml(item.usuarioNombre || "—")}${item.resolucion ? ` · resolución: ${escapeHtml(item.resolucion)}` : ""}${["resuelta", "descartada"].includes(item.estado) ? "" : ` <button type="button" class="btn-secondary" data-resolver-incidencia="${item.id}">Marcar resuelto</button>`}</p>`).join("") || "<p>Sin incidentes. No se etiqueta a la persona.</p>"}
            <form id="form-incidencia" class="hotel-form mt-3">
              ${etiquetaCampo("Tipo", `<select name="tipo" class="input-base"><option value="dano">Daño</option><option value="objeto_olvidado">Objeto olvidado</option><option value="reclamo">Reclamo</option><option value="otro">Otro</option></select>`)}
              ${etiquetaCampo("Motivo", `<input name="motivo" class="input-base" required placeholder="Ejemplo: daño en la habitación" />`)}
              ${etiquetaCampo("Descripción", `<textarea name="descripcion" class="input-base" required placeholder="Qué ocurrió, cuándo y quién lo vio"></textarea>`)}
              ${etiquetaCampo("Monto relacionado", `<input name="monto" type="number" min="0" step="0.01" class="input-base" placeholder="0 si no hay monto" />`, "Este monto documenta el incidente. No se cobra solo por escribirlo.")}
              <button class="btn-secondary" type="submit">Registrar incidente en el expediente</button>
            </form>`
          )
        : ""
    }
  `;
};

const renderHabitaciones = () => {
  const lista = [...state.habitaciones].sort((a, b) => compararNumeroHabitacion(a.numero, b.numero));
  const edicion = state.habitacionEdicion || {};
  root().innerHTML = `
    ${tarjeta(
      edicion.id ? `Tarifas de la habitación ${edicion.numero || ""}` : "Habitación",
      `<form id="form-hab" class="hotel-form">
        ${edicion.id ? `<p class="gm-help">Configura el precio de cada cantidad. Las reservas ya confirmadas no cambian.</p>` : ""}
        <div class="cols-2">
          ${etiquetaCampo("Número de habitación", `<input name="numero" class="input-base" required placeholder="Ejemplo: 105" value="${escapeHtml(edicion.numero || "")}" />`, "Es el identificador que verá recepción.")}
          ${etiquetaCampo("Nombre o descripción", `<input name="descripcion" class="input-base" placeholder="Ejemplo: vista al jardín" value="${escapeHtml(edicion.descripcion || "")}" />`)}
          ${etiquetaCampo("Piso", `<input name="piso" class="input-base" placeholder="Ejemplo: 1" value="${escapeHtml(edicion.piso || "")}" />`, "El plano agrupa las habitaciones por este dato.")}
          ${etiquetaCampo("Tipo", `<input name="tipo" class="input-base" value="${escapeHtml(edicion.tipo || "Estándar")}" placeholder="Ejemplo: doble" />`, "Si no hay tarifa propia, puede heredar la tarifa de este tipo.")}
          ${etiquetaCampo("Capacidad máxima", `<input name="capacidad" type="number" min="1" class="input-base" value="${escapeHtml(String(edicion.capacidad || 2))}" />`, "Se guarda un precio distinto por cada cantidad, hasta esta capacidad.")}
        </div>
        ${esAdmin() ? `<div class="cols-2">${htmlCamposTarifa(edicion.tarifasPorPersonas || {})}</div>` : `<p class="gm-help">Las tarifas por cantidad de personas las configura administración.</p>`}
        <details class="gm-fold"><summary>Tarifa de referencia y notas</summary>
          <div class="hotel-form mt-3">
          ${etiquetaCampo("Tarifa de referencia", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="${escapeHtml(String(edicion.tarifa ?? 0))}" />`, "No se usa al reservar si existe el precio de esa cantidad. Las reservas ya hechas conservan su tarifa.")}
          ${etiquetaCampo("Tarifa personalizada", `<input name="tarifaPersonalizada" type="number" min="0" step="0.01" class="input-base" placeholder="Vacío si usa la tarifa de referencia" />`)}
          ${etiquetaCampo("Estado inicial", `<select name="estado" class="input-base"><option value="disponible" ${edicion.estado === "disponible" || !edicion.estado ? "selected" : ""}>Disponible</option><option value="limpieza" ${edicion.estado === "limpieza" ? "selected" : ""}>En limpieza</option><option value="mantenimiento" ${edicion.estado === "mantenimiento" ? "selected" : ""}>En mantenimiento</option><option value="ocupada" ${edicion.estado === "ocupada" ? "selected" : ""}>Ocupada</option><option value="reservada" ${edicion.estado === "reservada" ? "selected" : ""}>Reservada</option></select>`)}
          ${etiquetaCampo("Características", `<input name="caracteristicas" class="input-base" placeholder="Ejemplo: dos camas" />`)}
          ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base"></textarea>`)}
          </div>
        </details>
        <button class="btn-primary" type="submit">${edicion.id ? "Guardar tarifas" : "Guardar habitación"}</button>
        ${edicion.id ? `<button class="btn-secondary" type="button" id="cancelar-edicion-hab">Volver a la reservación</button>` : ""}
      </form>`
    )}
    <div class="table-scroll-wrap"><table class="hotel-table"><thead><tr><th>Número</th><th>Tipo</th><th>Estado real</th><th>Tarifas por cantidad</th><th>Capacidad</th></tr></thead>
      <tbody>${lista
        .map(
          (item) => `<tr><td>${escapeHtml(item.numero)}</td><td>${escapeHtml(item.tipo || "—")}</td><td>${escapeHtml(nombreEstado(ocupacion(item)))}</td><td>${escapeHtml(textoTarifasConfiguradas(item))}</td><td>${item.capacidad || "—"}</td></tr>`
        )
        .join("")}</tbody></table></div>
  `;
};

const fechasReserva = () => {
  const datos = state.reservaForm;
  const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
  if (plan) return { ok: true, entrada: plan.segmentos[0].desde, salida: plan.segmentos.at(-1).hasta, noches: plan.segmentos.reduce((suma, item) => suma + item.noches, 0) };
  return resolverFechasEstadia({
    modo: datos.modo || "noches",
    entrada: datos.entrada || state.precheck?.entrada || hoy(),
    noches: Number(datos.noches || state.precheck?.noches || 1),
    salida: datos.salida || state.precheck?.salida
  });
};

const cotizacionReserva = (habitacion, personas, noches) => {
  const cotizacion = tarifaParaPersonas(habitacion, personas);
  if (!cotizacion.ok) return { ok: false, motivo: cotizacion.motivo, tarifa: null, total: null };
  return { ok: true, motivo: "", tarifa: cotizacion.tarifa, total: totalPorNoches(cotizacion.tarifa, noches) };
};

const tarjetaResultado = (analisis, personas, noches) => {
  const item = analisis.habitacion;
  const precio = cotizacionReserva(item, personas, analisis.cobertura === "completa" ? noches : analisis.libres.length);
  const seleccionada = state.seleccionReserva?.habitacionId === item.id ? " seleccionada" : "";
  const estado = analisis.cobertura === "completa" ? (analisis.cabe ? "Disponible" : `Capacidad ${analisis.capacidad}`) : "Solo parte de la estancia";
  if (!precio.ok) {
    return `<article class="reserva-opcion">
      <strong>Hab. ${escapeHtml(item.numero || "—")}</strong>
      <span>${escapeHtml(item.tipo || "Sin tipo")} · Capacidad ${analisis.capacidad || item.capacidad || "—"}</span>
      <span class="aviso">${escapeHtml(precio.motivo)}</span>
      <span>${escapeHtml(estado)}</span>
      ${esAdmin() ? `<button type="button" class="btn-secondary" data-configurar-tarifa="${item.id}">Configurar esta tarifa</button>` : `<span>Administración puede configurarla en Habitaciones.</span>`}
    </article>`;
  }
  return `<button type="button" class="reserva-opcion${seleccionada}" data-elegir-hab="${item.id}">
    <strong>Hab. ${escapeHtml(item.numero || "—")}</strong>
    <span>${escapeHtml(item.tipo || "Sin tipo")} · Capacidad ${analisis.capacidad || item.capacidad || "—"}</span>
    <span class="precio">${formatCurrency(precio.tarifa)} por noche</span>
    <span>Total ${formatCurrency(precio.total)} · ${noches} ${noches === 1 ? "noche" : "noches"} · ${personas} ${personas === 1 ? "persona" : "personas"}</span>
    <span>${escapeHtml(estado)}</span>
  </button>`;
};

const htmlAlternativasReserva = (alojamiento, fechas, personas) => {
  const grupos = (alojamiento.grupos || [])
    .map((grupo, indice) => {
      const faltante = grupo.habitaciones.find((item) => item.tarifa == null);
      const seleccionada = state.seleccionReserva?.habitaciones?.map((item) => item.habitacionId).join(",") === grupo.habitaciones.map((item) => item.habitacionId).join(",");
      const texto = grupo.habitaciones
        .map((item) => `Hab. ${item.numero} · ${item.personas} ${item.personas === 1 ? "persona" : "personas"} · ${item.tarifa == null ? "falta el precio" : formatCurrency(item.tarifa)}`)
        .join(" + ");
      const total = faltante
        ? faltante.tarifaMotivo || "Falta configurar el precio."
        : formatCurrency(round2(grupo.habitaciones.reduce((suma, item) => suma + totalPorNoches(item.tarifa, fechas.noches), 0)));
      if (faltante) return `<article class="reserva-opcion"><span>${escapeHtml(texto)}</span><span class="aviso">${escapeHtml(String(total))}</span></article>`;
      return `<button type="button" class="reserva-opcion${seleccionada ? " seleccionada" : ""}" data-elegir-grupo="${indice}">
        <strong>Varias habitaciones</strong>
        <span>${escapeHtml(texto)}</span>
        <span class="precio">Total ${escapeHtml(String(total))}</span>
        <span>${grupo.capacidad} personas en total</span>
      </button>`;
    })
    .join("");
  const cambios = (alojamiento.combinaciones || [])
    .map((item, indice) => {
      const falta = item.segmentos.some((tramo) => tramo.tarifa == null);
      const total = falta ? null : round2(item.segmentos.reduce((suma, tramo) => suma + totalPorNoches(tramo.tarifa, tramo.noches), 0));
      return `<button type="button" class="reserva-opcion${state.propuesta === item ? " seleccionada" : ""}" data-propuesta="${indice}">
        <strong>Cambio durante la estancia</strong>
        <span>${item.segmentos.map((tramo) => escapeHtml(textoTramo(tramo))).join(" · ")}</span>
        <span class="precio">${falta ? "Falta configurar un precio" : `Total ${formatCurrency(total)}`}</span>
      </button>`;
    })
    .join("");
  const fechasCercanas = alojamiento.suficientes.length
    ? ""
    : alternativasDeFecha(state.habitaciones, fechas.entrada, fechas.salida, personas, contextoDisponibilidad())
        .map(
          (opcion) => `<button type="button" class="reserva-opcion" data-usar-fechas="${opcion.entrada}|${opcion.salida}">
            <strong>Otras fechas</strong>
            <span>Del ${isoATexto(opcion.entrada)} al ${isoATexto(opcion.salida)} · ${opcion.noches} noches</span>
            <span>${opcion.disponibles} ${opcion.disponibles === 1 ? "habitación libre" : "habitaciones libres"}: ${escapeHtml(opcion.numeros.join(", "))}</span>
          </button>`
        )
        .join("");
  const pequenas = alojamiento.pequenas.map((item) => tarjetaResultado(item, personas, fechas.noches)).join("");
  const parciales = alojamiento.parciales
    .map((item) => {
      const libres = item.libres.map((noche) => isoATexto(noche)).join(", ");
      return `<article class="reserva-opcion"><strong>Hab. ${escapeHtml(item.habitacion.numero || "—")}</strong><span>Libre solo: ${escapeHtml(libres || "—")}</span><span>Para toda la estancia hace falta un cambio de habitación.</span></article>`;
    })
    .join("");
  return { grupos, cambios, fechasCercanas, pequenas, parciales };
};

const htmlResultadosReserva = () => {
  const fechas = fechasReserva();
  if (!fechas.ok) return `<p class="gm-aviso">${escapeHtml(fechas.error)}</p>`;
  const personas = Math.max(1, Number(state.reservaForm.personas || 1));
  const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
  if (plan) {
    const faltaPrecio = plan.segmentos.some((item) => item.tarifa == null);
    const total = faltaPrecio ? null : round2(plan.segmentos.reduce((suma, item) => suma + totalPorNoches(item.tarifa, item.noches), 0));
    return `<article class="reserva-opcion seleccionada">
      <strong>Cambio durante la estancia</strong>
      ${plan.segmentos.map((item) => `<span>${escapeHtml(textoTramo(item))}</span>`).join("")}
      <span class="precio">${faltaPrecio ? "Falta configurar el precio de un tramo." : `Total ${formatCurrency(total)}`}</span>
      <button type="button" class="btn-secondary" data-descartar-propuesta="1">Elegir otra opción</button>
    </article>`;
  }
  const alojamiento = proponerAlojamiento(state.habitaciones, fechas.entrada, fechas.salida, personas, contextoDisponibilidad());
  state.alojamiento = alojamiento;
  state.planes = alojamiento.combinaciones;
  const directas = alojamiento.suficientes.map((item) => tarjetaResultado(item, personas, fechas.noches)).join("");
  const alternativas = htmlAlternativasReserva(alojamiento, fechas, personas);
  const hayAlternativa = alternativas.grupos || alternativas.cambios || alternativas.fechasCercanas || alternativas.pequenas || alternativas.parciales;
  const abiertas = directas
    ? `<div class="gm-resultados">${directas}</div>`
    : `<p class="gm-aviso">No hay una habitación libre todas esas noches para ${personas} ${personas === 1 ? "persona" : "personas"}.</p>${hayAlternativa ? `<div class="gm-resultados">${alternativas.fechasCercanas}${alternativas.cambios}${alternativas.grupos}${alternativas.pequenas}${alternativas.parciales}</div>` : `<p>Prueba otras fechas. En los tres días cercanos tampoco hay una habitación con capacidad y precio.</p>`}`;
  const elegida = Boolean(state.seleccionReserva?.habitacionId || state.seleccionReserva?.habitaciones?.length || state.propuesta);
  const extra = directas && hayAlternativa && !elegida
    ? `<details class="gm-fold" ${state.modoReserva === "detallado" ? "open" : ""}><summary>Más opciones</summary><div class="gm-resultados mt-3">${alternativas.grupos}${alternativas.cambios}${alternativas.pequenas}${alternativas.parciales}</div></details>`
    : "";
  return `${abiertas}${extra}`;
};

const htmlResumenReserva = () => {
  const fechas = fechasReserva();
  if (!fechas.ok) return `<p>${escapeHtml(fechas.error)}</p>`;
  const personas = Math.max(1, Number(state.reservaForm.personas || 1));
  const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
  const grupo = !plan && state.seleccionReserva?.habitaciones?.length > 1 ? state.seleccionReserva.habitaciones : null;
  const habitacion = habitacionPorId(state.seleccionReserva?.habitacionId || "");
  let titulo = "Elige una habitación";
  let precio = "";
  if (plan) {
    const total = round2(plan.segmentos.reduce((suma, item) => suma + totalPorNoches(item.tarifa, item.noches), 0));
    titulo = plan.segmentos.map((item) => `Hab. ${item.numero || item.habitacionNumero}`).join(" y luego ");
    precio = `Total ${formatCurrency(total)}`;
  } else if (grupo) {
    const total = round2(grupo.reduce((suma, item) => suma + totalPorNoches(item.tarifa, fechas.noches), 0));
    titulo = grupo.map((item) => `Hab. ${item.numero || item.habitacionNumero}`).join(" + ");
    precio = `Total ${formatCurrency(total)}`;
  } else if (habitacion) {
    const cotizacion = cotizacionReserva(habitacion, personas, fechas.noches);
    titulo = `Habitación ${habitacion.numero || "—"} · ${habitacion.tipo || "Sin tipo"}`;
    precio = cotizacion.ok ? `${formatCurrency(cotizacion.tarifa)} por noche · total ${formatCurrency(cotizacion.total)}` : cotizacion.motivo;
  }
  const anticipo = Number(state.reservaForm.anticipo || 0);
  return `<p><strong>${escapeHtml(titulo)}</strong></p>
    <p>${isoATexto(fechas.entrada)} → ${isoATexto(fechas.salida)} · ${fechas.noches} ${fechas.noches === 1 ? "noche" : "noches"}</p>
    <p>${personas} ${personas === 1 ? "persona" : "personas"} · ${escapeHtml(precio)}</p>
    <p>${anticipo > 0 ? `Anticipo ${formatCurrency(anticipo)}` : "Sin anticipo"}</p>
    ${state.reservaForm.prepararRecordatorio ? "<p>Se preparará un recordatorio con estos datos. WhatsApp no se marca como enviado.</p>" : ""}
    ${state.reservaForm.contactoNombre ? `<p>${escapeHtml(state.reservaForm.contactoNombre)} · ${escapeHtml(state.reservaForm.contactoTelefono || "")}</p>` : ""}`;
};

const htmlAlternativasSeleccion = () => {
  if (state.propuesta?.segmentos?.length > 1) return "";
  if (!state.alojamiento?.suficientes?.length) return "";
  const fechas = fechasReserva();
  if (!fechas.ok) return "";
  const personas = Math.max(1, Number(state.reservaForm.personas || 1));
  const alternativas = htmlAlternativasReserva(state.alojamiento, fechas, personas);
  const html = `${alternativas.grupos}${alternativas.cambios}${alternativas.pequenas}${alternativas.parciales}`;
  return html ? `<div class="gm-resultados">${html}</div>` : "";
};

const htmlDatosReserva = () => {
  const datos = state.reservaForm;
  const detallado = state.modoReserva === "detallado";
  const habitacion = habitacionPorId(state.seleccionReserva?.habitacionId || "");
  const personas = Math.max(1, Number(datos.personas || 1));
  const cotizacion = habitacion ? cotizacionReserva(habitacion, personas, fechasReserva().noches || datos.noches || 1) : null;
  const tarifaValor = state.tarifaManual ? datos.tarifaManual ?? "" : cotizacion?.ok ? cotizacion.tarifa : "";
  const telBuscado = normalizarTelefono(datos.contactoTelefono || "");
  const conocido = telBuscado.length >= 8
    ? state.clientes.find((item) => item.activo !== false && normalizarTelefono(item.telefono || item.whatsapp) === telBuscado)
    : null;
  return `
    <div id="reserva-datos" class="gm-datos">
      ${conocido ? `<p class="gm-resumen">${escapeHtml(conocido.nombre)} ya tiene expediente. ${escapeHtml(alertaCliente(conocido, state).texto)} Puedes reservar igual. El expediente no se duplica si no marcas la casilla.</p>` : ""}
      <div class="cols-2">
        ${etiquetaCampo("Nombre del responsable", `<input name="contactoNombre" class="input-base" required placeholder="Nombre y apellido" value="${escapeHtml(datos.contactoNombre || "")}" autocomplete="name" />`)}
        ${etiquetaCampo("Celular", `<input name="contactoTelefono" class="input-base" required inputmode="tel" placeholder="55551234" value="${escapeHtml(datos.contactoTelefono || "")}" autocomplete="tel" />`)}
      </div>
      <label class="gm-check"><input type="checkbox" name="guardarCliente" ${datos.guardarCliente ? "checked" : ""} /> Guardar como cliente del hotel</label>
      ${etiquetaCampo("Anticipo, si corresponde", `<input name="anticipo" type="number" min="0" step="0.01" class="input-base" placeholder="Opcional" value="${datos.anticipo ? escapeHtml(String(datos.anticipo)) : ""}" />`)}
      <div id="reserva-resumen" class="gm-resumen">${htmlResumenReserva()}</div>
      <button class="btn-primary gm-buscar" type="submit" data-op="">Confirmar reservación</button>
      <details class="gm-fold" ${detallado ? "open" : ""}>
        <summary>Más opciones</summary>
        <div class="hotel-form mt-3">
          ${htmlAlternativasSeleccion()}
          ${etiquetaCampo("Tarifa especial", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="${tarifaValor === "" || tarifaValor === undefined ? "" : escapeHtml(String(tarifaValor))}" />`, esAdmin() ? "Vacío usa el precio de esa cantidad. Otro precio lo autoriza administración." : "El precio sale solo de la cantidad de personas.")}
          ${etiquetaCampo("Estado", `<select name="estado" class="input-base"><option value="confirmada">Confirmada</option><option value="pendiente" ${datos.estado === "pendiente" ? "selected" : ""}>Pendiente</option></select>`)}
          ${etiquetaCampo("Método del anticipo", `<select name="metodo" class="input-base">${opcionesMetodo(datos.metodo || "efectivo")}</select>`)}
          ${etiquetaCampo("Acompañantes", `<textarea name="acompanantes" class="input-base" placeholder="Un nombre por línea">${escapeHtml(datos.acompanantes || "")}</textarea>`)}
          ${etiquetaCampo("Observaciones y solicitud especial", `<textarea name="observaciones" class="input-base">${escapeHtml(datos.observaciones || "")}</textarea>`)}
          <label class="gm-check"><input type="checkbox" name="prepararRecordatorio" ${datos.prepararRecordatorio ? "checked" : ""} /> Preparar recordatorio de esta reservación</label>
          <div id="campos-recordatorio-reserva" ${datos.prepararRecordatorio ? "" : "hidden"}>
            ${etiquetaCampo("Tipo", `<select name="tipoRecordatorio" class="input-base">${[
              ["confirmacion_reserva", "Confirmación"],
              ["recordatorio_reserva", "Recordatorio de llegada"],
              ["llegada", "Confirmar llegada"],
              ["anticipo", "Anticipo"],
              ["personalizado", "Mensaje libre"]
            ].map(([id, texto]) => `<option value="${id}" ${(datos.tipoRecordatorio || "confirmacion_reserva") === id ? "selected" : ""}>${texto}</option>`).join("")}</select>`)}
            ${etiquetaCampo("Cuándo", `<select name="cuandoRecordatorio" class="input-base"><option value="ahora" ${datos.cuandoRecordatorio !== "despues" ? "selected" : ""}>Abrir WhatsApp al confirmar</option><option value="despues" ${datos.cuandoRecordatorio === "despues" ? "selected" : ""}>Guardar para después</option></select>`)}
            <div class="cols-2">
              ${etiquetaCampo("Fecha del recordatorio", `<input name="fechaRecordatorio" type="date" class="input-base" value="${escapeHtml(datos.fechaRecordatorio || datos.entrada || "")}" />`)}
              ${etiquetaCampo("Hora", `<input name="horaRecordatorio" type="time" class="input-base" value="${escapeHtml(datos.horaRecordatorio || "09:00")}" />`)}
            </div>
            ${etiquetaCampo("Mensaje", `<textarea name="mensajeRecordatorio" class="input-base">${escapeHtml(state.mensajeRecordatorioManual ? datos.mensajeRecordatorio || "" : mensajeDeLaReserva(datos.tipoRecordatorio || "confirmacion_reserva"))}</textarea>`, "Usa el nombre, el celular y las fechas de esta reservación. Puedes corregirlo.")}
          </div>
          <p class="gm-help">Si el grupo supera la capacidad, al confirmar se pide la autorización de administración. Una alternativa no se aplica sola. El recordatorio no se envía solo.</p>
        </div>
      </details>
    </div>`;
};

const renderReservaciones = () => {
  const activas = state.reservaciones.filter((item) => ["pendiente", "confirmada"].includes(item.estado));
  const preReserva = state.precheck;
  const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
  const datos = state.reservaForm;
  const detallado = state.modoReserva === "detallado";
  const entrada = plan?.segmentos?.[0]?.desde || datos.entrada || preReserva?.entrada || hoy();
  const noches = plan ? plan.segmentos.reduce((suma, item) => suma + item.noches, 0) : datos.noches || preReserva?.noches || 1;
  const salida = plan?.segmentos?.at(-1)?.hasta || datos.salida || preReserva?.salida || "";
  const busco = state.reservaPaso !== "buscar";
  const elegida = Boolean(plan || state.seleccionReserva?.habitacionId || state.seleccionReserva?.habitaciones?.length);
  root().innerHTML = `
    <section class="gm-reserva">
      <div class="gm-modo">
        <button type="button" class="${detallado ? "btn-secondary" : "btn-primary"}" data-modo-reserva="rapido">Rápido</button>
        <button type="button" class="${detallado ? "btn-primary" : "btn-secondary"}" data-modo-reserva="detallado">Detallado</button>
      </div>
      <form id="form-reserva" class="hotel-form">
        <div class="cols-2">
          ${etiquetaCampo("Entrada", `<input name="fechaEntrada" type="date" class="input-base" required value="${escapeHtml(entrada)}" ${plan ? "readonly" : ""} />`)}
          ${etiquetaCampo("Noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="${noches}" ${plan ? "readonly" : ""} />`)}
          ${etiquetaCampo("Salida", `<input name="fechaSalida" type="date" class="input-base" value="${escapeHtml(salida)}" ${plan ? "readonly" : ""} />`)}
          ${etiquetaCampo("Personas", `<input name="cantidadHuespedes" type="number" min="1" class="input-base" value="${datos.personas || 1}" />`)}
        </div>
        <p class="gm-help">La salida se calcula con las noches. Si escribes la salida, se usan esas fechas.</p>
        <button type="button" class="btn-primary gm-buscar" id="buscar-habitaciones">Buscar habitaciones</button>
        <div id="reserva-resultados">${busco ? htmlResultadosReserva() : ""}</div>
        ${busco && elegida ? htmlDatosReserva() : ""}
      </form>
      <details class="gm-fold" ${detallado ? "open" : ""}>
        <summary>Reservaciones registradas (${state.reservaciones.length})</summary>
        <div class="table-scroll-wrap mt-3"><table class="hotel-table"><thead><tr><th>Número</th><th>Cliente</th><th>Habitación</th><th>Fechas</th><th>Estado</th><th></th></tr></thead>
      <tbody>${state.reservaciones
        .map(
          (item) => `<tr>
            <td>${escapeHtml(item.numero || "")}</td>
            <td>${escapeHtml(item.clienteNombre || "")}</td>
            <td>${escapeHtml(item.habitacionNumero || "")}</td>
            <td>${isoATexto(item.fechaEntrada)} → ${isoATexto(item.fechaSalida)}</td>
            <td>${escapeHtml(item.estado || "")}</td>
            <td>${
              item.estado === "confirmada"
                ? `<button class="btn-primary" type="button" data-convertir="${item.id}">Realizar check-in</button> <button class="btn-secondary" type="button" data-recordatorio-reserva="${item.id}">Recordatorio</button>`
                : item.estado === "pendiente"
                  ? `<button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="confirmada">Confirmar</button> <button class="btn-secondary" type="button" data-recordatorio-reserva="${item.id}">Recordatorio</button>`
                  : ""
            }${
              activas.some((reserva) => reserva.id === item.id)
                ? `<details class="gm-fold"><summary>Más</summary>
                   <button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="no_presentada">No presentada</button>
                   <button class="btn-danger" type="button" data-reserva="${item.id}" data-estado-reserva="cancelada">Cancelar</button>
                   <form id="form-personas-reserva" class="hotel-form mt-2" data-reserva-id="${item.id}">
                     ${etiquetaCampo("Nueva cantidad de huéspedes", `<input name="cantidad" type="number" min="1" class="input-base" value="${item.cantidadHuespedes || 1}" />`, "Muestra el precio anterior y el nuevo antes de guardar. El anticipo no cambia.")}
                     <button class="btn-secondary" type="submit">Revisar cambio de huéspedes</button>
                   </form>
                   </details>`
                : ""
            }</td>
          </tr>`
        )
        .join("")}</tbody></table></div>
      </details>
    </section>
  `;
};

const resumenReserva = (reserva) => {
  const cliente = clientePorId(reserva.clienteId);
  const habitacion = habitacionPorId(reserva.habitacionId);
  const noches = nochesEntre(reserva.fechaEntrada, reserva.fechaSalida) || reserva.noches || 0;
  const acompanantes = (reserva.huespedesAdicionales || []).map((item) => item.nombre).filter(Boolean);
  const documento = cliente?.dpi || cliente?.pasaporte || cliente?.nit || "Sin documento";
  return `
    <div class="gm-resumen">
      <p><strong>${escapeHtml(reserva.numero || "Reservación")}</strong> · ${escapeHtml(reserva.estado)}</p>
      <p>${escapeHtml(reserva.contactoNombre || reserva.clienteNombre || cliente?.nombre || "Huésped")} · ${escapeHtml(reserva.contactoTelefono || cliente?.telefono || "Sin celular")}</p>
      <p>${escapeHtml(documento)}${reserva.clienteId ? "" : " · Sin cliente permanente"}</p>
      <p>Habitación ${escapeHtml(reserva.habitacionNumero || habitacion?.numero || "—")} · piso ${escapeHtml(habitacion?.piso || "—")}</p>
      ${(reserva.segmentos || []).length > 1 ? reserva.segmentos.map((item) => `<p>Luego hab. ${escapeHtml(item.habitacionNumero || "")} del ${isoATexto(item.desde)} al ${isoATexto(item.hasta)}</p>`).join("") : ""}
      <p>Entrada ${isoATexto(reserva.fechaEntrada)} · Salida ${isoATexto(reserva.fechaSalida)} · ${noches} ${noches === 1 ? "noche" : "noches"}</p>
      <p>${reserva.cantidadHuespedes || 1} personas${acompanantes.length ? ` · Acompañantes: ${escapeHtml(acompanantes.join(", "))}` : " · Sin acompañantes"}</p>
      <p>Tarifa aplicada ${formatCurrency(reserva.tarifa || 0)} · ${reserva.cantidadHuespedes || 1} huéspedes · Anticipo ${formatCurrency(reserva.anticipoMonto || 0)}</p>
      ${reserva.observaciones ? `<p>${escapeHtml(reserva.observaciones)}</p>` : ""}
    </div>`;
};

const renderCheckin = () => {
  const reservaId = new URLSearchParams(location.hash.slice(1)).get("reserva") || "";
  const reserva = state.reservaciones.find((item) => item.id === reservaId);
  const pre = !reserva ? state.precheck : null;
  if (reserva && !state.editarCheckin) {
    root().innerHTML = `
      <h2 class="text-2xl mb-3">Check-in de ${escapeHtml(reserva.numero || "la reservación")}</h2>
      ${resumenReserva(reserva)}
      <div class="flex flex-wrap gap-2 mt-4">
        ${reserva.clienteId ? "" : `<label class="gm-field"><span><input type="checkbox" id="guardar-cliente-checkin" /> Guardar como cliente del hotel</span><small class="gm-help">Si no lo marcas, el check-in usa el nombre y el celular de la reservación y no crea un expediente.</small></label>`}
        <button type="button" class="btn-primary" data-confirmar-reserva="${reserva.id}">Realizar check-in</button>
        <button type="button" class="btn-secondary" data-modificar-checkin="1">Modificar datos</button>
      </div>`;
    return;
  }
  const habitacionInicial = reserva?.habitacionId || pre?.habitacionId || state.habitacionSeleccionada || "";
  const entrada = reserva?.fechaEntrada || pre?.entrada || hoy();
  const salida = reserva?.fechaSalida || pre?.salida || "";
  const noches = reserva ? nochesEntre(reserva.fechaEntrada, reserva.fechaSalida) || 1 : pre?.noches || 1;
  root().innerHTML = `
    <form id="form-checkin" class="hotel-form">
      ${reserva ? `<p>Estás modificando la reservación ${escapeHtml(reserva.numero || "")}. Si no cambias nada, el check-in usa los datos guardados.</p>${resumenReserva(reserva)}` : ""}
      <input name="reservacionId" type="hidden" value="${escapeHtml(reservaId)}" />
      <div class="cols-2">
        ${etiquetaCampo("Nombre", `<input name="contactoNombre" class="input-base" required value="${escapeHtml(reserva?.contactoNombre || reserva?.clienteNombre || "")}" />`, "Sale de la reservación. No hace falta escribirlo otra vez.")}
        ${etiquetaCampo("Celular", `<input name="contactoTelefono" class="input-base" required value="${escapeHtml(reserva?.contactoTelefono || "")}" />`)}
        ${etiquetaCampo("Cliente permanente", `<select name="clienteId" class="input-base"><option value="">No guardar expediente</option>${state.clientes.filter((item) => item.activo !== false).map((item) => `<option value="${item.id}" ${reserva?.clienteId === item.id ? "selected" : ""}>${escapeHtml(item.nombre)}</option>`).join("")}</select>`, "Opcional. Elegir uno vincula el expediente; no crea otro.")}
        ${etiquetaCampo("Modalidad", `<select name="modoFecha" class="input-base"><option value="noches">Por noches</option><option value="fechas" ${reserva ? "selected" : ""}>Fechas exactas</option></select>`)}
        ${etiquetaCampo("Entrada", `<input name="fechaEntrada" type="date" class="input-base" required value="${escapeHtml(entrada)}" />`)}
        ${etiquetaCampo("Noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="${noches}" />`)}
        ${etiquetaCampo("Salida", `<input name="fechaSalidaPrevista" type="date" class="input-base" required value="${escapeHtml(salida)}" />`)}
        ${etiquetaCampo("Personas", `<input name="cantidadHuespedes" type="number" min="1" class="input-base" value="${reserva?.cantidadHuespedes || 1}" />`)}
      </div>
      <p data-ficha-cliente class="gm-help"></p>
      ${etiquetaCampo("Habitación", `<select name="habitacionId" class="input-base" required><option value="${escapeHtml(habitacionInicial)}">Cargando</option></select>`)}
      <div class="gm-resumen" data-resumen></div>
      <details class="gm-fold">
        <summary>Acompañantes, tarifa y notas</summary>
        <div class="hotel-form mt-3">
          ${etiquetaCampo("Acompañantes", `<textarea name="acompanantes" class="input-base" placeholder="Un nombre por línea">${escapeHtml((reserva?.huespedesAdicionales || []).map((item) => item.nombre).join("\n"))}</textarea>`)}
          ${etiquetaCampo("Tarifa por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" ${esAdmin() || !reserva ? "" : "readonly"} value="${reserva?.tarifa ?? ""}" placeholder="Precio de esa cantidad" />`, reserva ? "Esta es la tarifa guardada en la reservación. Un cambio de configuración no la modifica." : "Se copia el precio configurado para la cantidad de huéspedes.")}
          ${etiquetaCampo("Anticipo", `<input name="anticipo" type="number" min="0" step="0.01" class="input-base" value="${reserva?.anticipoMonto || 0}" />`, reserva?.anticipoMonto ? "Déjalo igual para aplicar el anticipo ya cobrado, sin registrarlo otra vez." : "Cero no crea un pago.")}
          ${etiquetaCampo("Método", `<select name="metodo" class="input-base">${opcionesMetodo(reserva?.anticipoMetodo || "efectivo")}</select>`)}
          ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base">${escapeHtml(reserva?.observaciones || "")}</textarea>`)}
        </div>
      </details>
      <button class="btn-primary" type="submit" data-op="${reserva ? `chk_${reserva.id}` : ""}">Confirmar entrada</button>
    </form>`;
};

const cuentaDe = (estadia) =>
  calcularCuenta({
    estadiaId: estadia.id,
    ventas: state.ventas,
    movimientos: state.movimientos,
    consumos: habitacionPorId(estadia.habitacionId)?.consumos || [],
    anticiposIds: estadia.anticiposIds || []
  });

const renderCuentas = () => {
  const abiertas = state.estadias.filter((item) => item.estado === "abierta");
  const estadia = estadiaPorId(state.estadiaId) || abiertas[0];
  if (estadia && state.estadiaId !== estadia.id) state.estadiaId = estadia.id;
  if (!estadia) {
    root().innerHTML = `<p>No hay estadías. El check-in crea la cuenta.</p>`;
    return;
  }
  const cuenta = cuentaDe(estadia);
  const cuentasSeparadas = separarCuentasEstadia({ estadia, ventas: state.ventas, movimientos: state.movimientos });
  const saldo = Number(estadia.saldoPendiente ?? cuenta.saldoPendiente);
  root().innerHTML = `
    <div class="flex flex-wrap gap-2 mb-3">
      ${state.estadias
        .map(
          (item) =>
            `<button type="button" class="${item.id === estadia.id ? "btn-primary" : "btn-secondary"}" data-estadia="${item.id}">${escapeHtml(item.numero)} · ${escapeHtml(item.habitacionNumero)}</button>`
        )
        .join("")}
    </div>
    ${tarjeta(
      `${estadia.numero} · Habitación ${estadia.habitacionNumero} · ${estadia.clienteNombre}`,
      `<p>Entrada ${isoATexto(estadia.fechaEntrada)} ${escapeHtml(estadia.horaEntrada || "")} · Salida prevista ${isoATexto(estadia.fechaSalidaPrevista)}</p>
       <p>${estadia.cantidadHuespedes || 1} huéspedes · tarifa de apertura ${formatCurrency(estadia.tarifa || 0)} por noche</p>
       ${(estadia.cambiosHuespedes || []).map((item) => `<p>Cambio a ${item.cantidadNueva} huéspedes el ${escapeHtml(item.fecha || "")} ${escapeHtml(item.hora || "")} por ${escapeHtml(item.usuarioNombre || "")}. ${formatCurrency(item.tarifaAnterior || 0)} → ${formatCurrency(item.tarifaNueva || 0)} · diferencia ${formatCurrency(item.total || 0)} en ${item.noches || 0} noches.</p>`).join("")}
       <p>Cuenta: <strong>${escapeHtml(estadia.cuentaEstado || "")}</strong> · Estadía: <strong>${escapeHtml(estadia.estado)}</strong></p>
       <p>Cargos ${formatCurrency(estadia.totalCargos || 0)} · Pagado ${formatCurrency(estadia.totalPagado || 0)} · Créditos ${formatCurrency(estadia.totalCreditos || 0)}</p>
       <p class="text-2xl font-bold">Saldo ${formatCurrency(saldo)}</p>
       <p>Hospedaje ${formatCurrency(cuentasSeparadas.hospedaje.cargos)} · pagado a esa cuenta ${formatCurrency(cuentasSeparadas.hospedaje.pagado)}</p>
       <p>Restaurante ${formatCurrency(cuentasSeparadas.restaurante.cargos)} · pagado a esa cuenta ${formatCurrency(cuentasSeparadas.restaurante.pagado)}</p>
       ${cuentasSeparadas.sinClasificar ? `<p>Pagos anteriores sin cuenta asignada: ${formatCurrency(cuentasSeparadas.sinClasificar)}. El saldo oficial sigue siendo el de la estadía.</p>` : ""}
       <div class="flex flex-wrap gap-2 mt-3">
         <button class="btn-secondary" type="button" data-contrato="${estadia.id}">Ver contrato</button>
       </div>`
    )}
    ${tarjeta(
      "Tickets",
      `<table class="hotel-table"><thead><tr><th>Ticket</th><th>Tipo</th><th>Fecha</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>
        ${cuenta.cargos
          .map(
            (item) => `<tr>
              <td>${escapeHtml(item.ticket || item.id)}</td>
              <td>${escapeHtml(item.tipoConsumo || item.origen || "")}</td>
              <td>${escapeHtml(item.fecha || "")} ${escapeHtml(item.hora || "")}</td>
              <td>${formatCurrency(item.total || 0)}</td>
              <td>${escapeHtml(item.estado || "")}</td>
              <td>
                <button class="btn-secondary" type="button" data-imprimir-ticket="${item.id}">Imprimir</button>
                ${item.estado === "abierto" ? `<button class="btn-secondary" type="button" data-cerrar-ticket="${item.id}">Cerrar ticket</button>` : ""}
                ${estadia.estado === "abierta" && item.origenCuenta === "ventas" ? `<button class="btn-danger" type="button" data-anular-ticket="${item.id}">Anular</button>` : ""}
              </td>
            </tr>`
          )
          .join("") || `<tr><td colspan="6">Sin cargos.</td></tr>`}
      </tbody></table>
      ${
        estadia.estado === "abierta"
          ? `<details class="gm-fold mt-3"><summary>Agregar un cargo</summary><form id="form-cargo" class="hotel-form mt-3" data-op="">
              <div class="cols-2">
                ${etiquetaCampo("Concepto del cargo", `<input name="descripcion" class="input-base" required placeholder="Ejemplo: lavandería" />`)}
                ${etiquetaCampo("Cantidad", `<input name="cantidad" type="number" min="1" value="1" class="input-base" />`, "Unidades del servicio. Ejemplo: 2.")}
                ${etiquetaCampo("Precio unitario", `<input name="precio" type="number" min="0.01" step="0.01" class="input-base" required placeholder="Ejemplo: 25" />`, "En quetzales, por unidad.")}
                ${etiquetaCampo("Tipo de cargo", `<select name="tipoConsumo" class="input-base"><option value="servicio">Servicio de hotel</option><option value="bebidas">Bebidas</option><option value="restaurante">Restaurante</option><option value="cargo_manual">Otro cargo</option></select>`, "El restaurante cobrado en caja sigue teniendo su propio ticket.")}
              </div>
              <button class="btn-primary" type="submit">Agregar cargo a la cuenta</button>
            </form></details>`
          : ""
      }`
    )}
    ${tarjeta(
      "Pagos y anticipos",
      `<table class="hotel-table"><thead><tr><th>Tipo</th><th>Monto</th><th>Método</th><th>Fecha</th><th>Responsable</th><th></th></tr></thead><tbody>
        ${state.movimientos
          .filter((item) => item.estadiaId === estadia.id)
          .map(
            (item) => `<tr>
              <td>${escapeHtml(item.tipo)}</td><td>${formatCurrency(item.monto || 0)}</td><td>${escapeHtml(item.metodoPago || "")}</td>
              <td>${escapeHtml(item.fecha || "")} ${escapeHtml(item.hora || "")}</td><td>${escapeHtml(item.usuarioNombre || "")}</td>
              <td>${estadia.estado === "abierta" && item.tipo !== "reversion" && !(estadia.movimientosRevertidos || []).includes(item.id) ? `<button class="btn-danger" type="button" data-revertir="${item.id}">Revertir</button>` : ""}</td>
            </tr>`
          )
          .join("") || `<tr><td colspan="6">Sin movimientos.</td></tr>`}
      </tbody></table>
      ${
        estadia.estado === "abierta"
          ? `<details class="gm-fold mt-3"><summary>Registrar un cobro</summary><form id="form-pago" class="hotel-form mt-3">
              <p class="gm-help">Saldo oficial de la estadía: ${formatCurrency(saldo)}. Un abono no puede ser mayor que ese saldo.</p>
              <div class="cols-2">
                ${etiquetaCampo("Concepto", `<select name="tipo" class="input-base"><option value="abono">Abono, pago parcial</option><option value="anticipo">Anticipo</option><option value="pago">Pago</option><option value="ajuste_credito">Crédito o ajuste, no es dinero recibido</option></select>`)}
                ${etiquetaCampo("Monto recibido", `<input name="monto" type="number" min="0.01" step="0.01" class="input-base" required placeholder="Ejemplo: 100" />`, "En quetzales. No se crea un pago en cero.")}
                ${etiquetaCampo("Método de pago", `<select name="metodoPago" class="input-base">${opcionesMetodo()}</select>`)}
                ${etiquetaCampo("Cuenta a la que se aplica", `<select name="cuentaAplicada" class="input-base"><option value="hospedaje">Hospedaje</option><option value="restaurante">Restaurante</option></select>`, "El pago no se reparte solo a la deuda más antigua.")}
                ${etiquetaCampo("Referencia", `<input name="referencia" class="input-base" placeholder="Ejemplo: boleta 4581" />`, "Número de transferencia, voucher o depósito.")}
              </div>
              ${etiquetaCampo("Nota del cobro", `<input name="observaciones" class="input-base" placeholder="Opcional" />`)}
              <button class="btn-primary" type="submit" data-op="">Registrar cobro</button>
            </form></details>`
          : ""
      }`
    )}
    ${
      estadia.estado === "abierta"
        ? tarjeta(
            "Check-out",
            `<form id="form-personas-estadia" class="hotel-form mt-3">
              <h3 class="font-bold">Cambiar cantidad de huéspedes</h3>
              <p class="gm-help">La tarifa de apertura y los cargos ya registrados no se modifican. La diferencia, si la confirmas, se agrega solo por las noches que faltan.</p>
              ${etiquetaCampo("Nueva cantidad", `<input name="cantidad" type="number" min="1" class="input-base" value="${estadia.cantidadHuespedes || 1}" />`)}
              <button class="btn-secondary" type="submit">Revisar cambio de huéspedes</button>
            </form>
            <form id="form-traslado" class="hotel-form mt-3">
              <h3 class="font-bold">Cambiar / trasladar habitación</h3>
              <p class="gm-help">Sigue la misma estadía, el mismo huésped y la misma cuenta. No se cierra ni se crea otra. Lo ya cobrado no cambia.</p>
              ${etiquetaCampo("Habitación nueva", `<select name="habitacionNuevaId" class="input-base" required><option value="">Selecciona una habitación libre para las noches que faltan</option>${opcionesTraslado(estadia)}</select>`)}
              ${etiquetaCampo("Motivo", `<select name="motivoTipo" class="input-base" required><option value="">Elige un motivo</option>${["Solicitud del huésped", "Aire acondicionado", "Problema eléctrico", "Fuga de agua", "Mantenimiento", "Ruido", "Limpieza", "Instalaciones", "Cambio de categoría", "Cambio de capacidad", "Error de asignación", "Necesidad operativa", "Otro motivo"].map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("")}</select>`)}
              ${etiquetaCampo("Detalle", `<input name="motivo" class="input-base" placeholder="Obligatorio si eliges otro motivo" />`)}
              <p id="aviso-traslado" class="gm-resumen">Elige la habitación para ver capacidad, tipo y diferencia de tarifa.</p>
              <label class="flex items-center gap-2"><input name="aplicarDiferencia" type="checkbox" /> Aplicar la diferencia solo a las noches que faltan</label>
              <button class="btn-secondary" type="submit">Confirmar traslado</button>
            </form>
            <form id="form-checkout" class="hotel-form">
              <div class="cols-2">
                ${etiquetaCampo("Fecha real de salida", `<input name="fechaSalidaReal" type="date" class="input-base" required value="${hoy()}" />`)}
                ${etiquetaCampo("Hora real de salida", `<input name="horaSalidaReal" type="time" class="input-base" />`, "Opcional.")}
                ${etiquetaCampo("Pago al salir", `<input name="pagoFinal" type="number" min="0" step="0.01" class="input-base" value="${Math.max(0, saldo)}" />`, `El saldo calculado es ${formatCurrency(saldo)}. Cero no crea un pago.`)}
                ${etiquetaCampo("Método de ese pago", `<select name="metodoPago" class="input-base">${opcionesMetodo()}</select>`)}
              </div>
              ${etiquetaCampo("Referencia del pago final", `<input name="referencia" class="input-base" placeholder="Boleta, transferencia o voucher" />`)}
              ${
                esAdmin()
                  ? `<label class="gm-field"><span class="gm-label">Cierre con saldo</span><span class="flex items-center gap-2"><input type="checkbox" name="autorizarSaldo" /> Autorizar cierre aunque quede saldo pendiente</span><small class="gm-help">La deuda no se borra. Queda registrada con tu usuario.</small></label>
                     ${etiquetaCampo("Justificación", `<input name="motivoSaldo" class="input-base" placeholder="Por qué se cierra con saldo" />`)}`
                  : `<p class="gm-help">Si queda saldo, la estadía no se cierra. Solo administración puede autorizar esa salida.</p>`
              }
              <button class="btn-danger" type="submit">Cerrar estadía y enviar habitación a limpieza</button>
            </form>`
          )
        : `<p>Estadía cerrada ${isoATexto(estadia.fechaSalidaReal)} ${escapeHtml(estadia.horaSalidaReal || "")}. Noches reales: ${estadia.nochesReales || estadia.noches || "—"}.</p>`
    }
  `;
};

const renderLimpieza = () => {
  const pendientes = state.limpiezas.filter((item) => item.estado !== "terminada");
  root().innerHTML = `
    ${tarjeta(
      "Limpieza y personal",
      `<p>Las tareas de salida se asignan, se trabajan y se revisan en el módulo de limpieza. Una habitación no vuelve a disponible hasta aprobar la revisión.</p>
       <p>Tareas abiertas: <strong>${pendientes.length}</strong>. Habitaciones en limpieza: <strong>${state.habitaciones.filter((item) => item.estado === "limpieza").length}</strong>.</p>
       <a class="btn-primary inline-block mt-2" href="/modules/limpieza/limpieza.html">Abrir Limpieza y personal</a>`
    )}
    ${tarjeta(
      "Mantenimiento",
      state.habitaciones
        .filter((item) => item.estado === "mantenimiento")
        .map(
          (item) => `<div class="mb-3">
            <strong>${escapeHtml(item.numero)}</strong> · mantenimiento
            <button class="btn-primary" type="button" data-mant-off="${item.id}">Terminar mantenimiento</button>
          </div>`
        )
        .join("") || "<p>No hay habitaciones en mantenimiento.</p>"
    )}
    <form id="form-mant" class="hotel-form">
      ${etiquetaCampo("Habitación", `<select name="habitacionId" class="input-base">${opcionesHabitacion((item) => !item.estadiaActivaId && item.estado !== "ocupada")}</select>`)}
      ${etiquetaCampo("Responsable", `<input name="responsable" class="input-base" placeholder="Nombre de quien atiende el mantenimiento" />`)}
      ${etiquetaCampo("Motivo", `<input name="observaciones" class="input-base" required placeholder="Ejemplo: fuga en el baño" />`)}
      <button class="btn-secondary" type="submit">Enviar a mantenimiento</button>
    </form>
  `;
};

const informeActual = (tipo) => {
  const ahora = new Date();
  return textoInformeHabitaciones({
    habitaciones: state.habitaciones,
    tipo,
    fechaTexto: ahora.toLocaleDateString("es-GT"),
    horaTexto: ahora.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" }),
    contexto: { ...contexto(), fecha: state.fechaInforme || hoy() }
  });
};

const plantillaRecordatorio = (tipo, nombre, extra = {}) => textoRecordatorioReserva({ tipo, nombre, ...extra });

const mensajeDeLaReserva = (tipo = "confirmacion_reserva") => {
  const fechas = fechasReserva();
  const habitacion = habitacionPorId(state.seleccionReserva?.habitacionId || "");
  return textoRecordatorioReserva({
    tipo,
    nombre: state.reservaForm.contactoNombre || "",
    entrada: fechas.ok ? isoATexto(fechas.entrada) : "",
    salida: fechas.ok ? isoATexto(fechas.salida) : "",
    habitacion: habitacion?.numero || ""
  });
};

const renderRecordatorios = () => {
  const opciones = [
    ["confirmacion_reserva", "Confirmación de reservación"],
    ["recordatorio_reserva", "Recordatorio de reservación"],
    ["cambio_fecha", "Cambio de fecha"],
    ["cambio_habitacion", "Cambio de habitación"],
    ["cancelacion", "Cancelación"],
    ["anticipo", "Confirmación de anticipo"],
    ["llegada", "Recordatorio de llegada"],
    ["hora_checkin", "Hora de check-in"],
    ["checkout", "Recordatorio de salida"],
    ["saldo", "Saldo pendiente"],
    ["personalizado", "Mensaje libre"]
  ];
  const personas = [
    ...state.reservaciones.map((item) => ({
      id: `r:${item.id}`,
      nombre: item.contactoNombre || item.clienteNombre || "",
      telefono: item.contactoTelefono || "",
      detalle: item.numero || "Reservación"
    })),
    ...state.estadias.filter((item) => item.estado === "abierta").map((item) => ({
      id: `e:${item.id}`,
      nombre: item.contactoNombre || item.clienteNombre || "",
      telefono: item.contactoTelefono || item.clienteTelefono || "",
      detalle: item.numero || "Estadía"
    }))
  ].filter((item) => item.nombre);
  root().innerHTML = `
    ${tarjeta(
      "Recordatorios y comunicaciones",
      `<p class="gm-help">WhatsApp se abre para que recepción revise y envíe. Abrir el chat no significa que el mensaje fue entregado. No hay un proveedor automático conectado: un recordatorio programado queda guardado y no sale solo.</p>
      <form id="form-recordatorio" class="hotel-form">
        <div class="cols-2">
          ${etiquetaCampo("Huésped o responsable", `<select name="persona" class="input-base"><option value="">Escribir los datos</option>${personas.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.detalle)} · ${escapeHtml(item.nombre)}</option>`).join("")}</select>`)}
          ${etiquetaCampo("Nombre", `<input name="nombre" class="input-base" required />`)}
          ${etiquetaCampo("Celular", `<input name="telefono" class="input-base" required inputmode="tel" />`)}
          ${etiquetaCampo("Tipo", `<select name="tipo" class="input-base">${opciones.map(([id, texto]) => `<option value="${id}">${texto}</option>`).join("")}</select>`)}
          ${etiquetaCampo("Cuándo", `<select name="cuando" class="input-base"><option value="ahora">Abrir WhatsApp ahora</option><option value="despues">Guardar para después</option></select>`)}
          ${etiquetaCampo("Fecha", `<input name="fecha" type="date" class="input-base" />`)}
          ${etiquetaCampo("Hora", `<input name="hora" type="time" class="input-base" />`)}
        </div>
        ${etiquetaCampo("Mensaje", `<textarea name="mensaje" class="input-base" required>${escapeHtml(plantillaRecordatorio("confirmacion_reserva", ""))}</textarea>`, "Puedes corregirlo antes de guardarlo.")}
        <button class="btn-primary" type="submit" data-op="">Guardar recordatorio</button>
      </form>`
    )}
    <div class="table-scroll-wrap"><table class="hotel-table"><thead><tr><th>Destinatario</th><th>Tipo</th><th>Estado</th><th>Resultado</th><th></th></tr></thead>
      <tbody>${state.recordatorios
        .map(
          (item) => `<tr>
            <td>${escapeHtml(item.nombre || "")}<br>${escapeHtml(item.telefono || "")}</td>
            <td>${escapeHtml(item.tipo || "")}<br>${escapeHtml(item.fechaProgramada || item.fecha || "")}</td>
            <td>${escapeHtml(item.estado || "")}</td>
            <td>${escapeHtml(item.resultado || "")}</td>
            <td>
              ${item.estado !== "cancelado" && item.estado !== "fallido" ? `<button type="button" class="btn-secondary" data-abrir-recordatorio="${item.id}">Abrir WhatsApp</button>` : ""}
              ${["borrador", "programado", "preparado", "pendiente"].includes(item.estado) ? `<button type="button" class="btn-danger" data-cancelar-recordatorio="${item.id}">Cancelar</button>` : ""}
            </td>
          </tr>`
        )
        .join("") || `<tr><td colspan="5">No hay recordatorios.</td></tr>`}
      </tbody></table></div>`;
};

const renderInformes = () => {
  const general = informeActual("general");
  const entradas = state.estadias.filter((item) => item.fechaEntrada === hoy());
  const salidas = state.estadias.filter((item) => item.fechaSalidaReal === hoy() || (item.estado === "abierta" && item.fechaSalidaPrevista === hoy()));
  const saldos = state.estadias.filter((item) => item.estado === "abierta" && Number(item.saldoPendiente) > 0);
  const dinero = resumirMovimientos(state.movimientos);
  const cargosHabitacion = state.ventas.filter(
    (item) => item.estadiaId && item.estado !== "anulado" && item.estado !== "reembolsado" && item.tipoConsumo !== "hospedaje"
  );
  const hospedaje = state.ventas.filter((item) => item.tipoConsumo === "hospedaje" && item.estado !== "anulado" && item.estado !== "reembolsado");
  const frecuentes = new Map();
  for (const estadia of state.estadias) {
    const prev = frecuentes.get(estadia.clienteId) || { nombre: estadia.clienteNombre, total: 0 };
    prev.total += 1;
    frecuentes.set(estadia.clienteId, prev);
  }
  root().innerHTML = `
    ${tarjeta("Informe para compartir", `<label class="block text-sm mb-2">Fecha de consulta
        <input id="fecha-informe" type="date" class="input-base mt-1" value="${state.fechaInforme || hoy()}" />
      </label>
      <pre id="informe-texto" class="whitespace-pre-wrap text-sm">${escapeHtml(general)}</pre>
      <div class="flex flex-wrap gap-2 mt-3">
        <button class="btn-secondary" type="button" data-informe="disponibles">Solo disponibles</button>
        <button class="btn-secondary" type="button" data-informe="ocupadas">Solo ocupadas</button>
        <button class="btn-secondary" type="button" data-informe="general">Informe general</button>
        <button class="btn-primary" type="button" id="whatsapp">Compartir por WhatsApp</button>
        <button class="btn-secondary" type="button" id="copiar-informe">Copiar</button>
        <button class="btn-secondary" type="button" id="descargar-informe">Descargar</button>
      </div>`)}
    ${tarjeta(
      "Operación de hoy",
      `<p>Entradas: ${entradas.length}. Salidas previstas o realizadas: ${salidas.length}. Estadías activas: ${state.estadias.filter((item) => item.estado === "abierta").length}.</p>
       <p>Cargos de restaurante pendientes de cobro en la cuenta: ${formatCurrency(cargosHabitacion.reduce((sum, item) => sum + Number(item.total || 0), 0))}</p>
       <p>Hospedaje cargado: ${formatCurrency(hospedaje.reduce((sum, item) => sum + Number(item.total || 0), 0))}</p>
       <p>Ingresos recibidos: ${formatCurrency(dinero.recibido)}. Devoluciones: ${formatCurrency(dinero.devoluciones)}. Neto recibido: ${formatCurrency(dinero.netoRecibido)}.</p>
       <p>Créditos: ${formatCurrency(dinero.creditos)}. Saldos pendientes de estadías abiertas: ${formatCurrency(saldos.reduce((sum, item) => sum + Number(item.saldoPendiente || 0), 0))}</p>`
    )}
    ${tarjeta(
      "Clientes con más hospedajes",
      [...frecuentes.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)
        .map((item) => `<p>${escapeHtml(item.nombre || "Sin nombre")} · ${item.total}</p>`)
        .join("") || "<p>Sin estadías.</p>"
    )}
    ${
      esAdmin()
        ? tarjeta(
            "Informe interno de administración",
            `<p class="text-sm mb-2">Este informe incluye nombres de huéspedes. No tiene botón de WhatsApp.</p>
             <pre class="whitespace-pre-wrap text-sm">${escapeHtml(
               state.estadias
                 .filter((item) => item.estado === "abierta")
                 .map(
                   (item) =>
                     `${item.numero} · Hab ${item.habitacionNumero} · ${item.clienteNombre} · saldo ${formatCurrency(item.saldoPendiente || 0)}`
                 )
                 .join("\n") || "Sin estadías abiertas."
             )}</pre>`
          )
        : ""
    }
  `;
};

const renderConfig = () => {
  const config = state.config || {};
  root().innerHTML = tarjeta(
    "Datos que salen en el contrato",
    `<form id="form-config" class="hotel-form">
      ${etiquetaCampo("Nombre comercial", `<input name="nombreComercial" class="input-base" value="${escapeHtml(config.nombreComercial || "GRAN MONTANA")}" />`, "Sale en el contrato.")}
      ${etiquetaCampo("Dirección", `<input name="direccion" class="input-base" value="${escapeHtml(config.direccion || "")}" placeholder="Ejemplo: Km 12, carretera a ..." />`)}
      ${etiquetaCampo("NIT del establecimiento", `<input name="nit" class="input-base" value="${escapeHtml(config.nit || "")}" placeholder="Ejemplo: 1234567-8" />`)}
      ${etiquetaCampo("Teléfono", `<input name="telefono" class="input-base" value="${escapeHtml(config.telefono || "")}" />`)}
      ${etiquetaCampo("Correo", `<input name="correo" type="email" class="input-base" value="${escapeHtml(config.correo || "")}" />`)}
      ${etiquetaCampo("Condiciones del contrato", `<textarea name="condiciones" class="input-base min-h-[140px]">${escapeHtml(config.condiciones || "")}</textarea>`, "Si lo dejas vacío, el contrato dice que no hay condiciones adicionales.")}
      ${etiquetaCampo("Métodos de pago", `<input name="metodosPago" class="input-base" value="${escapeHtml((config.metodosPago || METODOS_PAGO_BASE).join(", "))}" />`, "Separados por coma. Ejemplo: efectivo, transferencia, tarjeta_debito, tarjeta_credito, deposito.")}
      <label class="gm-field"><span class="gm-label">Limpieza al salir</span><span><input type="checkbox" name="limpiezaObligatoria" ${config.limpiezaObligatoria === false ? "" : "checked"} /> El check-out deja la habitación en limpieza</span></label>
      ${etiquetaCampo("Checklist de limpieza", `<textarea name="checklist" class="input-base min-h-[160px]">${escapeHtml((state.checklist || []).map((item) => item.nombre).join("\n"))}</textarea>`, "Una tarea por línea. Ejemplo: Cambiar sábanas.")}
      <button class="btn-primary" type="submit">Guardar configuración</button>
    </form>`
  );
};

const etiquetaCampo = (titulo, control, ayuda = "") =>
  `<label class="gm-field"><span class="gm-label">${titulo}</span>${control}${ayuda ? `<small class="gm-help">${escapeHtml(ayuda)}</small>` : ""}</label>`;

const textoHabitacion = (item) =>
  `${item.numero || "—"} · ${item.tipo || "Sin tipo"} · ${item.capacidad || "—"} personas · ${textoTarifasConfiguradas(item)}`;

const habitacionesParaRango = (desde, hasta, { esCheckIn = false, excluirReservacionId = null } = {}) =>
  state.habitaciones.filter((item) =>
    puedeAsignarHabitacion({
      habitacion: item,
      desde,
      hasta,
      hoy: hoy(),
      estadias: state.estadias,
      reservaciones: state.reservaciones,
      esCheckIn,
      excluirReservacionId
    }).ok
  );

const actualizarCotizacion = (form, origen = "") => {
  if (!form || (form.id === "form-reserva" && state.propuesta?.segmentos?.length > 1)) return;
  const data = datosForm(form);
  const nombreSalida = form.id === "form-reserva" ? "fechaSalida" : "fechaSalidaPrevista";
  const fechas = resolverFechasEstadia({
    modo: data.modoFecha || "noches",
    entrada: data.fechaEntrada,
    noches: Number(data.noches || 1),
    salida: data[nombreSalida]
  });
  const resumen = form.querySelector("[data-resumen]");
  if (!fechas.ok) {
    if (resumen) resumen.textContent = fechas.error;
    return;
  }
  const salida = form.querySelector(`[name=${nombreSalida}]`);
  const noches = form.querySelector("[name=noches]");
  if ((data.modoFecha || "noches") !== "fechas" && salida && salida.value !== fechas.salida) salida.value = fechas.salida;
  if (data.modoFecha === "fechas" && noches && noches.value !== String(fechas.noches)) noches.value = String(fechas.noches);
  const select = form.querySelector("[name=habitacionId]");
  if (select) {
    const firma = `${fechas.entrada}|${fechas.salida}|${data.reservacionId || ""}`;
    if (select.dataset.rango !== firma) {
      const actual = select.value;
      const libres = habitacionesParaRango(fechas.entrada, fechas.salida, {
        esCheckIn: form.id === "form-checkin",
        excluirReservacionId: data.reservacionId || null
      }).sort((a, b) => compararNumeroHabitacion(a.numero, b.numero));
      select.innerHTML = `<option value="">Selecciona una habitación libre</option>${libres
        .map((item) => `<option value="${item.id}">${escapeHtml(textoHabitacion(item))}</option>`)
        .join("")}`;
      select.value = libres.some((item) => item.id === actual) ? actual : "";
      select.dataset.rango = firma;
    }
  }
  const habitacion = habitacionPorId(select?.value);
  const personasCotizacion = Math.max(1, Number(data.cantidadHuespedes || 1));
  const reservaCotizacion = data.reservacionId ? state.reservaciones.find((item) => item.id === data.reservacionId) : null;
  const mismaReserva = Boolean(
    reservaCotizacion && habitacion?.id === reservaCotizacion.habitacionId && personasCotizacion === Math.max(1, Number(reservaCotizacion.cantidadHuespedes) || 1)
  );
  const cotizacion = mismaReserva
    ? { ok: true, tarifa: round2(reservaCotizacion.tarifa || 0), motivo: "" }
    : habitacion
      ? tarifaParaPersonas(habitacion, personasCotizacion)
      : null;
  const tarifaInput = form.querySelector("[name=tarifa]");
  const puedeRecotizar = !reservaCotizacion || esAdmin();
  if (tarifaInput && cotizacion && puedeRecotizar && origen !== "tarifa" && (origen === "habitacionId" || origen === "cantidadHuespedes" || tarifaInput.value === "")) {
    tarifaInput.value = cotizacion.ok ? String(cotizacion.tarifa) : "";
  }
  const tarifa = Number(tarifaInput?.value || (cotizacion?.ok ? cotizacion.tarifa : 0));
  const anticipo = Number(form.querySelector("[name=anticipo]")?.value || 0);
  const total = round2(tarifa * fechas.noches);
  const saldo = round2(total - Math.min(anticipo, total));
  if (resumen) {
    resumen.innerHTML = `
      <p>Salida calculada: <strong>${isoATexto(fechas.salida)}</strong> · ${fechas.noches} ${fechas.noches === 1 ? "noche" : "noches"}</p>
      ${habitacion ? `<p>${escapeHtml(textoHabitacion(habitacion))}</p>` : `<p>Elige una habitación libre para ver el precio.</p>`}
      <p>${cotizacion?.ok ? `${personasCotizacion} ${personasCotizacion === 1 ? "persona" : "personas"} · ${formatCurrency(cotizacion.tarifa)} por noche` : escapeHtml(cotizacion?.motivo || "Indica la habitación y la cantidad.")}</p>
      <p>Hospedaje: <strong>${formatCurrency(total)}</strong></p>
      <p>Anticipo: ${formatCurrency(Math.max(0, anticipo))}</p>
      <p>Saldo pendiente: <strong>${formatCurrency(Math.max(0, saldo))}</strong></p>`;
  }
  const ficha = form.querySelector("[data-ficha-cliente]");
  if (ficha) {
    const cliente = clientePorId(form.querySelector("[name=clienteId]")?.value);
    const alerta = cliente ? alertaCliente(cliente, { estadias: state.estadias }) : null;
    ficha.textContent = cliente
      ? `${cliente.nombre}${cliente.dpi ? ` · DPI ${cliente.dpi}` : ""}${cliente.telefono ? ` · Tel. ${cliente.telefono}` : ""}${alerta && alerta.nivel !== "limpia" ? ` · ${alerta.texto}` : ""}`
      : "Al elegir un cliente aparecen su documento y su teléfono.";
  }
};

let renderPendiente = false;

const render = () => {
  const activo = document.activeElement;
  const escribiendo =
    activo &&
    root()?.contains(activo) &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(activo.tagName) &&
    !["buscar-hab", "buscar-cliente"].includes(activo.id);
  if (escribiendo) {
    renderPendiente = true;
    return;
  }
  renderPendiente = false;
  renderNav();
  const vistas = {
    tablero: renderTablero,
    clientes: renderClientes,
    habitaciones: renderHabitaciones,
    disponibilidad: renderDisponibilidad,
    reservaciones: renderReservaciones,
    checkin: renderCheckin,
    cuentas: renderCuentas,
    limpieza: renderLimpieza,
    recordatorios: renderRecordatorios,
    informes: renderInformes,
    config: renderConfig
  };
  (vistas[state.vista] || renderTablero)();
  actualizarCotizacion(root().querySelector("#form-reserva, #form-checkin"));
};

const conBoton = async (boton, accion) => {
  if (!boton || boton.dataset.busy === "1") return;
  boton.dataset.busy = "1";
  boton.disabled = true;
  try {
    await accion();
  } catch (error) {
    console.error("[hotel]", error);
    alertError(error?.message || "No se pudo completar la operación.");
    throw error;
  } finally {
    boton.disabled = false;
    boton.dataset.busy = "0";
  }
};

const datosForm = (form) => Object.fromEntries(new FormData(form).entries());

root().addEventListener("input", (event) => {
  if (event.target.id === "buscar-global") {
    state.consulta = event.target.value;
    render();
    const campo = document.getElementById("buscar-global");
    if (campo) {
      campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length);
    }
    return;
  }
  if (event.target.id === "fecha-consulta") {
    state.fechaConsulta = event.target.value;
    render();
    return;
  }
  const consulta = event.target.closest("#form-disponibilidad");
  if (consulta) {
    const data = datosForm(consulta);
    state.disponibilidad = {
      ...state.disponibilidad,
      modo: data.modo || "noches",
      entrada: data.entrada,
      noches: Number(data.noches || 1),
      salida: data.salida,
      piso: data.piso || "",
      tipo: data.tipo || "",
      capacidad: data.capacidad || "",
      personas: Number(data.personas || 1),
      tarifa: data.tarifa || ""
    };
    const fechas = fechasDisponibilidad();
    const salida = consulta.querySelector("[name=salida]");
    const noches = consulta.querySelector("[name=noches]");
    if (fechas.ok && data.modo !== "fechas" && salida && salida.value !== fechas.salida) salida.value = fechas.salida;
    if (fechas.ok && data.modo === "fechas" && noches) noches.value = String(fechas.noches);
    if (fechas.ok) state.disponibilidad.salida = fechas.salida;
    const caja = document.getElementById("disp-resultado");
    if (caja) caja.innerHTML = htmlDisponibilidad();
    return;
  }
  const form = event.target.closest("#form-checkin, #form-reserva");
  if (!form) return;
  if (form.id === "form-reserva") {
    const data = datosForm(form);
    const modo = event.target.name === "fechaSalida" ? "fechas" : event.target.name === "noches" ? "noches" : state.reservaForm.modo || "noches";
    if (event.target.name === "tarifa") state.tarifaManual = true;
    if (event.target.name === "cantidadHuespedes") state.tarifaManual = false;
    state.reservaForm = {
      ...state.reservaForm,
      modo,
      entrada: data.fechaEntrada,
      noches: Number(data.noches || 1),
      salida: data.fechaSalida,
      personas: Number(data.cantidadHuespedes || 1),
      contactoNombre: data.contactoNombre || "",
      contactoTelefono: data.contactoTelefono || "",
      anticipo: data.anticipo || "",
      guardarCliente: data.guardarCliente === "on",
      prepararRecordatorio: data.prepararRecordatorio === "on",
      tipoRecordatorio: data.tipoRecordatorio || "confirmacion_reserva",
      cuandoRecordatorio: data.cuandoRecordatorio || "ahora",
      fechaRecordatorio: data.fechaRecordatorio || "",
      horaRecordatorio: data.horaRecordatorio || "",
      mensajeRecordatorio: data.mensajeRecordatorio || "",
      acompanantes: data.acompanantes || "",
      observaciones: data.observaciones || "",
      estado: data.estado || "confirmada",
      metodo: data.metodo || "efectivo",
      tarifaManual: data.tarifa || ""
    };
    const fechas = fechasReserva();
    if (fechas.ok && modo !== "fechas") {
      const salida = form.querySelector("[name=fechaSalida]");
      if (salida) salida.value = fechas.salida;
      state.reservaForm.salida = fechas.salida;
    }
    if (state.reservaPaso !== "buscar" && ["fechaEntrada", "noches", "fechaSalida", "cantidadHuespedes"].includes(event.target.name)) {
      const caja = document.getElementById("reserva-resultados");
      if (caja) caja.innerHTML = htmlResultadosReserva();
      const datos = document.getElementById("reserva-datos");
      if (datos) datos.outerHTML = htmlDatosReserva();
    }
    const camposRec = form.querySelector("#campos-recordatorio-reserva");
    if (camposRec) camposRec.hidden = !state.reservaForm.prepararRecordatorio;
    if (event.target.name === "mensajeRecordatorio") state.mensajeRecordatorioManual = true;
    if (event.target.name === "tipoRecordatorio") state.mensajeRecordatorioManual = false;
    const mensajeRec = form.querySelector("[name=mensajeRecordatorio]");
    if (mensajeRec && !state.mensajeRecordatorioManual && ["contactoNombre", "tipoRecordatorio", "fechaEntrada", "fechaSalida", "noches"].includes(event.target.name)) {
      mensajeRec.value = mensajeDeLaReserva(state.reservaForm.tipoRecordatorio || "confirmacion_reserva");
    }
    const resumen = document.getElementById("reserva-resumen");
    if (resumen) resumen.innerHTML = htmlResumenReserva();
    return;
  }
  actualizarCotizacion(form, event.target.name);
});

document.getElementById("hotel-nav").addEventListener("click", (event) => {
  const vista = event.target.closest("[data-vista]")?.dataset.vista;
  if (!vista) return;
  state.vista = vista;
  state.busqueda = "";
  render();
});

root().addEventListener("click", async (event) => {
  const ir = event.target.closest("[data-ir]")?.dataset.ir;
  if (ir) {
    state.vista = ir === "tablero" ? "tablero" : ir;
    if (ir === "tablero") state.filtroHabitacion = "disponible";
    render();
    return;
  }
  const plano = event.target.closest("[data-plano]")?.dataset.plano;
  if (plano) {
    state.vistaPlano = plano;
    render();
    return;
  }
  const resultado = event.target.closest("[data-resultado]");
  if (resultado) {
    const id = resultado.dataset.id;
    if (resultado.dataset.resultado === "cliente") {
      state.clienteId = id;
      state.vista = "clientes";
    } else if (resultado.dataset.resultado === "habitacion") {
      state.habitacionSeleccionada = id;
      const hab = habitacionPorId(id);
      state.estadiaId = hab?.estadiaActivaId || "";
      state.vista = state.estadiaId ? "cuentas" : "checkin";
    } else if (resultado.dataset.resultado === "estadia") {
      state.estadiaId = id;
      state.vista = "cuentas";
    } else {
      state.vista = "reservaciones";
    }
    state.consulta = "";
    render();
    return;
  }
  const filtro = event.target.closest("[data-filtro]")?.dataset.filtro;
  if (filtro) {
    state.filtroHabitacion = filtro;
    render();
    return;
  }
  const hab = event.target.closest("[data-abrir-hab]")?.dataset.abrirHab;
  if (hab) {
    const habitacion = habitacionPorId(hab);
    state.habitacionSeleccionada = hab;
    state.estadiaId = habitacion?.estadiaActivaId || "";
    state.vista = state.estadiaId ? "cuentas" : "checkin";
    render();
    return;
  }
  const cliente = event.target.closest("[data-cliente]")?.dataset.cliente;
  if (cliente) {
    state.clienteId = cliente;
    render();
    return;
  }
  const estadia = event.target.closest("[data-estadia]")?.dataset.estadia;
  if (estadia) {
    state.estadiaId = estadia;
    render();
    return;
  }
  const recordarReserva = event.target.closest("[data-recordatorio-reserva]")?.dataset.recordatorioReserva;
  if (recordarReserva) {
    const reserva = state.reservaciones.find((item) => item.id === recordarReserva);
    if (!reserva) return;
    await conBoton(event.target.closest("button"), async () => {
      const aviso = await guardarRecordatorio({
        requestId: `rec_${reserva.id}_confirmacion_reserva`,
        datos: {
          nombre: reserva.contactoNombre || reserva.clienteNombre || "",
          telefono: reserva.contactoTelefono || "",
          mensaje: textoRecordatorioReserva({
            tipo: "confirmacion_reserva",
            nombre: reserva.contactoNombre || reserva.clienteNombre || "",
            entrada: isoATexto(reserva.fechaEntrada),
            salida: isoATexto(reserva.fechaSalida),
            habitacion: reserva.habitacionNumero || ""
          }),
          cuando: "ahora",
          tipo: "confirmacion_reserva",
          reservacionId: reserva.id
        },
        usuario: usuario()
      });
      if (aviso.enlace) window.open(aviso.enlace, "_blank", "noopener");
      alertSuccess(
        aviso.estado === "fallido"
          ? aviso.resultado
          : aviso.duplicado
            ? "Ese recordatorio ya estaba listo. WhatsApp se abrió de nuevo y no se marcó como enviado."
            : "WhatsApp se abrió para revisión. No quedó marcado como enviado."
      );
    });
    return;
  }
  const convertir = event.target.closest("[data-convertir]")?.dataset.convertir;
  if (convertir) {
    location.hash = `reserva=${convertir}`;
    state.editarCheckin = false;
    state.precheck = null;
    state.vista = "checkin";
    render();
    return;
  }
  if (event.target.id === "ver-calendario") {
    state.disponibilidad.calendario = !state.disponibilidad.calendario;
    render();
    return;
  }
  if (event.target.closest("[data-modificar-checkin]")) {
    state.editarCheckin = true;
    render();
    return;
  }
  const diaBloqueo = event.target.closest("[data-dia]")?.dataset.dia;
  if (diaBloqueo) {
    const [habitacionId, fecha] = diaBloqueo.split("|");
    state.disponibilidad.seleccion = { habitacionId, fecha };
    const caja = document.getElementById("disp-resultado");
    if (caja) caja.innerHTML = htmlDisponibilidad();
    return;
  }
  const modoReserva = event.target.closest("[data-modo-reserva]")?.dataset.modoReserva;
  if (modoReserva) {
    state.modoReserva = modoReserva;
    render();
    return;
  }
  if (event.target.id === "cancelar-edicion-hab") {
    state.habitacionEdicion = null;
    state.vista = "reservaciones";
    render();
    return;
  }
  if (event.target.closest("#buscar-habitaciones")) {
    const form = document.getElementById("form-reserva");
    if (form) form.dispatchEvent(new Event("input", { bubbles: true }));
    const fechas = fechasReserva();
    const aviso = document.getElementById("reserva-aviso");
    if (!fechas.ok) {
      if (aviso) aviso.textContent = fechas.error;
      return;
    }
    document.activeElement?.blur?.();
    state.reservaPaso = "resultados";
    render();
    document.getElementById("reserva-resultados")?.scrollIntoView({ block: "nearest" });
    return;
  }
  const usarFechas = event.target.closest("[data-usar-fechas]")?.dataset.usarFechas;
  if (usarFechas) {
    const [entrada, salida] = usarFechas.split("|");
    state.reservaForm = { ...state.reservaForm, modo: "fechas", entrada, salida, noches: nochesEntre(entrada, salida) || 1 };
    state.propuesta = null;
    state.seleccionReserva = null;
    state.reservaPaso = "resultados";
    render();
    return;
  }
  const configurarTarifa = event.target.closest("[data-configurar-tarifa]")?.dataset.configurarTarifa;
  if (configurarTarifa) {
    state.habitacionEdicion = habitacionPorId(configurarTarifa) || null;
    state.vista = "habitaciones";
    render();
    return;
  }
  const elegirHab = event.target.closest("[data-elegir-hab]")?.dataset.elegirHab;
  if (elegirHab) {
    state.seleccionReserva = { habitacionId: elegirHab };
    state.propuesta = null;
    state.tarifaManual = false;
    state.reservaPaso = "resultados";
    render();
    document.getElementById("reserva-datos")?.scrollIntoView({ block: "nearest" });
    return;
  }
  const elegirGrupo = event.target.closest("[data-elegir-grupo]")?.dataset.elegirGrupo;
  if (elegirGrupo != null && state.alojamiento?.grupos?.[elegirGrupo]) {
    state.seleccionReserva = { habitaciones: state.alojamiento.grupos[elegirGrupo].habitaciones };
    state.propuesta = null;
    state.reservaPaso = "resultados";
    render();
    document.getElementById("reserva-datos")?.scrollIntoView({ block: "nearest" });
    return;
  }
  const propuestaElegida = event.target.closest("[data-propuesta]")?.dataset.propuesta;
  if (propuestaElegida != null && state.planes?.[propuestaElegida]) {
    state.propuesta = state.planes[propuestaElegida];
    state.seleccionReserva = null;
    state.reservaPaso = "resultados";
    state.vista = "reservaciones";
    render();
    document.getElementById("reserva-datos")?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (event.target.closest("[data-descartar-propuesta]")) {
    state.propuesta = null;
    render();
    return;
  }
  const usar = event.target.closest("[data-usar]");
  if (usar) {
    const fechas = fechasDisponibilidad();
    if (!fechas.ok) return alertError(fechas.error);
    const personasUso = Math.max(1, Number(state.disponibilidad.personas) || 1);
    const cotizacionUso = tarifaParaPersonas(habitacionPorId(usar.dataset.usar), personasUso);
    if (!cotizacionUso.ok) return alertError(cotizacionUso.motivo);
    state.precheck = {
      entrada: fechas.entrada,
      salida: fechas.salida,
      noches: fechas.noches,
      habitacionId: usar.dataset.usar,
      personas: personasUso,
      tarifa: cotizacionUso.tarifa
    };
    state.reservaForm = { ...state.reservaForm, personas: personasUso, entrada: fechas.entrada, salida: fechas.salida, noches: fechas.noches };
    state.seleccionReserva = { habitacionId: usar.dataset.usar };
    state.reservaPaso = "resultados";
    state.habitacionSeleccionada = usar.dataset.usar;
    state.editarCheckin = false;
    location.hash = "";
    state.vista = usar.dataset.accion === "checkin" ? "checkin" : "reservaciones";
    render();
    return;
  }
  const confirmarReserva = event.target.closest("[data-confirmar-reserva]")?.dataset.confirmarReserva;
  if (confirmarReserva) {
    const reserva = state.reservaciones.find((item) => item.id === confirmarReserva);
    if (!reserva) return;
    await ejecutarCheckIn(
      {
        reservacionId: reserva.id,
        clienteId: reserva.clienteId || "",
        contactoNombre: reserva.contactoNombre || reserva.clienteNombre || "",
        contactoTelefono: reserva.contactoTelefono || "",
        guardarCliente: document.getElementById("guardar-cliente-checkin")?.checked ? "on" : "",
        habitacionId: reserva.habitacionId,
        fechaEntrada: reserva.fechaEntrada,
        fechaSalidaPrevista: reserva.fechaSalida,
        cantidadHuespedes: reserva.cantidadHuespedes || 1,
        tarifa: reserva.tarifa || 0,
        anticipo: reserva.anticipoMonto || 0,
        metodo: reserva.anticipoMetodo || "efectivo",
        observaciones: reserva.observaciones || "",
        acompanantes: (reserva.huespedesAdicionales || []).map((item) => item.nombre).join("\n"),
        cambiosConfirmados: false
      },
      event.target.closest("button")
    );
    return;
  }
  const reservaBtn = event.target.closest("[data-estado-reserva]");
  if (reservaBtn) {
    await conBoton(reservaBtn, async () => {
      await cambiarEstadoReservacion({
        reservacionId: reservaBtn.dataset.reserva,
        estado: reservaBtn.dataset.estadoReserva,
        usuario: usuario()
      });
      alertSuccess("Reservación actualizada.");
    });
    return;
  }
  const ticketId = event.target.closest("[data-imprimir-ticket]")?.dataset.imprimirTicket;
  if (ticketId) {
    const venta = state.ventas.find((item) => item.id === ticketId);
    if (venta) printTicket(venta);
    return;
  }
  const cerrarId = event.target.closest("[data-cerrar-ticket]")?.dataset.cerrarTicket;
  if (cerrarId) {
    await conBoton(event.target.closest("button"), async () => {
      await cerrarTicketHotel(cerrarId);
      alertSuccess("Ticket cerrado. La cuenta general sigue abierta.");
    });
    return;
  }
  const anularId = event.target.closest("[data-anular-ticket]")?.dataset.anularTicket;
  if (anularId) {
    const motivo = prompt("Motivo de la anulación");
    if (!motivo) return;
    await conBoton(event.target.closest("button"), async () => {
      await anularTicketHotel({ ventaId: anularId, motivo, usuario: usuario() });
      alertSuccess("Ticket anulado.");
    });
    return;
  }
  const revertir = event.target.closest("[data-revertir]")?.dataset.revertir;
  if (revertir) {
    const motivo = prompt("Motivo de la reversión");
    if (!motivo) return;
    await conBoton(event.target.closest("button"), async () => {
      await revertirMovimientoHotel({
        requestId: nuevoId(),
        estadiaId: state.estadiaId,
        movimientoId: revertir,
        motivo,
        usuario: usuario()
      });
      alertSuccess("Movimiento revertido.");
    });
    return;
  }
  const contratoId = event.target.closest("[data-contrato]")?.dataset.contrato;
  if (contratoId) {
    const estadia = estadiaPorId(contratoId);
    if (!estadia?.contrato) return alertError("Esta estadía no tiene contrato guardado.");
    root().insertAdjacentHTML("afterbegin", `<div class="mb-4">${htmlContrato(estadia.contrato)}<div class="flex gap-2 mt-3"><button class="btn-primary" id="print-contrato" type="button">Imprimir</button><button class="btn-secondary" id="pdf-contrato" type="button">PDF</button></div></div>`);
    document.getElementById("print-contrato").onclick = () => imprimirContrato(estadia.contrato);
    document.getElementById("pdf-contrato").onclick = () => descargarPdfContrato(estadia.contrato);
    return;
  }
});

root().addEventListener("change", (event) => {
  const recordatorio = event.target.closest("#form-recordatorio");
  if (recordatorio && event.target.name === "persona" && event.target.value) {
    const [clase, id] = event.target.value.split(":");
    const fuente = clase === "e" ? estadiaPorId(id) : state.reservaciones.find((item) => item.id === id);
    if (fuente) {
      recordatorio.nombre.value = fuente.contactoNombre || fuente.clienteNombre || "";
      recordatorio.telefono.value = fuente.contactoTelefono || fuente.clienteTelefono || "";
      recordatorio.mensaje.value = textoRecordatorioReserva({
        tipo: recordatorio.tipo?.value || "confirmacion_reserva",
        nombre: recordatorio.nombre.value,
        entrada: fuente.fechaEntrada ? isoATexto(fuente.fechaEntrada) : "",
        salida: fuente.fechaSalida || fuente.fechaSalidaPrevista ? isoATexto(fuente.fechaSalida || fuente.fechaSalidaPrevista) : "",
        habitacion: fuente.habitacionNumero || ""
      });
    }
  }
  if (recordatorio && event.target.name === "tipo") {
    recordatorio.mensaje.value = plantillaRecordatorio(event.target.value, recordatorio.nombre.value);
  }
  if (event.target.id !== "fecha-informe") return;
  state.fechaInforme = event.target.value || hoy();
  render();
});

root().addEventListener("input", (event) => {
  if (event.target.id !== "buscar-hab" && event.target.id !== "buscar-cliente") return;
  state.busqueda = event.target.value;
  const id = event.target.id;
  const pos = event.target.selectionStart;
  render();
  const input = document.getElementById(id);
  if (input) {
    input.focus();
    input.selectionStart = input.selectionEnd = pos;
  }
});

root().addEventListener("focusout", () => {
  if (renderPendiente) setTimeout(render, 0);
});

const ejecutarCheckIn = async (data, boton) => {
  if (!data.clienteId && data.guardarCliente === "on") {
    const contacto = await contactoDeReserva({
      contactoNombre: data.contactoNombre,
      contactoTelefono: data.contactoTelefono,
      guardarCliente: "on"
    });
    data.clienteId = contacto.clienteId;
  }
  const cliente = data.clienteId ? clientePorId(data.clienteId) : null;
  const alerta = cliente ? alertaCliente(cliente, { estadias: state.estadias }) : { nivel: "limpia", texto: "" };
  if (alerta.nivel !== "limpia" && !confirm(`${alerta.texto} La alerta no impide la entrada. ¿Continuar?`)) return;
  const habitacion = habitacionPorId(data.habitacionId);
  if (habitacion?.capacidad && Number(data.cantidadHuespedes || 1) > Number(habitacion.capacidad)) {
    if (!esAdmin()) return alertError(`La habitación admite ${habitacion.capacidad} personas. Pide autorización de administración.`);
    const motivoCapacidad = prompt("Supera la capacidad. Escribe el motivo.");
    if (!motivoCapacidad || motivoCapacidad.trim().length < 3) return alertError("La autorización necesita un motivo.");
    data.observaciones = `${data.observaciones || ""} Autorización de capacidad: ${data.cantidadHuespedes} personas. Motivo: ${motivoCapacidad.trim()}.`.trim();
  }
  const disponibilidad = puedeAsignarHabitacion({
    habitacion,
    desde: data.fechaEntrada,
    hasta: data.fechaSalidaPrevista,
    hoy: hoy(),
    estadias: state.estadias,
    reservaciones: state.reservaciones,
    esCheckIn: true,
    excluirReservacionId: data.reservacionId || null
  });
  if (!disponibilidad.ok) return alertError(disponibilidad.mensaje);
  const requestId = data.reservacionId ? `chk_${data.reservacionId}` : boton?.dataset.op || nuevoId();
  if (boton && !data.reservacionId) boton.dataset.op = requestId;
  await conBoton(boton, async () => {
    const resultado = await realizarCheckIn({
      requestId,
      clienteId: data.clienteId,
      habitacionId: data.habitacionId,
      reservacionId: data.reservacionId || "",
      fechaEntrada: data.fechaEntrada,
      fechaSalidaPrevista: data.fechaSalidaPrevista,
      cantidadHuespedes: Number(data.cantidadHuespedes || 1),
      tarifa: Number(data.tarifa || 0),
      anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo || "efectivo" },
      huespedesAdicionales: String(data.acompanantes || "")
        .split("\n")
        .map((nombre) => ({ nombre: nombre.trim() }))
        .filter((item) => item.nombre),
      observaciones: data.observaciones,
      alertaRevisada: alerta.nivel !== "limpia",
      cambiosConfirmados: data.cambiosConfirmados === true,
      usuario: usuario()
    });
    state.estadiaId = resultado.id;
    state.editarCheckin = false;
    state.precheck = null;
    location.hash = "";
    state.vista = "cuentas";
    alertSuccess(resultado.duplicado ? `La estadía ${resultado.numero} ya estaba registrada.` : `Entrada ${resultado.numero} confirmada.`);
    render();
  });
};

const contactoDeReserva = async (data) => {
  const nombre = String(data.contactoNombre || "").trim();
  const telefono = String(data.contactoTelefono || "").trim();
  if (!nombre) throw new Error("Escribe el nombre del responsable.");
  if (normalizarTelefono(telefono).length < 8) throw new Error("Escribe el celular del responsable.");
  if (data.guardarCliente !== "on") return { clienteId: "", contactoNombre: nombre, contactoTelefono: telefono };
  const tel = normalizarTelefono(telefono);
  const existente = state.clientes.find(
    (item) => item.activo !== false && normalizarTelefono(item.telefono || item.whatsapp) === tel
  );
  if (existente) return { clienteId: existente.id, contactoNombre: nombre, contactoTelefono: telefono };
  const resultado = await guardarCliente({
    datos: { nombre, telefono },
    usuario: usuario(),
    existentes: state.clientes
  });
  return { clienteId: resultado.id, contactoNombre: nombre, contactoTelefono: telefono };
};

const confirmarCambioPersonas = async ({ reservacion = null, estadia = null, cantidad }) => {
  const personas = Math.floor(Number(cantidad));
  if (!Number.isInteger(personas) || personas < 1) return alertError("Indica la cantidad de huéspedes.");
  const actual = reservacion || estadia;
  const habitacion = habitacionPorId(actual?.habitacionId);
  if (!actual || !habitacion) return alertError("No se encontró la habitación.");
  const anterior = Math.max(1, Number(actual.cantidadHuespedes) || 1);
  if (anterior === personas) return alertError("Esa ya es la cantidad de huéspedes.");
  const preview = prepararCambioTarifa({
    tarifaActual: actual.tarifa,
    habitacion,
    personas,
    desde: reservacion ? reservacion.fechaEntrada : estadia.fechaEntrada,
    hasta: reservacion ? reservacion.fechaSalida : estadia.fechaSalidaPrevista,
    hoy: hoy()
  });
  if (!preview.ok) return alertError(preview.error);
  let motivoCapacidad = "";
  if (preview.excede) {
    if (!esAdmin()) return alertError(`La habitación admite ${capacidadDe(habitacion)} personas. Solo administración puede autorizar la excepción.`);
    motivoCapacidad = prompt("Supera la capacidad. Escribe el motivo de la autorización.") || "";
    if (motivoCapacidad.trim().length < 3) return alertError("La autorización necesita un motivo.");
  }
  if (
    !confirm(
      `Huéspedes: ${anterior} → ${personas}. Precio por noche: ${formatCurrency(preview.tarifaAnterior)} → ${formatCurrency(preview.tarifaNueva)}. Diferencia por noche: ${formatCurrency(preview.diferenciaNoche)}. ${estadia ? "Noches que faltan" : "Noches de la reservación"}: ${preview.noches}. Total de la diferencia: ${formatCurrency(preview.total)}. Los cargos y pagos ya registrados no cambian. ¿Confirmar?`
    )
  ) {
    return;
  }
  const resultado = await cambiarCantidadHuespedes({
    reservacionId: reservacion?.id || "",
    estadiaId: estadia?.id || "",
    cantidad: personas,
    tarifaEsperada: preview.tarifaNueva,
    motivoCapacidad,
    usuario: usuario()
  });
  if (resultado.duplicado) return alertSuccess("Esa cantidad ya estaba registrada.");
  if (estadia && resultado.total > 0) {
    await registrarCargoManual({
      requestId: resultado.marca,
      estadiaId: estadia.id,
      descripcion: `Diferencia por cambio de ${anterior} a ${personas} huéspedes`,
      cantidad: resultado.noches,
      precio: resultado.diferenciaNoche,
      tipoConsumo: "hospedaje",
      usuario: usuario()
    });
  }
  if (estadia && resultado.total < 0) {
    await registrarMovimientoHotel({
      movimientoId: resultado.marca,
      estadiaId: estadia.id,
      tipo: "ajuste_credito",
      monto: Math.abs(resultado.total),
      metodoPago: "ajuste",
      observaciones: `Diferencia a favor por cambio de ${anterior} a ${personas} huéspedes`,
      cuentaAplicada: "hospedaje",
      usuario: usuario()
    });
  }
  alertSuccess(
    estadia
      ? "Cantidad actualizada. La tarifa de apertura y los pagos anteriores siguen iguales."
      : "Cantidad actualizada. El anticipo no cambió y la nueva tarifa quedó guardada en la reservación."
  );
};

root().addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const boton = form.querySelector("[type=submit]");
  const data = datosForm(form);

  if (form.id === "form-recordatorio") {
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await guardarRecordatorio({
        requestId: boton.dataset.op,
        datos: data,
        usuario: usuario()
      });
      if (!resultado.duplicado && resultado.estado === "preparado" && resultado.enlace) {
        window.open(resultado.enlace, "_blank", "noopener");
      }
      boton.dataset.op = "";
      alertSuccess(
        resultado.duplicado
          ? "Ese recordatorio ya estaba registrado."
          : resultado.estado === "fallido"
            ? resultado.resultado
            : resultado.estado === "programado"
              ? "Quedó programado. No se enviará solo."
              : "WhatsApp se abrió para revisión. No quedó marcado como enviado."
      );
    });
    return;
  }
  if (form.id === "form-incidencia") {
    if (!state.clienteId) return;
    await conBoton(boton, async () => {
      await registrarIncidenciaCliente({ clienteId: state.clienteId, datos: data, usuario: usuario() });
      alertSuccess("Incidencia registrada en el expediente. No crea una deuda por sí sola.");
    });
    return;
  }
  if (form.id === "form-cliente") {
    const evaluacion = evaluarCliente(data, state.clientes, state.clienteId || null);
    if (!evaluacion.ok) return alertError(evaluacion.error);
    if (evaluacion.advertencias.length && !confirm(`${evaluacion.advertencias.join(" ")} ¿Guardar de todos modos?`)) return;
    await conBoton(boton, async () => {
      const resultado = await guardarCliente({ id: state.clienteId || null, datos: data, usuario: usuario(), existentes: state.clientes });
      state.clienteId = resultado.id;
      alertSuccess(evaluacion.advertencias.length ? "Cliente guardado con advertencia." : "Cliente guardado.");
    });
    return;
  }
  if (form.id === "form-personas-reserva") {
    const reserva = state.reservaciones.find((item) => item.id === form.dataset.reservaId);
    if (!reserva) return alertError("No se encontró la reservación.");
    await conBoton(boton, () => confirmarCambioPersonas({ reservacion: reserva, cantidad: data.cantidad }));
    return;
  }
  if (form.id === "form-personas-estadia") {
    const estadia = estadiaPorId(state.estadiaId);
    if (!estadia) return alertError("No se encontró la estadía.");
    await conBoton(boton, () => confirmarCambioPersonas({ estadia, cantidad: data.cantidad }));
    return;
  }
  if (form.id === "form-hab") {
    const { saveHabitacion } = await import("../../firebase/firestore.js");
    await conBoton(boton, async () => {
      const editando = state.habitacionEdicion?.id || null;
      const payload = {
        numero: safeText(data.numero),
        piso: safeText(data.piso),
        descripcion: safeText(data.descripcion),
        tipo: safeText(data.tipo) || "Estándar",
        capacidad: Number(data.capacidad || 2),
        tarifa: Number(data.tarifa || 0),
        ...(esAdmin() ? { tarifasPorPersonas: tarifasDesdeFormulario(data) } : {}),
        tarifaPersonalizada: data.tarifaPersonalizada === "" ? "" : Number(data.tarifaPersonalizada),
        caracteristicas: safeText(data.caracteristicas),
        observaciones: safeText(data.observaciones)
      };
      if (!editando) {
        payload.estado = data.estado || "disponible";
        payload.huesped = "";
        payload.fechaIngreso = "";
        payload.fechaSalida = "";
      }
      await saveHabitacion(editando, payload);
      state.habitacionEdicion = null;
      alertSuccess(editando ? "Tarifas guardadas. Las reservas ya hechas conservan su precio." : "Habitación guardada.");
      form.reset();
    });
    return;
  }
  if (form.id === "form-reserva") {
    const planPrevio = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
    const elegida = Boolean(planPrevio || state.seleccionReserva?.habitacionId || state.seleccionReserva?.habitaciones?.length);
    if (!elegida) {
      state.reservaForm = {
        ...state.reservaForm,
        entrada: data.fechaEntrada,
        salida: data.fechaSalida,
        noches: Number(data.noches || 1),
        personas: Number(data.cantidadHuespedes || 1)
      };
      document.activeElement?.blur?.();
      state.reservaPaso = "resultados";
      render();
      return;
    }
    const fechas = fechasReserva();
    if (!fechas.ok) return alertError(fechas.error);
    const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
    const grupo = !plan && state.seleccionReserva?.habitaciones?.length > 1 ? state.seleccionReserva.habitaciones : null;
    const habitacionId = plan?.segmentos?.[0]?.habitacionId || grupo?.[0]?.habitacionId || state.seleccionReserva?.habitacionId || "";
    if (!habitacionId) {
      state.reservaPaso = "resultados";
      render();
      return alertError("Elige una habitación de la lista. Si no aparece, revisa las otras fechas y combinaciones.");
    }
    const personas = Number(data.cantidadHuespedes || 1);
    const habitacion = habitacionPorId(habitacionId);
    const cupo = grupo ? grupo.reduce((suma, item) => suma + Number(item.capacidad || 1), 0) : capacidadDe(habitacion);
    if (!plan && !grupo) {
      const cotizacion = tarifaParaPersonas(habitacion, personas);
      const escrita = data.tarifa === "" || data.tarifa === undefined ? 0 : Number(data.tarifa);
      if (!cotizacion.ok && !(esAdmin() && escrita > 0)) return alertError(cotizacion.motivo);
      if (cotizacion.ok && escrita > 0 && round2(escrita) !== cotizacion.tarifa && !esAdmin()) {
        return alertError("Esa cantidad tiene un precio configurado. Solo administración puede usar otro.");
      }
    }
    if (plan && plan.segmentos.some((item) => item.tarifa === null || item.tarifa === undefined)) {
      return alertError(`Falta configurar el precio para ${personas} ${personas === 1 ? "persona" : "personas"}.`);
    }
    if (personas > cupo) {
      if (!esAdmin()) return alertError(`Esa opción admite ${cupo} personas. Elige más habitaciones o pide autorización de administración.`);
      const motivoCapacidad = prompt("Supera la capacidad. Escribe el motivo de la autorización.");
      if (!motivoCapacidad || motivoCapacidad.trim().length < 3) return alertError("La autorización necesita un motivo.");
      data.observaciones = `${data.observaciones || ""} Autorización de capacidad: ${personas} personas. Motivo: ${motivoCapacidad.trim()}.`.trim();
    }
    if (plan && !confirm("¿Confirmar el cambio de habitación durante la estancia? Si una noche ya no está libre, la reserva no se crea.")) return;
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const contacto = await contactoDeReserva(data);
      const resultado = await crearReservacion({
        requestId: boton.dataset.op,
        clienteId: contacto.clienteId,
        contactoNombre: contacto.contactoNombre,
        contactoTelefono: contacto.contactoTelefono,
        habitacionId,
        fechaEntrada: fechas.entrada,
        fechaSalida: fechas.salida,
        cantidadHuespedes: personas,
        tarifa: data.tarifa === "" || data.tarifa === undefined ? 0 : Number(data.tarifa),
        anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo, referencia: data.referencia || "" },
        observaciones: data.observaciones,
        huespedesAdicionales: String(data.acompanantes || "")
          .split("\n")
          .map((nombre) => ({ nombre: nombre.trim() }))
          .filter((item) => item.nombre),
        segmentos: plan?.segmentos || [],
        habitaciones: grupo || [],
        estado: data.estado || "confirmada",
        usuario: usuario()
      });
      let aviso = null;
      if (data.prepararRecordatorio === "on") {
        try {
          aviso = await guardarRecordatorio({
            requestId: `rec_${resultado.id}_reserva`,
            datos: {
              nombre: contacto.contactoNombre,
              telefono: contacto.contactoTelefono,
              mensaje: data.mensajeRecordatorio || mensajeDeLaReserva(data.tipoRecordatorio || "confirmacion_reserva"),
              cuando: data.cuandoRecordatorio || "ahora",
              fecha: data.fechaRecordatorio || "",
              hora: data.horaRecordatorio || "",
              tipo: data.tipoRecordatorio || "confirmacion_reserva",
              reservacionId: resultado.id
            },
            usuario: usuario()
          });
          if (aviso.estado === "preparado" && aviso.enlace) window.open(aviso.enlace, "_blank", "noopener");
        } catch (error) {
          aviso = { estado: "fallido", resultado: error?.message || "No se pudo preparar el recordatorio.", enlace: "" };
        }
      }
      boton.dataset.op = "";
      state.propuesta = null;
      state.seleccionReserva = null;
      state.reservaPaso = "buscar";
      state.tarifaManual = false;
      state.reservaForm = {
        ...state.reservaForm,
        contactoNombre: "",
        contactoTelefono: "",
        anticipo: "",
        acompanantes: "",
        observaciones: "",
        guardarCliente: false,
        prepararRecordatorio: false
      };
      state.mensajeRecordatorioManual = false;
      render();
      const textoAviso = aviso
        ? aviso.estado === "programado"
          ? " El recordatorio quedó guardado y no se envía solo."
          : aviso.estado === "fallido"
            ? " El recordatorio no pudo abrir WhatsApp."
            : " El recordatorio quedó listo para revisar en WhatsApp. No se marcó como enviado."
        : "";
      alertSuccess(
        `${resultado.duplicado
          ? `La reservación ${resultado.numero} ya existía.`
          : contacto.clienteId
            ? `Reservación ${resultado.numero} registrada y vinculada al cliente.`
            : `Reservación ${resultado.numero} registrada sin crear un cliente permanente.`}${textoAviso}`
      );
    });
    return;
  }
  if (form.id === "form-checkin") {
    const fechas = resolverFechasEstadia({
      modo: data.modoFecha || "noches",
      entrada: data.fechaEntrada,
      noches: Number(data.noches || 1),
      salida: data.fechaSalidaPrevista
    });
    if (!fechas.ok) return alertError(fechas.error);
    data.fechaEntrada = fechas.entrada;
    data.fechaSalidaPrevista = fechas.salida;
    const reserva = state.reservaciones.find((item) => item.id === data.reservacionId);
    const tarifaNueva = Number(data.tarifa || 0);
    const cambios =
      reserva &&
      (reserva.habitacionId !== data.habitacionId ||
        reserva.fechaEntrada !== data.fechaEntrada ||
        reserva.fechaSalida !== data.fechaSalidaPrevista ||
        round2(reserva.tarifa || 0) !== round2(tarifaNueva));
    if (reserva && Number(data.cantidadHuespedes || 1) !== Number(reserva.cantidadHuespedes || 1) && !esAdmin()) {
      return alertError("Cambia la cantidad desde la reservación. Así se recalcula la tarifa antes del check-in.");
    }
    if (!reserva) {
      const cotizacionEntrada = tarifaParaPersonas(habitacionPorId(data.habitacionId), Number(data.cantidadHuespedes || 1));
      if (!cotizacionEntrada.ok && !(esAdmin() && tarifaNueva > 0)) return alertError(cotizacionEntrada.motivo);
    }
    if (reserva && round2(reserva.tarifa || 0) !== round2(tarifaNueva) && !esAdmin()) {
      return alertError("La tarifa acordada solo puede cambiarla administración.");
    }
    if (cambios) {
      const nueva = habitacionPorId(data.habitacionId);
      if (
        !confirm(
          `La reservación cambia. Habitación ${reserva.habitacionNumero || "—"} pasa a ${nueva?.numero || "otra"}. Salida ${isoATexto(reserva.fechaSalida)} pasa a ${isoATexto(data.fechaSalidaPrevista)}. Tarifa ${formatCurrency(reserva.tarifa || 0)} pasa a ${formatCurrency(tarifaNueva)}. ¿Confirmar el cambio?`
        )
      )
        return;
    }
    data.cambiosConfirmados = Boolean(cambios);
    if (!reserva && !confirm("¿Confirmar la entrada y generar el contrato?")) return;
    await ejecutarCheckIn(data, boton);
    return;
  }
  if (form.id === "form-cargo") {
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await registrarCargoManual({
        requestId: boton.dataset.op,
        estadiaId: state.estadiaId,
        descripcion: data.descripcion,
        cantidad: Number(data.cantidad || 1),
        precio: Number(data.precio),
        tipoConsumo: data.tipoConsumo,
        usuario: usuario()
      });
      boton.dataset.op = "";
      alertSuccess(resultado.duplicado ? `El cargo ${resultado.ticket} ya existía.` : `Ticket ${resultado.ticket} agregado a la cuenta.`);
    });
    return;
  }
  if (form.id === "form-pago") {
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await registrarMovimientoHotel({
        movimientoId: boton.dataset.op,
        estadiaId: state.estadiaId,
        tipo: data.tipo,
        monto: Number(data.monto),
        metodoPago: data.tipo === "ajuste_credito" ? "ajuste" : data.metodoPago,
        referencia: data.referencia,
        observaciones: data.observaciones,
        cuentaAplicada: data.cuentaAplicada || "",
        usuario: usuario()
      });
      boton.dataset.op = "";
      alertSuccess(resultado.duplicado ? "Ese movimiento ya estaba registrado." : "Movimiento registrado.");
    });
    return;
  }
  if (form.id === "form-traslado") {
    const estadia = estadiaPorId(state.estadiaId);
    const nueva = habitacionPorId(data.habitacionNuevaId);
    if (!estadia || !nueva) return alertError("Elige la habitación nueva.");
    const motivoTipo = String(data.motivoTipo || "");
    const detalle = String(data.motivo || "").trim();
    if (!motivoTipo) return alertError("Elige el motivo del traslado.");
    if (motivoTipo === "Otro motivo" && detalle.length < 3) return alertError("Describe el otro motivo.");
    const personasTraslado = Math.max(1, Number(estadia.cantidadHuespedes) || 1);
    const cotizacion = tarifaParaPersonas(nueva, personasTraslado);
    if (!cotizacion.ok) return alertError(cotizacion.motivo);
    if (personasTraslado > capacidadDe(nueva)) {
      if (!esAdmin()) return alertError(`Esa habitación admite ${capacidadDe(nueva)} personas. Solo administración puede autorizar el traslado.`);
      const motivoCapacidad = prompt("La habitación nueva no alcanza. Escribe el motivo de la autorización.");
      if (!motivoCapacidad || motivoCapacidad.trim().length < 3) return alertError("La autorización necesita un motivo.");
      data.motivo = `${detalle} Autorización de capacidad: ${personasTraslado} personas. Motivo: ${motivoCapacidad.trim()}.`.trim();
    }
    const diff = diferenciaTraslado({
      tarifaActual: estadia.tarifa,
      tarifaNueva: cotizacion.tarifa,
      desde: estadia.fechaEntrada,
      hasta: estadia.fechaSalidaPrevista,
      hoy: hoy()
    });
    const destino = motivoTipo === "Mantenimiento" ? "mantenimiento" : "limpieza";
    const aplicar = data.aplicarDiferencia === "on" && diff.total !== 0;
    const motivoFinal = data.motivo || detalle || motivoTipo;
    if (
      !confirm(
        `Traslado de ${personasTraslado} huéspedes. Habitación ${estadia.habitacionNumero} pasa a ${nueva.numero}. Capacidad ${capacidadDe(nueva)}. Precio por noche ${formatCurrency(estadia.tarifa || 0)} → ${formatCurrency(cotizacion.tarifa)}. Diferencia por noche ${formatCurrency(diff.diferenciaNoche)}. Noches que faltan: ${diff.noches}. Total de la diferencia: ${formatCurrency(diff.total)}. ${aplicar ? "Se aplicará solo a esas noches." : "Los cargos ya registrados no cambian."} ¿Confirmar?`
      )
    )
      return;
    await conBoton(boton, async () => {
      const resultado = await trasladarHabitacion({
        estadiaId: estadia.id,
        habitacionNuevaId: nueva.id,
        motivo: motivoFinal,
        motivoTipo,
        destino,
        usuario: usuario()
      });
      if (!resultado.duplicado && aplicar && diff.total > 0) {
        await registrarCargoManual({
          requestId: `dif_${estadia.id}_${nueva.id}`,
          estadiaId: estadia.id,
          descripcion: `Diferencia de tarifa por traslado a hab. ${nueva.numero}`,
          cantidad: diff.noches,
          precio: diff.diferenciaNoche,
          tipoConsumo: "hospedaje",
          usuario: usuario()
        });
      }
      if (!resultado.duplicado && aplicar && diff.total < 0) {
        await registrarMovimientoHotel({
          movimientoId: `dif_${estadia.id}_${nueva.id}`,
          estadiaId: estadia.id,
          tipo: "ajuste_credito",
          monto: Math.abs(diff.total),
          metodoPago: "ajuste",
          observaciones: `Diferencia a favor por traslado a hab. ${nueva.numero}`,
          cuentaAplicada: "hospedaje",
          usuario: usuario()
        });
      }
      alertSuccess(
        resultado.duplicado
          ? "Ese traslado ya estaba registrado."
          : `Huésped trasladado. La habitación anterior quedó en ${destino}.`
      );
    });
    return;
  }
  if (form.id === "form-checkout") {
    if (!confirm("¿Cerrar la estadía? Esta acción deja la cuenta cerrada.")) return;
    await conBoton(boton, async () => {
      const resultado = await realizarCheckout({
        estadiaId: state.estadiaId,
        fechaSalidaReal: data.fechaSalidaReal,
        horaSalidaReal: data.horaSalidaReal,
        pagoFinal: Number(data.pagoFinal || 0),
        metodoPago: data.metodoPago,
        referencia: data.referencia,
        motivoSaldo: data.autorizarSaldo === "on" ? data.motivoSaldo : "",
        usuario: usuario()
      });
      alertSuccess(resultado.duplicado ? "La estadía ya estaba cerrada." : "Check-out completado.");
    });
    return;
  }
  if (form.id === "form-mant") {
    await conBoton(boton, async () => {
      await cambiarMantenimiento({
        habitacionId: data.habitacionId,
        activo: true,
        observaciones: data.observaciones,
        responsable: data.responsable,
        usuario: usuario()
      });
      alertSuccess("Habitación en mantenimiento.");
    });
    return;
  }
  if (form.id === "form-config") {
    await conBoton(boton, async () => {
      await guardarConfigHotel({
        ...data,
        metodosPago: String(data.metodosPago || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        limpiezaObligatoria: data.limpiezaObligatoria === "on"
      });
      if (String(data.checklist || "").trim()) await guardarChecklistLimpieza(data.checklist);
      alertSuccess("Configuración guardada.");
    });
  }
});

root().addEventListener("click", async (event) => {
  if (event.target.id === "cliente-nuevo") {
    state.clienteId = "";
    state.busqueda = "";
    render();
  }
  if (event.target.id === "cliente-activo") {
    await cambiarActivoCliente(state.clienteId, event.target.dataset.activo === "1");
    alertSuccess("Expediente actualizado.");
  }
  const mant = event.target.closest("[data-mant-off]")?.dataset.mantOff;
  if (mant) {
    await cambiarMantenimiento({ habitacionId: mant, activo: false, usuario: usuario() });
    alertSuccess("Mantenimiento terminado.");
  }
  const tipo = event.target.closest("[data-informe]")?.dataset.informe;
  if (tipo) {
    document.getElementById("informe-texto").textContent = informeActual(tipo);
    document.getElementById("informe-texto").dataset.tipo = tipo;
  }
  const usarContacto = event.target.closest("[data-usar-contacto]")?.dataset.usarContacto;
  if (usarContacto) {
    const reserva = state.reservaciones.find((item) => item.id === usarContacto);
    state.clienteId = "";
    state.borradorContacto = {
      nombre: reserva?.contactoNombre || reserva?.clienteNombre || "",
      telefono: reserva?.contactoTelefono || ""
    };
    render();
    return;
  }
  const resolverInc = event.target.closest("[data-resolver-incidencia]")?.dataset.resolverIncidencia;
  if (resolverInc && state.clienteId) {
    const nota = prompt("Resolución del incidente");
    if (!nota || nota.trim().length < 3) return;
    await conBoton(event.target.closest("button"), async () => {
      await resolverIncidenciaCliente({
        clienteId: state.clienteId,
        incidenciaId: resolverInc,
        estado: "resuelta",
        resolucion: nota.trim(),
        usuario: usuario()
      });
      alertSuccess("Incidente marcado como resuelto. No cambia el historial anterior.");
    });
    return;
  }
  const abrirRec = event.target.closest("[data-abrir-recordatorio]")?.dataset.abrirRecordatorio;
  if (abrirRec) {
    const item = state.recordatorios.find((row) => row.id === abrirRec);
    const enlace = enlaceWhatsappContacto(item?.telefono, item?.mensaje);
    if (!enlace) return alertError("Ese celular no permite abrir WhatsApp.");
    window.open(enlace, "_blank", "noopener");
    await actualizarRecordatorio({ id: abrirRec, accion: "preparar", usuario: usuario() });
    return;
  }
  const cancelarRec = event.target.closest("[data-cancelar-recordatorio]")?.dataset.cancelarRecordatorio;
  if (cancelarRec) {
    await conBoton(event.target.closest("button"), async () => {
      await actualizarRecordatorio({ id: cancelarRec, accion: "cancelar", usuario: usuario() });
      alertSuccess("Recordatorio cancelado.");
    });
    return;
  }
  if (event.target.id === "whatsapp") {
    const texto = document.getElementById("informe-texto")?.textContent || informeActual("general");
    window.open(urlWhatsapp(texto), "_blank", "noopener");
  }
  if (event.target.id === "copiar-informe") {
    await navigator.clipboard.writeText(document.getElementById("informe-texto").textContent);
    alertSuccess("Informe copiado.");
  }
  if (event.target.id === "descargar-informe") {
    const blob = new Blob([document.getElementById("informe-texto").textContent], { type: "text/plain" });
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(blob);
    enlace.download = "reporte-habitaciones.txt";
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  }
});

protectModule("hotel", (profile) => {
  state.profile = profile;
  buildSidebar(profile.rol);
  listenRecordatorios((items) => {
    state.recordatorios = items;
    render();
  });
  listenClientes((items) => {
    state.clientes = items;
    render();
  });
  listenHabitaciones((items) => {
    state.habitaciones = items;
    render();
  });
  listenEstadias((items) => {
    state.estadias = items;
    render();
  });
  listenReservaciones((items) => {
    state.reservaciones = items;
    render();
  });
  listenMovimientosHotel((items) => {
    state.movimientos = items;
    render();
  });
  listenVentasHotel((items) => {
    state.ventas = items;
    render();
  });
  listenLimpieza((items) => {
    state.limpiezas = items;
    render();
  });
  listenConfigHotel((config) => {
    state.config = config;
    if (state.vista === "config" || state.vista === "checkin") render();
  });
  listenConfigLimpieza((config) => {
    state.checklist = Array.isArray(config.tareas) ? config.tareas : [];
    if (state.vista === "config") render();
  });
  render();
});
