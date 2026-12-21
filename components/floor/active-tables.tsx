"use client";

import { Clock3, ListChecks, LoaderCircle, ReceiptText, RefreshCw, Search, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppUser } from "@/components/app-shell";
import { TableServicePanel, type ServiceTable } from "@/components/floor/table-service-modal";

type ActiveTable = ServiceTable & {
  sectorId: string;
  sectorName: string;
  activeOrder: NonNullable<ServiceTable["activeOrder"]> & { internalLabel?: string | null };
};
type SectorResponse = {
  id: string;
  name: string;
  tables: Array<ServiceTable & { sectorId: string }>;
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
function elapsedLabel(openedAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(openedAt).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / 1_440)} d`;
}

export function ActiveTables() {
  const { permissions } = useAppUser();
  const [tables, setTables] = useState<ActiveTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState("");
  const [productHost, setProductHost] = useState<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canOperate = permissions.includes("orders.write");
  const canCharge = permissions.includes("cash.write");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch("/api/floor", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "No se pudieron cargar las mesas");
      const activeTables = (payload.sectors as SectorResponse[]).flatMap((sector) => sector.tables
        .filter((table) => (table.status === "OCCUPIED" || table.status === "BILL_REQUESTED") && table.activeOrder)
        .map((table) => ({ ...table, sectorName: sector.name } as ActiveTable)));
      activeTables.sort((first, second) => {
        if (first.status !== second.status) return first.status === "BILL_REQUESTED" ? -1 : 1;
        return new Date(first.activeOrder.openedAt).getTime() - new Date(second.activeOrder.openedAt).getTime();
      });
      setTables(activeTables);
      setSelectedTableId((current) => activeTables.some((table) => table.id === current) ? current : "");
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron cargar las mesas");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = (event: Event) => {
      const type = (event as CustomEvent<{ type?: string }>).detail?.type;
      if (type === "floor.changed" || type === "orders.changed") void load(true);
    };
    window.addEventListener("quercus:update", refresh);
    return () => window.removeEventListener("quercus:update", refresh);
  }, [load]);

  const normalizedQuery = query.trim().toLocaleLowerCase("es");
  const filteredTables = useMemo(() => normalizedQuery ? tables.filter((table) =>
    table.name.toLocaleLowerCase("es").includes(normalizedQuery)
    || table.sectorName.toLocaleLowerCase("es").includes(normalizedQuery)
    || table.activeOrder.internalLabel?.toLocaleLowerCase("es").includes(normalizedQuery)
    || String(table.activeOrder.number).includes(normalizedQuery)) : tables, [normalizedQuery, tables]);
  const selectedTable = tables.find((table) => table.id === selectedTableId) ?? null;
  const requestedCount = tables.filter((table) => table.status === "BILL_REQUESTED").length;

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }

  if (loading) return <div className="grid min-h-[60vh] place-items-center"><div className="text-center"><LoaderCircle className="mx-auto h-7 w-7 animate-spin text-amber" /><p className="mt-3 text-sm text-[#929292]">Cargando mesas activas…</p></div></div>;

  return <div className="mx-auto max-w-[1700px]">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel/70 px-4 py-3">
      <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-mint/10 text-mint"><ListChecks className="h-5 w-5" /></div><div><p className="eyebrow mb-0.5">Operación en tiempo real</p><h1 className="font-black tracking-[-.035em]">Mesas activas</h1><p className="mt-0.5 text-xs text-[#858585]">Atendé las cuentas abiertas sin entrar al plano del salón.</p></div></div>
      <div className="flex items-center gap-2"><span className="pill bg-panel text-[#b2b2b2]"><span className="mr-2 h-2 w-2 rounded-full bg-danger" />{tables.length} activas</span><span className="pill bg-panel text-[#b2b2b2]"><span className="mr-2 h-2 w-2 rounded-full bg-[#d5aa50]" />{requestedCount} piden cuenta</span><button type="button" onClick={() => void load()} className="button-secondary"><RefreshCw className="h-4 w-4" />Actualizar</button></div>
    </header>
    {error && <div className="mb-4 flex items-center justify-between rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb4a5]"><span>{error}</span><button type="button" onClick={() => setError("")}><X className="h-4 w-4" /></button></div>}
    {notice && <div className="fixed right-5 top-5 z-50 rounded-xl border border-mint/30 bg-[#2a2a2a] px-4 py-3 text-sm font-bold text-mint shadow-2xl">{notice}</div>}
    <div className="grid min-h-0 gap-4 xl:grid-cols-[320px_minmax(360px,1fr)_430px]">
      <section className="surface flex h-[740px] min-h-0 flex-col overflow-hidden">
        <div className="border-b border-line p-3"><div className="relative"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#727272]" /><input className="field py-2.5 pl-10" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mesa, sector, nota o pedido…" /></div></div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {filteredTables.length === 0 ? <div className="grid h-full place-items-center px-5 text-center"><div><ReceiptText className="mx-auto h-9 w-9 text-[#5d5d5d]" /><p className="mt-3 font-black">{tables.length ? "No hay coincidencias" : "No hay mesas activas"}</p><p className="mt-1 text-xs leading-relaxed text-[#777]">{tables.length ? "Probá con otra búsqueda." : "Las mesas aparecerán cuando se abra una cuenta desde el Salón."}</p></div></div> : filteredTables.map((table) => {
            const requested = table.status === "BILL_REQUESTED";
            const selected = table.id === selectedTableId;
            return <button type="button" key={table.id} onClick={() => setSelectedTableId(table.id)} className={`w-full rounded-xl border p-3 text-left transition ${selected ? "border-[#8b8b8b] bg-[#292929]" : requested ? "border-[#8b7138]/70 bg-[#292317] hover:border-[#b18c42]" : "border-line bg-panel-soft hover:border-[#555]"}`}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-black">{table.name}</p><p className="mt-0.5 truncate text-[10px] font-bold uppercase tracking-wider text-[#747474]">{table.sectorName} · Pedido #{table.activeOrder.number}</p></div><span className={`pill shrink-0 px-2 py-0.5 text-[9px] ${requested ? "bg-[#d5aa50]/15 text-[#e2b95f]" : "bg-danger/10 text-[#ff8e79]"}`}>{requested ? "Pide cuenta" : "Ocupada"}</span></div>
              {table.activeOrder.internalLabel && <p className="mt-2 truncate rounded-md bg-black/20 px-2 py-1.5 text-xs text-[#b1b1b1]">{table.activeOrder.internalLabel}</p>}
              <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[#858585]"><span className="flex items-center gap-1"><Users className="h-3 w-3" />{table.activeOrder.guestCount}</span><span className="flex items-center gap-1"><Clock3 className="h-3 w-3" />{elapsedLabel(table.activeOrder.openedAt)}</span><strong className="text-sm text-cream">{money.format(Number(table.activeOrder.total))}</strong></div>
            </button>;
          })}
        </div>
      </section>
      <div ref={setProductHost} className="surface flex h-[740px] min-h-0 flex-col overflow-hidden empty:grid empty:place-items-center empty:before:content-['Seleccioná_una_mesa_para_ver_sus_productos'] empty:before:text-sm empty:before:text-[#707070]" />
      <TableServicePanel table={selectedTable} interactive={Boolean(selectedTable && canOperate)} productHost={productHost} close={() => setSelectedTableId("")} closeLabel="Volver a la lista" emptyDescription="Elegí una mesa de la lista. Su cuenta y sus consumiciones aparecerán acá." floorChanged={() => void load(true)} canCharge={canCharge} paymentCompleted={(message) => { flash(message); setSelectedTableId(""); void load(true); }} tableReleased={(message) => { flash(message); setSelectedTableId(""); void load(true); }} />
    </div>
  </div>;
}
