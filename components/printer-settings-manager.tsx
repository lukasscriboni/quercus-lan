"use client";

import { CheckCircle2, LoaderCircle, MonitorCog, Printer, RefreshCw, Save, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

const defaults: QuercusPrinterSettings = {
  receiptPrinter: "",
  kitchenPrinter: "",
  barPrinter: "",
  paperWidth: 80,
  silentReceipts: true,
};

type PrinterRole = "receipt" | "kitchen" | "bar";

export function PrinterSettingsManager() {
  const [desktopAvailable, setDesktopAvailable] = useState<boolean | null>(null);
  const [printers, setPrinters] = useState<QuercusPrinterInfo[]>([]);
  const [settings, setSettings] = useState<QuercusPrinterSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<PrinterRole | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const bridge = window.quercusPrinter;
    if (!bridge) {
      setDesktopAvailable(false);
      setLoading(false);
      return;
    }
    setDesktopAvailable(true);
    try {
      const [available, saved] = await Promise.all([bridge.list(), bridge.getSettings()]);
      setPrinters(available);
      setSettings(saved);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron consultar las impresoras");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save(showMessage = true) {
    const bridge = window.quercusPrinter;
    if (!bridge) return false;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await bridge.saveSettings(settings);
      setSettings(saved);
      if (showMessage) setMessage("Configuración guardada correctamente.");
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar la configuración");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function test(role: PrinterRole) {
    const bridge = window.quercusPrinter;
    if (!bridge) return;
    setTesting(role);
    setError("");
    setMessage("");
    try {
      if (!(await save(false))) return;
      const result = await bridge.test(role);
      setMessage(`Prueba enviada a ${result.printerName}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo imprimir la prueba");
    } finally {
      setTesting(null);
    }
  }

  if (loading || desktopAvailable === null) {
    return <div className="grid min-h-[420px] place-items-center"><div className="text-center"><LoaderCircle className="mx-auto h-7 w-7 animate-spin text-amber" /><p className="mt-3 text-sm text-[#888]">Buscando impresoras…</p></div></div>;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow mb-2">Configuración</p><h1 className="font-black tracking-[-.035em]">Impresoras</h1><p className="mt-2 text-sm text-[#929292]">Asigná una ticketera para recibos, Cocina y Barra.</p></div>
        {desktopAvailable && <button type="button" disabled={loading} onClick={() => void load()} className="button-secondary"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Actualizar lista</button>}
      </div>

      {!desktopAvailable ? <section className="surface grid min-h-[300px] place-items-center p-8 text-center"><div className="max-w-lg"><MonitorCog className="mx-auto h-10 w-10 text-[#777]" /><h2 className="mt-4 text-lg font-black">Abrí esta sección desde la aplicación de escritorio</h2><p className="mt-2 text-sm leading-relaxed text-[#8e8e8e]">El navegador no puede consultar directamente las impresoras instaladas en Windows. La configuración estará disponible en la próxima versión de escritorio.</p></div></section> : <>
        {printers.length === 0 && <div className="mb-4 flex items-start gap-3 rounded-lg border border-amber/30 bg-amber/5 px-4 py-3"><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber" /><div><p className="text-sm font-bold">Windows no informó ninguna impresora</p><p className="mt-1 text-xs text-[#929292]">Conectá e instalá la ticketera y después presioná “Actualizar lista”.</p></div></div>}
        {error && <div className="mb-4 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-bold text-danger">{error}</div>}
        {message && <div className="mb-4 flex items-center gap-2 rounded-lg border border-mint/30 bg-mint/5 px-4 py-3 text-sm font-bold text-mint"><CheckCircle2 className="h-4 w-4" />{message}</div>}

        <div className="grid gap-4 lg:grid-cols-3">
          <PrinterCard title="Recibos" description="Ticket de consumo entregado al cliente." value={settings.receiptPrinter} printers={printers} testing={testing === "receipt"} change={(value) => setSettings((current) => ({ ...current, receiptPrinter: value }))} test={() => void test("receipt")} />
          <PrinterCard title="Cocina" description="Comandas con los productos destinados a Cocina." value={settings.kitchenPrinter} printers={printers} testing={testing === "kitchen"} change={(value) => setSettings((current) => ({ ...current, kitchenPrinter: value }))} test={() => void test("kitchen")} />
          <PrinterCard title="Barra" description="Comandas con los productos destinados a Barra." value={settings.barPrinter} printers={printers} testing={testing === "bar"} change={(value) => setSettings((current) => ({ ...current, barPrinter: value }))} test={() => void test("bar")} />
        </div>

        <section className="surface mt-4 p-5">
          <h2 className="text-base font-black">Formato del papel</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {([80, 58] as const).map((width) => <button key={width} type="button" onClick={() => setSettings((current) => ({ ...current, paperWidth: width }))} className={`min-w-32 rounded-lg border px-4 py-3 text-left transition-colors ${settings.paperWidth === width ? "border-[#a7a7a7] bg-[#292929]" : "border-line bg-[#171717] hover:bg-[#222]"}`}><span className="block text-sm font-black">{width} mm</span><span className="mt-1 block text-[11px] text-[#858585]">{width === 80 ? "Ticketera estándar" : "Ticketera compacta"}</span></button>)}
          </div>
          <label className="mt-5 flex cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={settings.silentReceipts} onChange={(event) => setSettings((current) => ({ ...current, silentReceipts: event.target.checked }))} className="h-4 w-4 accent-[#bdbdbd]" /><span><b>Imprimir recibos directamente</b><span className="mt-0.5 block text-xs text-[#858585]">Sin mostrar el cuadro de impresión de Windows.</span></span></label>
        </section>

        <div className="mt-4 flex justify-end"><button type="button" disabled={saving || testing !== null || printers.length === 0} onClick={() => void save()} className="button-primary"><Save className="h-4 w-4" />{saving ? "Guardando…" : "Guardar configuración"}</button></div>
      </>}
    </div>
  );
}

function PrinterCard({ title, description, value, printers, testing, change, test }: { title: string; description: string; value: string; printers: QuercusPrinterInfo[]; testing: boolean; change: (value: string) => void; test: () => void }) {
  return <section className="surface p-5"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-[#242424]"><Printer className="h-4 w-4 text-[#c3c3c3]" /></div><div><h2 className="text-base font-black">{title}</h2><p className="mt-0.5 text-[11px] text-[#808080]">{description}</p></div></div><label className="mt-5 block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[.12em] text-[#7d7d7d]">Impresora asignada</span><select className="field" value={value} onChange={(event) => change(event.target.value)}><option value="">Predeterminada de Windows</option>{printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName}{printer.isDefault ? " · Predeterminada" : ""}</option>)}</select></label><button type="button" disabled={testing || printers.length === 0} onClick={test} className="button-secondary mt-4 w-full"><Printer className="h-4 w-4" />{testing ? "Enviando…" : "Imprimir prueba"}</button></section>;
}
