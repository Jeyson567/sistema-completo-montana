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
  compararNumeroHabitacion,
  estadoOperativoHabitacion,
  evaluarCliente,
  hoyISO,
  isoATexto,
  METODOS_PAGO_BASE,
  nochesEntre,
  puedeAsignarHabitacion,
  resolverFechasEstadia,
  resumirHabitaciones,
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

const ocupacion = (habitacion) => estadoOperativoHabitacion(habitacion, contexto());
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
    .map((item) => `<option value="${item.id}">${escapeHtml(item.numero)} — ${escapeHtml(ocupacion(item))}</option>`)
    .join("");

const renderNav = () => {
  const nav = document.getElementById("hotel-nav");
  const vistas = [
    ["tablero", "Recepción"],
    ["clientes", "Clientes"],
    ["habitaciones", "Habitaciones"],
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

const tarjetaHabitacion = (item, fecha) => {
  const estado = estadoOperativoHabitacion(item, { ...contexto(), fecha, hoy: hoy() });
  const estadia = item.estadiaActivaId ? estadiaPorId(item.estadiaActivaId) : null;
  const tarifa = tarifaDeHabitacion(item, state.config?.tarifasPorTipo || {});
  return `<button type="button" class="room-card room-${estado}" data-abrir-hab="${item.id}">
    <span class="room-status">${escapeHtml(estado)}</span>
    <strong class="room-number">${escapeHtml(item.numero || "—")}</strong>
    <span class="room-type">${escapeHtml(item.tipo || "Sin tipo")}${item.piso ? ` · ${escapeHtml(item.piso)}` : ""}</span>
    <span class="room-meta">${item.capacidad ? `${escapeHtml(String(item.capacidad))} huéspedes · ` : ""}${tarifa ? formatCurrency(tarifa) : "Sin tarifa"}</span>
    <p>${escapeHtml(fecha === hoy() ? estadia?.clienteNombre || (estado === "ocupada" ? item.huesped || "" : "") : "")}</p>
  </button>`;
};

const renderTablero = () => {
  const dia = hoy();
  const fecha = state.fechaConsulta || dia;
  const resumen = resumirHabitaciones(state.habitaciones, { ...contexto(), fecha, hoy: dia });
  const llegadas = state.reservaciones.filter((item) => ["pendiente", "confirmada"].includes(item.estado) && item.fechaEntrada === dia);
  const salidas = state.estadias.filter((item) => item.estado === "abierta" && item.fechaSalidaPrevista === dia);
  const proximas = state.reservaciones
    .filter((item) => ["pendiente", "confirmada"].includes(item.estado) && item.fechaEntrada > dia)
    .sort((a, b) => String(a.fechaEntrada).localeCompare(String(b.fechaEntrada)))
    .slice(0, 5);
  const pendientes = state.estadias.filter((item) => item.estado === "abierta" && Number(item.saldoPendiente) > 0.009);
  const revision = state.limpiezas.filter((item) => item.estado === "en_revision");
  const alertas = state.clientes
    .map((cliente) => ({ cliente, alerta: alertaCliente(cliente, { estadias: state.estadias }) }))
    .filter((item) => item.alerta.nivel !== "limpia");
  const filtro = state.filtroHabitacion;
  const busqueda = state.busqueda.toLowerCase();
  const lista = state.habitaciones
    .filter((item) => (filtro === "todas" ? true : estadoOperativoHabitacion(item, { ...contexto(), fecha, hoy: dia }) === filtro))
    .filter((item) => `${item.numero ?? ""} ${item.tipo ?? ""} ${item.piso ?? ""}`.toLowerCase().includes(busqueda))
    .sort((a, b) => compararNumeroHabitacion(a.numero, b.numero));
  const resultados = buscarRecepcion(state.consulta, state);
  const indicador = (titulo, valor, vista) =>
    `<button type="button" class="metric-card text-left" data-ir="${vista}"><p>${titulo}</p><strong>${valor}</strong></button>`;
  const pisos = agruparHabitacionesPorPiso(lista);
  root().innerHTML = `
    <div class="flex flex-wrap gap-2 mb-4">
      <button type="button" class="btn-primary" data-ir="checkin">Nuevo check-in</button>
      <button type="button" class="btn-secondary" data-ir="cuentas">Check-out</button>
      <button type="button" class="btn-secondary" data-ir="reservaciones">Nueva reservación</button>
      <button type="button" class="btn-secondary" data-ir="clientes">Buscar huésped</button>
    </div>
    <input id="buscar-global" class="input-base mb-3" placeholder="Nombre, DPI, teléfono, habitación, estadía o reservación" value="${escapeHtml(state.consulta)}" />
    ${resultados.length ? `<div class="flex flex-wrap gap-2 mb-4">${resultados.map((item) => `<button type="button" class="btn-secondary" data-resultado="${item.tipo}" data-id="${item.id}">${escapeHtml(item.titulo)} · ${escapeHtml(item.detalle || item.tipo)}</button>`).join("")}</div>` : ""}
    <section class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${indicador("Llegadas hoy", llegadas.length, "reservaciones")}
      ${indicador("Salidas hoy", salidas.length, "cuentas")}
      ${indicador("Próximas reservas", proximas.length, "reservaciones")}
      ${indicador("Listas", resumen.totales.disponible, "tablero")}
      ${indicador("En limpieza", resumen.totales.limpieza, "limpieza")}
      ${indicador("Por revisar", revision.length, "limpieza")}
      ${indicador("Alertas", alertas.length, "clientes")}
      ${indicador("Cuentas con saldo", pendientes.length, "cuentas")}
    </section>
    ${proximas.length ? tarjeta("Reservaciones próximas", proximas.map((item) => `<p>Hab ${escapeHtml(item.habitacionNumero || "—")} · ${isoATexto(item.fechaEntrada)} · ${escapeHtml(item.estado)}</p>`).join("")) : ""}
    <div class="flex flex-wrap gap-2 mb-4 items-end">
      <input id="fecha-consulta" type="date" class="input-base max-w-xs" value="${escapeHtml(fecha)}" />
      <button type="button" class="${state.vistaPlano === "tarjetas" ? "btn-primary" : "btn-secondary"}" data-plano="tarjetas">Tarjetas</button>
      <button type="button" class="${state.vistaPlano === "pisos" ? "btn-primary" : "btn-secondary"}" data-plano="pisos">Por piso</button>
      ${["todas", "disponible", "ocupada", "reservada", "limpieza", "mantenimiento"]
        .map((item) => `<button type="button" class="${filtro === item ? "btn-primary" : "btn-secondary"}" data-filtro="${item}">${{ todas: "Todas", disponible: "Disponibles", ocupada: "Ocupadas", reservada: "Reservadas", limpieza: "Limpieza", mantenimiento: "Mantenimiento" }[item]}</button>`)
        .join("")}
    </div>
    ${
      state.vistaPlano === "pisos"
        ? pisos.map((grupo) => `<h2 class="text-xl mb-2">${escapeHtml(grupo.piso)}</h2><div class="hotel-grid mb-4">${grupo.habitaciones.map((item) => tarjetaHabitacion(item, fecha)).join("")}</div>`).join("") || `<p class="gm-empty">No hay habitaciones para ese filtro.</p>`
        : `<div class="hotel-grid">${lista.map((item) => tarjetaHabitacion(item, fecha)).join("") || `<p class="gm-empty">No hay habitaciones para ese filtro.</p>`}</div>`
    }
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
        <p class="text-sm text-slate-500">Solo el nombre es obligatorio. Lo demás puede completarse después.</p>
        <div class="cols-2">
          <input name="nombre" class="input-base" placeholder="Nombre" required value="${escapeHtml(elegido?.nombre || "")}" />
          <input name="nombreCompleto" class="input-base" placeholder="Nombre completo" value="${escapeHtml(elegido?.nombreCompleto || "")}" />
          <select name="tipoDocumento" class="input-base">
            <option value="">Documento (opcional)</option>
            ${["dpi", "pasaporte", "nit", "otro"].map((item) => `<option ${elegido?.tipoDocumento === item ? "selected" : ""}>${item}</option>`).join("")}
          </select>
          <input name="dpi" class="input-base" placeholder="DPI" value="${escapeHtml(elegido?.dpi || "")}" />
          <input name="pasaporte" class="input-base" placeholder="Pasaporte" value="${escapeHtml(elegido?.pasaporte || "")}" />
          <input name="nit" class="input-base" placeholder="NIT" value="${escapeHtml(elegido?.nit || "")}" />
          <input name="telefono" class="input-base" placeholder="Teléfono" value="${escapeHtml(elegido?.telefono || "")}" />
          <input name="whatsapp" class="input-base" placeholder="WhatsApp" value="${escapeHtml(elegido?.whatsapp || "")}" />
          <input name="correo" class="input-base" placeholder="Correo" value="${escapeHtml(elegido?.correo || "")}" />
          <input name="procedencia" class="input-base" placeholder="Procedencia" value="${escapeHtml(elegido?.procedencia || "")}" />
          <input name="fechaNacimiento" type="date" class="input-base" value="${escapeHtml(elegido?.fechaNacimiento || "")}" />
        </div>
        <input name="direccion" class="input-base" placeholder="Dirección" value="${escapeHtml(elegido?.direccion || "")}" />
        <textarea name="observaciones" class="input-base" placeholder="Observaciones">${escapeHtml(elegido?.observaciones || "")}</textarea>
        <div class="flex flex-wrap gap-2">
          <button class="btn-primary" type="submit">${elegido ? "Guardar cambios" : "Crear expediente"}</button>
          <button class="btn-secondary" type="button" id="cliente-nuevo">Nuevo</button>
          ${elegido ? `<button class="btn-secondary" type="button" id="cliente-activo" data-activo="${elegido.activo === false ? "1" : "0"}">${elegido.activo === false ? "Reactivar" : "Desactivar"}</button>` : ""}
        </div>
      </form>`
    )}
    <input id="buscar-cliente" class="input-base mb-3" placeholder="Buscar por nombre, DPI o teléfono" value="${escapeHtml(state.busqueda)}" />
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
              <input name="motivo" class="input-base" placeholder="Motivo" required />
              <textarea name="descripcion" class="input-base" placeholder="Qué ocurrió" required></textarea>
              <input name="monto" type="number" min="0" step="0.01" class="input-base" placeholder="Monto, solo si hay un cargo real" />
              <button class="btn-secondary" type="submit">Registrar incidencia</button>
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
          <input name="numero" class="input-base" placeholder="Número" required />
          <input name="descripcion" class="input-base" placeholder="Nombre o descripción" />
          <input name="piso" class="input-base" placeholder="Piso" />
          <input name="tipo" class="input-base" placeholder="Tipo" value="Estándar" />
          <input name="capacidad" type="number" min="1" class="input-base" placeholder="Capacidad" value="2" />
          <input name="tarifa" type="number" min="0" step="0.01" class="input-base" placeholder="Tarifa base" value="0" />
          <input name="tarifaPersonalizada" type="number" min="0" step="0.01" class="input-base" placeholder="Tarifa personalizada, si aplica" />
          <select name="estado" class="input-base"><option>disponible</option><option>limpieza</option><option>mantenimiento</option></select>
        </div>
        <input name="caracteristicas" class="input-base" placeholder="Características" />
        <textarea name="observaciones" class="input-base" placeholder="Observaciones"></textarea>
        <button class="btn-primary" type="submit">Guardar habitación</button>
      </form>`
    )}
    <div class="table-scroll-wrap"><table class="hotel-table"><thead><tr><th>Número</th><th>Tipo</th><th>Estado real</th><th>Tarifa</th><th>Capacidad</th></tr></thead>
      <tbody>${lista
        .map(
          (item) => `<tr><td>${escapeHtml(item.numero)}</td><td>${escapeHtml(item.tipo || "—")}</td><td>${escapeHtml(ocupacion(item))}</td><td>${formatCurrency(item.tarifa || 0)}</td><td>${item.capacidad || "—"}</td></tr>`
        )
        .join("")}</tbody></table></div>
  `;
};

const renderReservaciones = () => {
  const activas = state.reservaciones.filter((item) => ["pendiente", "confirmada"].includes(item.estado));
  root().innerHTML = `
    ${tarjeta(
      "Nueva reservación",
      `<form id="form-reserva" class="hotel-form">
        <select name="clienteId" class="input-base" required><option value="">Cliente</option>${state.clientes
          .filter((item) => item.activo !== false)
          .map((item) => `<option value="${item.id}">${escapeHtml(item.nombre)}</option>`)
          .join("")}</select>
        <select name="habitacionId" class="input-base" required><option value="">Habitación</option>${opcionesHabitacion(() => true)}</select>
        <div class="cols-2">
          <input name="fechaEntrada" type="date" class="input-base" required value="${hoy()}" />
          <input name="fechaSalida" type="date" class="input-base" required />
          <input name="cantidadHuespedes" type="number" min="1" value="1" class="input-base" />
          <input name="tarifa" type="number" min="0" step="0.01" value="0" class="input-base" />
          <input name="anticipo" type="number" min="0" step="0.01" value="0" class="input-base" placeholder="Anticipo opcional" />
          <select name="metodo" class="input-base">${opcionesMetodo()}</select>
        </div>
        <select name="estado" class="input-base"><option value="confirmada">Confirmada</option><option value="pendiente">Pendiente</option></select>
        <textarea name="observaciones" class="input-base" placeholder="Observaciones"></textarea>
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
              activas.some((reserva) => reserva.id === item.id)
                ? `<button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="confirmada">Confirmar</button>
                   <button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="no_presentada">No presentada</button>
                   <button class="btn-danger" type="button" data-reserva="${item.id}" data-estado-reserva="cancelada">Cancelar</button>`
                : ""
            }</td>
          </tr>`
        )
        .join("")}</tbody></table></div>
  `;
};

const renderCheckin = () => {
  const reservaId = new URLSearchParams(location.hash.slice(1)).get("reserva") || "";
  const reserva = state.reservaciones.find((item) => item.id === reservaId);
  root().innerHTML = tarjeta(
    "Check-in",
    `<form id="form-checkin" class="hotel-form">
      <select name="clienteId" class="input-base" required><option value="">Cliente</option>${state.clientes
        .filter((item) => item.activo !== false)
        .map((item) => `<option value="${item.id}" ${reserva?.clienteId === item.id ? "selected" : ""}>${escapeHtml(item.nombre)}</option>`)
        .join("")}</select>
      <select name="habitacionId" class="input-base" required><option value="">Habitación</option>${opcionesHabitacion(
        (item) => ["disponible", "reservada", "ocupada"].includes(ocupacion(item))
      ).replace(`value="${reserva?.habitacionId || state.habitacionSeleccionada || ""}"`, `value="${reserva?.habitacionId || state.habitacionSeleccionada || ""}" selected`)}</select>
      <input name="reservacionId" type="hidden" value="${escapeHtml(reservaId)}" />
      <div class="cols-2">
        <select name="modoFecha" class="input-base"><option value="noches">Por noches</option><option value="fechas" ${reserva ? "selected" : ""}>Fechas exactas</option></select>
        <input name="noches" type="number" min="1" step="1" class="input-base" value="${reserva ? nochesEntre(reserva.fechaEntrada, reserva.fechaSalida) || 1 : 1}" />
        <input name="fechaEntrada" type="date" class="input-base" required value="${escapeHtml(reserva?.fechaEntrada || hoy())}" />
        <input name="horaEntrada" type="time" class="input-base" />
        <input name="fechaSalidaPrevista" type="date" class="input-base" required value="${escapeHtml(reserva?.fechaSalida || "")}" />
        <input name="horaSalidaPrevista" type="time" class="input-base" />
        <input name="cantidadHuespedes" type="number" min="1" class="input-base" value="${reserva?.cantidadHuespedes || 1}" />
        <input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="${reserva?.tarifa ?? tarifaDeHabitacion(habitacionPorId(state.habitacionSeleccionada), state.config?.tarifasPorTipo || {})}" placeholder="Tarifa acordada" required />
        <input name="anticipo" type="number" min="0" step="0.01" class="input-base" value="${reserva?.anticipoMonto || 0}" />
        <select name="metodo" class="input-base">${opcionesMetodo(reserva?.anticipoMetodo || "efectivo")}</select>
      </div>
      <input name="adicional" class="input-base" placeholder="Huésped adicional (opcional)" />
      <textarea name="observaciones" class="input-base" placeholder="Observaciones">${escapeHtml(reserva?.observaciones || "")}</textarea>
      <p>Total del hospedaje: <strong data-total-hospedaje>${formatCurrency(0)}</strong></p>
      <button class="btn-primary" type="submit" data-op="">Confirmar entrada y generar contrato</button>
    </form>`
  );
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
          ? `<form id="form-cargo" class="hotel-form mt-4" data-op="">
              <div class="cols-2">
                <input name="descripcion" class="input-base" placeholder="Servicio o cargo" required />
                <input name="cantidad" type="number" min="1" value="1" class="input-base" />
                <input name="precio" type="number" min="0.01" step="0.01" class="input-base" required placeholder="Precio" />
                <select name="tipoConsumo" class="input-base"><option value="servicio">servicio</option><option value="bebidas">bebidas</option><option value="restaurante">restaurante</option><option value="cargo_manual">cargo manual</option></select>
              </div>
              <button class="btn-primary" type="submit">Agregar cargo</button>
            </form>`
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
          ? `<form id="form-pago" class="hotel-form mt-4">
              <div class="cols-2">
                <select name="tipo" class="input-base"><option value="abono">Abono</option><option value="anticipo">Anticipo</option><option value="pago">Pago</option><option value="ajuste_credito">Crédito / ajuste</option></select>
                <input name="monto" type="number" min="0.01" step="0.01" class="input-base" required />
                <select name="metodoPago" class="input-base">${opcionesMetodo()}</select>
                <select name="cuentaAplicada" class="input-base"><option value="hospedaje">Aplicar a hospedaje</option><option value="restaurante">Aplicar a restaurante</option></select>
                <input name="referencia" class="input-base" placeholder="Referencia" />
              </div>
              <input name="observaciones" class="input-base" placeholder="Observaciones" />
              <button class="btn-primary" type="submit" data-op="">Registrar movimiento</button>
            </form>`
          : ""
      }`
    )}
    ${
      estadia.estado === "abierta"
        ? tarjeta(
            "Check-out",
            `<form id="form-traslado" class="hotel-form mb-4">
              <h3 class="font-bold">Trasladar a otra habitación</h3>
              <select name="habitacionNuevaId" class="input-base" required><option value="">Habitación nueva</option>${opcionesHabitacion((item) => item.id !== estadia.habitacionId && ["disponible", "reservada"].includes(ocupacion(item)))}</select>
              <input name="motivo" class="input-base" placeholder="Motivo del traslado" required />
              <label class="flex items-center gap-2"><input name="confirmarTarifa" type="checkbox" /> Confirmo el cambio de tarifa si la habitación nueva cobra distinto</label>
              <button class="btn-secondary" type="submit">Trasladar</button>
            </form>
            <form id="form-checkout" class="hotel-form">
              <div class="cols-2">
                <input name="fechaSalidaReal" type="date" class="input-base" required value="${hoy()}" />
                <input name="horaSalidaReal" type="time" class="input-base" />
                <input name="pagoFinal" type="number" min="0" step="0.01" class="input-base" value="${Math.max(0, saldo)}" />
                <select name="metodoPago" class="input-base">${opcionesMetodo()}</select>
              </div>
              <input name="referencia" class="input-base" placeholder="Referencia del pago final" />
              ${
                esAdmin()
                  ? `<label class="text-sm"><input type="checkbox" name="autorizarSaldo" /> Autorizar cierre con saldo pendiente</label>
                     <input name="motivoSaldo" class="input-base" placeholder="Justificación, solo si queda saldo" />`
                  : `<p class="text-sm">Si queda saldo, la cuenta no se cierra. Administración puede autorizarlo.</p>`
              }
              <button class="btn-danger" type="submit">Cerrar estadía</button>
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
      <select name="habitacionId" class="input-base">${opcionesHabitacion((item) => !item.estadiaActivaId && item.estado !== "ocupada")}</select>
      <input name="responsable" class="input-base" placeholder="Responsable" />
      <input name="observaciones" class="input-base" placeholder="Motivo del mantenimiento" required />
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
      <input name="nombreComercial" class="input-base" value="${escapeHtml(config.nombreComercial || "GRAN MONTANA")}" />
      <input name="direccion" class="input-base" placeholder="Dirección, si deseas imprimirla" value="${escapeHtml(config.direccion || "")}" />
      <input name="nit" class="input-base" placeholder="NIT, si deseas imprimirlo" value="${escapeHtml(config.nit || "")}" />
      <input name="telefono" class="input-base" placeholder="Teléfono" value="${escapeHtml(config.telefono || "")}" />
      <input name="correo" class="input-base" placeholder="Correo" value="${escapeHtml(config.correo || "")}" />
      <textarea name="condiciones" class="input-base min-h-[140px]" placeholder="Condiciones que el establecimiento quiere imprimir. Si lo dejas vacío, el contrato lo indica.">${escapeHtml(config.condiciones || "")}</textarea>
      <input name="metodosPago" class="input-base" value="${escapeHtml((config.metodosPago || METODOS_PAGO_BASE).join(", "))}" />
      <label><input type="checkbox" name="limpiezaObligatoria" ${config.limpiezaObligatoria === false ? "" : "checked"} /> El check-out deja la habitación en limpieza</label>
      <textarea name="checklist" class="input-base min-h-[160px]" placeholder="Una tarea de limpieza por línea">${escapeHtml((state.checklist || []).map((item) => item.nombre).join("\n"))}</textarea>
      <button class="btn-primary" type="submit">Guardar configuración</button>
    </form>`
  );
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
    reservaciones: renderReservaciones,
    checkin: renderCheckin,
    cuentas: renderCuentas,
    limpieza: renderLimpieza,
    informes: renderInformes,
    config: renderConfig
  };
  (vistas[state.vista] || renderTablero)();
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
  const form = event.target.closest("#form-checkin");
  if (!form || !["modoFecha", "noches", "fechaEntrada", "fechaSalidaPrevista", "tarifa"].includes(event.target.name)) return;
  const data = datosForm(form);
  const fechas = resolverFechasEstadia({
    modo: data.modoFecha || "noches",
    entrada: data.fechaEntrada,
    noches: Number(data.noches || 1),
    salida: data.fechaSalidaPrevista
  });
  const salida = form.querySelector("[name=fechaSalidaPrevista]");
  const noches = form.querySelector("[name=noches]");
  if (!fechas.ok) return;
  if (data.modoFecha !== "fechas" && salida) salida.value = fechas.salida;
  if (data.modoFecha === "fechas" && noches) noches.value = String(fechas.noches);
  const tarifa = Number(data.tarifa || 0);
  const total = form.querySelector("[data-total-hospedaje]");
  if (total) total.textContent = formatCurrency(tarifa * fechas.noches);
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
  if (form.id === "form-reserva") {
    const noches = nochesEntre(data.fechaEntrada, data.fechaSalida);
    if (!noches) return alertError("Revisa las fechas.");
    const habitacion = habitacionPorId(data.habitacionId);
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
        tarifa: Number(data.tarifa || habitacion?.tarifa || 0),
        anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo, referencia: data.referencia || "" },
        observaciones: data.observaciones,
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
    const cliente = clientePorId(data.clienteId);
    const alerta = cliente ? alertaCliente(cliente, { estadias: state.estadias }) : { nivel: "limpia", texto: "" };
    if (alerta.nivel !== "limpia" && !confirm(`${alerta.texto} La alerta no impide la entrada. ¿Continuar después de revisarla?`)) return;
    const habitacion = habitacionPorId(data.habitacionId);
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
    if (!confirm("¿Confirmar la entrada y generar el contrato?")) return;
    if (!boton.dataset.op) boton.dataset.op = nuevoId();
    await conBoton(boton, async () => {
      const resultado = await realizarCheckIn({
        requestId: boton.dataset.op,
        clienteId: data.clienteId,
        habitacionId: data.habitacionId,
        reservacionId: data.reservacionId || "",
        fechaEntrada: data.fechaEntrada,
        horaEntrada: data.horaEntrada,
        fechaSalidaPrevista: data.fechaSalidaPrevista,
        horaSalidaPrevista: data.horaSalidaPrevista,
        cantidadHuespedes: Number(data.cantidadHuespedes || 1),
        tarifa: Number(data.tarifa || 0),
        anticipo: { monto: Number(data.anticipo || 0), metodo: data.metodo, referencia: data.referencia || "" },
        huespedesAdicionales: data.adicional ? [{ nombre: data.adicional }] : [],
        observaciones: data.observaciones,
        alertaRevisada: alerta.nivel !== "limpia",
        usuario: usuario()
      });
      state.estadiaId = resultado.id;
      state.vista = "cuentas";
      boton.dataset.op = "";
      alertSuccess(resultado.duplicado ? `La estadía ${resultado.numero} ya estaba registrada.` : `Entrada ${resultado.numero} confirmada.`);
      render();
    });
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
