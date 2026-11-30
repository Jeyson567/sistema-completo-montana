import { ROLES } from "../firebase/permissions.js";
import { logoutUser } from "../firebase/auth.js";
import { migrateLegacyLayout, initAppLayout } from "../js/layout.js";

const trazo = (d) =>
  `<svg class="gm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

const iconos = {
  casa: trazo("M4 10.5 12 4l8 6.5V20h-6v-6H10v6H4z"),
  mesas: trazo("M4 8h16M6 8v8M18 8v8M4 16h16"),
  cocina: trazo("M8 4v6a4 4 0 0 0 8 0V4M8 14v6M16 14v6M6 20h12"),
  caja: trazo("M4 7h16v10H4zM4 11h16M8 15h3"),
  ticket: trazo("M7 4h10v16l-2-1-2 1-2-1-2 1-2-1V4z"),
  lista: trazo("M8 7h11M8 12h11M8 17h11M5 7h.01M5 12h.01M5 17h.01"),
  inventario: trazo("M4 7 12 3l8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4"),
  hotel: trazo("M4 20V10l8-6 8 6v10M9 20v-6h6v6"),
  limpieza: trazo("M12 3v4M6 8h12l-1 12H7z"),
  personas: trazo("M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 12a2.5 2.5 0 1 0 0-5M3 19c1-3 3-4.5 5-4.5S12 16 13 19M14 19c.4-2 1.8-3.2 3.5-3.2 1.4 0 2.6.7 3.5 2.2"),
  reporte: trazo("M5 19V10M12 19V5M19 19v-7"),
  config: trazo("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2")
};

const menuByRole = {
  [ROLES.admin]: [
    { label: "Dashboard", href: "/dashboard.html", icon: iconos.casa },
    { label: "Mesas", href: "/modules/mesero/mesero.html", icon: iconos.mesas },
    { label: "Cocina", href: "/modules/cocina/cocina.html", icon: iconos.cocina },
    { label: "Caja", href: "/modules/caja/caja.html", icon: iconos.caja },
    { label: "Reimpresión tickets", href: "/modules/reimpresion/reimpresion.html", icon: iconos.ticket },
    { label: "Productos", href: "/modules/admin/admin.html#productos", icon: iconos.lista },
    { label: "Categorías", href: "/modules/admin/admin.html#categorias", icon: iconos.lista },
    { label: "Inv. Cocina", href: "/modules/admin/admin.html#inventario-cocina", icon: iconos.inventario },
    { label: "Inv. Bar", href: "/modules/admin/admin.html#inventario-bar", icon: iconos.inventario },
    { label: "Hotel", href: "/modules/hotel/hotel.html", icon: iconos.hotel },
    { label: "Limpieza y personal", href: "/modules/limpieza/limpieza.html", icon: iconos.limpieza },
    { label: "Habitaciones", href: "/modules/admin/admin.html#habitaciones", icon: iconos.hotel },
    { label: "Usuarios", href: "/modules/admin/admin.html#usuarios", icon: iconos.personas },
    { label: "Reportes", href: "/modules/admin/admin.html#reportes", icon: iconos.reporte },
    { label: "Configuración", href: "/modules/admin/admin.html#configuracion", icon: iconos.config }
  ],
  [ROLES.mesero]: [
    { label: "Mesas y pedidos", href: "/modules/mesero/mesero.html", icon: iconos.mesas },
    { label: "Cobros", href: "/modules/caja/caja.html", icon: iconos.caja },
    { label: "Historial", href: "/modules/caja/caja.html#historial", icon: iconos.ticket }
  ],
  [ROLES.cocina]: [{ label: "Monitor Cocina", href: "/modules/cocina/cocina.html", icon: iconos.cocina }],
  [ROLES.limpieza]: [{ label: "Limpieza y personal", href: "/modules/limpieza/limpieza.html", icon: iconos.limpieza }],
  [ROLES.caja]: [
    { label: "Hotel", href: "/modules/hotel/hotel.html", icon: iconos.hotel },
    { label: "Limpieza y personal", href: "/modules/limpieza/limpieza.html", icon: iconos.limpieza },
    { label: "Cobros", href: "/modules/caja/caja.html", icon: iconos.caja },
    { label: "Historial", href: "/modules/caja/caja.html#historial", icon: iconos.ticket },
    { label: "Reimpresión tickets", href: "/modules/reimpresion/reimpresion.html", icon: iconos.ticket }
  ]
};

export const buildSidebar = (rol) => {
  migrateLegacyLayout();

  const sidebar = document.getElementById("sidebar");
  if (!sidebar) return;

  const menu = menuByRole[rol] ?? [];
  const path = window.location.pathname + window.location.hash;

  sidebar.classList.add("app-sidebar");
  sidebar.setAttribute("aria-label", "Menú principal");

  sidebar.innerHTML = `
    <div class="sidebar-brand">
      <div>
        <p class="sidebar-brand-sub">GRAN MONTANA</p>
        <h2 class="sidebar-brand-title">${rol}</h2>
      </div>
      <button type="button" id="sidebar-tablet-toggle" class="sidebar-tablet-toggle" aria-expanded="false" aria-label="Expandir menú">»</button>
    </div>
    <nav class="sidebar-nav" aria-label="Navegación">
      ${menu
        .map((item) => {
          const active = path === item.href || path.startsWith(item.href.split("#")[0]);
          return `<a href="${item.href}" class="sidebar-link ${active ? "is-active" : ""}">
            <span class="sidebar-link-icon" aria-hidden="true">${item.icon ?? "•"}</span>
            <span class="sidebar-link-label">${item.label}</span>
          </a>`;
        })
        .join("")}
    </nav>
    <button type="button" id="sidebar-logout" class="btn-danger w-full mt-4 text-sm">
      <span class="logout-label">Cerrar sesión</span>
    </button>
  `;

  document.getElementById("sidebar-logout")?.addEventListener("click", async () => {
    await logoutUser();
    window.location.replace("/login.html");
  });

  initAppLayout();
};
