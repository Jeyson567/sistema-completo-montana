import { escapeHtml, formatCurrency } from "../../js/helpers.js";
import { isoATexto } from "../../js/hotel-logic.js";

const lineaDato = (etiqueta, valor) =>
  valor ? `<p><strong>${escapeHtml(etiqueta)}:</strong> ${escapeHtml(valor)}</p>` : "";

export const htmlContrato = (contrato = {}) => {
  const local = contrato.establecimiento || {};
  const condiciones = String(contrato.condiciones || "").trim();
  return `
    <article id="contrato-print" class="contrato-hoja">
      <header class="contrato-cabecera">
        <p class="contrato-marca">GRAN MONTANA</p>
        <h1>Contrato de hospedaje</h1>
        <p>${escapeHtml(contrato.numero || "")}</p>
      </header>
      ${lineaDato("Establecimiento", local.nombre || "GRAN MONTANA")}
      ${lineaDato("Dirección", local.direccion)}
      ${lineaDato("NIT", local.nit)}
      ${lineaDato("Teléfono", local.telefono)}
      ${lineaDato("Correo", local.correo)}
      <h2>Datos de la estadía</h2>
      ${lineaDato("Contrato", contrato.numero)}
      ${lineaDato("Estadía", contrato.estadiaNumero)}
      ${lineaDato("Fecha de emisión", `${contrato.fechaEmision || ""} ${contrato.horaEmision || ""}`.trim())}
      ${lineaDato("Huésped", contrato.huespedNombre)}
      ${lineaDato("Identificación", contrato.documento)}
      ${lineaDato("Teléfono del huésped", contrato.telefono)}
      ${lineaDato("Habitación", contrato.habitacionNumero)}
      ${lineaDato("Huéspedes", String(contrato.cantidadHuespedes ?? ""))}
      ${lineaDato("Entrada", `${isoATexto(contrato.fechaEntrada)} ${contrato.horaEntrada || ""}`.trim())}
      ${lineaDato("Salida prevista", `${isoATexto(contrato.fechaSalida)} ${contrato.horaSalida || ""}`.trim())}
      ${lineaDato("Tarifa por noche", formatCurrency(contrato.tarifa || 0))}
      ${lineaDato("Noches", String(contrato.noches ?? ""))}
      ${lineaDato("Total de hospedaje", formatCurrency(contrato.totalHospedaje || 0))}
      ${lineaDato("Anticipo recibido", formatCurrency(contrato.anticipo || 0))}
      <h2>Condiciones</h2>
      <p class="contrato-texto">${escapeHtml(condiciones || "El establecimiento no ha configurado condiciones adicionales.")}</p>
      <div class="contrato-firmas">
        <div><span></span><p>Huésped</p></div>
        <div><span></span><p>Recepción — GRAN MONTANA</p></div>
      </div>
    </article>
  `;
};

export const imprimirContrato = (contrato) => {
  document.getElementById("contrato-print-root")?.remove();
  document.getElementById("ticket-print-root")?.remove();
  const root = document.createElement("div");
  root.id = "contrato-print-root";
  root.innerHTML = htmlContrato(contrato);
  document.body.appendChild(root);
  window.print();
  setTimeout(() => root.remove(), 600);
};

export const descargarPdfContrato = (contrato = {}) => {
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) throw new Error("No se pudo cargar el generador de PDF.");
  const pdf = new jsPDF({ unit: "mm", format: "letter" });
  const local = contrato.establecimiento || {};
  const lineas = [
    "GRAN MONTANA",
    "CONTRATO DE HOSPEDAJE",
    contrato.numero || "",
    "",
    `Establecimiento: ${local.nombre || "GRAN MONTANA"}`,
    local.direccion ? `Dirección: ${local.direccion}` : "",
    local.nit ? `NIT: ${local.nit}` : "",
    local.telefono ? `Teléfono: ${local.telefono}` : "",
    local.correo ? `Correo: ${local.correo}` : "",
    "",
    `Estadía: ${contrato.estadiaNumero || ""}`,
    `Emisión: ${contrato.fechaEmision || ""} ${contrato.horaEmision || ""}`,
    `Huésped: ${contrato.huespedNombre || ""}`,
    contrato.documento ? `Identificación: ${contrato.documento}` : "Identificación: no registrada",
    `Habitación: ${contrato.habitacionNumero || ""}`,
    `Huéspedes: ${contrato.cantidadHuespedes ?? ""}`,
    `Entrada: ${isoATexto(contrato.fechaEntrada)} ${contrato.horaEntrada || ""}`,
    `Salida prevista: ${isoATexto(contrato.fechaSalida)} ${contrato.horaSalida || ""}`,
    `Tarifa por noche: ${formatCurrency(contrato.tarifa || 0)}`,
    `Noches: ${contrato.noches ?? ""}`,
    `Total hospedaje: ${formatCurrency(contrato.totalHospedaje || 0)}`,
    `Anticipo: ${formatCurrency(contrato.anticipo || 0)}`,
    "",
    "Condiciones:",
    contrato.condiciones || "El establecimiento no ha configurado condiciones adicionales."
  ].filter((linea) => linea !== "");
  let y = 18;
  pdf.setFont("times", "normal");
  pdf.setFontSize(12);
  for (const linea of lineas) {
    const partes = pdf.splitTextToSize(linea, 180);
    for (const parte of partes) {
      if (y > 250) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(parte, 16, y);
      y += 6;
    }
  }
  y += 16;
  if (y > 240) {
    pdf.addPage();
    y = 40;
  }
  pdf.line(16, y, 90, y);
  pdf.line(120, y, 194, y);
  pdf.text("Huésped", 16, y + 6);
  pdf.text("Recepción — GRAN MONTANA", 120, y + 6);
  pdf.save(`${contrato.numero || "contrato-hospedaje"}.pdf`);
};
