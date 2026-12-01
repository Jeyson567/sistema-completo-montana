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
  listenConfigHotel,
  listenConfigLimpieza,
  listenEstadias,
  listenLimpieza,
  listenMovimientosHotel,
  listenReservaciones,
  listenVentasHotel,
  realizarCheckIn,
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
  calcularCuenta,
  clasificarHabitacionEnIntervalo,
  describirBloqueo,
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
  disponibilidad: { modo: "noches", entrada: "", noches: 1, salida: "", piso: "", tipo: "", capacidad: "", tarifa: "", calendario: false },
  estadiaId: "",
  clienteId: "",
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
    ["reservaciones", "Reservaciones"],
    ["checkin", "Check-in"],
    ["cuentas", "Cuentas"],
    ["limpieza", "Limpieza"],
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
  const tarifa = tarifaDeHabitacion(item, state.config?.tarifasPorTipo || {});
  const fechas = [
    ficha.proximaEntrada ? `Entrada ${isoATexto(ficha.proximaEntrada)}` : "",
    ficha.proximaSalida ? `Salida ${isoATexto(ficha.proximaSalida)}` : ""
  ].filter(Boolean).join(" · ");
  return `<button type="button" class="room-card room-${ficha.estado}" data-abrir-hab="${item.id}">
    <span class="room-status">${escapeHtml(nombreEstado(ficha.estado))}</span>
    <strong class="room-number">${escapeHtml(item.numero || "—")}</strong>
    <span class="room-type">${escapeHtml(item.tipo || "Sin tipo")} · piso ${escapeHtml(item.piso || "—")}</span>
    <span class="room-meta">${item.capacidad ? `${escapeHtml(String(item.capacidad))} personas · ` : ""}${tarifa ? formatCurrency(tarifa) : "Sin tarifa"}</span>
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
    if (filtros.tarifa && tarifaDeHabitacion(item, state.config?.tarifasPorTipo || {}) > Number(filtros.tarifa)) return false;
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
  tarifasPorTipo: state.config?.tarifasPorTipo || {}
});

const textoTramo = (item) =>
  `Hab. ${item.numero || item.habitacionNumero || "—"} del ${isoATexto(item.desde)} al ${isoATexto(item.hasta)} · ${item.noches} ${item.noches === 1 ? "noche" : "noches"}${item.tarifa ? ` · ${formatCurrency(item.tarifa)}` : ""}`;

const htmlDisponibilidad = () => {
  const fechas = fechasDisponibilidad();
  if (!fechas.ok) return `<p>${escapeHtml(fechas.error)}</p>`;
  const propuesta = proponerAlternativas(habitacionesConsulta(fechas).map((fila) => fila.item), fechas.entrada, fechas.salida, contextoDisponibilidad());
  state.planes = propuesta.combinaciones;
  const filaHabitacion = (analisis, accion) => {
    const item = analisis.habitacion;
    const tarifa = tarifaDeHabitacion(item, state.config?.tarifasPorTipo || {});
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
    return `<p>${escapeHtml(item.numero || "—")} · ${escapeHtml(item.tipo || "Sin tipo")} · piso ${escapeHtml(item.piso || "—")} · ${item.capacidad || "—"} personas · ${tarifa ? formatCurrency(tarifa) : "Sin tarifa"}${escapeHtml(nota)}${
      accion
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
    <h3 class="mt-3 mb-1">Disponibles toda la estancia (${propuesta.completas.length})</h3>
    ${propuesta.completas.map((item) => filaHabitacion(item, true)).join("") || "<p>Ninguna habitación cubre todas las noches.</p>"}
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
  const historial = elegido
    ? state.estadias.filter((item) => item.clienteId === elegido.id)
    : [];
  root().innerHTML = `
    ${tarjeta(
      "Expediente",
      `<form id="form-cliente" class="hotel-form">
        <p class="text-sm">Solo el nombre es obligatorio.</p>
        ${etiquetaCampo("Nombre", `<input name="nombre" class="input-base" required value="${escapeHtml(elegido?.nombre || "")}" placeholder="Ejemplo: Ana Pérez" />`)}
        <details class="gm-fold" ${elegido ? "open" : ""}>
          <summary>Documento y contacto</summary>
          <div class="cols-2 mt-3">
          ${etiquetaCampo("Nombre completo", `<input name="nombreCompleto" class="input-base" value="${escapeHtml(elegido?.nombreCompleto || "")}" />`)}
          ${etiquetaCampo("Tipo de documento", `<select name="tipoDocumento" class="input-base"><option value="">Sin documento por ahora</option>${["dpi", "pasaporte", "nit", "otro"].map((item) => `<option value="${item}" ${elegido?.tipoDocumento === item ? "selected" : ""}>${item.toUpperCase()}</option>`).join("")}</select>`, "Opcional. Elige el documento principal.")}
          ${etiquetaCampo("DPI", `<input name="dpi" class="input-base" inputmode="numeric" value="${escapeHtml(elegido?.dpi || "")}" placeholder="Ejemplo: 1234567890101" />`, "Si ya existe, se abre ese expediente y no se crea otro.")}
          ${etiquetaCampo("Pasaporte", `<input name="pasaporte" class="input-base" value="${escapeHtml(elegido?.pasaporte || "")}" placeholder="Ejemplo: AB123456" />`)}
          ${etiquetaCampo("NIT", `<input name="nit" class="input-base" value="${escapeHtml(elegido?.nit || "")}" placeholder="Ejemplo: 1234567-8" />`)}
          ${etiquetaCampo("Teléfono", `<input name="telefono" class="input-base" inputmode="tel" value="${escapeHtml(elegido?.telefono || "")}" placeholder="Ejemplo: 55551234" />`)}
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
    ${
      elegido
        ? tarjeta(
            `Historial de ${escapeHtml(elegido.nombre)}`,
            historial.length
              ? historial
                  .map(
                    (item) =>
                      `<p>${escapeHtml(item.numero)} · Hab ${escapeHtml(item.habitacionNumero)} · ${isoATexto(item.fechaEntrada)} · ${escapeHtml(item.estado)} · saldo ${formatCurrency(item.saldoPendiente || 0)}</p>`
                  )
                  .join("")
              : "<p>Este expediente todavía no tiene hospedajes.</p>"
          )
        : ""
    }
    ${
      elegido
        ? tarjeta(
            "Incidencias",
            `<p>${escapeHtml(alertaCliente(elegido, { estadias: state.estadias }).texto)}</p>
            ${(elegido.incidencias || []).map((item) => `<p>${escapeHtml(item.fecha || "")} · ${escapeHtml(item.estado)} · ${escapeHtml(item.motivo)} — ${escapeHtml(item.descripcion)}</p>`).join("") || "<p>Sin incidencias.</p>"}
            <form id="form-incidencia" class="hotel-form mt-3">
              ${etiquetaCampo("Motivo", `<input name="motivo" class="input-base" required placeholder="Ejemplo: daño en la habitación" />`)}
              ${etiquetaCampo("Descripción", `<textarea name="descripcion" class="input-base" required placeholder="Qué ocurrió, cuándo y quién lo vio"></textarea>`)}
              ${etiquetaCampo("Monto relacionado", `<input name="monto" type="number" min="0" step="0.01" class="input-base" placeholder="0 si no hay monto" />`, "Este monto documenta la incidencia. No se cobra solo por escribirlo.")}
              <button class="btn-secondary" type="submit">Registrar incidencia en el expediente</button>
            </form>`
          )
        : ""
    }
  `;
};

const renderHabitaciones = () => {
  const lista = [...state.habitaciones].sort((a, b) => compararNumeroHabitacion(a.numero, b.numero));
  root().innerHTML = `
    ${tarjeta(
      "Habitación",
      `<form id="form-hab" class="hotel-form">
        <div class="cols-2">
          ${etiquetaCampo("Número de habitación", `<input name="numero" class="input-base" required placeholder="Ejemplo: 105" />`, "Es el identificador que verá recepción.")}
          ${etiquetaCampo("Nombre o descripción", `<input name="descripcion" class="input-base" placeholder="Ejemplo: vista al jardín" />`)}
          ${etiquetaCampo("Piso", `<input name="piso" class="input-base" placeholder="Ejemplo: 1" />`, "El plano agrupa las habitaciones por este dato.")}
          ${etiquetaCampo("Tipo", `<input name="tipo" class="input-base" value="Estándar" placeholder="Ejemplo: doble" />`, "Si no hay tarifa propia, puede heredar la tarifa de este tipo.")}
          ${etiquetaCampo("Capacidad máxima", `<input name="capacidad" type="number" min="1" class="input-base" value="2" />`)}
          ${etiquetaCampo("Tarifa por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="0" />`, "Ejemplo: 250.")}
        </div>
        <details class="gm-fold"><summary>Tarifa personalizada y notas</summary>
          <div class="hotel-form mt-3">
          ${etiquetaCampo("Tarifa personalizada", `<input name="tarifaPersonalizada" type="number" min="0" step="0.01" class="input-base" placeholder="Vacío si usa la tarifa base" />`)}
          ${etiquetaCampo("Estado inicial", `<select name="estado" class="input-base"><option value="disponible">Disponible</option><option value="limpieza">En limpieza</option><option value="mantenimiento">En mantenimiento</option></select>`)}
          ${etiquetaCampo("Características", `<input name="caracteristicas" class="input-base" placeholder="Ejemplo: dos camas" />`)}
          ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base"></textarea>`)}
          </div>
        </details>
        <button class="btn-primary" type="submit">Guardar habitación</button>
      </form>`
    )}
    <div class="table-scroll-wrap"><table class="hotel-table"><thead><tr><th>Número</th><th>Tipo</th><th>Estado real</th><th>Tarifa</th><th>Capacidad</th></tr></thead>
      <tbody>${lista
        .map(
          (item) => `<tr><td>${escapeHtml(item.numero)}</td><td>${escapeHtml(item.tipo || "—")}</td><td>${escapeHtml(nombreEstado(ocupacion(item)))}</td><td>${formatCurrency(item.tarifa || 0)}</td><td>${item.capacidad || "—"}</td></tr>`
        )
        .join("")}</tbody></table></div>
  `;
};

const renderReservaciones = () => {
  const activas = state.reservaciones.filter((item) => ["pendiente", "confirmada"].includes(item.estado));
  const preReserva = state.precheck;
  const plan = state.propuesta?.segmentos?.length > 1 ? state.propuesta : null;
  root().innerHTML = `
    ${tarjeta(
      "Nueva reservación",
      `<form id="form-reserva" class="hotel-form">
        ${plan ? `<p>Esta alternativa todavía no está reservada. Recepción debe confirmarla con el cliente.</p>${plan.segmentos.map((item) => `<p>${escapeHtml(textoTramo(item))}</p>`).join("")}<p>Cambio el ${isoATexto(plan.segmentos[1].desde)}. <button type="button" class="btn-secondary" data-descartar-propuesta="1">Descartar alternativa</button></p>` : ""}
        <div class="cols-2">
          ${etiquetaCampo("Huésped", `<select name="clienteId" class="input-base" required><option value="">Buscar un cliente registrado</option>${state.clientes.filter((item) => item.activo !== false).map((item) => `<option value="${item.id}">${escapeHtml(item.nombre)}${item.dpi ? ` · DPI ${escapeHtml(item.dpi)}` : ""}</option>`).join("")}</select>`, "Si no aparece, créalo primero en Clientes. No hace falta volver a escribir sus datos.")}
          ${etiquetaCampo("Cómo indicar las fechas", `<select name="modoFecha" class="input-base"><option value="noches">Por cantidad de noches</option><option value="fechas">Por fechas exactas</option></select>`, "Puedes cambiar de modalidad. La entrada y las noches se conservan.")}
          ${etiquetaCampo("Fecha de entrada", `<input name="fechaEntrada" type="date" class="input-base" required value="${escapeHtml(plan?.segmentos?.[0]?.desde || preReserva?.entrada || hoy())}" ${plan ? "readonly" : ""} />`, "Día en que llega el huésped.")}
          ${etiquetaCampo("Cantidad de noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="${plan?.segmentos?.reduce((suma, item) => suma + item.noches, 0) || preReserva?.noches || 1}" ${plan ? "readonly" : ""} />`, "Ejemplo: entrada 30 de noviembre y 3 noches sale el 3 de diciembre.")}
          ${etiquetaCampo("Fecha de salida", `<input name="fechaSalida" type="date" class="input-base" required value="${escapeHtml(plan?.segmentos?.at(-1)?.hasta || preReserva?.salida || "")}" ${plan ? "readonly" : ""} />`, "Se calcula sola en la modalidad por noches. El día de salida queda libre para otro huésped.")}
          ${etiquetaCampo("Cantidad de huéspedes", `<input name="cantidadHuespedes" type="number" min="1" value="1" class="input-base" />`, "Incluye al titular. No puede superar la capacidad sin autorización.")}
        </div>
        <p data-ficha-cliente class="gm-help">Al elegir un cliente aparecen su documento y su teléfono.</p>
        ${plan ? "" : etiquetaCampo("Habitación disponible", `<select name="habitacionId" class="input-base" required><option value="${escapeHtml(preReserva?.habitacionId || "")}">${preReserva?.habitacionId ? "Habitación elegida" : "Selecciona primero las fechas"}</option></select>`, "Solo aparecen habitaciones libres en esas fechas.")}
        <div class="gm-resumen" data-resumen>El total se calcula al indicar noches y habitación.</div>
        <details class="gm-fold">
          <summary>Anticipo, tarifa y acompañantes</summary>
          <div class="hotel-form mt-3">
            ${etiquetaCampo("Precio por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="${preReserva?.tarifa ?? 0}" />`)}
            ${etiquetaCampo("Anticipo", `<input name="anticipo" type="number" min="0" step="0.01" class="input-base" value="0" />`, "Cero no crea un pago.")}
            ${etiquetaCampo("Método", `<select name="metodo" class="input-base">${opcionesMetodo()}</select>`)}
            ${etiquetaCampo("Estado", `<select name="estado" class="input-base"><option value="confirmada">Confirmada</option><option value="pendiente">Pendiente</option></select>`)}
            ${etiquetaCampo("Acompañantes", `<textarea name="acompanantes" class="input-base" placeholder="Un nombre por línea"></textarea>`)}
            ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base"></textarea>`)}
          </div>
        </details>
        <button class="btn-primary" type="submit" data-op="">Registrar reservación</button>
      </form>`
    )}
    <div class="table-scroll-wrap"><table class="hotel-table"><thead><tr><th>Número</th><th>Cliente</th><th>Habitación</th><th>Fechas</th><th>Estado</th><th></th></tr></thead>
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
                ? `<button class="btn-primary" type="button" data-convertir="${item.id}">Realizar check-in</button>`
                : item.estado === "pendiente"
                  ? `<button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="confirmada">Confirmar</button>`
                  : ""
            }${
              activas.some((reserva) => reserva.id === item.id)
                ? `<details class="gm-fold"><summary>Más</summary>
                   <button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="no_presentada">No presentada</button>
                   <button class="btn-danger" type="button" data-reserva="${item.id}" data-estado-reserva="cancelada">Cancelar</button>
                   </details>`
                : ""
            }</td>
          </tr>`
        )
        .join("")}</tbody></table></div>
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
      <p>${escapeHtml(reserva.clienteNombre || cliente?.nombre || "Huésped")} · ${escapeHtml(documento)}</p>
      <p>Habitación ${escapeHtml(reserva.habitacionNumero || habitacion?.numero || "—")} · piso ${escapeHtml(habitacion?.piso || "—")}</p>
      ${(reserva.segmentos || []).length > 1 ? reserva.segmentos.map((item) => `<p>Luego hab. ${escapeHtml(item.habitacionNumero || "")} del ${isoATexto(item.desde)} al ${isoATexto(item.hasta)}</p>`).join("") : ""}
      <p>Entrada ${isoATexto(reserva.fechaEntrada)} · Salida ${isoATexto(reserva.fechaSalida)} · ${noches} ${noches === 1 ? "noche" : "noches"}</p>
      <p>${reserva.cantidadHuespedes || 1} personas${acompanantes.length ? ` · Acompañantes: ${escapeHtml(acompanantes.join(", "))}` : " · Sin acompañantes"}</p>
      <p>Tarifa ${formatCurrency(reserva.tarifa || 0)} · Anticipo ${formatCurrency(reserva.anticipoMonto || 0)}</p>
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
        ${etiquetaCampo("Huésped", `<select name="clienteId" class="input-base" required><option value="">Buscar cliente</option>${state.clientes.filter((item) => item.activo !== false).map((item) => `<option value="${item.id}" ${reserva?.clienteId === item.id ? "selected" : ""}>${escapeHtml(item.nombre)}</option>`).join("")}</select>`)}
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
          ${etiquetaCampo("Tarifa por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" ${esAdmin() || !reserva ? "" : "readonly"} value="${reserva?.tarifa ?? tarifaDeHabitacion(habitacionPorId(habitacionInicial), state.config?.tarifasPorTipo || {})}" />`, reserva && !esAdmin() ? "La tarifa acordada solo la cambia administración." : "Se guarda en la estadía.")}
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
            `<details class="gm-fold mb-4"><summary>Trasladar a otra habitación</summary><form id="form-traslado" class="hotel-form mt-3">
              <h3 class="font-bold">Trasladar a otra habitación</h3>
              <p class="gm-help">La estadía, los consumos y los pagos siguen siendo los mismos. La habitación actual pasa a limpieza.</p>
              ${etiquetaCampo("Habitación nueva", `<select name="habitacionNuevaId" class="input-base" required><option value="">Selecciona una habitación</option>${opcionesHabitacion((item) => item.id !== estadia.habitacionId && ["disponible", "reservada"].includes(ocupacion(item)))}</select>`)}
              ${etiquetaCampo("Motivo del traslado", `<input name="motivo" class="input-base" required placeholder="Ejemplo: el huésped pidió una cama adicional" />`)}
              <label class="flex items-center gap-2"><input name="confirmarTarifa" type="checkbox" /> Confirmo aplicar la tarifa de la habitación nueva si es distinta</label>
              <button class="btn-secondary" type="submit">Trasladar huésped</button>
            </form></details>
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

const textoHabitacion = (item) => {
  const tarifa = tarifaDeHabitacion(item, state.config?.tarifasPorTipo || {});
  return `${item.numero || "—"} · ${item.tipo || "Sin tipo"} · ${item.capacidad || "—"} personas · ${tarifa ? formatCurrency(tarifa) : "Sin tarifa"}`;
};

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
  const tarifaInput = form.querySelector("[name=tarifa]");
  if (habitacion && tarifaInput && origen === "habitacionId") {
    tarifaInput.value = String(tarifaDeHabitacion(habitacion, state.config?.tarifasPorTipo || {}));
  }
  const tarifa = Number(tarifaInput?.value || 0);
  const anticipo = Number(form.querySelector("[name=anticipo]")?.value || 0);
  const total = round2(tarifa * fechas.noches);
  const saldo = round2(total - Math.min(anticipo, total));
  if (resumen) {
    resumen.innerHTML = `
      <p>Salida calculada: <strong>${isoATexto(fechas.salida)}</strong> · ${fechas.noches} ${fechas.noches === 1 ? "noche" : "noches"}</p>
      ${habitacion ? `<p>${escapeHtml(textoHabitacion(habitacion))}</p>` : `<p>Elige una habitación libre para ver el precio.</p>`}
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
  const propuestaElegida = event.target.closest("[data-propuesta]")?.dataset.propuesta;
  if (propuestaElegida != null && state.planes?.[propuestaElegida]) {
    state.propuesta = state.planes[propuestaElegida];
    state.vista = "reservaciones";
    render();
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
    state.precheck = {
      entrada: fechas.entrada,
      salida: fechas.salida,
      noches: fechas.noches,
      habitacionId: usar.dataset.usar,
      tarifa: tarifaDeHabitacion(habitacionPorId(usar.dataset.usar), state.config?.tarifasPorTipo || {})
    };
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
        clienteId: reserva.clienteId,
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
  const cliente = clientePorId(data.clienteId);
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

root().addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const boton = form.querySelector("[type=submit]");
  const data = datosForm(form);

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
  if (form.id === "form-hab") {
    const { saveHabitacion } = await import("../../firebase/firestore.js");
    await conBoton(boton, async () => {
      await saveHabitacion(null, {
        numero: safeText(data.numero),
        piso: safeText(data.piso),
        descripcion: safeText(data.descripcion),
        tipo: safeText(data.tipo) || "Estándar",
        capacidad: Number(data.capacidad || 2),
        tarifa: Number(data.tarifa || 0),
        tarifaPersonalizada: data.tarifaPersonalizada === "" ? "" : Number(data.tarifaPersonalizada),
        caracteristicas: safeText(data.caracteristicas),
        observaciones: safeText(data.observaciones),
        estado: data.estado || "disponible",
        huesped: "",
        fechaIngreso: "",
        fechaSalida: ""
      });
      alertSuccess("Habitación guardada.");
      form.reset();
    });
    return;
  }
  if (form.id === "form-reserva" && state.propuesta?.segmentos?.length > 1) {
    const plan = state.propuesta;
    if (!data.clienteId) return alertError("Elige el huésped antes de confirmar la alternativa.");
    if (!confirm("¿Confirmar esta alternativa con el cliente? Si una habitación ya no está libre, la reserva no se crea.")) return;
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await crearReservacion({
        requestId: boton.dataset.op,
        clienteId: data.clienteId,
        habitacionId: plan.segmentos[0].habitacionId,
        fechaEntrada: plan.segmentos[0].desde,
        fechaSalida: plan.segmentos.at(-1).hasta,
        cantidadHuespedes: Number(data.cantidadHuespedes || 1),
        tarifa: plan.segmentos[0].tarifa || 0,
        anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo },
        observaciones: data.observaciones,
        segmentos: plan.segmentos,
        estado: "confirmada",
        usuario: usuario()
      });
      boton.dataset.op = "";
      state.propuesta = null;
      alertSuccess(resultado.duplicado ? `La reservación ${resultado.numero} ya existía.` : `Reservación ${resultado.numero} registrada. El cambio de habitación queda propuesto, no se hace solo.`);
    });
    return;
  }
  if (form.id === "form-reserva") {
    const fechas = resolverFechasEstadia({
      modo: data.modoFecha || "noches",
      entrada: data.fechaEntrada,
      noches: Number(data.noches || 1),
      salida: data.fechaSalida
    });
    if (!fechas.ok) return alertError(fechas.error);
    data.fechaEntrada = fechas.entrada;
    data.fechaSalida = fechas.salida;
    const habitacion = habitacionPorId(data.habitacionId);
    if (habitacion?.capacidad && Number(data.cantidadHuespedes || 1) > Number(habitacion.capacidad)) {
      if (!esAdmin()) return alertError(`La habitación admite ${habitacion.capacidad} personas. Reduce la cantidad o pide a administración que autorice la excepción.`);
      const motivoCapacidad = prompt("Supera la capacidad. Escribe el motivo de la autorización.");
      if (!motivoCapacidad || motivoCapacidad.trim().length < 3) return alertError("La autorización necesita un motivo.");
      data.observaciones = `${data.observaciones || ""} Autorización de capacidad: ${data.cantidadHuespedes} personas. Motivo: ${motivoCapacidad.trim()}.`.trim();
    }
    const disponibilidad = puedeAsignarHabitacion({
      habitacion,
      desde: data.fechaEntrada,
      hasta: data.fechaSalida,
      hoy: hoy(),
      estadias: state.estadias,
      reservaciones: state.reservaciones
    });
    if (!disponibilidad.ok) return alertError(disponibilidad.mensaje);
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await crearReservacion({
        requestId: boton.dataset.op,
        clienteId: data.clienteId,
        habitacionId: data.habitacionId,
        fechaEntrada: data.fechaEntrada,
        fechaSalida: data.fechaSalida,
        cantidadHuespedes: Number(data.cantidadHuespedes || 1),
        tarifa: Number(data.tarifa || 0) > 0 ? Number(data.tarifa) : tarifaDeHabitacion(habitacion, state.config?.tarifasPorTipo || {}),
        anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo, referencia: data.referencia || "" },
        observaciones: data.observaciones,
        huespedesAdicionales: String(data.acompanantes || "")
          .split("\n")
          .map((nombre) => ({ nombre: nombre.trim() }))
          .filter((item) => item.nombre),
        estado: data.estado,
        usuario: usuario()
      });
      boton.dataset.op = "";
      alertSuccess(resultado.duplicado ? `La reservación ${resultado.numero} ya existía.` : `Reservación ${resultado.numero} registrada.`);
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
    if (!confirm("¿Trasladar al huésped? La habitación actual pasará a limpieza y la cuenta sigue en la misma estadía.")) return;
    await conBoton(boton, async () => {
      const resultado = await trasladarHabitacion({
        estadiaId: state.estadiaId,
        habitacionNuevaId: data.habitacionNuevaId,
        motivo: data.motivo,
        confirmarTarifa: data.confirmarTarifa === "on",
        usuario: usuario()
      });
      alertSuccess(resultado.duplicado ? "Ese traslado ya estaba registrado." : "Huésped trasladado. La habitación anterior quedó en limpieza.");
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
