import { protectModule } from "../../js/guard.js";
import { buildSidebar } from "../../components/sidebar.js";
import { alertError, alertSuccess } from "../../js/alerts.js";
import { escapeHtml } from "../../js/helpers.js";
import { minutosEntre, planRegularizacionLimpieza } from "../../js/hotel-logic.js";
import { listenHabitaciones } from "../../firebase/firestore.js";
import {
  avanzarLimpieza,
  asignarLimpieza,
  guardarPersonalLimpieza,
  listenLimpieza,
  listenLimpiezaAsignada,
  listenPersonalLimpieza,
  listenPersonalPropio,
  regularizarHabitacionesLimpieza,
  revisarLimpieza
} from "../../firebase/hotel.js";

const state = {
  profile: null,
  vista: "tablero",
  tareas: [],
  personal: [],
  habitaciones: [],
  habitacionId: ""
};

const root = () => document.getElementById("limpieza-root");
const esOperacion = () => state.profile?.rol === "admin" || state.profile?.rol === "caja";
const usuario = () => ({
  uid: state.profile?.id || "",
  nombre: state.profile?.nombre || state.profile?.correo || "limpieza",
  rol: state.profile?.rol || ""
});

const etiqueta = {
  pendiente: "Pendiente",
  asignada: "Asignada",
  en_proceso: "En proceso",
  en_revision: "En revisión",
  terminada: "Terminada",
  requiere_nueva_limpieza: "Requiere nueva limpieza"
};

const tarjeta = (titulo, cuerpo) =>
  `<article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft mb-4 text-slate-900"><h2 class="font-bold mb-3">${titulo}</h2>${cuerpo}</article>`;

const contar = (estado) => state.tareas.filter((item) => item.estado === estado).length;

const renderNav = () => {
  const vistas = esOperacion()
    ? [
        ["tablero", "Tablero"],
        ["tareas", "Tareas"],
        ["personal", "Personal"],
        ["informes", "Informes"]
      ]
    : [
        ["tareas", "Mis tareas"],
        ["informes", "Mis informes"]
      ];
  if (!esOperacion()) state.vista = state.vista === "tablero" || state.vista === "personal" ? "tareas" : state.vista;
  document.getElementById("limpieza-nav").innerHTML = vistas
    .map(
      ([id, label]) =>
        `<button type="button" class="${state.vista === id ? "btn-primary" : "btn-secondary"}" data-vista="${id}">${label}</button>`
    )
    .join("");
};

const filaTarea = (tarea) => {
  const checklist = Array.isArray(tarea.checklist) ? tarea.checklist : [];
  const hechas = checklist.filter((item) => item.lista).length;
  const minutos = minutosEntre(tarea.inicioMillis, tarea.finMillis);
  return `<article class="border rounded-xl p-3 mb-3">
    <p><strong>Habitación ${escapeHtml(tarea.habitacionNumero || "")}</strong> · ${escapeHtml(etiqueta[tarea.estado] || tarea.estado)}</p>
    <p class="text-sm">Responsable: ${escapeHtml(tarea.responsableNombre || "Sin asignar")} · Prioridad: ${escapeHtml(tarea.prioridad || "normal")}</p>
    <p class="text-sm">Asignada: ${escapeHtml(tarea.fechaAsignacion || tarea.fecha || "")} ${escapeHtml(tarea.horaAsignacion || tarea.hora || "")}</p>
    <p class="text-sm">Checklist ${hechas}/${checklist.length || 0}${minutos === null ? "" : ` · ${minutos} min`}</p>
    ${tarea.danos ? `<p class="text-sm">Daños: ${escapeHtml(tarea.danos)}</p>` : ""}
    ${tarea.observaciones ? `<p class="text-sm">${escapeHtml(tarea.observaciones)}</p>` : ""}
    ${
      esOperacion() && ["pendiente", "requiere_nueva_limpieza", "asignada"].includes(tarea.estado)
        ? `<form class="hotel-form mt-2" data-asignar="${tarea.id}">
            <label class="gm-field"><span class="gm-label">Trabajador</span>
            <select name="personalId" class="input-base" required>
              <option value="">Selecciona quién limpia</option>
              ${state.personal
                .filter((item) => item.activo !== false)
                .map((item) => `<option value="${item.id}">${escapeHtml(item.nombre)}</option>`)
                .join("")}
            </select>
            <small class="gm-help">Solo verá esta habitación y su checklist, sin datos del huésped.</small></label>
            <label class="gm-field"><span class="gm-label">Prioridad</span><select name="prioridad" class="input-base"><option value="normal">Normal</option><option value="alta">Alta, atender primero</option><option value="baja">Baja</option></select></label>
            <label class="gm-field"><span class="gm-label">Nota para el trabajador</span><input name="observaciones" class="input-base" placeholder="Ejemplo: revisar el aire" value="${escapeHtml(tarea.observaciones || "")}" /></label>
            <button class="btn-primary" type="submit">Asignar</button>
          </form>`
        : ""
    }
    ${
      ["pendiente", "asignada", "requiere_nueva_limpieza", "en_proceso"].includes(tarea.estado)
        ? `<form class="hotel-form mt-2" data-avanzar="${tarea.id}">
            ${checklist
              .map(
                (item, index) =>
                  `<label class="flex gap-2 text-sm"><input type="checkbox" name="lista" value="${index}" ${item.lista ? "checked" : ""} /> ${escapeHtml(item.nombre)}</label>`
              )
              .join("")}
            <label class="gm-field"><span class="gm-label">Daños encontrados</span><input name="danos" class="input-base" placeholder="Déjalo vacío si no hay daños" value="${escapeHtml(tarea.danos || "")}" /><small class="gm-help">Esto no cobra nada. Recepción registra la incidencia si corresponde.</small></label>
            <label class="gm-field"><span class="gm-label">Observaciones de la limpieza</span><input name="observaciones" class="input-base" placeholder="Opcional" value="${escapeHtml(tarea.observaciones || "")}" /></label>
            ${tarea.estado !== "en_proceso" ? `<button class="btn-secondary" name="accion" value="iniciar" type="submit">Iniciar limpieza</button>` : `<button class="btn-primary" name="accion" value="terminar" type="submit">Terminar y enviar a revisión</button>`}
          </form>`
        : ""
    }
    ${
      esOperacion() && tarea.estado === "en_revision"
        ? `<form class="hotel-form mt-2" data-revisar="${tarea.id}">
            <label class="gm-field"><span class="gm-label">Nota de revisión</span><input name="observaciones" class="input-base" placeholder="Qué se revisó" /><small class="gm-help">Aprobar deja la habitación disponible. Pedir nueva limpieza la mantiene bloqueada.</small></label>
            <button class="btn-primary" name="accion" value="aprobar" type="submit">Aprobar y dejar disponible</button>
            <button class="btn-danger" name="accion" value="rechazar" type="submit">Pedir nueva limpieza</button>
          </form>`
        : ""
    }
  </article>`;
};

const renderTablero = () => {
  const abiertas = state.tareas.filter((item) => item.estado !== "terminada");
  const plan = planRegularizacionLimpieza(state.habitaciones, state.tareas);
  root().innerHTML = `
    ${tarjeta(
      "Estado de limpieza",
      `<p>Pendientes: ${contar("pendiente")}. Asignadas: ${contar("asignada")}. En proceso: ${contar("en_proceso")}. En revisión: ${contar("en_revision")}. Con problema: ${contar("requiere_nueva_limpieza")}. Terminadas: ${contar("terminada")}.</p>
       <p>Trabajadores activos: ${state.personal.filter((item) => item.activo !== false).length}.</p>`
    )}
    ${tarjeta(
      "Habitaciones antiguas en limpieza",
      `<p>${plan.crear.length} habitaciones están en limpieza y no tienen una tarea pendiente. ${plan.omitidas.length} ya tienen tarea o una regularización previa.</p>
       <p>Crear la tarea no deja la habitación disponible ni modifica estadías ni consumos. Caja o administración la revisan con el mismo flujo de aprobación.</p>
       <button class="btn-primary" type="button" id="btn-regularizar" ${plan.crear.length ? "" : "disabled"}>Crear tareas de regularización</button>`
    )}
    ${tarjeta("Habitaciones por atender", abiertas.map(filaTarea).join("") || "<p>No hay tareas abiertas.</p>")}
  `;
};

const renderTareas = () => {
  const lista = esOperacion() ? state.tareas : state.tareas;
  root().innerHTML = tarjeta(
    esOperacion() ? "Todas las tareas" : "Tareas asignadas",
    lista.map(filaTarea).join("") || "<p>No hay tareas asignadas.</p>"
  );
};

const renderPersonal = () => {
  root().innerHTML = `
    ${tarjeta(
      "Registrar personal",
      `<form id="form-personal" class="hotel-form">
        <label class="gm-field"><span class="gm-label">Nombre completo</span><input name="nombre" class="input-base" placeholder="Ejemplo: María López" required /></label>
        <label class="gm-field"><span class="gm-label">Teléfono</span><input name="telefono" class="input-base" placeholder="Ejemplo: 55551234" /></label>
        <label class="gm-field"><span class="gm-label">WhatsApp</span><input name="whatsapp" class="input-base" placeholder="Ejemplo: 55551234" /></label>
        <label class="gm-field"><span class="gm-label">Usuario del sistema</span><input name="usuarioId" class="input-base" placeholder="UID, solo si ya tiene cuenta" /><small class="gm-help">Si lo dejas vacío, igual puedes asignarle tareas. No verá la lista hasta tener usuario.</small></label>
        <label class="gm-field"><span class="gm-label">Fecha de ingreso</span><input name="fechaIngreso" type="date" class="input-base" /></label>
        <label class="gm-field"><span class="gm-label">Observaciones</span><input name="observaciones" class="input-base" placeholder="Opcional" /></label>
        <label class="text-sm"><input type="checkbox" name="activo" checked /> Activo</label>
        <button class="btn-primary" type="submit">Guardar trabajador</button>
      </form>`
    )}
    ${tarjeta(
      "Expedientes",
      state.personal
        .map(
          (item) => `<form class="border rounded-xl p-3 mb-3 hotel-form" data-personal="${item.id}">
            <input name="nombre" class="input-base" value="${escapeHtml(item.nombre || "")}" required />
            <input name="telefono" class="input-base" value="${escapeHtml(item.telefono || "")}" placeholder="Teléfono" />
            <input name="whatsapp" class="input-base" value="${escapeHtml(item.whatsapp || "")}" placeholder="WhatsApp" />
            <input name="usuarioId" class="input-base" value="${escapeHtml(item.usuarioId || "")}" placeholder="UID" />
            <input name="fechaIngreso" type="date" class="input-base" value="${escapeHtml(item.fechaIngreso || "")}" />
            <input name="observaciones" class="input-base" value="${escapeHtml(item.observaciones || "")}" />
            <label class="text-sm"><input type="checkbox" name="activo" ${item.activo === false ? "" : "checked"} /> Activo</label>
            <button class="btn-secondary" type="submit">Actualizar</button>
          </form>`
        )
        .join("") || "<p>No hay personal registrado.</p>"
    )}
  `;
};

const renderInformes = () => {
  const delDia = state.tareas.filter((item) => item.fecha === new Date().toLocaleDateString("es-GT") || item.fechaAsignacion === new Date().toLocaleDateString("es-GT"));
  const pendientes = state.tareas.filter((item) => item.estado !== "terminada");
  const revisadas = state.tareas.filter((item) => item.estado === "terminada");
  const incidencias = state.tareas.filter((item) => item.danos || item.estado === "requiere_nueva_limpieza");
  const porEmpleado = new Map();
  for (const tarea of state.tareas) {
    const nombre = tarea.responsableNombre || "Sin asignar";
    const prev = porEmpleado.get(nombre) || { nombre, total: 0, terminadas: 0 };
    prev.total += 1;
    if (tarea.estado === "terminada") prev.terminadas += 1;
    porEmpleado.set(nombre, prev);
  }
  const habitaciones = [...new Set(state.tareas.map((item) => item.habitacionNumero || item.habitacionId))];
  root().innerHTML = `
    ${tarjeta("Limpiezas del día", `<p>${delDia.length} registros con fecha de hoy.</p>${delDia.map((item) => `<p>Hab ${escapeHtml(item.habitacionNumero || "")} · ${escapeHtml(etiqueta[item.estado] || item.estado)}</p>`).join("") || "<p>Sin registros de hoy.</p>"}`)}
    ${tarjeta("Pendientes", `<p>${pendientes.length} tareas sin terminar.</p>`)}
    ${tarjeta(
      "Tiempo registrado",
      state.tareas
        .map((item) => {
          const minutos = minutosEntre(item.inicioMillis, item.finMillis);
          return minutos === null ? "" : `<p>Hab ${escapeHtml(item.habitacionNumero || "")}: ${minutos} min</p>`;
        })
        .join("") || "<p>Aún no hay limpiezas con inicio y fin.</p>"
    )}
    ${tarjeta("Revisadas", `<p>${revisadas.length} habitaciones aprobadas.</p>`)}
    ${tarjeta(
      "Trabajos por empleado",
      [...porEmpleado.values()].map((item) => `<p>${escapeHtml(item.nombre)}: ${item.terminadas} terminadas de ${item.total}</p>`).join("") || "<p>Sin datos.</p>"
    )}
    ${tarjeta("Incidencias", incidencias.map((item) => `<p>Hab ${escapeHtml(item.habitacionNumero || "")}: ${escapeHtml(item.danos || etiqueta[item.estado])}</p>`).join("") || "<p>Sin incidencias.</p>")}
    ${tarjeta(
      "Historial por habitación",
      habitaciones
        .map((numero) => {
          const items = state.tareas.filter((item) => (item.habitacionNumero || item.habitacionId) === numero);
          return `<p><strong>Hab ${escapeHtml(numero)}</strong> · ${items.length} registros · última: ${escapeHtml(etiqueta[items[0]?.estado] || "")}</p>`;
        })
        .join("") || "<p>Sin historial.</p>"
    )}
  `;
};

const render = () => {
  renderNav();
  const vistas = { tablero: renderTablero, tareas: renderTareas, personal: renderPersonal, informes: renderInformes };
  (vistas[state.vista] || renderTareas)();
};

const datos = (form) => Object.fromEntries(new FormData(form).entries());

const checklistDesde = (form, tarea) => {
  const marcados = new Set([...form.querySelectorAll("[name=lista]:checked")].map((item) => Number(item.value)));
  return (tarea.checklist || []).map((item, index) => ({ ...item, lista: marcados.has(index) }));
};

root()?.addEventListener("click", async (event) => {
  const boton = event.target.closest("#btn-regularizar");
  if (!boton || !esOperacion()) return;
  const plan = planRegularizacionLimpieza(state.habitaciones, state.tareas);
  if (!plan.crear.length) return;
  if (!confirm(`Se crearán ${plan.crear.length} tareas pendientes. Las habitaciones siguen en limpieza hasta que caja o administración aprueben.`)) return;
  boton.disabled = true;
  try {
    const resultado = await regularizarHabitacionesLimpieza({
      habitaciones: state.habitaciones,
      tareas: state.tareas,
      usuario: usuario()
    });
    alertSuccess(`Tareas creadas: ${resultado.creadas.length}. Omitidas: ${resultado.omitidas.length}. Con error: ${resultado.fallos?.length || 0}.`);
  } catch (error) {
    console.error("[limpieza] regularización", error);
    alertError(error?.message || "No se pudo regularizar.");
    boton.disabled = false;
  }
});

document.getElementById("limpieza-nav").addEventListener("click", (event) => {
  const vista = event.target.closest("[data-vista]")?.dataset.vista;
  if (!vista) return;
  state.vista = vista;
  render();
});

root().addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const data = datos(form);
  const boton = form.querySelector("button");
  if (boton?.dataset.busy === "1") return;
  if (boton) {
    boton.dataset.busy = "1";
    boton.disabled = true;
  }
  try {
    if (form.id === "form-personal" || form.dataset.personal) {
      await guardarPersonalLimpieza({
        id: form.dataset.personal || null,
        datos: { ...data, activo: data.activo === "on" },
        usuario: usuario()
      });
      alertSuccess("Personal guardado.");
      if (form.id === "form-personal") form.reset();
      return;
    }
    if (form.dataset.asignar) {
      await asignarLimpieza({
        tareaId: form.dataset.asignar,
        personalId: data.personalId,
        prioridad: data.prioridad,
        observaciones: data.observaciones,
        usuario: usuario()
      });
      alertSuccess("Habitación asignada.");
      return;
    }
    if (form.dataset.avanzar) {
      const tarea = state.tareas.find((item) => item.id === form.dataset.avanzar);
      await avanzarLimpieza({
        tareaId: form.dataset.avanzar,
        accion: event.submitter?.value || "iniciar",
        checklist: checklistDesde(form, tarea || { checklist: [] }),
        danos: data.danos,
        observaciones: data.observaciones,
        usuario: usuario()
      });
      alertSuccess(event.submitter?.value === "terminar" ? "Enviada a revisión." : "Limpieza iniciada.");
      return;
    }
    if (form.dataset.revisar) {
      await revisarLimpieza({
        tareaId: form.dataset.revisar,
        accion: event.submitter?.value || "aprobar",
        observaciones: data.observaciones,
        usuario: usuario()
      });
      alertSuccess(event.submitter?.value === "rechazar" ? "Se pidió nueva limpieza." : "Habitación revisada.");
    }
  } catch (error) {
    console.error("[limpieza]", error);
    alertError(error?.message || "No se pudo completar la operación.");
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.dataset.busy = "0";
    }
  }
});

protectModule("limpieza", (profile) => {
  state.profile = profile;
  buildSidebar(profile.rol);
  const operacion = profile.rol === "admin" || profile.rol === "caja";
  state.vista = operacion ? "tablero" : "tareas";
  const tareas = (items) => {
    state.tareas = items;
    render();
  };
  const personal = (items) => {
    state.personal = items;
    render();
  };
  if (operacion) {
    listenLimpieza(tareas);
    listenPersonalLimpieza(personal);
    listenHabitaciones((items) => {
      state.habitaciones = items;
      render();
    });
  } else {
    listenLimpiezaAsignada(profile.id, tareas);
    listenPersonalPropio(profile.id, personal);
  }
  render();
});
