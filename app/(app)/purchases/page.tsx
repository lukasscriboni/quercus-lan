"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronRight, ClipboardList, History, LoaderCircle, PackageCheck, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";
import { useAppUser } from "@/components/app-shell";
import { MoneyInput } from "@/components/money-input";

type Supplier = { id: string; name: string };
type Product = { id: string; name: string; barcode: string | null; unit: string; cost: string; supplierId: string | null };
type PurchaseItem = { id: string; quantity: string; receivedQty: string; unitCost: string; product: { id: string; name: string; barcode: string | null; unit: string } };
type Purchase = { id: string; number: number; status: string; total: string; orderedAt: string | null; receivedAt: string | null; createdAt: string; supplier: Supplier; createdBy: { displayName: string }; items: PurchaseItem[] };
type Line = { key: number; productId: string; quantity: string };
type ReceiptChoice = "NOT_RECEIVED" | "PARTIAL" | "RECEIVED";
type Receipt = { id: string; quantity: string; previousQty: string; newQty: string; reason: string; createdAt: string; purchaseOrderNumber: number | null; product: { name: string; barcode: string | null; unit: string }; warehouse: { name: string }; user: { displayName: string } | null; supplier: { name: string; taxId: string | null } | null };

const statusLabel: Record<string, string> = { DRAFT: "Pedir", ORDERED: "Pedido", PARTIALLY_RECEIVED: "Recepción parcial", RECEIVED: "Cerrado", CANCELLED: "Cancelado" };
const statusClass: Record<string, string> = { ORDERED: "text-[#d5d5d5]", PARTIALLY_RECEIVED: "text-[#bcbcbc]", RECEIVED: "text-mint", CANCELLED: "text-danger", DRAFT: "text-[#999]" };

function dateInput(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }

function ReceiptHistory({ close }: { close: () => void }) {
  const initialTo = useMemo(() => dateInput(new Date()), []);
  const initialFrom = useMemo(() => { const date = new Date(); date.setDate(date.getDate() - 30); return dateInput(date); }, []);
  const [from, setFrom] = useState(initialFrom); const [to, setTo] = useState(initialTo);
  const [rows, setRows] = useState<Receipt[]>([]); const [selected, setSelected] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const response = await fetch(`/api/stock/receipts/history?from=${from}&to=${to}`, { cache: "no-store" }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar el historial"); setRows(payload.receipts ?? []); setSelected(null); } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo cargar el historial"); } finally { setLoading(false); } }, [from, to]);
  useEffect(() => { load(); }, [load]);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && close()}><div className="surface flex h-[min(850px,94vh)] w-full max-w-7xl flex-col overflow-hidden">
    <header className="flex items-start gap-4 border-b border-line p-5"><div className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-[#222]"><History className="h-5 w-5" /></div><div className="flex-1"><p className="eyebrow mb-1">Pedidos</p><h2 className="text-2xl font-black">Historial de ingresos</h2><p className="mt-1 text-xs text-[#888]">Mercadería efectivamente recibida y sumada a existencias.</p></div><button onClick={close} className="rounded-xl border border-line p-2"><X className="h-4 w-4" /></button></header>
    <form onSubmit={(e) => { e.preventDefault(); load(); }} className="flex flex-wrap items-end gap-3 border-b border-line bg-[#111] p-4"><label><span className="mb-1 block text-xs text-[#888]">Desde</span><input type="date" className="field py-2.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label><span className="mb-1 block text-xs text-[#888]">Hasta</span><input type="date" className="field py-2.5" value={to} onChange={(e) => setTo(e.target.value)} /></label><button className="button-secondary"><Search className="h-4 w-4" />Buscar</button><p className="ml-auto pb-2 text-xs font-bold text-[#777]">{rows.length} ingresos</p></form>
    {error && <p className="m-4 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-[#ffb4a5]">{error}</p>}
    <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_360px]"><div className="overflow-auto border-r border-line"><table className="w-full min-w-[720px] text-left"><thead className="sticky top-0 bg-[#141414] text-[10px] uppercase text-[#777]"><tr><th className="px-5 py-3">Fecha</th><th className="px-4 py-3">Producto</th><th className="px-4 py-3">Proveedor</th><th className="px-4 py-3 text-right">Cantidad</th></tr></thead><tbody className="divide-y divide-line">{loading ? <tr><td colSpan={4} className="py-16 text-center text-sm text-[#777]">Cargando ingresos…</td></tr> : rows.length === 0 ? <tr><td colSpan={4} className="py-16 text-center text-sm text-[#777]">No hay ingresos en este período.</td></tr> : rows.map((row) => <tr key={row.id} onClick={() => setSelected(row)} className={`cursor-pointer hover:bg-[#222] ${selected?.id === row.id ? "bg-[#242424]" : ""}`}><td className="whitespace-nowrap px-5 py-4 text-xs text-[#999]">{new Date(row.createdAt).toLocaleString("es-AR")}</td><td className="px-4 py-4"><p className="font-bold">{row.product.name}</p><p className="text-xs text-[#777]">{row.product.barcode ?? "Sin código"}</p></td><td className="px-4 py-4 text-sm">{row.supplier?.name ?? "Sin proveedor"}</td><td className="px-4 py-4 text-right font-black">+{Number(row.quantity).toLocaleString("es-AR")}</td></tr>)}</tbody></table></div>
      <aside className="overflow-y-auto bg-[#181818] p-5">{selected ? <><p className="eyebrow">Detalle del ingreso</p><h3 className="mt-2 text-xl font-black">{selected.product.name}</h3>{selected.purchaseOrderNumber && <p className="mt-1 text-xs text-[#888]">Orden de compra #{selected.purchaseOrderNumber}</p>}<div className="mt-5 rounded-xl border border-line bg-[#111] p-4"><p className="text-3xl font-black">+{Number(selected.quantity).toLocaleString("es-AR")}</p><p className="mt-1 text-xs text-[#888]">Existencia: {Number(selected.previousQty).toLocaleString("es-AR")} → {Number(selected.newQty).toLocaleString("es-AR")}</p></div><div className="mt-5 space-y-4 text-sm"><div><p className="text-[10px] uppercase text-[#777]">Proveedor</p><p className="font-bold">{selected.supplier?.name ?? "Sin proveedor"}</p></div><div><p className="text-[10px] uppercase text-[#777]">Responsable</p><p className="font-bold">{selected.user?.displayName ?? "Sistema"}</p></div><div><p className="text-[10px] uppercase text-[#777]">Ubicación</p><p className="font-bold">{selected.warehouse.name}</p></div><div><p className="text-[10px] uppercase text-[#777]">Registro</p><p className="font-bold">{selected.reason}</p></div></div></> : <div className="grid h-full place-items-center text-center text-sm text-[#777]">Seleccioná un ingreso para ver sus datos.</div>}</aside>
    </div>
  </div></div>;
}

function CreatePurchase({ suppliers, products, close, saved }: { suppliers: Supplier[]; products: Product[]; close: () => void; saved: () => void }) {
  const [supplierId, setSupplierId] = useState("");
  const [productScope, setProductScope] = useState<"SUPPLIER" | "ALL">("SUPPLIER");
  const [lines, setLines] = useState<Line[]>([{ key: 1, productId: "", quantity: "1" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = useMemo(() => productScope === "SUPPLIER" && supplierId ? products.filter((p) => p.supplierId === supplierId) : products, [productScope, products, supplierId]);
  function update(key: number, patch: Partial<Line>) { setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line)); }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const items = lines.filter((line) => line.productId).map(({ productId, quantity }) => ({ productId, quantity }));
      const response = await fetch("/api/purchases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supplierId, items }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudo crear el pedido");
      saved();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo crear el pedido"); }
    finally { setBusy(false); }
  }
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
    <form onSubmit={submit} className="surface flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden">
      <header className="flex items-start justify-between border-b border-line p-5"><div><p className="eyebrow mb-1">Pedidos</p><h2 className="text-2xl font-black">Nuevo pedido</h2><p className="mt-1 text-sm text-[#888]">Elegí qué productos y cantidades solicitar. El costo se puede indicar al recibirlos.</p></div><button type="button" onClick={close} className="rounded-xl border border-line p-2"><X className="h-4 w-4" /></button></header>
      <div className="overflow-y-auto p-5">
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2"><label><span className="mb-2 block text-xs font-bold text-[#aaa]">Proveedor del pedido *</span><select required autoFocus className="field" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Seleccionar proveedor…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label><span className="mb-2 block text-xs font-bold text-[#aaa]">Filtrar productos</span><select className="field" value={productScope} onChange={(e) => setProductScope(e.target.value as "SUPPLIER" | "ALL")}><option value="SUPPLIER">Solo del proveedor seleccionado</option><option value="ALL">Todos los productos</option></select></label></div>
        {productScope === "SUPPLIER" && supplierId && available.length === 0 && <p className="mt-3 rounded-xl border border-line bg-[#171717] px-4 py-3 text-xs text-[#999]">No hay productos asociados a este proveedor. Podés cambiar el filtro a “Todos los productos”.</p>}
        <div className="mt-6 space-y-3">{lines.map((line) => <div key={line.key} className="grid gap-3 rounded-xl border border-line bg-[#121212] p-3 md:grid-cols-[minmax(240px,1fr)_160px_44px]">
          <label><span className="mb-1.5 block text-[10px] font-bold uppercase text-[#777]">Producto</span><select required className="field py-2.5" value={line.productId} onChange={(e) => update(line.key, { productId: e.target.value })}><option value="">Seleccionar…</option>{available.map((p) => <option key={p.id} value={p.id}>{p.name}{p.barcode ? ` · ${p.barcode}` : ""}</option>)}</select></label>
          <label><span className="mb-1.5 block text-[10px] font-bold uppercase text-[#777]">Cantidad</span><input required type="number" min="0.001" step="0.001" className="field py-2.5" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} /></label>
          <button type="button" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} className="mt-5 grid h-11 place-items-center rounded-xl border border-line text-[#888] hover:text-danger disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
        </div>)}</div>
        <button type="button" onClick={() => setLines((current) => [...current, { key: Date.now(), productId: "", quantity: "1" }])} className="button-secondary mt-3"><Plus className="h-4 w-4" />Agregar producto</button>
        {error && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</p>}
      </div>
      <footer className="flex justify-end gap-3 border-t border-line bg-[#111] p-5"><button type="button" onClick={close} className="button-secondary">Cancelar</button><button disabled={busy} className="button-primary">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}Crear pedido</button></footer>
    </form>
  </div>;
}

function PurchaseDetail({ purchase, canReceive, canPlace, close, received }: { purchase: Purchase; canReceive: boolean; canPlace: boolean; close: () => void; received: () => void }) {
  const pending = purchase.items.filter((item) => Number(item.receivedQty) < Number(item.quantity));
  const [choices, setChoices] = useState<Record<string, ReceiptChoice>>(() => Object.fromEntries(pending.map((item) => [item.id, Number(item.receivedQty) > 0 ? "PARTIAL" : "NOT_RECEIVED"])));
  const [quantities, setQuantities] = useState<Record<string, string>>(() => Object.fromEntries(pending.map((item) => [item.id, "0"])));
  const [costs, setCosts] = useState<Record<string, string>>(() => Object.fromEntries(pending.map((item) => [item.id, ""])));
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function markAsPlaced() {
    setBusy(true); setError("");
    try { const response = await fetch(`/api/purchases/${purchase.id}/status`, { method: "PATCH" }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error ?? "No se pudo actualizar el pedido"); received(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo actualizar el pedido"); }
    finally { setBusy(false); }
  }
  async function receive(closeOrder: boolean) {
    setBusy(true); setError("");
    try {
      const items = pending.map((item) => {
        const outstanding = Number(item.quantity) - Number(item.receivedQty);
        const choice = choices[item.id] ?? "NOT_RECEIVED";
        const quantity = choice === "RECEIVED" ? outstanding : choice === "PARTIAL" ? Number(quantities[item.id] ?? 0) : 0;
        const costText = costs[item.id]?.trim();
        return { itemId: item.id, quantity, unitCost: costText ? Number(costText) : null };
      });
      const response = await fetch(`/api/purchases/${purchase.id}/receive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, closeOrder }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error ?? "No se pudo registrar la recepción"); received();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo registrar la recepción"); } finally { setBusy(false); }
  }
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && close()}><div className="surface max-h-[94vh] w-full max-w-4xl overflow-y-auto">
    <header className="flex items-start justify-between border-b border-line p-5"><div><p className="eyebrow mb-1">Pedido #{purchase.number}</p><h2 className="text-2xl font-black">{purchase.supplier.name}</h2><p className="mt-1 text-xs text-[#888]">Creado {new Date(purchase.createdAt).toLocaleString("es-AR")} por {purchase.createdBy.displayName}</p></div><button onClick={close} className="rounded-xl border border-line p-2"><X className="h-4 w-4" /></button></header>
    <div className="p-5"><div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-[#111] p-4"><div><span className={`font-black ${statusClass[purchase.status]}`}>{statusLabel[purchase.status]}</span>{purchase.status === "DRAFT" ? <p className="mt-1 text-xs text-[#888]">Solicitud creada. Falta que el administrador confirme que se realizó el pedido.</p> : pending.length > 0 && purchase.status !== "RECEIVED" ? <p className="mt-1 text-xs text-[#888]">Indicá el resultado de recepción para cada producto.</p> : null}</div>{purchase.status === "DRAFT" && canPlace && <button type="button" disabled={busy} onClick={markAsPlaced} className="button-primary">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Marcar como pedido</button>}</div>
      <div className="space-y-3">{purchase.items.map((item) => { const ordered = Number(item.quantity); const alreadyReceived = Number(item.receivedQty); const outstanding = ordered - alreadyReceived; const awaitingPlacement = purchase.status === "DRAFT"; const finished = awaitingPlacement || outstanding <= 0 || purchase.status === "RECEIVED"; const finalLabel = awaitingPlacement ? "Pendiente de realizar" : alreadyReceived <= 0 ? "No recibido" : alreadyReceived < ordered ? `Parcial · ${alreadyReceived.toLocaleString("es-AR")} de ${ordered.toLocaleString("es-AR")}` : "Recibido"; return <div key={item.id} className="rounded-xl border border-line p-4"><div className="grid items-start gap-3 sm:grid-cols-[minmax(180px,1fr)_130px]"><div><p className="font-bold">{item.product.name}</p><p className="mt-1 text-xs text-[#777]">{item.product.barcode ?? "Sin código de barras"}</p></div><div className="text-xs text-[#999]"><p>Pedido: <b className="text-cream">{ordered.toLocaleString("es-AR")}</b></p><p>Recibido antes: <b className="text-cream">{alreadyReceived.toLocaleString("es-AR")}</b></p></div></div>{finished || !canReceive ? <p className={`mt-3 text-sm font-bold ${alreadyReceived > 0 ? "text-mint" : "text-[#999]"}`}>{alreadyReceived >= ordered && <Check className="mr-1 inline h-4 w-4" />}{finalLabel}</p> : <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[190px_160px_180px]"><label><span className="mb-1.5 block text-[10px] font-bold uppercase text-[#777]">Estado</span><select className="field py-2.5" value={choices[item.id] ?? "NOT_RECEIVED"} onChange={(e) => setChoices((current) => ({ ...current, [item.id]: e.target.value as ReceiptChoice }))}><option value="NOT_RECEIVED">No recibido</option><option value="PARTIAL">Parcial</option><option value="RECEIVED">Recibido</option></select></label>{choices[item.id] === "PARTIAL" && <label><span className="mb-1.5 block text-[10px] font-bold uppercase text-[#777]">Cantidad recibida</span><input type="number" min="0.001" max={outstanding} step="0.001" className="field py-2.5" value={quantities[item.id] ?? ""} onChange={(e) => setQuantities((current) => ({ ...current, [item.id]: e.target.value }))} /></label>}<label><span className="mb-1.5 block text-[10px] font-bold uppercase text-[#777]">Costo unitario <span className="normal-case text-[#666]">(opcional)</span></span><MoneyInput min="0" step="0.01" className="py-2.5" value={costs[item.id] ?? ""} onChange={(e) => setCosts((current) => ({ ...current, [item.id]: e.target.value }))} placeholder="Sin informar" /></label></div>}</div>; })}</div>
      {error && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</p>}
      {pending.length > 0 && !["DRAFT", "RECEIVED"].includes(purchase.status) && canReceive && <div className="mt-5 flex flex-wrap justify-end gap-3"><button disabled={busy} onClick={() => receive(false)} className="button-secondary">Guardar recepción parcial</button><button disabled={busy} onClick={() => receive(true)} className="button-primary">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />}Cerrar pedido</button></div>}
    </div>
  </div></div>;
}

export default function PurchasesPage() {
  const { permissions } = useAppUser(); const canReceive = permissions.includes("stock.adjust"); const canCreate = permissions.includes("stock.view"); const canPlace = permissions.includes("users.manage");
  const [orders, setOrders] = useState<Purchase[]>([]); const [suppliers, setSuppliers] = useState<Supplier[]>([]); const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState(""); const [status, setStatus] = useState("ALL"); const [supplierId, setSupplierId] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true); const [creating, setCreating] = useState(false); const [selected, setSelected] = useState<Purchase | null>(null); const [error, setError] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const load = useCallback(async () => { setLoading(true); try { const params = new URLSearchParams(); if (query) params.set("q", query); if (status !== "ALL") params.set("status", status); if (supplierId) params.set("supplierId", supplierId); if (from) params.set("from", from); if (to) params.set("to", to); const response = await fetch(`/api/purchases?${params}`, { cache: "no-store" }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error ?? "No se pudieron cargar los pedidos"); setOrders(payload.orders ?? []); setSuppliers(payload.suppliers ?? []); setProducts(payload.products ?? []); setError(""); } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudieron cargar los pedidos"); } finally { setLoading(false); } }, [from, query, status, supplierId, to]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const listener = (event: Event) => { if ((event as CustomEvent<{ type?: string }>).detail?.type?.startsWith("purchases.")) load(); }; window.addEventListener("quercus:update", listener); return () => window.removeEventListener("quercus:update", listener); }, [load]);
  const pending = orders.filter((o) => o.status === "DRAFT" || o.status === "ORDERED" || o.status === "PARTIALLY_RECEIVED").length;
  return <div className="mx-auto max-w-[1500px]">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow mb-1">Abastecimiento</p><h1 className="font-black">Pedidos</h1><p className="mt-1 text-sm text-[#888]">Solicitudes a proveedores y recepción conectada con las existencias.</p></div><div className="flex flex-wrap items-center gap-3"><div className="surface-soft px-4 py-2.5"><p className="text-[10px] uppercase text-[#777]">Pendientes</p><p className="text-lg font-black">{pending}</p></div><button onClick={() => setShowHistory(true)} className="button-secondary"><History className="h-4 w-4" />Historial de ingresos</button>{canCreate && <button onClick={() => setCreating(true)} className="button-primary"><Plus className="h-4 w-4" />Nuevo pedido</button>}</div></header>
    <form onSubmit={(e) => { e.preventDefault(); load(); }} className="surface mb-4 grid gap-3 p-4 md:grid-cols-[1fr_190px_170px_150px_150px_auto]"><label className="relative"><Search className="absolute left-3 top-3.5 h-4 w-4 text-[#777]" /><input className="field pl-10" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Proveedor o número de pedido…" /></label><select className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="ALL">Todos los estados</option><option value="DRAFT">Pedir</option><option value="ORDERED">Pedido</option><option value="PARTIALLY_RECEIVED">Recepción parcial</option><option value="RECEIVED">Cerrados</option><option value="CANCELLED">Cancelados</option></select><select className="field" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Todos los proveedores</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><label className="relative"><CalendarDays className="absolute left-3 top-3.5 h-4 w-4 text-[#777]" /><input aria-label="Desde" type="date" className="field pl-10" value={from} onChange={(e) => setFrom(e.target.value)} /></label><input aria-label="Hasta" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /><button className="button-secondary">Buscar</button></form>
    {error && <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</p>}
    <div className="table-wrap overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="border-b border-line bg-[#111] text-[10px] uppercase tracking-[.12em] text-[#777]"><tr><th className="px-5 py-4">Pedido</th><th className="px-4 py-4">Proveedor</th><th className="px-4 py-4">Fecha</th><th className="px-4 py-4">Estado</th><th className="px-4 py-4 text-right">Productos</th><th /></tr></thead><tbody className="divide-y divide-line">{loading ? <tr><td colSpan={6} className="py-16 text-center text-sm text-[#777]">Cargando pedidos…</td></tr> : orders.length === 0 ? <tr><td colSpan={6} className="py-16 text-center"><ClipboardList className="mx-auto h-8 w-8 text-[#555]" /><p className="mt-3 font-bold">No hay pedidos para mostrar</p></td></tr> : orders.map((order) => <tr key={order.id} tabIndex={0} onClick={() => setSelected(order)} onKeyDown={(e) => { if (e.key === "Enter") setSelected(order); }} className="cursor-pointer hover:bg-[#222] focus:bg-[#222] focus:outline-none"><td className="px-5 py-4 font-black">#{order.number}</td><td className="px-4 py-4"><p className="font-bold">{order.supplier.name}</p><p className="mt-1 text-xs text-[#777]">por {order.createdBy.displayName}</p></td><td className="px-4 py-4 text-sm text-[#999]">{new Date(order.createdAt).toLocaleDateString("es-AR")}</td><td className={`px-4 py-4 text-sm font-bold ${statusClass[order.status]}`}>{statusLabel[order.status]}</td><td className="px-4 py-4 text-right">{order.items.length}</td><td className="px-4"><ChevronRight className="h-4 w-4 text-[#666]" /></td></tr>)}</tbody></table></div>
    {creating && <CreatePurchase suppliers={suppliers} products={products} close={() => setCreating(false)} saved={() => { setCreating(false); load(); }} />}
    {selected && <PurchaseDetail purchase={selected} canReceive={canReceive} canPlace={canPlace} close={() => setSelected(null)} received={() => { setSelected(null); load(); }} />}
    {showHistory && <ReceiptHistory close={() => setShowHistory(false)} />}
  </div>;
}
