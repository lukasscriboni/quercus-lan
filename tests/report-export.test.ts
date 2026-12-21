import { describe, expect, it } from "vitest";
import { buildReportExcel, buildReportText, reportFileBase, type ExportSale } from "../lib/report-export";

const sale: ExportSale = {
  orderNumber: 42,
  source: "Mesa 3",
  notes: "Cliente habitual",
  openedBy: "Administrador",
  paymentMethod: "Efectivo",
  category: "CASH",
  amount: "12000",
  subtotal: "12500",
  discount: "500",
  paidAt: "2026-10-26T18:30:00.000-03:00",
  items: [{ name: "Pinta clásica", quantity: "2", unitPrice: "6000", total: "12000" }],
};

describe("report export", () => {
  it("creates a tab-separated text report with filtered sale detail", () => {
    const output = buildReportText([sale], "2026-10-01", "2026-10-31");
    expect(output).toContain("REPORTE DE VENTAS");
    expect(output).toContain("Pedido #42\tMesa 3\tCliente habitual");
    expect(output).toContain("Pinta clásica\t2\t6000.00\t12000.00");
  });

  it("creates a valid XLSX zip container with detailed and grouped product worksheets", () => {
    const output = buildReportExcel([sale], "2026-10-01", "2026-10-31");
    expect(Array.from(output.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const raw = new TextDecoder().decode(output);
    expect(raw).toContain("Resumen");
    expect(raw).toContain("Productos vendidos");
    expect(raw).toContain("Resumen por producto");
    expect(raw).toContain("Pinta clásica");
    expect(raw).toContain("Precio promedio");
  });

  it("uses the selected period in the filename", () => {
    expect(reportFileBase("2026-10-01", "2026-10-31")).toBe("reporte-ventas_2026-10-01_2026-10-31");
  });
});
