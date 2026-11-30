import { observeAuth } from "../firebase/auth.js";
import { getValidatedProfile, getFriendlyAuthError, handleAuthFailure } from "./auth-session.js";
import { buildSidebar } from "../components/sidebar.js";
import { alertError } from "./alerts.js";
import { listenHabitaciones, listenInventario, listenPedidos, listenVentas } from "../firebase/firestore.js";
import { listenEstadias, listenMovimientosHotel, listenReservaciones } from "../firebase/hotel.js";
import { formatCurrency, escapeHtml, toNumber } from "./helpers.js";
import { esIngresoRestauranteCobrado, hoyISO, resumirHabitaciones, round2 } from "./hotel-logic.js";

const dashboardContent = document.getElementById("dashboard-content");
let ventasCache = null;
let inventarioCache = [];
let pedidosCache = [];
let habitacionesCache = null;
let reservacionesCache = [];
let estadiasCache = [];
let movimientosCache = [];
let chartVentas = null;
let chartProductos = null;
let filtroActual = "hoy";

const parseVentaDate = (venta) => {
  if (venta?.fechaRegistro?.seconds) return new Date(venta.fechaRegistro.seconds * 1000);
  const [d, m, y] = String(venta?.fecha ?? "").split("/").map(Number);
  if (d && m && y) return new Date(y, m - 1, d);
  return null;
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const rangeByFilter = () => {
  const now = new Date();
  const customFrom = document.getElementById("dash-from")?.value;
  const customTo = document.getElementById("dash-to")?.value;
  if (filtroActual === "ayer") {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    return { from: startOfDay(d), to: endOfDay(d) };
  }
  if (filtroActual === "semana") {
    const d = startOfDay(now);
    d.setDate(d.getDate() - d.getDay());
    return { from: d, to: endOfDay(now) };
  }
  if (filtroActual === "mes") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
  if (filtroActual === "anio") return { from: new Date(now.getFullYear(), 0, 1), to: endOfDay(now) };
  if (filtroActual === "personalizado" && customFrom && customTo) {
    return { from: startOfDay(new Date(customFrom)), to: endOfDay(new Date(customTo)) };
  }
  return { from: startOfDay(now), to: endOfDay(now) };
};

const ventasFiltradas = () => {
  const { from, to } = rangeByFilter();
  return (ventasCache ?? []).filter((venta) => {
    if (!esIngresoRestauranteCobrado(venta)) return false;
    const date = parseVentaDate(venta);
    return date && date >= from && date <= to;
  });
};

const costoVenta = (venta) =>
  (venta.inventarioDescuentos ?? []).reduce((sum, item) => {
    const inv = inventarioCache.find((x) => x.id === item.inventarioId);
    return sum + toNumber(item.cantidad, 0) * toNumber(inv?.costo, 0);
  }, 0);

const groupProductos = (ventas) => {
  const map = new Map();
  for (const venta of ventas) {
    for (const p of venta.productos ?? []) {
      const nombre = p.nombre ?? "Producto";
      const prev = map.get(nombre) ?? { nombre, cantidad: 0, total: 0 };
      prev.cantidad += toNumber(p.cantidad, 1);
      prev.total += toNumber(p.subtotal, 0);
      map.set(nombre, prev);
    }
  }
  return [...map.values()].sort((a, b) => b.cantidad - a.cantidad);
};

const groupByField = (ventas, field) => {
  const map = new Map();
  for (const venta of ventas) {
    const key = venta[field] || "Sin dato";
    const prev = map.get(key) ?? { nombre: key, total: 0, ventas: 0 };
    prev.total += toNumber(venta.total, 0);
    prev.ventas += 1;
    map.set(key, prev);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
};

const avgKitchenMinutes = () => {
  const tiempos = pedidosCache
    .map((p) => {
      const start = toNumber(p.timestamp, 0);
      const end = toNumber(p.timestampListo, 0);
      return start && end && end > start ? (end - start) / 60000 : null;
    })
    .filter((n) => Number.isFinite(n));
  if (!tiempos.length) return 0;
  return tiempos.reduce((s, n) => s + n, 0) / tiempos.length;
};

const renderList = (items, empty = "Sin datos") => {
  if (!items.length) return `<p class="text-zinc-500 text-sm">${empty}</p>`;
  return `<div class="space-y-2">${items
    .map(
      (item) => `
      <div class="flex justify-between gap-3 rounded-xl bg-white/60 border border-slate-200 px-3 py-2">
        <span class="font-medium text-slate-700">${escapeHtml(item.nombre)}</span>
        <span class="text-slate-500">${item.cantidad ?? item.ventas ?? ""} ${item.total ? formatCurrency(item.total) : ""}</span>
      </div>`
    )
    .join("")}</div>`;
};

const dinero = (valor, listo) => (listo ? formatCurrency(valor) : `<span class="gm-skeleton" style="width:7rem;height:1.6rem;display:block"></span>`);

const ingresosRecepcion = () => {
  const { from, to } = rangeByFilter();
  const tipos = new Set(["anticipo", "abono", "pago", "liquidacion"]);
  let recibido = 0;
  let devuelto = 0;
  for (const mov of movimientosCache) {
    const fecha = parseVentaDate(mov);
    if (!fecha || fecha < from || fecha > to) continue;
    const monto = toNumber(mov.monto, 0);
    if (tipos.has(mov.tipo)) recibido += monto;
    if (mov.tipo === "reversion") devuelto += monto;
  }
  return round2(recibido - devuelto);
};

const renderDashboard = (profile = {}) => {
  if (!dashboardContent) return;
  const ventas = ventasFiltradas();
  const ventasListas = Array.isArray(ventasCache);
  const hotelListo = Array.isArray(habitacionesCache);
  const total = ventas.reduce((sum, venta) => sum + toNumber(venta.total, 0), 0);
  const subtotal = ventas.reduce((sum, venta) => sum + toNumber(venta.subtotal, 0), 0);
  const utilidad = ventas.reduce((sum, venta) => sum + toNumber(venta.subtotal, 0) - costoVenta(venta), 0);
  const productos = groupProductos(ventas);
  const meseros = groupByField(ventas, "mesero");
  const clientes = groupByField(ventas.filter((v) => v.cliente || v.huesped), "cliente");
  const barProductos = productos.filter((p) => /cerveza|licor|vino|gaseosa|jugo|agua|energizante|coctel|bar/i.test(p.nombre));

  const ahora = new Date();
  const hora = ahora.getHours();
  const saludo = hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
  const hoy = hoyISO(ahora);
  const resumen = hotelListo
    ? resumirHabitaciones(habitacionesCache, { hoy, fecha: hoy, estadias: estadiasCache, reservaciones: reservacionesCache })
    : null;
  const ocupacion = resumen?.totales;
  const recepcion = ingresosRecepcion();
  const proximas = reservacionesCache
    .filter((item) => ["pendiente", "confirmada"].includes(item.estado) && String(item.fechaEntrada || "") >= hoy)
    .sort((a, b) => String(a.fechaEntrada).localeCompare(String(b.fechaEntrada)))
    .slice(0, 5);
  const actividad = [...(ventasCache ?? [])]
    .filter((item) => item?.ticket)
    .slice(0, 6);

  dashboardContent.className = "space-y-5";
  dashboardContent.innerHTML = `
    <section class="gm-hero">
      <div>
        <p class="gm-kicker">Gran Montana</p>
        <h1>${saludo}${profile.nombre ? `, ${escapeHtml(profile.nombre)}` : ""}</h1>
        <p>${ahora.toLocaleDateString("es-GT", { weekday: "long", day: "numeric", month: "long" })} · ${escapeHtml(profile.rol || "")}</p>
      </div>
      <div class="flex flex-wrap gap-2 items-end">
        <label class="gm-field text-sm">Periodo del informe
        <select id="dash-filter" class="input-base light-input w-auto">
          <option value="hoy">Hoy</option>
          <option value="ayer">Ayer</option>
          <option value="semana">Esta semana</option>
          <option value="mes">Este mes</option>
          <option value="anio">Este año</option>
          <option value="personalizado">Personalizado</option>
        </select>
        </label>
        <label class="gm-field text-sm ${filtroActual === "personalizado" ? "" : "hidden"}">Desde
        <input id="dash-from" type="date" class="input-base light-input w-auto" />
        </label>
        <label class="gm-field text-sm ${filtroActual === "personalizado" ? "" : "hidden"}">Hasta
        <input id="dash-to" type="date" class="input-base light-input w-auto" />
        </label>
      </div>
    </section>

    <nav class="gm-links" aria-label="Accesos rápidos">
      <a href="/modules/hotel/hotel.html">Recepción</a>
      <a href="/modules/hotel/hotel.html">Habitaciones</a>
      <a href="/modules/caja/caja.html">Caja</a>
      <a href="/modules/mesero/mesero.html">Restaurante</a>
      <a href="/modules/limpieza/limpieza.html">Limpieza</a>
      <a href="/modules/admin/admin.html#reportes">Reportes</a>
    </nav>

    <section class="grid grid-cols-2 lg:grid-cols-5 gap-3">
      <article class="metric-card"><p>Disponibles</p><strong>${ocupacion ? ocupacion.disponible : "…"}</strong><span>${ocupacion ? `${ocupacion.total} habitaciones` : "Leyendo ocupación"}</span></article>
      <article class="metric-card"><p>Ocupadas</p><strong>${ocupacion ? ocupacion.ocupada : "…"}</strong><span>En casa</span></article>
      <article class="metric-card"><p>Reservadas</p><strong>${ocupacion ? ocupacion.reservada : "…"}</strong><span>Para hoy</span></article>
      <article class="metric-card"><p>Limpieza</p><strong>${ocupacion ? ocupacion.limpieza : "…"}</strong><span>Fuera de venta</span></article>
      <article class="metric-card"><p>Mantenimiento</p><strong>${ocupacion ? ocupacion.mantenimiento : "…"}</strong><span>Bloqueadas</span></article>
    </section>

    <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <article class="metric-card"><p>Restaurante</p><strong>${dinero(total, ventasListas)}</strong><span>${ventasListas ? `${ventas.length} tickets cobrados` : "Cargando ventas"}</span></article>
      <article class="metric-card"><p>Recepción</p><strong>${dinero(recepcion, true)}</strong><span>Anticipos, abonos y pagos</span></article>
      <article class="metric-card"><p>Utilidad estimada</p><strong>${dinero(utilidad, ventasListas)}</strong><span>Según costos de inventario</span></article>
      <article class="metric-card"><p>Cocina</p><strong>${avgKitchenMinutes().toFixed(1)} min</strong><span>Promedio de preparación</span></article>
    </section>

    <section class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <article class="dashboard-card">
        <h2>Reservaciones próximas</h2>
        ${
          proximas.length
            ? proximas
                .map(
                  (item) => `<div class="gm-activity"><span>Hab ${escapeHtml(item.habitacionNumero || "—")} · ${escapeHtml(item.fechaEntrada || "")}</span><span>${escapeHtml(item.estado || "")}</span></div>`
                )
                .join("")
            : `<p class="gm-empty">No hay reservaciones próximas.</p>`
        }
      </article>
      <article class="dashboard-card">
        <h2>Actividad reciente</h2>
        ${
          actividad.length
            ? actividad
                .map(
                  (item) => `<div class="gm-activity"><span>${escapeHtml(item.ticket || "Ticket")} · ${escapeHtml(item.mesa || item.habitacionNumero || "")}</span><span>${formatCurrency(item.total || 0)}</span></div>`
                )
                .join("")
            : `<p class="gm-empty">${ventasListas ? "Todavía no hay tickets." : "Cargando actividad…"}</p>`
        }
      </article>
    </section>

    <section class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <article class="dashboard-card"><h2>Ventas por día</h2><canvas id="ventas-chart" height="140"></canvas></article>
      <article class="dashboard-card"><h2>Productos más vendidos</h2><canvas id="productos-chart" height="140"></canvas></article>
    </section>

    <section class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <article class="dashboard-card"><h2>Más vendidos</h2>${renderList(productos.slice(0, 5))}</article>
      <article class="dashboard-card"><h2>Menos vendidos</h2>${renderList([...productos].reverse().slice(0, 5))}</article>
      <article class="dashboard-card"><h2>Meseros</h2>
        <p class="text-sm text-slate-500 mb-2">Más ventas: <strong>${escapeHtml(meseros[0]?.nombre ?? "—")}</strong></p>
        <p class="text-sm text-slate-500 mb-3">Menos ventas: <strong>${escapeHtml(meseros.at(-1)?.nombre ?? "—")}</strong></p>
        ${renderList(meseros.slice(0, 5))}
      </article>
      <article class="dashboard-card"><h2>Bar</h2>${renderList(barProductos.slice(0, 5), "Sin ventas de bar en el periodo")}</article>
      <article class="dashboard-card"><h2>Clientes frecuentes</h2>${renderList(clientes.slice(0, 5), "Sin clientes registrados")}</article>
      <article class="dashboard-card"><h2>Restaurante</h2><p>Subtotal del periodo: <strong>${ventasListas ? formatCurrency(subtotal) : "…"}</strong></p><p>El selector de arriba cambia el periodo de estas cifras y de los gráficos.</p></article>
    </section>
  `;

  const filter = document.getElementById("dash-filter");
  if (filter) filter.value = filtroActual;
  const rerender = () => {
    filtroActual = filter?.value ?? "hoy";
    renderDashboard(profile);
  };
  filter?.addEventListener("change", rerender);
  document.getElementById("dash-from")?.addEventListener("change", () => renderDashboard(profile));
  document.getElementById("dash-to")?.addEventListener("change", () => renderDashboard(profile));
  renderCharts(ventas, productos);
};

const renderCharts = (ventas, productos) => {
  const ventasCtx = document.getElementById("ventas-chart");
  const productosCtx = document.getElementById("productos-chart");
  chartVentas?.destroy();
  chartProductos?.destroy();

  if (ventasCtx && window.Chart) {
    const dias = new Map();
    for (const venta of ventas) {
      const key = parseVentaDate(venta)?.toLocaleDateString("es-GT") ?? "Sin fecha";
      dias.set(key, (dias.get(key) ?? 0) + toNumber(venta.total, 0));
    }
    chartVentas = new window.Chart(ventasCtx, {
      type: "line",
      data: { labels: [...dias.keys()], datasets: [{ label: "Ventas", data: [...dias.values()], borderColor: "#172b2a", backgroundColor: "rgba(198,163,106,.25)", tension: 0.35, fill: true }] },
      options: { plugins: { legend: { display: false } }, responsive: true }
    });
  }

  if (productosCtx && window.Chart) {
    const top = productos.slice(0, 6);
    chartProductos = new window.Chart(productosCtx, {
      type: "bar",
      data: { labels: top.map((p) => p.nombre), datasets: [{ label: "Cantidad", data: top.map((p) => p.cantidad), backgroundColor: "#c6a36a" }] },
      options: { plugins: { legend: { display: false } }, responsive: true }
    });
  }
};

const startDashboardListeners = (profile) => {
  listenVentas((items) => {
    ventasCache = items.filter(Boolean);
    renderDashboard(profile);
  }, 1000);
  listenInventario((items) => {
    inventarioCache = items.filter(Boolean);
    renderDashboard(profile);
  });
  listenPedidos((items) => {
    pedidosCache = items.filter(Boolean);
    renderDashboard(profile);
  });
  listenHabitaciones((items) => {
    habitacionesCache = items.filter(Boolean);
    renderDashboard(profile);
  });
  listenReservaciones((items) => {
    reservacionesCache = items.filter(Boolean);
    renderDashboard(profile);
  });
  listenEstadias((items) => {
    estadiasCache = items.filter(Boolean);
    renderDashboard(profile);
  });
  listenMovimientosHotel((items) => {
    movimientosCache = items.filter(Boolean);
    renderDashboard(profile);
  });
};

observeAuth(async (user) => {
  if (!user) {
    window.location.replace("/login.html");
    return;
  }

  try {
    const profile = await getValidatedProfile(user.uid);
    buildSidebar(profile.rol);
    renderDashboard(profile);
    startDashboardListeners(profile);
  } catch (error) {
    console.error("[app] Error cargando dashboard:", error);
    await handleAuthFailure(error);
    alertError(getFriendlyAuthError(error));
    window.location.replace("/login.html");
  }
});

