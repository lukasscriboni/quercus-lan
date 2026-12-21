export type ExportSaleItem = {
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
};

export type ExportSale = {
  orderNumber: number;
  source: string;
  notes: string | null;
  openedBy: string;
  paymentMethod: string;
  category: "CASH" | "VIRTUAL";
  amount: string;
  subtotal: string;
  discount: string;
  paidAt: string;
  items: ExportSaleItem[];
};

type Cell = string | number;

function escapeXml(value: string) {
  return value.replace(/[<>&"']/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character] ?? character);
}

function columnName(index: number) {
  let result = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) result = String.fromCharCode(65 + ((value - 1) % 26)) + result;
  return result;
}

function worksheetXml(rows: Cell[][], widths: number[], currencyColumns: number[] = []) {
  const body = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    const reference = `${columnName(columnIndex)}${rowIndex + 1}`;
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}"${currencyColumns.includes(columnIndex) ? ' s="2"' : ""}><v>${value}</v></c>`;
    return `<c r="${reference}" t="inlineStr"${rowIndex === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
  }).join("")}</row>`).join("");
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${columnName(Math.max(0, (rows[0]?.length ?? 1) - 1))}${Math.max(1, rows.length)}"/></worksheet>`;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function set16(view: DataView, offset: number, value: number) { view.setUint16(offset, value, true); }
function set32(view: DataView, offset: number, value: number) { view.setUint32(offset, value >>> 0, true); }

function zip(files: { name: string; content: string }[]) {
  const encoder = new TextEncoder();
  const prepared = files.map((file) => ({ name: encoder.encode(file.name), data: encoder.encode(file.content) }));
  const localSize = prepared.reduce((sum, file) => sum + 30 + file.name.length + file.data.length, 0);
  const centralSize = prepared.reduce((sum, file) => sum + 46 + file.name.length, 0);
  const output = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(output.buffer);
  let offset = 0;
  const central: { file: (typeof prepared)[number]; offset: number; crc: number }[] = [];
  for (const file of prepared) {
    const checksum = crc32(file.data);
    const localOffset = offset;
    set32(view, offset, 0x04034b50); set16(view, offset + 4, 20); set16(view, offset + 6, 0); set16(view, offset + 8, 0);
    set16(view, offset + 10, 0); set16(view, offset + 12, 0); set32(view, offset + 14, checksum);
    set32(view, offset + 18, file.data.length); set32(view, offset + 22, file.data.length); set16(view, offset + 26, file.name.length); set16(view, offset + 28, 0);
    offset += 30; output.set(file.name, offset); offset += file.name.length; output.set(file.data, offset); offset += file.data.length;
    central.push({ file, offset: localOffset, crc: checksum });
  }
  const centralOffset = offset;
  for (const entry of central) {
    set32(view, offset, 0x02014b50); set16(view, offset + 4, 20); set16(view, offset + 6, 20); set16(view, offset + 8, 0); set16(view, offset + 10, 0);
    set16(view, offset + 12, 0); set16(view, offset + 14, 0); set32(view, offset + 16, entry.crc);
    set32(view, offset + 20, entry.file.data.length); set32(view, offset + 24, entry.file.data.length); set16(view, offset + 28, entry.file.name.length);
    set16(view, offset + 30, 0); set16(view, offset + 32, 0); set16(view, offset + 34, 0); set16(view, offset + 36, 0); set32(view, offset + 38, 0); set32(view, offset + 42, entry.offset);
    offset += 46; output.set(entry.file.name, offset); offset += entry.file.name.length;
  }
  set32(view, offset, 0x06054b50); set16(view, offset + 4, 0); set16(view, offset + 6, 0); set16(view, offset + 8, central.length); set16(view, offset + 10, central.length);
  set32(view, offset + 12, offset - centralOffset); set32(view, offset + 16, centralOffset); set16(view, offset + 20, 0);
  return output;
}

function localDateTime(value: string) {
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function reportFileBase(from: string, to: string) {
  return `reporte-ventas_${from}_${to}`;
}

export function buildReportText(sales: ExportSale[], from: string, to: string) {
  const total = sales.reduce((sum, sale) => sum + Number(sale.amount), 0);
  const units = sales.reduce((sum, sale) => sum + sale.items.reduce((itemSum, item) => itemSum + Number(item.quantity), 0), 0);
  const lines = [
    "REPORTE DE VENTAS",
    `Período\t${from} al ${to}`,
    `Ventas\t${sales.length}`,
    `Unidades\t${units}`,
    `Total\t${total.toFixed(2)}`,
    "",
    ["Fecha y hora", "Venta", "Origen", "Nota", "Usuario", "Medio de pago", "Categoría", "Producto", "Cantidad", "Precio unitario", "Total artículo", "Total venta", "Descuento"].join("\t"),
  ];
  for (const sale of sales) for (const item of sale.items) lines.push([
    localDateTime(sale.paidAt), `Pedido #${sale.orderNumber}`, sale.source, sale.notes ?? "", sale.openedBy, sale.paymentMethod,
    sale.category === "CASH" ? "Efectivo" : "Virtual", item.name, item.quantity, Number(item.unitPrice).toFixed(2), Number(item.total).toFixed(2), Number(sale.amount).toFixed(2), Number(sale.discount).toFixed(2),
  ].map((value) => String(value).replace(/[\t\r\n]+/g, " ")).join("\t"));
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildReportExcel(sales: ExportSale[], from: string, to: string) {
  const cash = sales.filter((sale) => sale.category === "CASH").reduce((sum, sale) => sum + Number(sale.amount), 0);
  const virtual = sales.filter((sale) => sale.category === "VIRTUAL").reduce((sum, sale) => sum + Number(sale.amount), 0);
  const units = sales.reduce((sum, sale) => sum + sale.items.reduce((itemSum, item) => itemSum + Number(item.quantity), 0), 0);
  const summary: Cell[][] = [["Reporte de ventas", "Valor"], ["Desde", from], ["Hasta", to], ["Cantidad de ventas", sales.length], ["Unidades", units], ["Efectivo", cash], ["Dinero virtual", virtual], ["Total", cash + virtual], ["Detalle", "Ver hoja Productos vendidos"]];
  const detail: Cell[][] = [["Fecha y hora", "Venta", "Origen", "Nota", "Usuario", "Medio de pago", "Categoría", "Producto", "Cantidad", "Precio unitario", "Total artículo", "Total venta", "Descuento"]];
  for (const sale of sales) for (const item of sale.items) detail.push([
    localDateTime(sale.paidAt), `Pedido #${sale.orderNumber}`, sale.source, sale.notes ?? "", sale.openedBy, sale.paymentMethod,
    sale.category === "CASH" ? "Efectivo" : "Virtual", item.name, Number(item.quantity), Number(item.unitPrice), Number(item.total), Number(sale.amount), Number(sale.discount),
  ]);
  const groupedProducts = new Map<string, { units: number; amount: number; sales: Set<number> }>();
  for (const sale of sales) for (const item of sale.items) {
    const current = groupedProducts.get(item.name) ?? { units: 0, amount: 0, sales: new Set<number>() };
    current.units += Number(item.quantity);
    current.amount += Number(item.total);
    current.sales.add(sale.orderNumber);
    groupedProducts.set(item.name, current);
  }
  const products: Cell[][] = [["Producto", "Unidades", "Ventas", "Importe bruto", "Precio promedio"]];
  for (const [name, product] of Array.from(groupedProducts.entries()).sort((first, second) => second[1].units - first[1].units)) {
    products.push([name, product.units, product.sales.size, product.amount, product.units > 0 ? product.amount / product.units : 0]);
  }
  const files = [
    { name: "[Content_Types].xml", content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: "_rels/.rels", content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Productos vendidos" sheetId="1" r:id="rId1"/><sheet name="Resumen" sheetId="2" r:id="rId2"/><sheet name="Resumen por producto" sheetId="3" r:id="rId3"/></sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: "xl/styles.xml", content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF202020"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>' },
    { name: "xl/worksheets/sheet1.xml", content: worksheetXml(detail, [19, 14, 18, 24, 18, 18, 13, 28, 11, 16, 16, 16, 14], [9, 10, 11, 12]) },
    { name: "xl/worksheets/sheet2.xml", content: worksheetXml(summary, [24, 28], [1]) },
    { name: "xl/worksheets/sheet3.xml", content: worksheetXml(products, [32, 14, 12, 18, 18], [3, 4]) },
  ];
  return zip(files);
}

export function downloadFile(content: BlobPart, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
