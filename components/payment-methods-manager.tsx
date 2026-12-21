"use client";

import { CreditCard, LoaderCircle, Pencil, Plus, Power, Save, X } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";

type PaymentMethod = { id: string; name: string; isActive: boolean; paymentCount: number };

async function request<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "No se pudo completar la operación");
  return payload as T;
}

export function PaymentMethodsManager() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [editingName, setEditingName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await request<{ methods: PaymentMethod[] }>("/api/payment-methods");
      setMethods(payload.methods);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron cargar los medios de pago");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    setBusyId("new"); setError(""); setNotice("");
    try {
      await request("/api/payment-methods", { method: "POST", body: JSON.stringify({ name: newName }) });
      setNewName(""); setNotice("Medio de pago agregado."); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo agregar"); }
    finally { setBusyId(null); }
  }

  async function update(id: string, changes: { name?: string; isActive?: boolean }) {
    setBusyId(id); setError(""); setNotice("");
    try {
      await request(`/api/payment-methods/${id}`, { method: "PUT", body: JSON.stringify(changes) });
      setEditing(null); setNotice(changes.isActive === undefined ? "Nombre actualizado." : changes.isActive ? "Medio de pago activado." : "Medio de pago desactivado.");
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo guardar el cambio"); }
    finally { setBusyId(null); }
  }

  return <div className="mx-auto max-w-5xl space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="eyebrow">Administración</p><h1 className="text-2xl font-black">Medios de pago</h1><p className="mt-1 text-sm text-[#898989]">Elegí qué opciones estarán disponibles al cobrar una mesa o una venta directa.</p></div>
    </header>

    {(error || notice) && <div role="status" className={`rounded-xl border px-4 py-3 text-sm font-semibold ${error ? "border-danger/30 bg-danger/10 text-danger" : "border-line bg-panel text-[#d0d0d0]"}`}>{error || notice}</div>}

    <section className="surface overflow-hidden">
      <form onSubmit={create} className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-end">
        <label className="flex-1"><span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#858585]">Nuevo medio de pago</span><input className="field" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Ej. Efectivo, Tarjeta o Transferencia" maxLength={60} /></label>
        <button className="button-primary sm:min-w-44" disabled={busyId === "new" || newName.trim().length < 2}>{busyId === "new" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Agregar</button>
      </form>

      {loading ? <div className="grid min-h-56 place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-[#aaaaaa]" /></div> : <div className="divide-y divide-line">
        {methods.map((method) => <div key={method.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${method.isActive ? "border-[#555] bg-[#242424] text-[#d0d0d0]" : "border-line bg-ink text-[#666]"}`}><CreditCard className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">{editing?.id === method.id ? <input autoFocus className="field max-w-md py-2" value={editingName} onChange={(event) => setEditingName(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEditing(null); if (event.key === "Enter" && editingName.trim().length >= 2) void update(method.id, { name: editingName }); }} /> : <><p className="font-black">{method.name}</p><p className="mt-1 text-xs text-[#777]">{method.isActive ? "Disponible al cobrar" : "Oculto en los cobros"}{method.paymentCount > 0 ? ` · usado en ${method.paymentCount} cobros` : ""}</p></>}</div>
          <div className="flex gap-2">
            {editing?.id === method.id ? <><button type="button" title="Cancelar" className="button-secondary px-3" onClick={() => setEditing(null)}><X className="h-4 w-4" /></button><button type="button" className="button-primary" disabled={busyId === method.id || editingName.trim().length < 2} onClick={() => void update(method.id, { name: editingName })}>{busyId === method.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Guardar</button></> : <><button type="button" className="button-secondary" onClick={() => { setEditing(method); setEditingName(method.name); }}><Pencil className="h-4 w-4" />Editar</button><button type="button" className="button-secondary" disabled={busyId === method.id} onClick={() => void update(method.id, { isActive: !method.isActive })}>{busyId === method.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}{method.isActive ? "Desactivar" : "Activar"}</button></>}
          </div>
        </div>)}
      </div>}
    </section>
    <p className="px-1 text-xs text-[#737373]">Los medios desactivados dejan de aparecer en cobros nuevos, pero se conservan en el historial de ventas.</p>
  </div>;
}
