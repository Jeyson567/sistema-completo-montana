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
  round2,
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
    .map((item) => `<option value="${item.id}">${escapeHtml(textoHabitacion(item))} · ${escapeHtml(ocupacion(item))}</option>`)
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
    ${etiquetaCampo(
      "Buscar en recepción",
      `<input id="buscar-global" class="input-base" placeholder="Ejemplo: Ana Pérez, 1234567890101 o H-00012" value="${escapeHtml(state.consulta)}" />`,
      "Busca por nombre, DPI, pasaporte, teléfono, número de habitación, estadía o reservación."
    )}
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
      ${etiquetaCampo("Fecha a consultar", `<input id="fecha-consulta" type="date" class="input-base" value="${escapeHtml(fecha)}" />`, "La salida de un huésped no ocupa la noche de ese día. Una reserva futura no aparece ocupada hoy.")}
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
        <p class="text-sm">Solo el nombre es obligatorio. Antes de guardar se buscan coincidencias por DPI, pasaporte y teléfono.</p>
        <div class="cols-2">
          ${etiquetaCampo("Nombre para mostrar", `<input name="nombre" class="input-base" required value="${escapeHtml(elegido?.nombre || "")}" placeholder="Ejemplo: Ana Pérez" />`, "Así aparecerá en recepción y en la cuenta.")}
          ${etiquetaCampo("Nombre completo", `<input name="nombreCompleto" class="input-base" value="${escapeHtml(elegido?.nombreCompleto || "")}" placeholder="Ejemplo: Ana María Pérez López" />`, "Opcional. Sirve para el contrato y el expediente.")}
          ${etiquetaCampo("Tipo de documento", `<select name="tipoDocumento" class="input-base"><option value="">Sin documento por ahora</option>${["dpi", "pasaporte", "nit", "otro"].map((item) => `<option value="${item}" ${elegido?.tipoDocumento === item ? "selected" : ""}>${item.toUpperCase()}</option>`).join("")}</select>`, "Opcional. Elige el documento principal.")}
          ${etiquetaCampo("DPI", `<input name="dpi" class="input-base" inputmode="numeric" value="${escapeHtml(elegido?.dpi || "")}" placeholder="Ejemplo: 1234567890101" />`, "Si ya existe, se abre ese expediente y no se crea otro.")}
          ${etiquetaCampo("Pasaporte", `<input name="pasaporte" class="input-base" value="${escapeHtml(elegido?.pasaporte || "")}" placeholder="Ejemplo: AB123456" />`)}
          ${etiquetaCampo("NIT", `<input name="nit" class="input-base" value="${escapeHtml(elegido?.nit || "")}" placeholder="Ejemplo: 1234567-8" />`)}
          ${etiquetaCampo("Teléfono", `<input name="telefono" class="input-base" inputmode="tel" value="${escapeHtml(elegido?.telefono || "")}" placeholder="Ejemplo: 55551234" />`)}
          ${etiquetaCampo("WhatsApp", `<input name="whatsapp" class="input-base" inputmode="tel" value="${escapeHtml(elegido?.whatsapp || "")}" placeholder="Ejemplo: 55551234" />`)}
          ${etiquetaCampo("Correo", `<input name="correo" type="email" class="input-base" value="${escapeHtml(elegido?.correo || "")}" placeholder="Ejemplo: ana@correo.com" />`)}
          ${etiquetaCampo("Lugar de procedencia", `<input name="procedencia" class="input-base" value="${escapeHtml(elegido?.procedencia || "")}" placeholder="Ejemplo: Antigua Guatemala" />`)}
          ${etiquetaCampo("Fecha de nacimiento", `<input name="fechaNacimiento" type="date" class="input-base" value="${escapeHtml(elegido?.fechaNacimiento || "")}" />`)}
        </div>
        ${etiquetaCampo("Dirección", `<input name="direccion" class="input-base" value="${escapeHtml(elegido?.direccion || "")}" placeholder="Ejemplo: 4a avenida 2-10, zona 1" />`)}
        ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base" placeholder="Ejemplo: prefiere planta baja">${escapeHtml(elegido?.observaciones || "")}</textarea>`, "Una observación no crea una deuda ni marca al cliente como moroso.")}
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
          ${etiquetaCampo("Capacidad máxima", `<input name="capacidad" type="number" min="1" class="input-base" value="2" />`, "Cantidad de personas. Una excepción no cambia este número.")}
          ${etiquetaCampo("Tarifa base por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="0" />`, "En quetzales. Ejemplo: 250.")}
          ${etiquetaCampo("Tarifa personalizada", `<input name="tarifaPersonalizada" type="number" min="0" step="0.01" class="input-base" placeholder="Vacío si usa la tarifa base" />`, "Si la escribes, esta habitación cobra ese monto y no el del tipo.")}
          ${etiquetaCampo("Estado inicial", `<select name="estado" class="input-base"><option value="disponible">Disponible</option><option value="limpieza">En limpieza</option><option value="mantenimiento">En mantenimiento</option></select>`, "Una estadía activa no se cambia desde aquí.")}
        </div>
        ${etiquetaCampo("Características", `<input name="caracteristicas" class="input-base" placeholder="Ejemplo: dos camas, aire acondicionado" />`)}
        ${etiquetaCampo("Observaciones internas", `<textarea name="observaciones" class="input-base" placeholder="Notas para recepción"></textarea>`)}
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
        <div class="cols-2">
          ${etiquetaCampo("Huésped", `<select name="clienteId" class="input-base" required><option value="">Buscar un cliente registrado</option>${state.clientes.filter((item) => item.activo !== false).map((item) => `<option value="${item.id}">${escapeHtml(item.nombre)}${item.dpi ? ` · DPI ${escapeHtml(item.dpi)}` : ""}</option>`).join("")}</select>`, "Si no aparece, créalo primero en Clientes. No hace falta volver a escribir sus datos.")}
          ${etiquetaCampo("Cómo indicar las fechas", `<select name="modoFecha" class="input-base"><option value="noches">Por cantidad de noches</option><option value="fechas">Por fechas exactas</option></select>`, "Puedes cambiar de modalidad. La entrada y las noches se conservan.")}
          ${etiquetaCampo("Fecha de entrada", `<input name="fechaEntrada" type="date" class="input-base" required value="${hoy()}" />`, "Día en que llega el huésped.")}
          ${etiquetaCampo("Cantidad de noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="1" />`, "Ejemplo: entrada 30 de noviembre y 3 noches sale el 3 de diciembre.")}
          ${etiquetaCampo("Fecha de salida", `<input name="fechaSalida" type="date" class="input-base" required />`, "Se calcula sola en la modalidad por noches. El día de salida queda libre para otro huésped.")}
          ${etiquetaCampo("Cantidad de huéspedes", `<input name="cantidadHuespedes" type="number" min="1" value="1" class="input-base" />`, "Incluye al titular. No puede superar la capacidad sin autorización.")}
        </div>
        <p data-ficha-cliente class="gm-help">Al elegir un cliente aparecen su documento y su teléfono.</p>
        ${etiquetaCampo("Habitación disponible", `<select name="habitacionId" class="input-base" required><option value="">Selecciona primero las fechas</option></select>`, "Solo aparecen habitaciones libres en esas fechas, con tipo, capacidad y precio.")}
        <div class="cols-2">
          ${etiquetaCampo("Precio por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" value="0" />`, "Sale de la habitación. Cámbialo solo si acuerdan otra tarifa.")}
          ${etiquetaCampo("Anticipo recibido ahora", `<input name="anticipo" type="number" min="0" step="0.01" class="input-base" value="0" />`, "Cero no crea un pago. Si hay anticipo, indica el método.")}
          ${etiquetaCampo("Método del anticipo", `<select name="metodo" class="input-base">${opcionesMetodo()}</select>`, "Efectivo, transferencia, tarjeta o depósito.")}
          ${etiquetaCampo("Estado de la reservación", `<select name="estado" class="input-base"><option value="confirmada">Confirmada</option><option value="pendiente">Pendiente de confirmación</option></select>`)}
        </div>
        <div class="gm-resumen" data-resumen>El total se calcula al indicar noches y habitación.</div>
        ${etiquetaCampo("Observaciones", `<textarea name="observaciones" class="input-base" placeholder="Ejemplo: llega después de las 8"></textarea>`)}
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
                ? `<button class="btn-primary" type="button" data-convertir="${item.id}">Recibir y hacer check-in</button>
                   <button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="confirmada">Confirmar reservación</button>
                   <button class="btn-secondary" type="button" data-reserva="${item.id}" data-estado-reserva="no_presentada">Marcar no presentada</button>
                   <button class="btn-danger" type="button" data-reserva="${item.id}" data-estado-reserva="cancelada">Cancelar reservación</button>`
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
      ${reserva ? `<p>Esta entrada recupera la reservación ${escapeHtml(reserva.numero || "")}. El anticipo ya registrado no se cobra otra vez.</p>` : ""}
      <input name="reservacionId" type="hidden" value="${escapeHtml(reservaId)}" />
      <div class="cols-2">
        ${etiquetaCampo("Huésped principal", `<select name="clienteId" class="input-base" required><option value="">Buscar cliente</option>${state.clientes.filter((item) => item.activo !== false).map((item) => `<option value="${item.id}" ${reserva?.clienteId === item.id ? "selected" : ""}>${escapeHtml(item.nombre)}</option>`).join("")}</select>`)}
        ${etiquetaCampo("Cómo indicar las fechas", `<select name="modoFecha" class="input-base"><option value="noches" ${reserva ? "" : "selected"}>Por cantidad de noches</option><option value="fechas" ${reserva ? "selected" : ""}>Por fechas exactas</option></select>`)}
        ${etiquetaCampo("Fecha de entrada", `<input name="fechaEntrada" type="date" class="input-base" required value="${escapeHtml(reserva?.fechaEntrada || hoy())}" />`)}
        ${etiquetaCampo("Cantidad de noches", `<input name="noches" type="number" min="1" step="1" class="input-base" value="${reserva ? nochesEntre(reserva.fechaEntrada, reserva.fechaSalida) || 1 : 1}" />`, "Una noche termina al día siguiente.")}
        ${etiquetaCampo("Fecha de salida", `<input name="fechaSalidaPrevista" type="date" class="input-base" required value="${escapeHtml(reserva?.fechaSalida || "")}" />`)}
        ${etiquetaCampo("Hora de entrada", `<input name="horaEntrada" type="time" class="input-base" />`, "Opcional.")}
        ${etiquetaCampo("Hora prevista de salida", `<input name="horaSalidaPrevista" type="time" class="input-base" />`, "Opcional. No cambia la cantidad de noches.")}
        ${etiquetaCampo("Cantidad de huéspedes", `<input name="cantidadHuespedes" type="number" min="1" class="input-base" value="${reserva?.cantidadHuespedes || 1}" />`, "Incluye al titular y a los acompañantes.")}
      </div>
      <p data-ficha-cliente class="gm-help"></p>
      ${etiquetaCampo("Habitación", `<select name="habitacionId" class="input-base" required data-inicial="${escapeHtml(reserva?.habitacionId || state.habitacionSeleccionada || "")}"><option value="${escapeHtml(reserva?.habitacionId || state.habitacionSeleccionada || "")}">Cargando disponibilidad</option></select>`, "Se listan las habitaciones libres para esas fechas.")}
      <div class="cols-2">
        ${etiquetaCampo("Tarifa acordada por noche", `<input name="tarifa" type="number" min="0" step="0.01" class="input-base" required value="${reserva?.tarifa ?? tarifaDeHabitacion(habitacionPorId(state.habitacionSeleccionada), state.config?.tarifasPorTipo || {})}" />`, "Queda guardada en la estadía. Un cambio posterior de tarifa no la modifica.")}
        ${etiquetaCampo("Anticipo de esta entrada", `<input name="anticipo" type="number" min="0" step="0.01" class="input-base" value="${reserva?.anticipoMonto || 0}" />`, reserva?.anticipoMonto ? "Este anticipo ya se cobró en la reservación. Déjalo igual para aplicarlo sin cobrarlo otra vez. Cero no crea un pago nuevo, pero tampoco aplica el anticipo anterior." : "Cero no crea un movimiento de pago.")}
        ${etiquetaCampo("Método de pago del anticipo", `<select name="metodo" class="input-base">${opcionesMetodo(reserva?.anticipoMetodo || "efectivo")}</select>`)}
      </div>
      <div class="gm-resumen" data-resumen>El total aparece al completar noches y habitación.</div>
      ${etiquetaCampo("Acompañante", `<input name="adicional" class="input-base" placeholder="Nombre completo, si viaja con alguien" />`, "Opcional. No es obligatorio agregar acompañantes.")}
      ${etiquetaCampo("Observaciones de la estadía", `<textarea name="observaciones" class="input-base">${escapeHtml(reserva?.observaciones || "")}</textarea>`)}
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
                ${etiquetaCampo("Concepto del cargo", `<input name="descripcion" class="input-base" required placeholder="Ejemplo: lavandería" />`)}
                ${etiquetaCampo("Cantidad", `<input name="cantidad" type="number" min="1" value="1" class="input-base" />`, "Unidades del servicio. Ejemplo: 2.")}
                ${etiquetaCampo("Precio unitario", `<input name="precio" type="number" min="0.01" step="0.01" class="input-base" required placeholder="Ejemplo: 25" />`, "En quetzales, por unidad.")}
                ${etiquetaCampo("Tipo de cargo", `<select name="tipoConsumo" class="input-base"><option value="servicio">Servicio de hotel</option><option value="bebidas">Bebidas</option><option value="restaurante">Restaurante</option><option value="cargo_manual">Otro cargo</option></select>`, "El restaurante cobrado en caja sigue teniendo su propio ticket.")}
              </div>
              <button class="btn-primary" type="submit">Agregar cargo a la cuenta</button>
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
              <p class="gm-help">La estadía, los consumos y los pagos siguen siendo los mismos. La habitación actual pasa a limpieza.</p>
              ${etiquetaCampo("Habitación nueva", `<select name="habitacionNuevaId" class="input-base" required><option value="">Selecciona una habitación</option>${opcionesHabitacion((item) => item.id !== estadia.habitacionId && ["disponible", "reservada"].includes(ocupacion(item)))}</select>`)}
              ${etiquetaCampo("Motivo del traslado", `<input name="motivo" class="input-base" required placeholder="Ejemplo: el huésped pidió una cama adicional" />`)}
              <label class="flex items-center gap-2"><input name="confirmarTarifa" type="checkbox" /> Confirmo aplicar la tarifa de la habitación nueva si es distinta</label>
              <button class="btn-secondary" type="submit">Trasladar huésped</button>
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
  if (!form) return;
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
    state.vista = "checkin";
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
    if (habitacion?.capacidad && Number(data.cantidadHuespedes || 1) > Number(habitacion.capacidad)) {
      if (!esAdmin()) return alertError(`La habitación admite ${habitacion.capacidad} personas. Reduce la cantidad o pide a administración que autorice la excepción.`);
      const motivoCapacidad = prompt("Supera la capacidad. Escribe el motivo de la autorización.");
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
