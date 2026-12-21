"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Boxes, Grip, LoaderCircle, MapPinned, Maximize2, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { useAppUser } from "@/components/app-shell";
import { ProductSearchModeControl, useProductSearchMode } from "@/components/product-search-mode";
import { normalizeProductLocationRect, PRODUCT_LOCATION_CANVAS } from "@/lib/product-locations";

type Product = { id: string; name: string; barcode: string | null };
type Spot = { id: string; name: string; x: number; y: number; width: number; height: number; color: string; version: number; products: Product[] };
type Area = { id: string; name: string; x: number; y: number; width: number; height: number; color: string; version: number; products: Product[]; spots: Spot[] };
type PlanItem = Area | Spot;
type PointerAction = { mode: "move" | "resize"; kind: "area" | "spot"; item: PlanItem; areaId?: string; startX: number; startY: number; scaleX: number; scaleY: number };

const colors = ["#4f5b57", "#55525f", "#65574e", "#4d5965", "#5d5157", "#535d4f"];

export default function ProductLocationsPage() {
  const { permissions } = useAppUser();
  const canWrite = permissions.includes("products.write");
  const searchMode = useProductSearchMode();
  const [areas, setAreas] = useState<Area[]>([]);
  const areasRef = useRef<Area[]>([]);
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [assignmentResults, setAssignmentResults] = useState<Product[]>([]);
  const [query, setQuery] = useState("");
  const [assignmentQuery, setAssignmentQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [interiorAreaId, setInteriorAreaId] = useState<string | null>(null);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Area | null>(null);
  const [pendingDeleteSpot, setPendingDeleteSpot] = useState<Spot | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<PointerAction | null>(null);

  useEffect(() => { areasRef.current = areas; }, [areas]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/product-locations", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setAreas(payload.areas ?? []);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo cargar el plano");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedArea = areas.find((area) => area.id === selectedAreaId) ?? null;
  const interiorArea = areas.find((area) => area.id === interiorAreaId) ?? null;
  const selectedSpot = interiorArea?.spots.find((spot) => spot.id === selectedSpotId) ?? null;
  const assignedLocations = selectedProduct ? areas.flatMap((area) => [
    ...(area.products.some((product) => product.id === selectedProduct.id) ? [{ id: `area-${area.id}`, areaName: area.name, spotName: null, color: area.color }] : []),
    ...area.spots.filter((spot) => spot.products.some((product) => product.id === selectedProduct.id)).map((spot) => ({ id: `spot-${spot.id}`, areaName: area.name, spotName: spot.name, color: spot.color })),
  ]) : [];

  useEffect(() => {
    const value = query.trim();
    if (!value) { setSearchResults([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/product-locations?q=${encodeURIComponent(value)}&mode=${searchMode}`, { cache: "no-store", signal: controller.signal });
        if (response.ok) setSearchResults((await response.json()).products ?? []);
      } catch (caught) {
        if (!(caught instanceof DOMException && caught.name === "AbortError")) setError("No se pudo buscar el producto");
      }
    }, searchMode === "barcode" ? 0 : 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, searchMode]);

  useEffect(() => {
    const value = assignmentQuery.trim();
    if (!value) { setAssignmentResults([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/product-locations?q=${encodeURIComponent(value)}&mode=all`, { cache: "no-store", signal: controller.signal });
        if (response.ok) setAssignmentResults((await response.json()).products ?? []);
      } catch (caught) {
        if (!(caught instanceof DOMException && caught.name === "AbortError")) setError("No se pudo buscar el producto para asignarlo");
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [assignmentQuery]);

  function updateArea(id: string, changes: Partial<Area>) {
    setAreas((current) => {
      const next = current.map((area) => area.id === id ? { ...area, ...changes } : area);
      areasRef.current = next;
      return next;
    });
  }

  function updateSpot(areaId: string, spotId: string, changes: Partial<Spot>) {
    setAreas((current) => {
      const next = current.map((area) => area.id === areaId ? { ...area, spots: area.spots.map((spot) => spot.id === spotId ? { ...spot, ...changes } : spot) } : area);
      areasRef.current = next;
      return next;
    });
  }

  async function persistArea(area: Area) {
    setSaving(true);
    try {
      const response = await fetch(`/api/product-locations/${area.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...area, productIds: area.products.map((product) => product.id) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setAreas((current) => current.map((item) => item.id === area.id ? { ...payload.area, spots: item.spots } : item));
      setError("");
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar");
      return false;
    } finally { setSaving(false); }
  }

  async function addArea() {
    const used = new Set(areas.map((area) => area.name.toLocaleLowerCase()));
    let number = areas.length + 1;
    while (used.has(`ubicación ${number}`)) number += 1;
    const offset = (areas.length % 6) * 35;
    setSaving(true);
    try {
      const response = await fetch("/api/product-locations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `Ubicación ${number}`, x: 50 + offset, y: 50 + offset, width: 210, height: 130, color: colors[areas.length % colors.length] }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setAreas((current) => [...current, payload.area]);
      setSelectedAreaId(payload.area.id);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo agregar la ubicación"); }
    finally { setSaving(false); }
  }

  async function addSpot(area: Area) {
    const used = new Set(area.spots.map((spot) => spot.name.toLocaleLowerCase()));
    let number = area.spots.length + 1;
    while (used.has(`lugar ${number}`)) number += 1;
    const offset = (area.spots.length % 6) * 35;
    setSaving(true);
    try {
      const response = await fetch(`/api/product-locations/${area.id}/spots`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: `Lugar ${number}`, x: 50 + offset, y: 50 + offset, width: 210, height: 130, color: colors[area.spots.length % colors.length] }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      updateArea(area.id, { spots: [...area.spots, payload.spot] });
      setSelectedSpotId(payload.spot.id);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo agregar el lugar"); }
    finally { setSaving(false); }
  }

  async function persistSpot(areaId: string, spot: Spot) {
    setSaving(true);
    try {
      const response = await fetch(`/api/product-location-spots/${spot.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...spot, productIds: spot.products.map((product) => product.id) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      updateSpot(areaId, spot.id, payload.spot);
      setError("");
      return true;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo guardar el lugar"); return false; }
    finally { setSaving(false); }
  }

  function beginPointer(event: React.PointerEvent, item: PlanItem, mode: "move" | "resize", kind: "area" | "spot" = "area", areaId?: string) {
    if (!editing || !canWrite) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!bounds) return;
    if (kind === "area") setSelectedAreaId(item.id); else setSelectedSpotId(item.id);
    pointerRef.current = { mode, kind, item, areaId, startX: event.clientX, startY: event.clientY, scaleX: PRODUCT_LOCATION_CANVAS.width / bounds.width, scaleY: PRODUCT_LOCATION_CANVAS.height / bounds.height };
    canvasRef.current?.setPointerCapture(event.pointerId);
  }

  function movePointer(event: React.PointerEvent) {
    const action = pointerRef.current;
    if (!action) return;
    const deltaX = (event.clientX - action.startX) * action.scaleX;
    const deltaY = (event.clientY - action.startY) * action.scaleY;
    const rect = action.mode === "move"
      ? normalizeProductLocationRect({ ...action.item, x: action.item.x + deltaX, y: action.item.y + deltaY })
      : normalizeProductLocationRect({ ...action.item, width: action.item.width + deltaX, height: action.item.height + deltaY });
    if (action.kind === "area") updateArea(action.item.id, rect); else if (action.areaId) updateSpot(action.areaId, action.item.id, rect);
  }

  function endPointer(event: React.PointerEvent) {
    const action = pointerRef.current;
    if (!action) return;
    pointerRef.current = null;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    if (action.kind === "area") {
      const current = areasRef.current.find((area) => area.id === action.item.id);
      if (current) void persistArea(current);
    } else if (action.areaId) {
      const current = areasRef.current.find((area) => area.id === action.areaId)?.spots.find((spot) => spot.id === action.item.id);
      if (current) void persistSpot(action.areaId, current);
    }
  }

  function chooseProduct(product: Product) {
    setSelectedProduct(product);
    setSelectedAreaId(null);
    const preciseArea = areas.find((area) => area.spots.some((spot) => spot.products.some((item) => item.id === product.id)));
    setInteriorAreaId(preciseArea?.id ?? null);
    setSelectedSpotId(preciseArea?.spots.find((spot) => spot.products.some((item) => item.id === product.id))?.id ?? null);
  }

  function toggleAssignment(product: Product) {
    if (!selectedArea) return;
    const hasProduct = selectedArea.products.some((item) => item.id === product.id);
    updateArea(selectedArea.id, { products: hasProduct ? selectedArea.products.filter((item) => item.id !== product.id) : [...selectedArea.products, product] });
  }

  function toggleSpotAssignment(product: Product) {
    if (!interiorArea || !selectedSpot) return;
    const hasProduct = selectedSpot.products.some((item) => item.id === product.id);
    updateSpot(interiorArea.id, selectedSpot.id, { products: hasProduct ? selectedSpot.products.filter((item) => item.id !== product.id) : [...selectedSpot.products, product] });
  }

  async function removeArea(area: Area) {
    setSaving(true);
    try {
      const response = await fetch(`/api/product-locations/${area.id}?version=${area.version}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setAreas((current) => current.filter((item) => item.id !== area.id));
      if (selectedAreaId === area.id) setSelectedAreaId(null);
      setPendingDelete(null);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo eliminar"); }
    finally { setSaving(false); }
  }

  async function removeSpot(area: Area, spot: Spot) {
    setSaving(true);
    try {
      const response = await fetch(`/api/product-location-spots/${spot.id}?version=${spot.version}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      updateArea(area.id, { spots: area.spots.filter((item) => item.id !== spot.id) });
      setSelectedSpotId(null);
      setPendingDeleteSpot(null);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo eliminar el lugar"); }
    finally { setSaving(false); }
  }

  return <div className="mx-auto max-w-[1600px]">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><p className="eyebrow mb-1.5">Productos</p><h1 className="text-3xl font-black tracking-[-.035em]">Ubicación de productos</h1><p className="mt-1 text-sm text-[#8e8e8e]">Buscá un artículo y encontrá rápidamente dónde está guardado.</p></div>
      <div className="flex gap-2"><Link href="/products" className="button-secondary"><ArrowLeft className="h-4 w-4" />Productos</Link>{canWrite && <button type="button" onClick={() => setEditing((value) => !value)} className={editing ? "button-primary" : "button-secondary"}>{editing ? <X className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}{editing ? "Terminar edición" : "Editar plano"}</button>}</div>
    </div>
    {error && <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]">{error}</div>}
    <div className="grid min-h-[680px] gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="surface overflow-hidden p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-3">{interiorArea && <button type="button" onClick={() => { setInteriorAreaId(null); setSelectedSpotId(null); }} className="button-secondary px-3"><ArrowLeft className="h-4 w-4" /></button>}<div><p className="text-sm font-black">{interiorArea ? `Plano interior de ${interiorArea.name}` : "Espacios del negocio"}</p><p className="text-xs text-[#777]">{interiorArea ? "Dibujá estantes, repisas, cajones u otros cuadrantes precisos." : "Creá espacios como Depósito, Local o Cámara y abrí su plano interior."}</p></div></div>{editing && (interiorArea ? <button type="button" disabled={saving} onClick={() => void addSpot(interiorArea)} className="button-secondary"><Plus className="h-4 w-4" />Agregar cuadrante</button> : <button type="button" disabled={saving} onClick={() => void addArea()} className="button-secondary"><Plus className="h-4 w-4" />Agregar espacio</button>)}</div>
        <div ref={canvasRef} onPointerDown={(event) => { if (editing && event.target === event.currentTarget) { if (interiorArea) setSelectedSpotId(null); else setSelectedAreaId(null); } }} onPointerMove={movePointer} onPointerUp={endPointer} onPointerCancel={endPointer} className={interiorArea ? "relative mx-auto aspect-[20/13] w-full touch-none overflow-hidden rounded-xl border border-[#3a3d3c] bg-[#111514]" : "min-h-[440px] space-y-2 overflow-y-auto rounded-xl border border-[#3a3d3c] bg-[#111514] p-3"} style={interiorArea ? { backgroundImage: "linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px)", backgroundSize: "4% 6.15%" } : undefined}>
          {loading ? <div className="absolute inset-0 grid place-items-center text-sm text-[#777]"><LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />Cargando plano…</div> : interiorArea ? (interiorArea.spots.length === 0 ? <div className="absolute inset-0 grid place-items-center p-8 text-center"><div><Boxes className="mx-auto h-8 w-8 text-[#626866]" /><p className="mt-3 font-bold">El interior está vacío</p><p className="mt-1 text-sm text-[#777]">Agregá lugares específicos como Estante A, Repisa 2 o Cajón inferior.</p></div></div> : interiorArea.spots.map((spot) => {
            const selected = selectedSpotId === spot.id;
            const highlighted = selectedProduct ? spot.products.some((product) => product.id === selectedProduct.id) : false;
            return <button key={spot.id} type="button" onClick={(event) => { event.stopPropagation(); if (editing) setSelectedSpotId(spot.id); }} onPointerDown={(event) => beginPointer(event, spot, "move", "spot", interiorArea.id)} className={`group absolute overflow-hidden rounded-xl border text-left shadow-lg transition ${highlighted ? "z-10 border-[#f1f3f1] bg-[#d7ddd9] text-[#111] shadow-[0_0_0_4px_rgba(225,230,226,.22),0_12px_35px_rgba(0,0,0,.5)]" : selected ? "z-10 border-[#d8ddd9] shadow-[0_0_0_2px_rgba(216,221,217,.18)]" : selectedProduct ? "border-white/10 opacity-25" : "border-white/15"}`} style={{ left: `${spot.x / 10}%`, top: `${spot.y / 6.5}%`, width: `${spot.width / 10}%`, height: `${spot.height / 6.5}%`, backgroundColor: highlighted ? "#d7ddd9" : `${spot.color}dd` }}><span className="flex h-full flex-col p-3"><span className="truncate text-sm font-black">{spot.name}</span><span className={`mt-auto flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${highlighted ? "text-black/60" : "text-white/60"}`}><Boxes className="h-3 w-3" />{spot.products.length} {spot.products.length === 1 ? "producto" : "productos"}</span></span>{editing && <><Grip className="absolute right-2 top-2 h-4 w-4 text-white/45" /><span onPointerDown={(event) => beginPointer(event, spot, "resize", "spot", interiorArea.id)} className="absolute bottom-0 right-0 grid h-7 w-7 cursor-nwse-resize place-items-center rounded-tl-lg bg-black/25"><Maximize2 className="h-3.5 w-3.5 text-white/65" /></span></>}</button>;
          })) : areas.length === 0 ? <div className="grid min-h-[410px] place-items-center p-8 text-center"><div><MapPinned className="mx-auto h-8 w-8 text-[#626866]" /><p className="mt-3 font-bold">Todavía no hay espacios</p><p className="mt-1 text-sm text-[#777]">Entrá en edición y agregá Depósito, Local, Cámara u otro espacio.</p></div></div> : areas.map((area) => {
            const highlighted = selectedProduct ? area.products.some((product) => product.id === selectedProduct.id) || area.spots.some((spot) => spot.products.some((product) => product.id === selectedProduct.id)) : false;
            const selected = editing && selectedAreaId === area.id;
            const productCount = new Set([...area.products, ...area.spots.flatMap((spot) => spot.products)].map((product) => product.id)).size;
            return <button key={area.id} type="button" onDoubleClick={() => setInteriorAreaId(area.id)} onClick={(event) => { event.stopPropagation(); setSelectedAreaId(area.id); if (!editing) setInteriorAreaId(area.id); }} className={`flex w-full items-center gap-4 rounded-xl border border-l-4 p-4 text-left transition ${highlighted ? "border-[#d8ddd9] bg-[#292d2b]" : selected ? "border-[#6d726f] bg-[#232624]" : selectedProduct ? "border-white/10 opacity-35" : "border-white/10 bg-[#171918] hover:bg-[#202321]"}`} style={{ borderLeftColor: area.color }}><span className="min-w-0 flex-1"><span className="block truncate text-base font-black text-[#f0f0ee]">{area.name}</span><span className="mt-1 block text-xs text-[#777]">{area.spots.length} {area.spots.length === 1 ? "cuadrante" : "cuadrantes"} · {productCount} {productCount === 1 ? "producto" : "productos"}</span></span><span className="rounded-lg border border-line px-3 py-2 text-xs font-bold text-[#aaa]">Abrir plano →</span></button>;
          })}
        </div>
      </section>
      <aside className="surface min-h-0 p-4">
        {editing ? (interiorArea ? <SpotEditorPanel area={interiorArea} spot={selectedSpot} products={assignmentResults} assignmentQuery={assignmentQuery} setAssignmentQuery={setAssignmentQuery} saving={saving} updateSpot={updateSpot} toggleAssignment={toggleSpotAssignment} persistSpot={persistSpot} askDelete={setPendingDeleteSpot} /> : <EditorPanel area={selectedArea} products={assignmentResults} assignmentQuery={assignmentQuery} setAssignmentQuery={setAssignmentQuery} saving={saving} updateArea={updateArea} toggleAssignment={toggleAssignment} persistArea={persistArea} askDelete={setPendingDelete} openInterior={(area) => { setInteriorAreaId(area.id); setSelectedSpotId(null); }} />) : <SearchPanel query={query} setQuery={setQuery} mode={searchMode} results={searchResults} selectedProduct={selectedProduct} assignedLocations={assignedLocations} chooseProduct={chooseProduct} clear={() => { setQuery(""); setSelectedProduct(null); setInteriorAreaId(null); setSelectedSpotId(null); }} />}
      </aside>
    </div>
    {pendingDelete && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && !saving && setPendingDelete(null)}><div className="surface w-full max-w-md p-6"><Trash2 className="h-6 w-6 text-danger" /><h2 className="mt-4 text-xl font-black">Eliminar {pendingDelete.name}</h2><p className="mt-2 text-sm text-[#909090]">Se quitará este sector del plano y sus asignaciones. Los productos no se eliminarán.</p><div className="mt-6 flex justify-end gap-2"><button type="button" className="button-secondary" onClick={() => setPendingDelete(null)}>Cancelar</button><button type="button" disabled={saving} onClick={() => void removeArea(pendingDelete)} className="rounded-xl bg-danger px-4 py-2.5 text-sm font-black text-white">Eliminar</button></div></div></div>}
    {pendingDeleteSpot && interiorArea && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && !saving && setPendingDeleteSpot(null)}><div className="surface w-full max-w-md p-6"><Trash2 className="h-6 w-6 text-danger" /><h2 className="mt-4 text-xl font-black">Eliminar {pendingDeleteSpot.name}</h2><p className="mt-2 text-sm text-[#909090]">Se quitará este lugar específico y sus asignaciones. Los productos no se eliminarán.</p><div className="mt-6 flex justify-end gap-2"><button type="button" className="button-secondary" onClick={() => setPendingDeleteSpot(null)}>Cancelar</button><button type="button" disabled={saving} onClick={() => void removeSpot(interiorArea, pendingDeleteSpot)} className="rounded-xl bg-danger px-4 py-2.5 text-sm font-black text-white">Eliminar</button></div></div></div>}
  </div>;
}

function SearchPanel({ query, setQuery, mode, results, selectedProduct, assignedLocations, chooseProduct, clear }: { query: string; setQuery: (value: string) => void; mode: "name" | "barcode"; results: Product[]; selectedProduct: Product | null; assignedLocations: Array<{ id: string; areaName: string; spotName: string | null; color: string }>; chooseProduct: (product: Product) => void; clear: () => void }) {
  return <div className="flex h-full flex-col"><p className="eyebrow mb-2">Consulta</p><h2 className="text-lg font-black">¿Dónde está el producto?</h2><div className="mt-4"><ProductSearchModeControl mode={mode} /><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#707070]" /><input autoFocus className="field pl-10 pr-9" type="search" value={query} onChange={(event) => { setQuery(event.target.value); }} placeholder={mode === "barcode" ? "Código de barras exacto…" : "Nombre del producto…"} />{query && <button type="button" onClick={clear} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#777]"><X className="h-4 w-4" /></button>}</div></div>
    {selectedProduct ? <div className="mt-5"><button type="button" onClick={clear} className="mb-3 text-xs font-bold text-[#888]">← Nueva búsqueda</button><div className="rounded-xl border border-line bg-ink p-4"><p className="font-black">{selectedProduct.name}</p>{selectedProduct.barcode && <p className="mt-1 text-xs text-[#777]">Código {selectedProduct.barcode}</p>}</div><p className="mb-2 mt-5 text-xs font-black uppercase tracking-[.12em] text-[#777]">Ubicaciones</p>{assignedLocations.length ? <div className="space-y-2">{assignedLocations.map((location) => <div key={location.id} className="flex items-center gap-3 rounded-xl border border-[#444] bg-[#1a1c1b] p-3"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: location.color }} /><span className="font-bold">{location.areaName}{location.spotName ? <><span className="mx-1.5 text-[#666]">→</span>{location.spotName}</> : null}</span></div>)}</div> : <div className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-[#777]">Este producto todavía no tiene una ubicación asignada.</div>}</div> : query.trim() ? <div className="mt-4 max-h-[470px] space-y-2 overflow-y-auto">{results.length ? results.map((product) => <button type="button" key={product.id} onClick={() => chooseProduct(product)} className="w-full rounded-xl border border-line bg-ink p-3 text-left transition hover:border-[#555] hover:bg-[#222]"><p className="font-bold">{product.name}</p>{product.barcode && <p className="mt-1 text-xs text-[#747474]">{product.barcode}</p>}</button>) : <p className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-[#777]">No se encontraron productos.</p>}</div> : <div className="grid flex-1 place-items-center py-10 text-center"><div><Search className="mx-auto h-7 w-7 text-[#5f6462]" /><p className="mt-3 text-sm font-bold">Escaneá un código o escribí un nombre</p><p className="mt-1 text-xs text-[#777]">El plano marcará todos los lugares donde se encuentra.</p></div></div>}
  </div>;
}

function EditorPanel({ area, products, assignmentQuery, setAssignmentQuery, saving, updateArea, toggleAssignment, persistArea, askDelete, openInterior }: { area: Area | null; products: Product[]; assignmentQuery: string; setAssignmentQuery: (value: string) => void; saving: boolean; updateArea: (id: string, changes: Partial<Area>) => void; toggleAssignment: (product: Product) => void; persistArea: (area: Area) => Promise<boolean>; askDelete: (area: Area) => void; openInterior: (area: Area) => void }) {
  if (!area) return <div className="grid h-full min-h-[440px] place-items-center text-center"><div><MapPinned className="mx-auto h-8 w-8 text-[#606563]" /><p className="mt-3 font-bold">Seleccioná un espacio</p><p className="mt-1 text-sm text-[#777]">Después podrás nombrarlo y abrir su plano interior.</p></div></div>;
  const visibleProducts = [...new Map([...area.products, ...products].map((product) => [product.id, product])).values()];
  return <div><p className="eyebrow mb-2">Edición</p><h2 className="text-lg font-black">Configurar ubicación</h2><label className="mt-4 block"><span className="mb-1.5 block text-xs font-bold text-[#999]">Nombre</span><input className="field" value={area.name} onChange={(event) => updateArea(area.id, { name: event.target.value })} placeholder="Ej. Cámara o Depósito…" /></label><div className="mt-3"><span className="mb-1.5 block text-xs font-bold text-[#999]">Color</span><div className="flex flex-wrap gap-2">{colors.map((color) => <button key={color} type="button" aria-label={`Color ${color}`} onClick={() => updateArea(area.id, { color })} className={`h-8 w-8 rounded-lg border ${area.color === color ? "border-white ring-2 ring-white/15" : "border-white/10"}`} style={{ backgroundColor: color }} />)}</div></div><button type="button" onClick={() => openInterior(area)} className="button-secondary mt-4 w-full"><Boxes className="h-4 w-4" />Editar plano interior ({area.spots.length})</button><div className="my-5 border-t border-line" /><p className="text-sm font-black">Productos sin cuadrante específico</p><div className="relative mt-3"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#707070]" /><input className="field pl-10" value={assignmentQuery} onChange={(event) => setAssignmentQuery(event.target.value)} placeholder="Nombre o código de barras…" /></div><div className="mt-3 max-h-[250px] space-y-1 overflow-y-auto pr-1">{visibleProducts.length ? visibleProducts.map((product) => { const checked = area.products.some((item) => item.id === product.id); return <label key={product.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 ${checked ? "border-[#555b58] bg-[#242826]" : "border-transparent hover:bg-ink"}`}><input type="checkbox" checked={checked} onChange={() => toggleAssignment(product)} className="h-4 w-4 accent-[#b9bfbb]" /><span className="min-w-0"><span className="block truncate text-sm font-bold">{product.name}</span>{product.barcode && <span className="block text-[10px] text-[#737373]">{product.barcode}</span>}</span></label>; }) : <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-[#777]">Escribí un nombre o código para agregar productos.</p>}</div><div className="mt-5 flex gap-2"><button type="button" disabled={saving || !area.name.trim()} onClick={() => void persistArea(area)} className="button-primary flex-1"><Save className="h-4 w-4" />{saving ? "Guardando…" : "Guardar cambios"}</button><button type="button" disabled={saving} onClick={() => askDelete(area)} className="button-secondary px-3 text-danger" title="Eliminar ubicación"><Trash2 className="h-4 w-4" /></button></div></div>;
}

function SpotEditorPanel({ area, spot, products, assignmentQuery, setAssignmentQuery, saving, updateSpot, toggleAssignment, persistSpot, askDelete }: { area: Area; spot: Spot | null; products: Product[]; assignmentQuery: string; setAssignmentQuery: (value: string) => void; saving: boolean; updateSpot: (areaId: string, spotId: string, changes: Partial<Spot>) => void; toggleAssignment: (product: Product) => void; persistSpot: (areaId: string, spot: Spot) => Promise<boolean>; askDelete: (spot: Spot) => void }) {
  if (!spot) return <div className="grid h-full min-h-[440px] place-items-center text-center"><div><Boxes className="mx-auto h-8 w-8 text-[#606563]" /><p className="mt-3 font-bold">Seleccioná un cuadrante</p><p className="mt-1 text-sm text-[#777]">Podrás nombrarlo y asignarle los productos que guarda.</p></div></div>;
  const visibleProducts = [...new Map([...spot.products, ...products].map((product) => [product.id, product])).values()];
  return <div><p className="eyebrow mb-2">{area.name}</p><h2 className="text-lg font-black">Configurar cuadrante</h2><label className="mt-4 block"><span className="mb-1.5 block text-xs font-bold text-[#999]">Nombre específico</span><input className="field" value={spot.name} onChange={(event) => updateSpot(area.id, spot.id, { name: event.target.value })} placeholder="Ej. Estante A · Repisa 2" /></label><div className="mt-3"><span className="mb-1.5 block text-xs font-bold text-[#999]">Color</span><div className="flex flex-wrap gap-2">{colors.map((color) => <button key={color} type="button" aria-label={`Color ${color}`} onClick={() => updateSpot(area.id, spot.id, { color })} className={`h-8 w-8 rounded-lg border ${spot.color === color ? "border-white ring-2 ring-white/15" : "border-white/10"}`} style={{ backgroundColor: color }} />)}</div></div><div className="my-5 border-t border-line" /><p className="text-sm font-black">Productos en este cuadrante</p><div className="relative mt-3"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#707070]" /><input className="field pl-10" value={assignmentQuery} onChange={(event) => setAssignmentQuery(event.target.value)} placeholder="Nombre o código de barras…" /></div><div className="mt-3 max-h-[310px] space-y-1 overflow-y-auto pr-1">{visibleProducts.length ? visibleProducts.map((product) => { const checked = spot.products.some((item) => item.id === product.id); return <label key={product.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 ${checked ? "border-[#555b58] bg-[#242826]" : "border-transparent hover:bg-ink"}`}><input type="checkbox" checked={checked} onChange={() => toggleAssignment(product)} className="h-4 w-4 accent-[#b9bfbb]" /><span className="min-w-0"><span className="block truncate text-sm font-bold">{product.name}</span>{product.barcode && <span className="block text-[10px] text-[#737373]">{product.barcode}</span>}</span></label>; }) : <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-[#777]">Buscá un producto para asignarlo.</p>}</div><div className="mt-5 flex gap-2"><button type="button" disabled={saving || !spot.name.trim()} onClick={() => void persistSpot(area.id, spot)} className="button-primary flex-1"><Save className="h-4 w-4" />{saving ? "Guardando…" : "Guardar cuadrante"}</button><button type="button" disabled={saving} onClick={() => askDelete(spot)} className="button-secondary px-3 text-danger"><Trash2 className="h-4 w-4" /></button></div></div>;
}
