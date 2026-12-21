"use client";

import { AlertTriangle, Banknote, BarChart3, CalendarDays, ChevronRight, CreditCard, FileSearch, FileSpreadsheet, FileText, LoaderCircle, PackageCheck, Printer, ReceiptText, RefreshCw, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildReportExcel, buildReportText, downloadFile, reportFileBase } from "@/lib/report-export";

type RangeMode = "DAY" | "WEEK" | "MONTH" | "YEAR" | "CUSTOM";
type ReportRow = {
  id: string;
  periodStart: string;
  periodEnd: string;
  cashTotal: string;
  virtualTotal: string;
  grandTotal: string;
  expectedCash: string | null;
  declaredCash: string | null;
  declaredVirtual: string | null;
  cashDifference: string | null;
  virtualDifference: string | null;
  totalDifference: string | null;
  saleCount: number;
  createdAt: string;
  branch: { id: string; name: string };
  createdBy: { id: string; displayName: string };
  shift: { id: string; register: { id: string; name: string } };
};
type SaleItem = { id: string; productId: string; name: string; quantity: string; unitPrice: string; total: string };
type RegistrySale = { paymentId: string; orderId: string; orderNumber: number; source: string; notes: string | null; openedBy: string; paymentMethodId: string; paymentMethod: string; category: "CASH" | "VIRTUAL"; amount: string; subtotal: string; discount: string; total: string; paidAt: string; items: SaleItem[] };
type ProductSummary = { productId: string; name: string; units: string; amount: string; sales: number; weeklyUnitsAverage: string; annualUnitsAverage: string };
type AnalyticsRow = { name: string; sales?: number; units?: string; amount: string };
type ReportList = {
  from: string; to: string;
  totals: { cash: string; virtual: string; grand: string; sales: number };
  registry: {
    totals: { amount: string; sales: number; units: string; dailySalesAverage: string; dailyAmountAverage: string; weeklySalesAverage: string; weeklyAmountAverage: string; monthlySalesAverage: string; monthlyAmountAverage: string; annualSalesAverage: string; annualAmountAverage: string };
    paymentMethods: { id: string; name: string }[];
    products: ProductSummary[];
    sales: RegistrySale[];
    analytics: {
      categories: (AnalyticsRow & { id: string })[];
      byHour: { hour: number; sales: number; amount: string }[];
      byWeekday: (AnalyticsRow & { day: number })[];
      sources: { table: { sales: number; amount: string }; counter: { sales: number; amount: string } };
      averagePerGuest: string;
      employees: AnalyticsRow[];
      paymentMethods: (AnalyticsRow & { id: string })[];
      fiscal: { issued: number; tax: string; total: string };
      accounts: { open: number; billRequested: number; paid: number };
    };
  };
  alerts: {
    products: { type: string; severity: "HIGH" | "MEDIUM"; productId: string; label: string; detail: string }[];
    overduePurchases: { id: string; number: number; status: string; ageDays: number; supplier: { name: string } }[];
    delayedTickets: { id: string; number: number; delayMinutes: number; kitchenStation: { name: string }; order: { number: number; diningTable: { name: string } | null } }[];
  };
  reports: ReportRow[];
};
type ReportSale = { paymentId: string; orderNumber: number; source: string; paymentMethod: string; category: "CASH" | "VIRTUAL"; amount: string; paidAt: string };
type ReportDetail = ReportRow & {
  sales: ReportSale[];
  shift: ReportRow["shift"] & { openingAmount: string; closingAmount: string | null; expectedAmount: string | null; difference: string | null; virtualClosingAmount: string | null; virtualExpectedAmount: string | null; virtualDifference: string | null; totalDifference: string | null; openedBy: { displayName: string }; closedBy: { displayName: string } | null };
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" });
const dayLabel = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function balanceLabel(value: number) {
  if (Math.abs(value) < 0.005) return "Sin diferencia";
  return `${value < 0 ? "Faltante" : "Excedente"} ${money.format(Math.abs(value))}`;
}

function balanceClass(value: number) {
  if (Math.abs(value) < 0.005) return "text-mint";
  return value < 0 ? "text-danger" : "text-amber";
}

function inputDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rangeFor(mode: Exclude<RangeMode, "CUSTOM">) {
  const now = new Date();
  if (mode === "DAY") return { from: inputDate(now), to: inputDate(now) };
  if (mode === "WEEK") {
    const monday = new Date(now);
    const offset = (now.getDay() + 6) % 7;
    monday.setDate(now.getDate() - offset);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: inputDate(monday), to: inputDate(sunday) };
  }
  if (mode === "YEAR") return { from: inputDate(new Date(now.getFullYear(), 0, 1)), to: inputDate(new Date(now.getFullYear(), 11, 31)) };
  return { from: inputDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: inputDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
}

async function request<T>(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar el reporte");
  return payload as T;
}

export default function ReportsPage() {
  const initial = rangeFor("DAY");
  const [mode, setMode] = useState<RangeMode>("DAY");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [data, setData] = useState<ReportList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saleDetail, setSaleDetail] = useState<RegistrySale | null>(null);
  const [saleSearch, setSaleSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  const filteredSales = useMemo(() => {
    const search = saleSearch.trim().toLocaleLowerCase();
    return (data?.registry.sales ?? []).filter((sale) => {
      if (paymentFilter && sale.paymentMethodId !== paymentFilter) return false;
      if (!search) return true;
      return `pedido ${sale.orderNumber} ${sale.source} ${sale.notes ?? ""} ${sale.paymentMethod} ${sale.items.map((item) => item.name).join(" ")}`.toLocaleLowerCase().includes(search);
    });
  }, [data?.registry.sales, paymentFilter, saleSearch]);
  const filteredProducts = useMemo(() => {
    const search = saleSearch.trim().toLocaleLowerCase();
    return (data?.registry.products ?? []).filter((product) => !search || product.name.toLocaleLowerCase().includes(search));
  }, [data?.registry.products, saleSearch]);
  const exportTotals = useMemo(() => filteredSales.reduce((totals, sale) => {
    totals.amount += Number(sale.amount);
    totals.units += sale.items.reduce((sum, item) => sum + Number(item.quantity), 0);
    if (sale.category === "CASH") totals.cash += Number(sale.amount); else totals.virtual += Number(sale.amount);
    return totals;
  }, { amount: 0, cash: 0, virtual: 0, units: 0 }), [filteredSales]);

  const loadReports = useCallback(async (fromValue: string, toValue: string, quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ from: fromValue, to: toValue });
      setData(await request<ReportList>(`/api/reports/sales?${params}`));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron cargar los reportes");
    } finally { if (!quiet) setLoading(false); }
  }, []);

  useEffect(() => { loadReports(initial.from, initial.to); }, [initial.from, initial.to, loadReports]);
  useEffect(() => {
    const refresh = (event: Event) => {
      const type = (event as CustomEvent<{ type?: string }>).detail?.type;
      if (type === "cash.changed" || type === "orders.changed") {
        const activeFrom = data?.from ?? from;
        const activeTo = data?.to ?? to;
        void loadReports(activeFrom, activeTo, true);
      }
    };
    window.addEventListener("quercus:update", refresh);
    return () => window.removeEventListener("quercus:update", refresh);
  }, [data?.from, data?.to, from, loadReports, to]);

  function selectMode(nextMode: Exclude<RangeMode, "CUSTOM">) {
    const range = rangeFor(nextMode);
    setMode(nextMode); setFrom(range.from); setTo(range.to); loadReports(range.from, range.to);
  }

  async function openDetail(id: string) {
    setDetailLoading(true); setDetail(null);
    try { const payload = await request<{ report: ReportDetail }>(`/api/reports/sales/${id}`); setDetail(payload.report); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo abrir el reporte"); }
    finally { setDetailLoading(false); }
  }

  function exportText() {
    if (!data || filteredSales.length === 0) return;
    downloadFile(buildReportText(filteredSales, data.from, data.to), "text/plain;charset=utf-8", `${reportFileBase(data.from, data.to)}.txt`);
  }

  function exportExcel() {
    if (!data || filteredSales.length === 0) return;
    downloadFile(buildReportExcel(filteredSales, data.from, data.to), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${reportFileBase(data.from, data.to)}.xlsx`);
  }

  return (
    <>
    <div className="report-screen no-print mx-auto max-w-[1500px]">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow mb-2">Ventas en vivo</p><h1 className="text-3xl font-black tracking-[-.035em] sm:text-4xl">Reportes de ventas</h1><p className="mt-2 text-sm text-[#999999]">Las ventas aparecen al cobrarse, aunque la caja todavía esté abierta. Los cierres conservan la conciliación del turno.</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={loading || filteredSales.length === 0} onClick={exportExcel} className="button-secondary"><FileSpreadsheet className="h-4 w-4" />Excel detallado</button><button type="button" disabled={loading || filteredSales.length === 0} onClick={exportText} className="button-secondary"><FileText className="h-4 w-4" />TXT</button><button type="button" disabled={loading || filteredSales.length === 0} onClick={() => setShowPdfPreview(true)} className="button-secondary"><FileSearch className="h-4 w-4" />Vista previa PDF</button><button type="button" disabled={loading || filteredSales.length === 0} onClick={() => window.print()} className="button-secondary"><Printer className="h-4 w-4" />Imprimir / PDF</button><button type="button" disabled={loading} onClick={() => loadReports(from, to)} className="button-secondary"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Actualizar</button></div></div>

      {error && <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-semibold text-[#ffb4a5]"><span>{error}</span><button type="button" onClick={() => setError("")}><X className="h-4 w-4" /></button></div>}

      <section className="surface mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div><p className="mb-2 text-xs font-semibold text-[#999999]">Período rápido</p><div className="flex flex-wrap gap-2">{(["DAY", "WEEK", "MONTH", "YEAR"] as const).map((value) => <button type="button" key={value} onClick={() => selectMode(value)} className={`rounded-xl border px-4 py-2.5 text-xs font-black transition ${mode === value ? "border-amber bg-amber/10 text-amber" : "border-line bg-ink text-[#949494]"}`}>{value === "DAY" ? "Día" : value === "WEEK" ? "Semana" : value === "MONTH" ? "Mes" : "Año"}</button>)}<button type="button" onClick={() => setMode("CUSTOM")} className={`rounded-xl border px-4 py-2.5 text-xs font-black transition ${mode === "CUSTOM" ? "border-amber bg-amber/10 text-amber" : "border-line bg-ink text-[#949494]"}`}>Personalizado</button></div></div>
          <form onSubmit={(event) => { event.preventDefault(); setMode("CUSTOM"); loadReports(from, to); }} className="flex flex-1 flex-wrap items-end justify-end gap-2"><label className="min-w-[160px]"><span className="mb-2 block text-xs font-semibold text-[#999999]">Desde</span><input required type="date" className="field py-2.5" value={from} onChange={(event) => { setFrom(event.target.value); setMode("CUSTOM"); }} /></label><label className="min-w-[160px]"><span className="mb-2 block text-xs font-semibold text-[#999999]">Hasta</span><input required type="date" className="field py-2.5" value={to} onChange={(event) => { setTo(event.target.value); setMode("CUSTOM"); }} /></label><button disabled={loading || !from || !to} className="button-primary"><CalendarDays className="h-4 w-4" />Consultar</button></form>
        </div>
      </section>

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Ventas totales" value={data?.totals.grand ?? "0"} icon={BarChart3} accent="text-amber" />
        <SummaryCard label="Efectivo" value={data?.totals.cash ?? "0"} icon={Banknote} accent="text-mint" />
        <SummaryCard label="Dinero virtual" value={data?.totals.virtual ?? "0"} icon={CreditCard} accent="text-[#a9a9a9]" />
        <div className="surface p-4"><div className="flex items-center justify-between"><p className="text-xs font-bold text-[#909090]">Cantidad de ventas</p><ReceiptText className="h-4 w-4 text-[#aaaaaa]" /></div><p className="mt-3 text-2xl font-black">{(data?.totals.sales ?? 0).toLocaleString("es-AR")}</p><p className="mt-1 text-[10px] text-[#717171]">Operaciones cobradas</p></div>
      </section>

      <section className="surface mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><div><p className="eyebrow mb-1">Control preventivo</p><h2 className="text-xl font-black">Alertas automáticas</h2></div><span className="pill bg-ink text-[#aaa]">{(data?.alerts.products.length ?? 0) + (data?.alerts.overduePurchases.length ?? 0) + (data?.alerts.delayedTickets.length ?? 0)} avisos</span></div>
        <div className="grid gap-0 lg:grid-cols-3">
          <AlertColumn title="Productos" empty="Sin alertas de productos" rows={(data?.alerts.products ?? []).slice(0, 12).map((alert) => ({ id: `${alert.type}-${alert.productId}`, title: alert.label, detail: alert.detail, high: alert.severity === "HIGH" }))} />
          <AlertColumn title="Pedidos demorados" empty="No hay pedidos demorados" rows={(data?.alerts.overduePurchases ?? []).map((order) => ({ id: order.id, title: `Pedido #${order.number} · ${order.supplier.name}`, detail: `${order.ageDays} días sin cerrar`, high: order.ageDays >= 7 }))} />
          <AlertColumn title="Comandas demoradas" empty="No hay comandas demoradas" rows={(data?.alerts.delayedTickets ?? []).map((ticket) => ({ id: ticket.id, title: `${ticket.order.diningTable?.name ?? `Pedido #${ticket.order.number}`} · ${ticket.kitchenStation.name}`, detail: `${ticket.delayMinutes} minutos esperando`, high: ticket.delayMinutes >= 30 }))} />
        </div>
      </section>

      <section className="surface mb-5 overflow-hidden">
        <div className="border-b border-line p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow mb-1">Artículos cobrados</p><h2 className="text-xl font-black">Registro de ventas</h2><p className="mt-1 text-xs text-[#858585]">Incluye las ventas cobradas aunque la caja todavía esté abierta.</p></div><span className="pill bg-ink text-[#a1a1a1]">{filteredSales.length} de {data?.registry.totals.sales ?? 0} ventas</span></div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-6"><MiniMetric label="Importe exacto" value={money.format(Number(data?.registry.totals.amount ?? 0))} /><MiniMetric label="Artículos exactos" value={Number(data?.registry.totals.units ?? 0).toLocaleString("es-AR")} /><MiniMetric label="Promedio diario" value={`${Number(data?.registry.totals.dailySalesAverage ?? 0).toLocaleString("es-AR")} ventas · ${money.format(Number(data?.registry.totals.dailyAmountAverage ?? 0))}`} /><MiniMetric label="Promedio semanal" value={`${Number(data?.registry.totals.weeklySalesAverage ?? 0).toLocaleString("es-AR")} ventas · ${money.format(Number(data?.registry.totals.weeklyAmountAverage ?? 0))}`} /><MiniMetric label="Promedio mensual" value={`${Number(data?.registry.totals.monthlySalesAverage ?? 0).toLocaleString("es-AR")} ventas · ${money.format(Number(data?.registry.totals.monthlyAmountAverage ?? 0))}`} /><MiniMetric label="Promedio anual" value={`${Number(data?.registry.totals.annualSalesAverage ?? 0).toLocaleString("es-AR")} ventas · ${money.format(Number(data?.registry.totals.annualAmountAverage ?? 0))}`} /></div>
          <div className="mt-4 flex flex-wrap gap-2"><label className="relative min-w-[240px] flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777777]" /><input className="field py-2.5 pl-10" value={saleSearch} onChange={(event) => setSaleSearch(event.target.value)} placeholder="Producto, mesa o número de pedido…" /></label><select aria-label="Filtrar por medio de pago" className="field w-full py-2.5 sm:w-56" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}><option value="">Todos los medios de pago</option>{data?.registry.paymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></div>
        </div>
        <div className="border-b border-line bg-[#141414] p-4 sm:p-5"><div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-black">Resumen por artículo</p><p className="mt-1 text-[10px] text-[#787878]">Unidades cobradas dentro del período seleccionado</p></div><span className="text-xs font-bold text-[#858585]">{filteredProducts.length} artículos</span></div><div className="max-h-64 overflow-auto rounded-xl border border-line"><table className="w-full min-w-[680px] text-left"><thead className="sticky top-0 bg-[#1b1b1b] text-[10px] font-bold uppercase tracking-wider text-[#777777]"><tr><th className="px-4 py-3">Artículo</th><th className="px-4 py-3 text-right">Exacto</th><th className="px-4 py-3 text-right">Promedio semanal</th><th className="px-4 py-3 text-right">Promedio anual</th><th className="px-4 py-3 text-right">Importe</th></tr></thead><tbody className="divide-y divide-line">{filteredProducts.length === 0 ? <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-[#777777]">No hay artículos para mostrar.</td></tr> : filteredProducts.map((product) => <tr key={product.productId}><td className="px-4 py-3"><p className="text-sm font-bold">{product.name}</p><p className="mt-0.5 text-[10px] text-[#727272]">Presente en {product.sales} ventas</p></td><td className="px-4 py-3 text-right font-black">{Number(product.units).toLocaleString("es-AR")}</td><td className="px-4 py-3 text-right text-sm text-[#a4a4a4]">{Number(product.weeklyUnitsAverage).toLocaleString("es-AR")}</td><td className="px-4 py-3 text-right text-sm text-[#a4a4a4]">{Number(product.annualUnitsAverage).toLocaleString("es-AR")}</td><td className="px-4 py-3 text-right font-black text-amber">{money.format(Number(product.amount))}</td></tr>)}</tbody></table></div></div>
        <div className="max-h-[460px] divide-y divide-line overflow-y-auto">{loading ? <div className="grid min-h-40 place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-amber" /></div> : filteredSales.length === 0 ? <div className="px-5 py-14 text-center"><PackageCheck className="mx-auto h-8 w-8 text-[#5d5d5d]" /><p className="mt-3 text-sm font-black">No hay ventas que coincidan</p><p className="mt-1 text-xs text-[#787878]">Probá otro período o modificá los filtros.</p></div> : filteredSales.map((sale) => <button key={sale.paymentId} type="button" onClick={() => setSaleDetail(sale)} className="grid w-full gap-3 px-5 py-4 text-left transition hover:bg-[#262626] md:grid-cols-[minmax(0,1fr)_minmax(160px,.5fr)_minmax(120px,.35fr)_auto] md:items-center"><div><p className="font-black">Pedido #{sale.orderNumber} · {sale.source}</p><p className="mt-1 text-xs text-[#7e7e7e]">{dateTime.format(new Date(sale.paidAt))} · {sale.openedBy} · {sale.items.length} productos</p>{sale.notes && <p className="mt-1 truncate text-xs font-semibold text-[#aaaaaa]">Nota: {sale.notes}</p>}</div><div><p className="text-[10px] font-bold uppercase tracking-wider text-[#717171]">Medio de pago</p><p className="mt-1 text-sm font-semibold">{sale.paymentMethod}</p></div><div className="md:text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-[#717171]">Total</p><p className="mt-1 font-black text-amber">{money.format(Number(sale.amount))}</p></div><ChevronRight className="h-5 w-5 text-[#6e6e6e]" /></button>)}</div>
      </section>

      <section className="surface mb-5 overflow-hidden">
        <div className="border-b border-line px-5 py-4"><p className="eyebrow mb-1">Lectura operativa</p><h2 className="text-xl font-black">Estadísticas del período</h2></div>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 xl:grid-cols-6">
          <MiniMetric label="Salón" value={`${data?.registry.analytics.sources.table.sales ?? 0} ventas · ${money.format(Number(data?.registry.analytics.sources.table.amount ?? 0))}`} />
          <MiniMetric label="Ventas directas" value={`${data?.registry.analytics.sources.counter.sales ?? 0} ventas · ${money.format(Number(data?.registry.analytics.sources.counter.amount ?? 0))}`} />
          <MiniMetric label="Consumo por persona" value={money.format(Number(data?.registry.analytics.averagePerGuest ?? 0))} />
          <MiniMetric label="Facturas emitidas" value={`${data?.registry.analytics.fiscal.issued ?? 0} · impuestos ${money.format(Number(data?.registry.analytics.fiscal.tax ?? 0))}`} />
          <MiniMetric label="Cuentas abiertas" value={(data?.registry.analytics.accounts.open ?? 0).toLocaleString("es-AR")} />
          <MiniMetric label="Pidiendo cuenta / cobradas" value={`${data?.registry.analytics.accounts.billRequested ?? 0} / ${data?.registry.analytics.accounts.paid ?? 0}`} />
        </div>
        <div className="grid lg:grid-cols-2 xl:grid-cols-3">
          <RankingList title="Ventas por categoría" rows={(data?.registry.analytics.categories ?? []).map((row) => ({ label: row.name, detail: `${Number(row.units ?? 0).toLocaleString("es-AR")} unidades`, value: money.format(Number(row.amount)) }))} />
          <RankingList title="Ventas por empleado" rows={(data?.registry.analytics.employees ?? []).map((row) => ({ label: row.name, detail: `${row.sales ?? 0} ventas`, value: money.format(Number(row.amount)) }))} />
          <RankingList title="Ventas por medio de pago" rows={(data?.registry.analytics.paymentMethods ?? []).map((row) => ({ label: row.name, detail: `${row.sales ?? 0} cobros`, value: money.format(Number(row.amount)) }))} />
          <RankingList title="Ventas por hora" rows={(data?.registry.analytics.byHour ?? []).filter((row) => row.sales > 0).sort((a, b) => Number(b.amount) - Number(a.amount)).map((row) => ({ label: `${String(row.hour).padStart(2, "0")}:00`, detail: `${row.sales} ventas`, value: money.format(Number(row.amount)) }))} />
          <RankingList title="Ventas por día de la semana" rows={(data?.registry.analytics.byWeekday ?? []).filter((row) => (row.sales ?? 0) > 0).map((row) => ({ label: row.name, detail: `${row.sales ?? 0} ventas`, value: money.format(Number(row.amount)) }))} />
          <RankingList title="Más y menos vendidos" rows={[...(data?.registry.products.slice(0, 5) ?? []), ...(data?.registry.products.length ? [data.registry.products[data.registry.products.length - 1]] : [])].map((row, index, all) => ({ label: row.name, detail: index === all.length - 1 && all.length > 1 ? "Menor venta" : "Mayor venta", value: `${Number(row.units).toLocaleString("es-AR")} u.` }))} />
        </div>
      </section>

      <section className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><div><p className="eyebrow mb-1">Archivo de cierres</p><h2 className="text-xl font-black">Reportes encontrados</h2></div><span className="pill bg-ink text-[#a1a1a1]">{data?.reports.length ?? 0} reportes</span></div>
        <div className="divide-y divide-line">{loading ? <div className="grid min-h-48 place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-amber" /></div> : !data?.reports.length ? <div className="px-5 py-16 text-center"><BarChart3 className="mx-auto h-9 w-9 text-[#555555]" /><p className="mt-3 text-sm font-black">No hay cierres en este período</p><p className="mt-1 text-xs text-[#787878]">El primer reporte aparecerá automáticamente cuando se cierre una caja.</p></div> : data.reports.map((report) => <button type="button" key={report.id} onClick={() => openDetail(report.id)} className="grid w-full gap-4 px-5 py-4 text-left transition hover:bg-[#262626] md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(120px,.45fr))_auto] md:items-center"><div className="min-w-0"><p className="font-black capitalize">{dayLabel.format(new Date(report.periodEnd))}</p><p className="mt-1 text-xs text-[#7e7e7e]">{report.shift.register.name} · {dateTime.format(new Date(report.periodStart))} a {dateTime.format(new Date(report.periodEnd))} · cerrado por {report.createdBy.displayName}</p></div><ReportAmount label="Efectivo" value={report.cashTotal} className="text-mint" /><ReportAmount label="Virtual" value={report.virtualTotal} className="text-[#a9a9a9]" /><ReportAmount label={`${report.saleCount} ventas`} value={report.grandTotal} className="text-amber" /><ChevronRight className="h-5 w-5 text-[#6e6e6e]" /></button>)}</div>
      </section>

      {(detailLoading || detail) && <ReportDrawer report={detail} loading={detailLoading} close={() => { setDetail(null); setDetailLoading(false); }} />}
      {saleDetail && <SaleDrawer sale={saleDetail} close={() => setSaleDetail(null)} />}
      {showPdfPreview && <PdfPreviewModal sales={filteredSales} totals={exportTotals} from={data?.from ?? from} to={data?.to ?? to} close={() => setShowPdfPreview(false)} />}
    </div>
    <ReportPrintView sales={filteredSales} totals={exportTotals} from={data?.from ?? from} to={data?.to ?? to} />
    </>
  );
}

function ReportPrintView({ sales, totals, from, to }: { sales: RegistrySale[]; totals: { amount: number; cash: number; virtual: number; units: number }; from: string; to: string }) {
  return <section className="report-print hidden bg-white p-5 text-black"><ReportDocument sales={sales} totals={totals} from={from} to={to} /></section>;
}

function ReportDocument({ sales, totals, from, to }: { sales: RegistrySale[]; totals: { amount: number; cash: number; virtual: number; units: number }; from: string; to: string }) {
  return <>
    <header className="mb-6 border-b border-black pb-4"><p className="text-xs font-bold uppercase tracking-wider">Reporte de ventas</p><h1 className="mt-1 text-2xl font-black">Ventas del {from} al {to}</h1><p className="mt-2 text-xs text-black/70">Generado el {dateTime.format(new Date())} con los filtros aplicados.</p></header>
    <div className="mb-6 grid grid-cols-5 gap-2 text-xs"><PrintMetric label="Ventas" value={sales.length.toLocaleString("es-AR")} /><PrintMetric label="Unidades" value={totals.units.toLocaleString("es-AR")} /><PrintMetric label="Efectivo" value={money.format(totals.cash)} /><PrintMetric label="Virtual" value={money.format(totals.virtual)} /><PrintMetric label="Total" value={money.format(totals.amount)} /></div>
    <table className="w-full border-collapse text-left text-[10px]"><thead><tr className="border-y border-black bg-[#eeeeee]"><th className="p-2">Fecha</th><th className="p-2">Venta</th><th className="p-2">Origen</th><th className="p-2">Medio</th><th className="p-2">Artículo</th><th className="p-2 text-right">Cantidad</th><th className="p-2 text-right">Precio</th><th className="p-2 text-right">Importe</th></tr></thead><tbody>{sales.flatMap((sale) => sale.items.map((item) => <tr key={`${sale.paymentId}-${item.id}`} className="border-b border-black/20"><td className="whitespace-nowrap p-2">{dateTime.format(new Date(sale.paidAt))}</td><td className="p-2">#{sale.orderNumber}</td><td className="p-2">{sale.source}{sale.notes ? <div className="text-[9px] text-black/60">{sale.notes}</div> : null}</td><td className="p-2">{sale.paymentMethod}</td><td className="p-2 font-semibold">{item.name}</td><td className="p-2 text-right">{Number(item.quantity).toLocaleString("es-AR")}</td><td className="p-2 text-right">{money.format(Number(item.unitPrice))}</td><td className="p-2 text-right font-bold">{money.format(Number(item.total))}</td></tr>))}</tbody></table>
    <footer className="mt-5 border-t border-black pt-3 text-right text-sm font-black">Total filtrado: {money.format(totals.amount)}</footer>
  </>;
}

function PdfPreviewModal({ sales, totals, from, to, close }: { sales: RegistrySale[]; totals: { amount: number; cash: number; virtual: number; units: number }; from: string; to: string; close: () => void }) {
  return <div className="fixed inset-0 z-[80] flex flex-col bg-black/80 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && close()}><header className="flex shrink-0 items-center gap-3 border-b border-line bg-[#151515] px-4 py-3 sm:px-6"><div className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-[#202020] text-[#bbb]"><FileSearch className="h-5 w-5" /></div><div className="min-w-0 flex-1"><p className="text-sm font-black">Vista previa del reporte PDF</p><p className="mt-0.5 text-[10px] text-[#777]">Así se verá el documento con los filtros actuales.</p></div><button type="button" onClick={() => window.print()} className="button-secondary"><Printer className="h-4 w-4" />Imprimir / guardar PDF</button><button type="button" onClick={close} aria-label="Cerrar vista previa PDF" title="Cerrar" className="grid h-10 w-10 place-items-center rounded-xl border border-line text-[#aaa] transition hover:bg-[#252525] hover:text-white"><X className="h-4 w-4" /></button></header><div className="min-h-0 flex-1 overflow-auto p-4 sm:p-8"><div className="mx-auto min-h-[297mm] w-[min(100%,210mm)] bg-white p-[12mm] text-black shadow-2xl"><ReportDocument sales={sales} totals={totals} from={from} to={to} /></div></div></div>;
}

function PrintMetric({ label, value }: { label: string; value: string }) {
  return <div className="border border-black/30 p-2"><p className="text-[9px] font-bold uppercase text-black/60">{label}</p><p className="mt-1 font-black">{value}</p></div>;
}

function SummaryCard({ label, value, icon: Icon, accent }: { label: string; value: string; icon: typeof BarChart3; accent: string }) {
  return <div className="surface p-4"><div className="flex items-center justify-between"><p className="text-xs font-bold text-[#909090]">{label}</p><Icon className={`h-4 w-4 ${accent}`} /></div><p className={`mt-3 text-2xl font-black ${accent}`}>{money.format(Number(value))}</p></div>;
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-line bg-ink p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#777777]">{label}</p><p className="mt-2 text-sm font-black text-[#d1d1d1]">{value}</p></div>;
}

function AlertColumn({ title, empty, rows }: { title: string; empty: string; rows: { id: string; title: string; detail: string; high: boolean }[] }) {
  return <div className="border-b border-line p-4 last:border-b-0 lg:border-b-0 lg:border-r lg:last:border-r-0"><div className="mb-3 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-[#aaa]" /><p className="text-sm font-black">{title}</p><span className="ml-auto text-xs font-bold text-[#777]">{rows.length}</span></div><div className="max-h-72 space-y-2 overflow-y-auto">{rows.length === 0 ? <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-[#777]">{empty}</p> : rows.map((row) => <div key={row.id} className={`rounded-xl border px-3 py-2.5 ${row.high ? "border-danger/25 bg-danger/5" : "border-line bg-[#171717]"}`}><p className="text-xs font-black">{row.title}</p><p className={`mt-1 text-[10px] ${row.high ? "text-danger" : "text-[#888]"}`}>{row.detail}</p></div>)}</div></div>;
}

function RankingList({ title, rows }: { title: string; rows: { label: string; detail: string; value: string }[] }) {
  return <div className="border-b border-line p-4 lg:border-r xl:[&:nth-child(3n)]:border-r-0"><p className="mb-3 text-sm font-black">{title}</p><div className="max-h-64 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-[#151515]">{rows.length === 0 ? <p className="px-3 py-8 text-center text-xs text-[#777]">Sin datos en este período</p> : rows.map((row, index) => <div key={`${row.label}-${index}`} className="flex items-center gap-3 px-3 py-2.5"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#262626] text-[10px] font-black text-[#888]">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-black">{row.label}</p><p className="mt-0.5 text-[10px] text-[#777]">{row.detail}</p></div><p className="text-xs font-black text-[#c5c5c5]">{row.value}</p></div>)}</div></div>;
}

function SaleDrawer({ sale, close }: { sale: RegistrySale; close: () => void }) {
  const units = sale.items.reduce((sum, item) => sum + Number(item.quantity), 0);
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && close()}><aside role="dialog" aria-modal="true" className="surface flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden"><header className="flex items-start gap-3 border-b border-line p-5"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber/10 text-amber"><ReceiptText className="h-5 w-5" /></div><div className="min-w-0 flex-1"><p className="eyebrow mb-1">Detalle de venta</p><h2 className="text-xl font-black">Pedido #{sale.orderNumber} · {sale.source}</h2><p className="mt-1 text-xs text-[#888888]">{dateTime.format(new Date(sale.paidAt))} · {sale.paymentMethod} · atendió {sale.openedBy}</p></div><button type="button" onClick={close} className="rounded-xl border border-line p-2.5 text-[#929292]"><X className="h-4 w-4" /></button></header><div className="min-h-0 flex-1 overflow-y-auto p-5">{sale.notes && <div className="mb-4 rounded-xl border border-line bg-[#181818] px-4 py-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#777777]">Nota</p><p className="mt-1 text-sm font-semibold text-[#d0d0d0]">{sale.notes}</p></div>}<div className="mb-4 flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-wider text-[#858585]">{sale.items.length} productos · {units.toLocaleString("es-AR")} unidades</p><p className="text-xl font-black text-amber">{money.format(Number(sale.amount))}</p></div><div className="divide-y divide-line rounded-xl border border-line bg-ink">{sale.items.map((item) => <div key={item.id} className="grid grid-cols-[1fr_auto] gap-3 p-4"><div><p className="font-bold">{item.name}</p><p className="mt-1 text-xs text-[#858585]">{Number(item.quantity).toLocaleString("es-AR")} × {money.format(Number(item.unitPrice))}</p></div><p className="font-black">{money.format(Number(item.total))}</p></div>)}</div>{Number(sale.discount) > 0 && <div className="mt-4 space-y-2 rounded-xl border border-line bg-[#181818] p-4 text-sm"><div className="flex justify-between text-[#999999]"><span>Subtotal</span><span>{money.format(Number(sale.subtotal))}</span></div><div className="flex justify-between text-[#b5b5b5]"><span>Descuento</span><span>− {money.format(Number(sale.discount))}</span></div><div className="flex justify-between border-t border-line pt-2 font-black"><span>Total cobrado</span><span>{money.format(Number(sale.amount))}</span></div></div>}</div></aside></div>;
}

function ReportAmount({ label, value, className }: { label: string; value: string; className: string }) {
  return <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#717171]">{label}</p><p className={`mt-1 text-sm font-black ${className}`}>{money.format(Number(value))}</p></div>;
}

function ReportDrawer({ report, loading, close }: { report: ReportDetail | null; loading: boolean; close: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col border-l border-line bg-[#101010] shadow-2xl">
        <header className="flex items-start gap-3 border-b border-line p-5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber/10 text-amber"><BarChart3 className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><p className="eyebrow mb-1">Detalle del cierre</p><h2 className="text-xl font-black">{report ? `${report.shift.register.name} · ${dateTime.format(new Date(report.periodEnd))}` : "Cargando reporte"}</h2></div>
          <button type="button" onClick={close} className="rounded-xl border border-line p-2.5 text-[#929292]"><X className="h-4 w-4" /></button>
        </header>
        {loading || !report ? (
          <div className="grid flex-1 place-items-center"><LoaderCircle className="h-8 w-8 animate-spin text-amber" /></div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 border-b border-line p-4 sm:p-5">
              <MiniTotal label="Efectivo" value={report.cashTotal} className="text-mint" />
              <MiniTotal label="Virtual" value={report.virtualTotal} className="text-[#a9a9a9]" />
              <MiniTotal label="Total" value={report.grandTotal} className="text-amber" />
            </div>
            <div className="border-b border-line p-4 sm:p-5">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[.14em] text-[#787878]">Conciliación declarada</p>
              {report.totalDifference === null ? (
                <p className="rounded-xl border border-line bg-ink px-4 py-3 text-xs text-[#858585]">Este cierre es anterior a la conciliación de dinero virtual.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-3">
                  <BalanceCard label="Efectivo" expected={report.expectedCash} declared={report.declaredCash} difference={report.cashDifference} />
                  <BalanceCard label="Dinero virtual" expected={report.virtualTotal} declared={report.declaredVirtual} difference={report.virtualDifference} />
                  <div className="rounded-xl border border-amber/25 bg-amber/5 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#828282]">Resultado total</p>
                    <p className={`mt-3 text-base font-black ${balanceClass(Number(report.totalDifference))}`}>{balanceLabel(Number(report.totalDifference))}</p>
                  </div>
                </div>
              )}
              <p className="mt-3 text-xs text-[#858585]">Turno abierto por <strong className="text-cream">{report.shift.openedBy.displayName}</strong> · cerrado por <strong className="text-cream">{report.shift.closedBy?.displayName ?? report.createdBy.displayName}</strong></p>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[680px] text-left">
                <thead className="sticky top-0 bg-[#141414] text-[10px] font-bold uppercase tracking-[.12em] text-[#7b7b7b]"><tr><th className="px-5 py-3">Fecha y hora</th><th className="px-4 py-3">Venta</th><th className="px-4 py-3">Medio</th><th className="px-5 py-3 text-right">Monto</th></tr></thead>
                <tbody className="divide-y divide-line">{report.sales.length === 0 ? <tr><td colSpan={4} className="px-5 py-16 text-center text-sm text-[#7d7d7d]">Este cierre no tuvo ventas.</td></tr> : report.sales.map((sale) => <tr key={sale.paymentId}><td className="whitespace-nowrap px-5 py-4 text-xs text-[#949494]">{dateTime.format(new Date(sale.paidAt))}</td><td className="px-4 py-4"><p className="text-sm font-bold">Pedido #{sale.orderNumber}</p><p className="mt-1 text-[10px] text-[#787878]">{sale.source}</p></td><td className="px-4 py-4"><p className="text-sm font-semibold">{sale.paymentMethod}</p><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${sale.category === "CASH" ? "bg-mint/10 text-mint" : "bg-[#a9a9a9]/10 text-[#a9a9a9]"}`}>{sale.category === "CASH" ? "Efectivo" : "Virtual"}</span></td><td className="px-5 py-4 text-right text-base font-black text-amber">{money.format(Number(sale.amount))}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function BalanceCard({ label, expected, declared, difference }: { label: string; expected: string | null; declared: string | null; difference: string | null }) {
  const value = Number(difference ?? 0);
  return <div className="rounded-xl border border-line bg-ink p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#717171]">{label}</p><div className="mt-2 flex justify-between gap-2 text-[10px] text-[#818181]"><span>Esperado</span><strong className="text-[#aeaeae]">{money.format(Number(expected ?? 0))}</strong></div><div className="mt-1 flex justify-between gap-2 text-[10px] text-[#818181]"><span>Declarado</span><strong className="text-cream">{money.format(Number(declared ?? 0))}</strong></div><p className={`mt-3 text-sm font-black ${balanceClass(value)}`}>{balanceLabel(value)}</p></div>;
}

function MiniTotal({ label, value, className }: { label: string; value: string; className: string }) {
  return <div className="rounded-xl border border-line bg-ink p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#717171]">{label}</p><p className={`mt-1 text-lg font-black ${className}`}>{money.format(Number(value))}</p></div>;
}
