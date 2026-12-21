"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Boxes, ChevronLeft, ChevronRight, FileUp, History, LoaderCircle, MapPinned, PackagePlus, Pencil, Plus, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useAppUser } from "@/components/app-shell";
import { MoneyInput } from "@/components/money-input";
import { ProductSearchModeControl, useProductSearchMode } from "@/components/product-search-mode";
import { calculateMarkupFromPrice, calculatePriceFromCost, isValidProductPrice } from "@/lib/pricing-rules";

type Category = { id: string; name: string; _count: { products: number } };
type Supplier = { id: string; name: string };
type KitchenStation = { id: string; name: string; type: "BAR" | "KITCHEN" | "OTHER" };
type Product = { id: string; name: string; sku: string | null; barcode: string | null; subcategory: string | null; price: string; cost: string; taxRate: string; stockMode: string; unit: string; isActive: boolean; availability: "ACTIVE" | "TEMPORARY" | "OUT_OF_SALE"; version: number; category: { id: string; name: string } | null; supplier: Supplier | null; alternateSuppliers: { supplier: Supplier }[]; kitchenStation: KitchenStation | null; stocks: { quantity: string; minimum: string; ideal: string; suggestedOrderQty: string; warehouseId: string }[]; metrics: { stockAvailable: string; lastEntryAt: string | null; lastSaleAt: string | null; estimatedDaysRemaining: number | null; averageDailyConsumption: string } };
type Pagination = { page: number; pageSize: number; total: number; pages: number };
type StockMovement = { id: string; type: string; quantity: string; previousQty: string; newQty: string; reason: string; createdAt: string; warehouse: { name: string }; user: { displayName: string } | null };
type RecipeProduct = { id: string; name: string; barcode: string | null; unit: string };
type RecipeLine = { key: number; productId: string; quantity: string };
type ProductLocationSpotOption = { id: string; name: string; x: number; y: number; width: number; height: number; color: string; assigned: boolean };
type ProductLocationArea = { id: string; name: string; x: number; y: number; width: number; height: number; color: string; assigned: boolean; spots: ProductLocationSpotOption[] };
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const unitLabel: Record<string, string> = { UNIT: "unidades", GRAM: "gramos", KILOGRAM: "kilogramos", MILLILITER: "mililitros", LITER: "litros" };

function ProductModal({ product, categories, suppliers, stations, canWrite, canAdjustStock, warehouseId, close, saved }: { product: Product | null; categories: Category[]; suppliers: Supplier[]; stations: KitchenStation[]; canWrite: boolean; canAdjustStock: boolean; warehouseId: string; close: () => void; saved: () => void }) {
  const editing = Boolean(product);
  const currentStock = product?.stocks.find((row) => row.warehouseId === warehouseId)?.quantity ?? product?.stocks[0]?.quantity ?? "0";
  const currentMinimum = product?.stocks.find((row) => row.warehouseId === warehouseId)?.minimum ?? product?.stocks[0]?.minimum ?? "0";
  const currentIdeal = product?.stocks.find((row) => row.warehouseId === warehouseId)?.ideal ?? product?.stocks[0]?.ideal ?? "0";
  const currentSuggested = product?.stocks.find((row) => row.warehouseId === warehouseId)?.suggestedOrderQty ?? product?.stocks[0]?.suggestedOrderQty ?? "0";
  const [form, setForm] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    barcode: product?.barcode ?? "",
    categoryId: product?.category?.id ?? "",
    subcategory: product?.subcategory ?? "",
    supplierId: product?.supplier?.id ?? "",
    alternateSupplierIds: product?.alternateSuppliers.map((item) => item.supplier.id) ?? [],
    kitchenStationId: product?.kitchenStation?.id ?? "",
    price: product?.price ?? "",
    cost: product?.cost ?? "",
    markupPercent: product ? calculateMarkupFromPrice(product.cost, product.price) : "",
    taxRate: product?.taxRate ?? "21",
    stockMode: product?.stockMode ?? "DIRECT",
    unit: product?.unit ?? "UNIT",
    availability: product?.availability ?? "ACTIVE",
    isActive: product?.isActive ?? true,
    stockQuantity: currentStock,
    stockMinimum: currentMinimum,
    stockIdeal: currentIdeal,
    suggestedOrderQty: currentSuggested,
  });
  const [stockDirty, setStockDirty] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showMovements, setShowMovements] = useState(false);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [showRecipe, setShowRecipe] = useState(false);
  const [recipeProducts, setRecipeProducts] = useState<RecipeProduct[]>([]);
  const [recipeLines, setRecipeLines] = useState<RecipeLine[]>([]);
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [recipeSaving, setRecipeSaving] = useState(false);
  const [showLocations, setShowLocations] = useState(false);
  const [locationAreas, setLocationAreas] = useState<ProductLocationArea[]>([]);
  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>([]);
  const [selectedSpotIds, setSelectedSpotIds] = useState<string[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationsSaving, setLocationsSaving] = useState(false);
  const [locationsEditing, setLocationsEditing] = useState(false);
  const [activeLocationAreaId, setActiveLocationAreaId] = useState<string | null>(null);
  const [barcodeMatches, setBarcodeMatches] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => { if (form.categoryId && !categories.some((category) => category.id === form.categoryId)) setForm((current) => ({ ...current, categoryId: "" })); }, [categories, form.categoryId]);
  useEffect(() => {
    const barcode = form.barcode.trim();
    if (!barcode) { setBarcodeMatches([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/products?q=${encodeURIComponent(barcode)}&searchMode=barcode&pageSize=100`, { cache: "no-store", signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .then((payload) => setBarcodeMatches((payload?.products ?? []).filter((item: { id: string }) => item.id !== product?.id).map((item: { id: string; name: string }) => ({ id: item.id, name: item.name }))))
        .catch((caught) => { if ((caught as Error).name !== "AbortError") setBarcodeMatches([]); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [form.barcode, product?.id]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canWrite) return;
    if (!isValidProductPrice(Number(form.price))) { setError("El precio debe ser un múltiplo de $100"); return; }
    setBusy(true); setError("");
    try {
      const { stockQuantity, stockMinimum, stockIdeal, suggestedOrderQty } = form;
      const productForm = { name: form.name, sku: form.sku, barcode: form.barcode, categoryId: form.categoryId, subcategory: form.subcategory, supplierId: form.supplierId, alternateSupplierIds: form.alternateSupplierIds, kitchenStationId: form.kitchenStationId, price: form.price, cost: form.cost, taxRate: form.taxRate, stockMode: form.stockMode, unit: form.unit, availability: form.availability, isActive: form.availability !== "OUT_OF_SALE" };
      const planningStock = { stockMinimum: Number(stockMinimum || 0), stockIdeal: Number(stockIdeal || 0), suggestedOrderQty: Number(suggestedOrderQty || 0) };
      const body = { ...productForm, stockMode: stockDirty ? "DIRECT" : productForm.stockMode, price: Number(form.price), cost: Number(form.cost || 0), taxRate: Number(form.taxRate || 0), ...(product ? { version: product.version } : planningStock), ...(editing && canAdjustStock && stockDirty ? { stockQuantity: Number(stockQuantity || 0), ...planningStock } : {}) };
      const response = await fetch(product ? `/api/products/${product.id}` : "/api/products", { method: product ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      saved(); close();
    } catch (caught) { setError(caught instanceof Error ? caught.message : `No se pudo ${editing ? "guardar" : "crear"}`); }
    finally { setBusy(false); }
  }
  async function toggleMovements() {
    const next = !showMovements; setShowMovements(next);
    if (!next || !product || movements.length) return;
    setMovementsLoading(true);
    try { const response = await fetch(`/api/stock/movements?productId=${product.id}`, { cache: "no-store" }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error); setMovements(payload.movements ?? []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo cargar el registro"); }
    finally { setMovementsLoading(false); }
  }
  async function toggleRecipe() {
    const next = !showRecipe; setShowRecipe(next);
    if (!next || !product || recipeProducts.length) return;
    setRecipeLoading(true); setError("");
    try {
      const response = await fetch(`/api/products/${product.id}/recipe`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar la receta");
      setRecipeProducts(payload.products ?? []);
      setRecipeLines((payload.ingredients ?? []).map((line: { productId: string; quantity: string }, index: number) => ({ key: index + 1, productId: line.productId, quantity: line.quantity })));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo cargar la receta"); }
    finally { setRecipeLoading(false); }
  }
  async function saveRecipe() {
    if (!product) return;
    const ingredients = recipeLines.filter((line) => line.productId && Number(line.quantity) > 0).map((line) => ({ productId: line.productId, quantity: Number(line.quantity) }));
    setRecipeSaving(true); setError("");
    try {
      const response = await fetch(`/api/products/${product.id}/recipe`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ingredients }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudo guardar la receta");
      saved(); close();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo guardar la receta"); }
    finally { setRecipeSaving(false); }
  }
  async function toggleLocations() {
    const next = !showLocations; setShowLocations(next);
    if (!next || !product || locationAreas.length) return;
    setLocationsEditing(false);
    setLocationsLoading(true); setError("");
    try {
      const response = await fetch(`/api/products/${product.id}/locations`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudieron cargar las ubicaciones");
      const areas: ProductLocationArea[] = payload.areas ?? [];
      setLocationAreas(areas);
      setSelectedAreaIds(areas.filter((area) => area.assigned).map((area) => area.id));
      setSelectedSpotIds(areas.flatMap((area) => area.spots.filter((spot) => spot.assigned).map((spot) => spot.id)));
      const firstAssigned = areas.find((area) => area.assigned || area.spots.some((spot) => spot.assigned));
      setActiveLocationAreaId(firstAssigned?.id ?? areas[0]?.id ?? null);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudieron cargar las ubicaciones"); }
    finally { setLocationsLoading(false); }
  }
  async function saveLocations() {
    if (!product) return;
    setLocationsSaving(true); setError("");
    try {
      const response = await fetch(`/api/products/${product.id}/locations`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ areaIds: selectedAreaIds, spotIds: selectedSpotIds }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudieron guardar las ubicaciones");
      setLocationAreas((current) => current.map((area) => ({ ...area, assigned: selectedAreaIds.includes(area.id), spots: area.spots.map((spot) => ({ ...spot, assigned: selectedSpotIds.includes(spot.id) })) })));
      setLocationsEditing(false);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudieron guardar las ubicaciones"); }
    finally { setLocationsSaving(false); }
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-2 backdrop-blur-sm sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <form onSubmit={submit} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} className={`surface flex max-h-[94vh] flex-col overflow-hidden ${editing ? "h-[min(94vh,920px)] w-[min(96vw,1500px)]" : "w-full max-w-4xl"}`}>
        <div className="flex shrink-0 items-start justify-between border-b border-line px-5 py-4 sm:px-6"><div><p className="eyebrow mb-1">{editing ? "Ficha del producto" : "Alta manual"}</p><div className="flex flex-wrap items-center gap-3"><h2 className="text-2xl font-black">{editing ? product?.name : "Nuevo producto"}</h2>{editing && <span className={`pill text-[10px] font-black ${form.availability === "ACTIVE" ? "bg-mint/10 text-mint" : form.availability === "TEMPORARY" ? "bg-amber/10 text-amber" : "bg-danger/10 text-danger"}`}>{form.availability === "ACTIVE" ? "Activo" : form.availability === "TEMPORARY" ? "Temporal" : "Fuera de venta"}</span>}</div></div><button type="button" disabled={busy} onClick={close} className="rounded-lg border border-line p-2 text-[#929292] hover:text-cream disabled:opacity-40"><X className="h-4 w-4" /></button></div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <fieldset disabled={!canWrite || busy} className="grid gap-x-4 gap-y-3 disabled:opacity-75 sm:grid-cols-2 xl:grid-cols-4">
          <label className="sm:col-span-2"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Nombre *</span><input required className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Cerveza lager 473 ml" /></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">SKU</span><input className="field" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="BEB-001" /></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Código de barras</span><input className="field" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />{barcodeMatches.length > 0 && <span className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-amber"><TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />Este código también pertenece a {barcodeMatches.length === 1 ? barcodeMatches[0].name : `${barcodeMatches.length} productos`}. Podés guardarlo; al buscar habrá que elegir el producto.</span>}</label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Categoría</span><select className="field" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">Sin categoría</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Subcategoría</span><input className="field" value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })} placeholder="Ej. Cervezas rojas" /></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Estado comercial</span><select className="field" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value as "ACTIVE" | "TEMPORARY" | "OUT_OF_SALE" })}><option value="ACTIVE">Activo</option><option value="TEMPORARY">Temporal</option><option value="OUT_OF_SALE">Fuera de venta</option></select></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Proveedor principal</span><select className="field" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value, alternateSupplierIds: form.alternateSupplierIds.filter((id) => id !== e.target.value) })}><option value="">Sin proveedor principal</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
          <div className="sm:col-span-2"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Proveedores alternativos</span><div className="flex min-h-11 flex-wrap gap-2 rounded-xl border border-line bg-[#171717] p-2">{suppliers.filter((supplier) => supplier.id !== form.supplierId).length === 0 ? <span className="px-2 py-1 text-xs text-[#777]">No hay otros proveedores disponibles.</span> : suppliers.filter((supplier) => supplier.id !== form.supplierId).map((supplier) => { const checked = form.alternateSupplierIds.includes(supplier.id); return <button key={supplier.id} type="button" onClick={() => setForm({ ...form, alternateSupplierIds: checked ? form.alternateSupplierIds.filter((id) => id !== supplier.id) : [...form.alternateSupplierIds, supplier.id] })} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${checked ? "border-[#777] bg-[#333] text-cream" : "border-line text-[#888]"}`}>{supplier.name}</button>; })}</div></div>
          <label className="sm:col-span-2"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Destino automático del producto</span><select className="field" value={form.kitchenStationId} onChange={(e) => setForm({ ...form, kitchenStationId: e.target.value })}><option value="">Sin destino automático</option>{stations.map((station) => <option key={station.id} value={station.id}>{station.name === "COCINA" ? "Enviar automáticamente a Cocina" : station.name === "BAR" ? "Enviar automáticamente a Barra" : `Enviar automáticamente a ${station.name}`}</option>)}</select><span className="mt-1.5 block text-[10px] text-[#787878]">Al agregarlo se enviará automáticamente al destino elegido; sin destino se podrá enviar manualmente.</span></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Modo de stock</span><select className="field" value={form.stockMode} onChange={(e) => setForm({ ...form, stockMode: e.target.value })}><option value="DIRECT">Directo</option><option value="RECIPE">Por receta</option><option value="NONE">Sin control</option></select></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Unidad</span><select className="field" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}><option value="UNIT">Unidad</option><option value="GRAM">Gramo</option><option value="KILOGRAM">Kilogramo</option><option value="MILLILITER">Mililitro</option><option value="LITER">Litro</option></select></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Costo</span><MoneyInput min="0" step="0.01" value={form.cost} onChange={(e) => { const cost = e.target.value; setForm({ ...form, cost, ...(form.markupPercent !== "" ? { price: String(calculatePriceFromCost(cost, form.markupPercent)) } : {}) }); }} /></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Recargo sobre el costo (%)</span><input type="number" min="0" step="0.01" className="field" value={form.markupPercent} onChange={(e) => { const markupPercent = e.target.value; setForm({ ...form, markupPercent, ...(markupPercent !== "" && form.cost !== "" ? { price: String(calculatePriceFromCost(form.cost, markupPercent)) } : {}) }); }} placeholder="Ej. 50" /><span className="mt-1.5 block text-[10px] text-[#787878]">Se suma al costo para calcular el precio.</span></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Precio de venta * (múltiplos de $100)</span><MoneyInput required min="0" step="100" value={form.price} onChange={(e) => { const price = e.target.value; setForm({ ...form, price, markupPercent: calculateMarkupFromPrice(form.cost, price) }); }} /></label>
          {editing && <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Stock disponible</span><input disabled={!canAdjustStock} type="number" step="0.001" className="field" value={form.stockQuantity} onChange={(e) => { setStockDirty(true); setForm({ ...form, stockQuantity: e.target.value, stockMode: "DIRECT" }); }} />{!canAdjustStock ? <span className="mt-1.5 block text-[10px] text-[#787878]">Tu perfil no permite modificar existencias.</span> : <span className="mt-1.5 block text-[10px] text-[#787878]">Puede quedar en negativo cuando se vende sin registrar un ingreso previo.</span>}</label>}
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Stock mínimo</span><input disabled={!canAdjustStock} type="number" min="0" step="0.001" className="field" value={form.stockMinimum} onChange={(e) => { setStockDirty(true); setForm({ ...form, stockMinimum: e.target.value, stockMode: "DIRECT" }); }} /><span className="mt-1.5 block text-[10px] text-[#787878]">Activa la alerta de stock crítico.</span></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Stock ideal</span><input disabled={!canAdjustStock} type="number" min="0" step="0.001" className="field" value={form.stockIdeal} onChange={(e) => { setStockDirty(true); setForm({ ...form, stockIdeal: e.target.value, stockMode: "DIRECT" }); }} /></label>
          <label><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Cantidad sugerida para pedir</span><input disabled={!canAdjustStock} type="number" min="0" step="0.001" className="field" value={form.suggestedOrderQty} onChange={(e) => { setStockDirty(true); setForm({ ...form, suggestedOrderQty: e.target.value, stockMode: "DIRECT" }); }} /><span className="mt-1.5 block text-[10px] text-[#787878]">Se muestra en alertas y planificación de pedidos.</span></label>
        </fieldset>
        {editing && <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><ProductDatum label="Último ingreso" value={product?.metrics.lastEntryAt ? new Date(product.metrics.lastEntryAt).toLocaleString("es-AR") : "Sin ingresos"} /><ProductDatum label="Última venta" value={product?.metrics.lastSaleAt ? new Date(product.metrics.lastSaleAt).toLocaleString("es-AR") : "Sin ventas"} /><ProductDatum label="Consumo diario estimado" value={`${Number(product?.metrics.averageDailyConsumption ?? 0).toLocaleString("es-AR")} ${unitLabel[product?.unit ?? "UNIT"] ?? "unidades"}`} /><ProductDatum label="Días estimados de stock" value={product?.metrics.estimatedDaysRemaining == null ? "Sin consumo reciente" : `${product.metrics.estimatedDaysRemaining} días`} /></div>}
        {editing && <div className="mt-4 grid items-start gap-4 xl:grid-cols-2"><section className="overflow-hidden rounded-xl border border-line bg-[#111]">
          <button type="button" onClick={toggleRecipe} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#222]"><BookOpen className="h-4 w-4 text-[#aaa]" /><span className="flex-1 text-sm font-bold">Receta</span><span className="text-[10px] text-[#777]">Ingredientes por unidad vendida</span><ChevronRight className={`h-4 w-4 text-[#777] transition ${showRecipe ? "rotate-90" : ""}`} /></button>
          {showRecipe && <div className="border-t border-line p-4">{recipeLoading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#777]"><LoaderCircle className="h-4 w-4 animate-spin" />Cargando receta…</div> : <>
            <p className="mb-3 text-xs leading-relaxed text-[#888]">Por cada unidad vendida de <strong className="text-cream">{product?.name}</strong> se descontarán las cantidades indicadas de cada ingrediente.</p>
            <div className="space-y-2">{recipeLines.map((line) => { const component = recipeProducts.find((item) => item.id === line.productId); return <div key={line.key} className="grid gap-2 sm:grid-cols-[1fr_150px_42px]"><select className="field py-2.5" value={line.productId} onChange={(event) => setRecipeLines((current) => current.map((item) => item.key === line.key ? { ...item, productId: event.target.value } : item))}><option value="">Seleccionar ingrediente…</option>{recipeProducts.map((item) => <option key={item.id} value={item.id}>{item.name}{item.barcode ? ` · ${item.barcode}` : ""}</option>)}</select><label className="relative"><input aria-label="Cantidad del ingrediente" type="number" min="0.001" step="0.001" className="field py-2.5 pr-16" value={line.quantity} onChange={(event) => setRecipeLines((current) => current.map((item) => item.key === line.key ? { ...item, quantity: event.target.value } : item))} /><span className="pointer-events-none absolute right-3 top-3 text-[10px] text-[#777]">{component ? unitLabel[component.unit] ?? component.unit : "cantidad"}</span></label><button type="button" onClick={() => setRecipeLines((current) => current.filter((item) => item.key !== line.key))} className="grid h-11 place-items-center rounded-xl border border-line text-[#888] hover:text-danger"><Trash2 className="h-4 w-4" /></button></div>; })}</div>
            <div className="mt-3 flex flex-wrap justify-between gap-2"><button type="button" onClick={() => setRecipeLines((current) => [...current, { key: Date.now(), productId: "", quantity: "1" }])} className="button-secondary"><Plus className="h-4 w-4" />Agregar ingrediente</button><button type="button" disabled={recipeSaving || !canWrite} onClick={saveRecipe} className="button-primary">{recipeSaving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}Guardar receta</button></div>
            {recipeLines.length === 0 && <p className="mt-3 text-xs text-[#777]">Sin ingredientes: al guardar, el producto quedará sin control automático de existencias.</p>}
          </>}</div>}
        </section>
        <section className="overflow-hidden rounded-xl border border-line bg-[#111] xl:col-span-2">
          <button type="button" onClick={toggleLocations} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#222]"><MapPinned className="h-4 w-4 text-[#aaa]" /><span className="flex-1 text-sm font-bold">Ubicaciones</span><span className="text-[10px] text-[#777]">Lugar general o cuadrante específico</span><ChevronRight className={`h-4 w-4 text-[#777] transition ${showLocations ? "rotate-90" : ""}`} /></button>
          {showLocations && <div className="border-t border-line p-4">{locationsLoading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#777]"><LoaderCircle className="h-4 w-4 animate-spin" />Cargando ubicaciones…</div> : locationAreas.length === 0 ? <div className="rounded-lg border border-dashed border-line p-5 text-center"><p className="text-sm font-bold">No hay ubicaciones configuradas</p><p className="mt-1 text-xs text-[#777]">Crealas desde Productos → Ubicaciones.</p></div> : <ProductLocationPicker areas={locationAreas} activeAreaId={activeLocationAreaId} setActiveAreaId={setActiveLocationAreaId} selectedAreaIds={selectedAreaIds} setSelectedAreaIds={setSelectedAreaIds} selectedSpotIds={selectedSpotIds} setSelectedSpotIds={setSelectedSpotIds} editing={locationsEditing} beginEditing={() => setLocationsEditing(true)} cancelEditing={() => { setLocationsEditing(false); setSelectedAreaIds(locationAreas.filter((area) => area.assigned).map((area) => area.id)); setSelectedSpotIds(locationAreas.flatMap((area) => area.spots.filter((spot) => spot.assigned).map((spot) => spot.id))); }} saving={locationsSaving} canWrite={canWrite} save={saveLocations} />}</div>}
        </section>
        <section className="overflow-hidden rounded-xl border border-line bg-[#111]">
          <button type="button" onClick={toggleMovements} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#222]"><History className="h-4 w-4 text-[#aaa]" /><span className="flex-1 text-sm font-bold">Registro de mercadería y movimientos</span><ChevronRight className={`h-4 w-4 text-[#777] transition ${showMovements ? "rotate-90" : ""}`} /></button>
          {showMovements && <div className="max-h-64 overflow-y-auto border-t border-line">{movementsLoading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#777]"><LoaderCircle className="h-4 w-4 animate-spin" />Cargando registro…</div> : movements.length === 0 ? <p className="py-8 text-center text-sm text-[#777]">Este producto todavía no tiene movimientos.</p> : <table className="w-full min-w-[560px] text-left"><thead className="sticky top-0 bg-[#181818] text-[10px] uppercase text-[#777]"><tr><th className="px-4 py-2">Fecha</th><th className="px-3 py-2">Detalle</th><th className="px-3 py-2 text-right">Movimiento</th><th className="px-4 py-2 text-right">Existencia</th></tr></thead><tbody className="divide-y divide-line">{movements.map((movement) => <tr key={movement.id}><td className="whitespace-nowrap px-4 py-3 text-xs text-[#888]">{new Date(movement.createdAt).toLocaleString("es-AR")}</td><td className="px-3 py-3"><p className="text-xs font-bold">{movement.reason}</p><p className="mt-1 text-[10px] text-[#777]">{movement.user?.displayName ?? "Sistema"} · {movement.warehouse.name}</p></td><td className={`px-3 py-3 text-right text-sm font-black ${Number(movement.quantity) >= 0 ? "text-mint" : "text-danger"}`}>{Number(movement.quantity) > 0 ? "+" : ""}{Number(movement.quantity).toLocaleString("es-AR")}</td><td className="px-4 py-3 text-right text-xs text-[#999]">{Number(movement.previousQty).toLocaleString("es-AR")} → {Number(movement.newQty).toLocaleString("es-AR")}</td></tr>)}</tbody></table>}</div>}
        </section></div>}
        {!canWrite && <div className="mt-4 rounded-xl border border-line bg-ink px-4 py-3 text-sm text-[#989898]">Tenés permiso para ver esta ficha, pero no para modificarla.</div>}
        {error && <div className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</div>}
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t border-line bg-[#151515] px-5 py-4 sm:px-6"><button type="button" disabled={busy} onClick={close} className="button-secondary">{canWrite ? "Cancelar" : "Cerrar"}</button>{canWrite && <button className="button-primary" disabled={busy}>{busy ? "Guardando…" : editing ? "Guardar cambios" : "Crear producto"}</button>}</div>
      </form>
    </div>
  );
}

function ProductDatum({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-line bg-[#141414] px-4 py-3"><p className="text-[10px] font-black uppercase tracking-wider text-[#737373]">{label}</p><p className="mt-1 text-sm font-bold text-[#c8c8c8]">{value}</p></div>;
}

function ProductLocationPicker({ areas, activeAreaId, setActiveAreaId, selectedAreaIds, setSelectedAreaIds, selectedSpotIds, setSelectedSpotIds, editing, beginEditing, cancelEditing, saving, canWrite, save }: { areas: ProductLocationArea[]; activeAreaId: string | null; setActiveAreaId: (id: string) => void; selectedAreaIds: string[]; setSelectedAreaIds: React.Dispatch<React.SetStateAction<string[]>>; selectedSpotIds: string[]; setSelectedSpotIds: React.Dispatch<React.SetStateAction<string[]>>; editing: boolean; beginEditing: () => void; cancelEditing: () => void; saving: boolean; canWrite: boolean; save: () => void }) {
  const activeArea = areas.find((area) => area.id === activeAreaId) ?? areas[0];
  const selectedCount = selectedAreaIds.length + selectedSpotIds.length;
  const assignedPaths = areas.flatMap((area) => [
    ...(selectedAreaIds.includes(area.id) ? [area.name] : []),
    ...area.spots.filter((spot) => selectedSpotIds.includes(spot.id)).map((spot) => `${area.name} → ${spot.name}`),
  ]);
  return <>
    <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs text-[#888]">{editing ? "Elegí un espacio de la lista y después marcá visualmente el cuadrante." : selectedCount ? "El espacio y los cuadrantes asignados están resaltados." : "Este producto todavía no tiene una ubicación asignada."}</p>{!editing && canWrite && <button type="button" onClick={beginEditing} className="button-secondary shrink-0"><Pencil className="h-4 w-4" />Editar ubicaciones</button>}</div>
    <div className="grid gap-3 2xl:grid-cols-[260px_1fr]">
      <div><p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-[#777]">Espacios</p><div className="max-h-[360px] space-y-1 overflow-y-auto rounded-xl border border-[#363a38] bg-[#111514] p-2">{areas.map((area) => { const active = activeArea.id === area.id; const assigned = selectedAreaIds.includes(area.id) || area.spots.some((spot) => selectedSpotIds.includes(spot.id)); return <button key={area.id} type="button" onClick={() => setActiveAreaId(area.id)} className={`flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition ${active ? "border-[#707572] bg-[#292d2b]" : "border-transparent hover:bg-[#202220]"} ${!editing && !assigned ? "opacity-45" : "opacity-100"}`}><span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: area.color }} /><span className="min-w-0 flex-1 truncate text-sm font-black">{area.name}</span><span className="text-[10px] text-[#777]">{area.spots.length}</span>{assigned && <span className="h-2 w-2 shrink-0 rounded-full bg-[#e3e7e4]" />}</button>; })}</div></div>
      <div><p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-[#777]">Interior de {activeArea.name}</p><div className="relative aspect-[20/13] overflow-hidden rounded-xl border border-[#363a38] bg-[#111514]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px)", backgroundSize: "10% 15.38%" }}>{activeArea.spots.length === 0 ? <div className="absolute inset-0 grid place-items-center p-4 text-center text-[11px] text-[#707070]">Esta ubicación no tiene cuadrantes internos.</div> : activeArea.spots.map((spot) => { const selected = selectedSpotIds.includes(spot.id); return <button key={spot.id} type="button" onClick={() => { if (editing) setSelectedSpotIds((current) => current.includes(spot.id) ? current.filter((id) => id !== spot.id) : [...current, spot.id]); }} className={`absolute overflow-hidden rounded-md border p-2 text-left text-[10px] font-black transition ${selected ? "z-10 border-white bg-[#d9dedb] text-[#111] shadow-[0_0_0_3px_rgba(220,225,222,.2)]" : `border-white/15 text-white/80 ${editing ? "" : "opacity-30"}`}`} style={{ left: `${spot.x / 10}%`, top: `${spot.y / 6.5}%`, width: `${spot.width / 10}%`, height: `${spot.height / 6.5}%`, backgroundColor: selected ? "#d9dedb" : `${spot.color}dd` }}><span className="line-clamp-2">{spot.name}</span></button>; })}</div></div>
    </div>
    {editing && <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-[#171717] p-3"><input type="checkbox" checked={selectedAreaIds.includes(activeArea.id)} onChange={() => setSelectedAreaIds((current) => current.includes(activeArea.id) ? current.filter((id) => id !== activeArea.id) : [...current, activeArea.id])} className="h-4 w-4 accent-[#b9bfbb]" /><span><span className="block text-sm font-bold">Asignar a {activeArea.name} sin cuadrante específico</span><span className="block text-[10px] text-[#777]">Usalo cuando no se conoce un lugar más preciso.</span></span></label>}
    {!editing && assignedPaths.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{assignedPaths.map((path) => <span key={path} className="pill bg-[#292d2b] text-[#d9dedb]"><MapPinned className="h-3 w-3" />{path}</span>)}</div>}
    <div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs font-bold text-[#888]">{selectedCount} {selectedCount === 1 ? "lugar asignado" : "lugares asignados"}</p>{editing && <div className="flex gap-2"><button type="button" disabled={saving} onClick={cancelEditing} className="button-secondary">Cancelar edición</button><button type="button" disabled={saving || !canWrite} onClick={save} className="button-primary">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MapPinned className="h-4 w-4" />}{saving ? "Guardando…" : "Guardar ubicaciones"}</button></div>}</div>
  </>;
}

function CategoryPanel({ categories, refresh }: { categories: Category[]; refresh: (deletedId?: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);
  async function add(event: React.FormEvent) {
    event.preventDefault(); setError("");
    const response = await fetch("/api/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    const payload = await response.json();
    if (!response.ok) return setError(payload.error);
    setName(""); refresh();
  }

  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true); setError("");
    try {
      const response = await fetch(`/api/categories/${pendingDelete.id}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudo eliminar la categoría");
      const deletedId = pendingDelete.id;
      setPendingDelete(null);
      refresh(deletedId);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo eliminar la categoría"); }
    finally { setDeleting(false); }
  }

  return <>
    <div className="surface mb-5 p-5"><div className="grid gap-5 lg:grid-cols-[1fr_360px]"><div><p className="eyebrow mb-2">Categorías</p><div className="flex flex-wrap gap-2">{categories.map((category) => <span key={category.id} className="pill gap-2 bg-ink text-[#b1b1b1]">{category.name}<span className="text-[#686868]">{category._count.products}</span><button type="button" onClick={() => setPendingDelete(category)} title={`Eliminar ${category.name}`} className="ml-1 rounded-md p-1 text-[#727272] transition hover:bg-danger/10 hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button></span>)}</div></div><form onSubmit={add} className="flex items-end gap-2"><label className="flex-1"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Nueva categoría</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ej. Vinos tintos" /></label><button className="button-secondary px-3" title="Agregar"><Plus className="h-4 w-4" /></button></form></div>{error && <p className="mt-3 text-xs text-danger">{error}</p>}</div>
    {pendingDelete && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && !deleting && setPendingDelete(null)}><div className="surface w-full max-w-md p-5 sm:p-6"><div className="grid h-11 w-11 place-items-center rounded-xl bg-danger/10 text-danger"><Trash2 className="h-5 w-5" /></div><h3 className="mt-4 text-xl font-black">Eliminar {pendingDelete.name}</h3><p className="mt-2 text-sm leading-relaxed text-[#969696]">La categoría se eliminará. {pendingDelete._count.products > 0 ? `${pendingDelete._count.products.toLocaleString("es-AR")} productos quedarán como “Sin categoría”.` : "No tiene productos asociados."}</p><div className="mt-6 flex justify-end gap-3"><button type="button" disabled={deleting} onClick={() => setPendingDelete(null)} className="button-secondary">Cancelar</button><button type="button" disabled={deleting} onClick={remove} className="inline-flex items-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-black text-white disabled:opacity-50"><Trash2 className="h-4 w-4" />{deleting ? "Eliminando…" : "Eliminar categoría"}</button></div></div></div>}
  </>;
}

export default function ProductsPage() {
  const { permissions } = useAppUser();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: 30, total: 0, pages: 1 });
  const [query, setQuery] = useState("");
  const searchMode = useProductSearchMode();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [showForm, setShowForm] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [loading, setLoading] = useState(true);
  const loadedOnce = useRef(false);
  const [error, setError] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const loadCategories = useCallback(async () => { const response = await fetch("/api/categories"); if (response.ok) setCategories((await response.json()).categories); }, []);
  const loadSuppliers = useCallback(async () => { const response = await fetch("/api/suppliers"); if (response.ok) setSuppliers((await response.json()).suppliers); }, []);
  const loadStations = useCallback(async () => { const response = await fetch("/api/kitchen/stations"); if (response.ok) setStations((await response.json()).stations); }, []);
  const load = useCallback(async (page = 1) => {
    if (!loadedOnce.current) setLoading(true);
    try { const response = await fetch(`/api/products?page=${page}&includeInactive=1&q=${encodeURIComponent(query)}&searchMode=${searchMode}&categoryId=${encodeURIComponent(categoryFilter)}&supplierId=${encodeURIComponent(supplierFilter)}&sortBy=${sortBy}&sortDirection=${sortDirection}`, { cache: "no-store" }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error); setProducts(payload.products); setPagination(payload.pagination); setError(""); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo cargar"); }
    finally { loadedOnce.current = true; setLoading(false); }
  }, [categoryFilter, query, searchMode, sortBy, sortDirection, supplierFilter]);
  useEffect(() => { load(); loadCategories(); loadSuppliers(); loadStations(); fetch("/api/warehouses").then((r) => r.json()).then((v) => { const warehouse = (v.warehouses ?? []).find((item: { isDefault: boolean }) => item.isDefault) ?? v.warehouses?.[0]; setWarehouseId(warehouse?.id ?? ""); }); }, [load, loadCategories, loadStations, loadSuppliers]);
  useEffect(() => { const refresh = (event: Event) => { const type = (event as CustomEvent<{ type?: string }>).detail?.type; load(pagination.page); if (type === "categories.changed") loadCategories(); if (type === "suppliers.changed") loadSuppliers(); }; window.addEventListener("quercus:update", refresh); return () => window.removeEventListener("quercus:update", refresh); }, [load, loadCategories, loadSuppliers, pagination.page]);
  useEffect(() => { if (categoryFilter && categoryFilter !== "UNCATEGORIZED" && !categories.some((category) => category.id === categoryFilter)) setCategoryFilter(""); }, [categories, categoryFilter]);
  const canWrite = permissions.includes("products.write");
  const canAdjustStock = permissions.includes("stock.adjust");
  const canImport = permissions.includes("products.import");
  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow mb-2">Catálogo</p><h1 className="text-3xl font-black tracking-[-.035em] sm:text-4xl">Productos</h1><p className="mt-2 text-sm text-[#999999]">Hacé clic en un producto para ver su ficha y modificarlo.</p></div><div className="flex flex-wrap gap-2"><Link href="/products/locations" className="button-secondary"><MapPinned className="h-4 w-4" />Ubicaciones</Link>{canWrite && <button onClick={() => setShowCategories(!showCategories)} className="button-secondary"><Boxes className="h-4 w-4" />Categorías</button>}{canImport && <Link href="/products/import" className="button-secondary"><FileUp className="h-4 w-4" />Importar CSV</Link>}{canWrite && <button onClick={() => { setSelectedProduct(null); setShowForm(true); }} className="button-primary"><PackagePlus className="h-4 w-4" />Nuevo producto</button>}</div></div>
      {showCategories && <CategoryPanel categories={categories} refresh={(deletedId) => { loadCategories(); if (deletedId && categoryFilter === deletedId) setCategoryFilter(""); }} />}
      <div className="max-w-md"><ProductSearchModeControl mode={searchMode} /></div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div className="flex w-full flex-1 flex-wrap items-end gap-3"><form onSubmit={(e) => { e.preventDefault(); load(); }} className="relative w-full max-w-md"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717171]" /><input className="field pl-10" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={searchMode === "barcode" ? "Buscar productos por código de barras" : "Buscar productos por nombre"} placeholder={searchMode === "barcode" ? "Código de barras exacto…" : "Nombre del producto por partes…"} /></form><label className="w-full sm:w-60"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Filtrar por categoría</span><select className="field" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">Todas las categorías</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}<option value="UNCATEGORIZED">Sin categoría</option></select></label><label className="w-full sm:w-60"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Filtrar por proveedor</span><select className="field" value={supplierFilter} onChange={(event) => setSupplierFilter(event.target.value)}><option value="">Todos los proveedores</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}<option value="UNASSIGNED">Sin proveedor</option></select></label><label className="w-full sm:w-44"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Ordenar por</span><select className="field" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="name">Alfabético</option><option value="stock">Stock</option><option value="price">Precio</option><option value="sku">SKU</option></select></label><label className="w-full sm:w-44"><span className="mb-2 block text-xs font-semibold text-[#a4a4a4]">Dirección</span><select className="field" value={sortDirection} onChange={(event) => setSortDirection(event.target.value)}>{sortBy === "name" || sortBy === "sku" ? <><option value="asc">A → Z</option><option value="desc">Z → A</option></> : <><option value="asc">Menor a mayor</option><option value="desc">Mayor a menor</option></>}</select></label></div><p className="pb-3 text-xs font-semibold text-[#7e7e7e]">{pagination.total.toLocaleString("es-AR")} productos</p></div>
      {error && <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</div>}
      <div className="table-wrap overflow-x-auto"><table className="w-full min-w-[1120px] text-left"><thead className="border-b border-line bg-[#141414] text-[10px] font-bold uppercase tracking-[.14em] text-[#797979]"><tr><th className="px-5 py-4">Producto</th><th className="px-4 py-4">Categoría</th><th className="px-4 py-4">Proveedor</th><th className="px-4 py-4">Comanda</th><th className="px-4 py-4">Stock</th><th className="px-4 py-4 text-right">Costo</th><th className="px-5 py-4 text-right">Precio</th></tr></thead><tbody className="divide-y divide-line">{loading ? <tr><td colSpan={7} className="px-5 py-16 text-center text-sm text-[#7d7d7d]">Cargando catálogo…</td></tr> : products.length === 0 ? <tr><td colSpan={7} className="px-5 py-16 text-center"><PackagePlus className="mx-auto mb-3 h-7 w-7 text-[#5c5c5c]" /><p className="font-bold">No hay productos para mostrar</p><p className="mt-1 text-sm text-[#7d7d7d]">Creá uno o importá tu archivo CSV.</p></td></tr> : products.map((product) => { const stock = product.stocks.reduce((sum, row) => sum + Number(row.quantity), 0); const open = () => { setSelectedProduct(product); setShowForm(true); }; return <tr key={product.id} tabIndex={0} onClick={open} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }} className={`cursor-pointer transition hover:bg-[#262626] focus:bg-[#262626] focus:outline-none ${product.availability === "OUT_OF_SALE" ? "opacity-55" : ""}`} title={canWrite ? "Ver y editar producto" : "Ver producto"}><td className="px-5 py-4"><div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><p className="font-bold">{product.name}</p>{product.availability !== "ACTIVE" && <span className={`pill text-[9px] ${product.availability === "TEMPORARY" ? "bg-amber/10 text-amber" : "bg-danger/10 text-danger"}`}>{product.availability === "TEMPORARY" ? "Temporal" : "Fuera de venta"}</span>}</div><p className="mt-1 text-xs text-[#777777]">{product.sku ?? "Sin SKU"}{product.barcode ? ` · ${product.barcode}` : ""}</p></div>{canWrite && <Pencil className="mt-1 h-3.5 w-3.5 shrink-0 text-[#707070]" />}</div></td><td className="px-4 py-4"><span className="pill bg-ink text-[#aaaaaa]">{product.category?.name ?? "Sin categoría"}</span>{product.subcategory && <p className="mt-1 text-[10px] text-[#777]">{product.subcategory}</p>}</td><td className="px-4 py-4"><p className="text-sm font-bold">{product.supplier?.name ?? "Sin proveedor"}</p>{product.alternateSuppliers.length > 0 && <p className="mt-1 text-[10px] text-[#777]">+{product.alternateSuppliers.length} alternativo{product.alternateSuppliers.length === 1 ? "" : "s"}</p>}</td><td className="px-4 py-4"><span className={`pill ${product.kitchenStation ? "bg-amber/10 text-amber" : "bg-ink text-[#717171]"}`}>{product.kitchenStation?.name ?? "Sin comanda"}</span></td><td className="px-4 py-4"><p className="font-bold">{product.stockMode === "NONE" ? "—" : stock.toLocaleString("es-AR")}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-[#707070]">{product.metrics.estimatedDaysRemaining == null ? (product.stockMode === "DIRECT" ? "Sin consumo reciente" : product.stockMode === "RECIPE" ? "Por receta" : "Sin control") : `${product.metrics.estimatedDaysRemaining} días estimados`}</p></td><td className="px-4 py-4 text-right text-sm text-[#a4a4a4]">{money.format(Number(product.cost))}</td><td className="px-5 py-4 text-right font-black text-amber">{money.format(Number(product.price))}</td></tr>; })}</tbody></table></div>
      <div className="mt-4 flex items-center justify-between"><p className="text-xs text-[#797979]">Página {pagination.page} de {Math.max(1, pagination.pages)}</p><div className="flex gap-2"><button disabled={pagination.page <= 1 || loading} onClick={() => load(pagination.page - 1)} className="button-secondary px-3"><ChevronLeft className="h-4 w-4" /></button><button disabled={pagination.page >= pagination.pages || loading} onClick={() => load(pagination.page + 1)} className="button-secondary px-3"><ChevronRight className="h-4 w-4" /></button></div></div>
      {showForm && <ProductModal product={selectedProduct} categories={categories} suppliers={suppliers} stations={stations} canWrite={canWrite} canAdjustStock={canAdjustStock} warehouseId={warehouseId} close={() => { setShowForm(false); setSelectedProduct(null); }} saved={() => load(selectedProduct ? pagination.page : 1)} />}
    </div>
  );
}
