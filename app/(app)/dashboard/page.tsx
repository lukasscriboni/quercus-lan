"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronLeft, ChevronRight, ClipboardCheck, Eye, EyeOff, Grid2X2, PackageCheck, ReceiptText, RefreshCw, Search, X } from "lucide-react";
import { BrandMark } from "@/components/brand";

type CriticalProduct = { id: string; name: string; barcode: string | null; unit: string; quantity: string; minimum: string; warehouseName: string };
type Dashboard = { salesToday: string; ordersToday: number; averageTicket: string; tablesOccupied: number; activeProducts: number; criticalStock: number };
type Metric = { label: string; value: string | number; icon: typeof ArrowUpRight; accent: string; note: string; hideable?: boolean; visibilityControl?: boolean };
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const quantity = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });
const unitLabels: Record<string, string> = { UNIT: "un.", GRAM: "g", KILOGRAM: "kg", MILLILITER: "ml", LITER: "l" };
const criticalPageSize = 100;

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [amountsHidden, setAmountsHidden] = useState(false);
  const [showCriticalStock, setShowCriticalStock] = useState(false);
  const [criticalProducts, setCriticalProducts] = useState<CriticalProduct[]>([]);
  const [criticalLoading, setCriticalLoading] = useState(false);
  const [criticalError, setCriticalError] = useState("");
  const [criticalQuery, setCriticalQuery] = useState("");
  const [criticalPage, setCriticalPage] = useState(1);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setData(await response.json()); setError("");
    } catch { setError("No pudimos actualizar el resumen"); }
  }, []);
  useEffect(() => {
    load();
    const refresh = (event: Event) => {
      const type = (event as CustomEvent).detail?.type as string | undefined;
      if (type?.startsWith("stock.") || type?.startsWith("products.") || type?.startsWith("orders.")) load();
    };
    window.addEventListener("quercus:update", refresh);
    return () => window.removeEventListener("quercus:update", refresh);
  }, [load]);

  async function openCriticalStock() {
    setShowCriticalStock(true);
    setCriticalQuery("");
    setCriticalPage(1);
    setCriticalLoading(true);
    setCriticalError("");
    try {
      const response = await fetch("/api/dashboard/critical-stock", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar el stock crítico");
      setCriticalProducts(payload.products ?? []);
    } catch (caught) {
      setCriticalError(caught instanceof Error ? caught.message : "No se pudo cargar el stock crítico");
    } finally {
      setCriticalLoading(false);
    }
  }

  const metrics: Metric[] = [
    { label: "Ventas de hoy", value: data ? money.format(Number(data.salesToday)) : "—", icon: ArrowUpRight, accent: "text-amber", note: "Cierres confirmados", hideable: true, visibilityControl: true },
    { label: "Pedidos", value: data?.ordersToday ?? "—", icon: ReceiptText, accent: "text-mint", note: "Pagados hoy" },
    { label: "Ticket promedio", value: data ? money.format(Number(data.averageTicket)) : "—", icon: ClipboardCheck, accent: "text-[#b5b5b5]", note: "Por pedido", hideable: true },
    { label: "Mesas ocupadas", value: data?.tablesOccupied ?? "—", icon: Grid2X2, accent: "text-[#9d9d9d]", note: "En este momento" },
  ];
  const normalizedCriticalQuery = criticalQuery.trim().toLocaleLowerCase("es");
  const filteredCriticalProducts = normalizedCriticalQuery
    ? criticalProducts.filter((product) => product.name.toLocaleLowerCase("es").includes(normalizedCriticalQuery) || product.barcode?.toLocaleLowerCase("es").includes(normalizedCriticalQuery) || product.warehouseName.toLocaleLowerCase("es").includes(normalizedCriticalQuery))
    : criticalProducts;
  const criticalPages = Math.max(1, Math.ceil(filteredCriticalProducts.length / criticalPageSize));
  const visibleCriticalProducts = filteredCriticalProducts.slice((criticalPage - 1) * criticalPageSize, criticalPage * criticalPageSize);
  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-center gap-3"><BrandMark /><div><p className="eyebrow mb-1">Sucursal principal</p><h1 className="font-black tracking-[-.025em]">Movimiento del local</h1><p className="mt-1 text-xs text-[#a1a1a1]">Información compartida por todas las terminales de la red.</p></div></div>
        <button onClick={load} className="button-secondary"><RefreshCw className="h-4 w-4" />Actualizar</button>
      </div>
      {error && <div className="mb-5 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</div>}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => { const amountHidden = Boolean(metric.hideable && amountsHidden); return <article key={metric.label} className="surface relative overflow-hidden p-4"><div className="mb-4 flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[#a4a4a4]">{metric.label}</p><div className="flex items-center gap-2">{metric.visibilityControl && <button type="button" title={amountsHidden ? "Mostrar importes" : "Ocultar importes"} aria-label={amountsHidden ? "Mostrar importes" : "Ocultar importes"} onClick={() => setAmountsHidden((current) => !current)} className="grid h-7 w-7 place-items-center rounded-md border border-line bg-ink text-[#8c8c8c] transition-colors hover:border-[#4e4e4e] hover:text-cream">{amountsHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>}<metric.icon className={`h-[18px] w-[18px] ${metric.accent}`} /></div></div><p className={`text-2xl font-black tracking-[-.025em] ${amountHidden ? "select-none tracking-[.08em] text-[#858585]" : ""}`}>{amountHidden ? "$ ••••••" : metric.value}</p><p className="mt-1.5 text-[11px] text-[#717171]">{metric.note}</p></article>; })}
      </section>
      <section className="mt-5 grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <article className="surface p-5 sm:p-6">
          <div className="mb-6 flex items-start justify-between"><div><p className="eyebrow mb-2">Base operativa</p><h2 className="text-xl font-black">Catálogo e inventario</h2></div><PackageCheck className="h-5 w-5 text-mint" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="surface-soft p-4"><p className="text-xs font-semibold text-[#939393]">Productos activos</p><p className="mt-2 text-3xl font-black">{data?.activeProducts ?? "—"}</p><p className="mt-2 text-xs text-[#6f6f6f]">Listos para operar</p></div>
            <button type="button" onClick={() => void openCriticalStock()} className={`group rounded-xl border p-4 text-left transition hover:border-[#555] hover:bg-[#242424] focus:outline-none focus:ring-2 focus:ring-white/15 ${(data?.criticalStock ?? 0) > 0 ? "border-danger/30 bg-danger/5" : "border-line bg-panel-soft"}`} aria-haspopup="dialog"><span className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-xs font-semibold text-[#939393]"><AlertTriangle className={`h-4 w-4 ${(data?.criticalStock ?? 0) > 0 ? "text-danger" : "text-mint"}`} />Stock crítico</span><ChevronRight className="h-4 w-4 text-[#666] transition group-hover:translate-x-0.5 group-hover:text-cream" /></span><span className="mt-2 block text-3xl font-black">{data?.criticalStock ?? "—"}</span><span className="mt-2 block text-xs text-[#6f6f6f]">Ver artículos en mínimo o por debajo</span></button>
          </div>
        </article>
        <article className="surface p-5 sm:p-6">
          <p className="eyebrow mb-2">Estado</p><h2 className="text-xl font-black">Sistema local</h2>
          <div className="mt-6 space-y-4 text-sm"><div className="flex items-center justify-between border-b border-line pb-3"><span className="text-[#969696]">Aplicación</span><span className="pill border-mint/20 bg-mint/10 text-mint">Activa</span></div><div className="flex items-center justify-between border-b border-line pb-3"><span className="text-[#969696]">Datos</span><span className="font-semibold">PostgreSQL local</span></div><div className="flex items-center justify-between"><span className="text-[#969696]">Internet</span><span className="font-semibold text-mint">No requerido</span></div></div>
        </article>
      </section>
      {showCriticalStock && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 backdrop-blur-sm sm:p-5" onMouseDown={(event) => event.target === event.currentTarget && setShowCriticalStock(false)}><section role="dialog" aria-modal="true" aria-labelledby="critical-stock-title" className="surface flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden"><header className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-5 sm:p-6"><div><p className="eyebrow mb-2">Inventario</p><h2 id="critical-stock-title" className="text-2xl font-black">Artículos con stock crítico</h2><p className="mt-1 text-sm text-[#858585]">Existencia igual o inferior al mínimo configurado.</p></div><button type="button" onClick={() => setShowCriticalStock(false)} aria-label="Cerrar" className="rounded-xl border border-line p-2 text-[#8a8a8a] transition hover:bg-[#292929] hover:text-cream"><X className="h-5 w-5" /></button></header>{!criticalLoading && !criticalError && criticalProducts.length > 0 && <div className="shrink-0 border-b border-line px-3 py-3 sm:px-5"><div className="relative"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6f6f6f]" /><input autoFocus className="field py-2.5 pl-10" value={criticalQuery} onChange={(event) => { setCriticalQuery(event.target.value); setCriticalPage(1); }} placeholder="Buscar por nombre, código o ubicación…" /></div></div>}<div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">{criticalLoading ? <div className="grid min-h-56 place-items-center text-sm font-bold text-[#858585]">Cargando artículos…</div> : criticalError ? <div className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-[#ffb4a5]">{criticalError}</div> : !criticalProducts.length ? <div className="grid min-h-56 place-items-center px-5 text-center"><div><PackageCheck className="mx-auto h-9 w-9 text-mint" /><p className="mt-3 font-black">No hay artículos con stock crítico</p><p className="mt-1 text-sm text-[#777]">Todos los productos controlados están por encima de su mínimo.</p></div></div> : !visibleCriticalProducts.length ? <div className="grid min-h-56 place-items-center px-5 text-center"><div><Search className="mx-auto h-8 w-8 text-[#606060]" /><p className="mt-3 font-black">No hay coincidencias</p><p className="mt-1 text-sm text-[#777]">Probá con otro nombre o código.</p></div></div> : <div className="space-y-2">{visibleCriticalProducts.map((product) => <article key={`${product.id}-${product.warehouseName}`} className="grid gap-3 rounded-xl border border-line bg-panel-soft p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"><div className="min-w-0"><p className="truncate font-black">{product.name}</p><p className="mt-1 text-xs text-[#737373]">{product.barcode ? `Código ${product.barcode} · ` : ""}{product.warehouseName}</p></div><div className="sm:text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">Existencia</p><p className={`mt-1 text-lg font-black ${Number(product.quantity) < 0 ? "text-danger" : "text-cream"}`}>{quantity.format(Number(product.quantity))} {unitLabels[product.unit] ?? product.unit}</p></div><div className="sm:min-w-24 sm:text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">Mínimo</p><p className="mt-1 text-lg font-black text-[#a8a8a8]">{quantity.format(Number(product.minimum))} {unitLabels[product.unit] ?? product.unit}</p></div></article>)}</div>}</div><footer className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-[#737373]"><span>{filteredCriticalProducts.length} {filteredCriticalProducts.length === 1 ? "artículo" : "artículos"}{criticalQuery ? " encontrados" : " requieren revisión"}.</span>{criticalPages > 1 && <div className="flex items-center gap-2"><button type="button" disabled={criticalPage <= 1} onClick={() => setCriticalPage((page) => Math.max(1, page - 1))} className="rounded-lg border border-line p-2 text-[#999] disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button><span>Página {criticalPage} de {criticalPages}</span><button type="button" disabled={criticalPage >= criticalPages} onClick={() => setCriticalPage((page) => Math.min(criticalPages, page + 1))} className="rounded-lg border border-line p-2 text-[#999] disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button></div>}</footer></section></div>}
    </div>
  );
}
