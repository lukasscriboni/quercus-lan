"use client";

import { AlertTriangle, BadgeCheck, FileKey2, Landmark, LoaderCircle, Save } from "lucide-react";
import { useEffect, useState } from "react";

type Settings = {
  enabled: boolean;
  environment: "SIMULATION" | "HOMOLOGATION" | "PRODUCTION";
  legalName: string | null;
  taxId: string | null;
  taxCondition: string | null;
  grossIncomeNumber: string | null;
  activityStartDate: string | null;
  defaultDocumentType: "A" | "B" | "C";
  pointOfSale: number | null;
  certificateAlias: string | null;
};

const empty: Settings = { enabled: false, environment: "SIMULATION", legalName: "", taxId: "", taxCondition: "RESPONSABLE_INSCRIPTO", grossIncomeNumber: "", activityStartDate: "", defaultDocumentType: "B", pointOfSale: null, certificateAlias: "" };

export function FiscalSettingsManager() {
  const [settings, setSettings] = useState<Settings>(empty);
  const [meta, setMeta] = useState({ certificateConfigured: false, identityComplete: false, readyForSimulation: false, readyForHomologation: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { void load(); }, []);
  async function load() {
    const response = await fetch("/api/fiscal/settings", { cache: "no-store" });
    const payload = await response.json();
    if (response.ok) { if (payload.settings) setSettings(payload.settings); setMeta(payload); }
    setLoading(false);
  }
  async function save() {
    setSaving(true); setMessage("");
    const response = await fetch("/api/fiscal/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(settings) });
    const payload = await response.json();
    if (!response.ok) setMessage(payload.error ?? "No se pudo guardar la configuración");
    else { setSettings(payload.settings); setMeta(payload); setMessage("Configuración fiscal guardada"); }
    setSaving(false);
  }
  if (loading) return <div className="grid min-h-[50vh] place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-[#a0a0a0]" /></div>;
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  function loadTestData() {
    setSettings({ enabled: true, environment: "SIMULATION", legalName: "Local gastronómico de prueba", taxId: "30-00000000-7", taxCondition: "RESPONSABLE_INSCRIPTO", grossIncomeNumber: "Prueba", activityStartDate: "2020-01-01", defaultDocumentType: "B", pointOfSale: 1, certificateAlias: "" });
    setMessage("Datos ficticios cargados. Guardalos para habilitar el simulador.");
  }
  return <div className="mx-auto max-w-5xl space-y-5">
    <header><p className="eyebrow">Administración</p><h1 className="text-2xl font-black">Facturación electrónica</h1><p className="mt-1 text-sm text-[#8d8d8d]">Preparación de la conexión directa con ARCA. La emisión real permanece bloqueada durante la homologación.</p></header>
    <div className="grid gap-3 md:grid-cols-3">
      <Status icon={Landmark} title="Datos fiscales" ok={meta.identityComplete} text={meta.identityComplete ? "Completos" : "Faltan datos"} />
      <Status icon={FileKey2} title="Certificado ARCA" ok={meta.certificateConfigured} text={meta.certificateConfigured ? "Configurado en el servidor" : "Pendiente"} />
      <Status icon={BadgeCheck} title={settings.environment === "SIMULATION" ? "Simulador local" : "Homologación"} ok={settings.environment === "SIMULATION" ? meta.readyForSimulation : meta.readyForHomologation} text={(settings.environment === "SIMULATION" ? meta.readyForSimulation : meta.readyForHomologation) ? "Listo para probar" : "Todavía no habilitado"} />
    </div>
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-black">Identidad fiscal</h2><p className="text-xs text-[#888]">Estos datos aparecerán en los comprobantes.</p></div><div className="flex items-center gap-3"><button type="button" className="button-secondary" onClick={loadTestData}>Cargar datos de prueba</button><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={settings.enabled} onChange={(e) => update("enabled", e.target.checked)} /> Preparar emisión</label></div></div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Razón social"><input className="field" value={settings.legalName ?? ""} onChange={(e) => update("legalName", e.target.value)} /></Field>
        <Field label="CUIT"><input className="field" inputMode="numeric" placeholder="11 dígitos" value={settings.taxId ?? ""} onChange={(e) => update("taxId", e.target.value)} /></Field>
        <Field label="Condición frente al IVA"><select className="field" value={settings.taxCondition ?? ""} onChange={(e) => update("taxCondition", e.target.value)}><option value="RESPONSABLE_INSCRIPTO">Responsable inscripto</option><option value="MONOTRIBUTO">Monotributista</option><option value="EXENTO">IVA exento</option></select></Field>
        <Field label="Ingresos brutos"><input className="field" value={settings.grossIncomeNumber ?? ""} onChange={(e) => update("grossIncomeNumber", e.target.value)} /></Field>
        <Field label="Inicio de actividades"><input type="date" className="field" value={settings.activityStartDate ?? ""} onChange={(e) => update("activityStartDate", e.target.value)} /></Field>
        <Field label="Punto de venta Web Services"><input type="number" min="1" max="99999" className="field" value={settings.pointOfSale ?? ""} onChange={(e) => update("pointOfSale", e.target.value ? Number(e.target.value) : null)} /></Field>
        <Field label="Comprobante predeterminado"><select className="field" value={settings.defaultDocumentType} onChange={(e) => update("defaultDocumentType", e.target.value as Settings["defaultDocumentType"])}><option value="A">Factura A</option><option value="B">Factura B</option><option value="C">Factura C</option></select></Field>
        <Field label="Ambiente"><select className="field" value={settings.environment} onChange={(e) => update("environment", e.target.value as Settings["environment"])}><option value="SIMULATION">Simulación local - sin conexión a ARCA</option><option value="HOMOLOGATION">Homologación oficial de ARCA</option><option value="PRODUCTION">Producción - bloqueada hasta aprobar pruebas</option></select></Field>
      </div>
      <div className="mt-5 rounded-xl border border-[#5a4d34] bg-[#30291d] p-3 text-xs text-[#d4c39d]"><div className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{settings.environment === "SIMULATION" ? "Los comprobantes simulados tienen numeración y CAE ficticios, y se imprimen marcados SIN VALIDEZ FISCAL. No se transmite información a ARCA." : "El certificado y la clave privada no se guardan en esta pantalla. Se instalan de forma protegida en la computadora servidor."}</p></div></div>
      {message && <p className={`mt-4 text-sm font-semibold ${message.includes("guardada") ? "text-mint" : "text-danger"}`}>{message}</p>}
      <div className="mt-5 flex justify-end"><button className="button-primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Guardar configuración</button></div>
    </section>
  </div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label><span className="mb-1.5 block text-xs font-bold text-[#999]">{label}</span>{children}</label>; }
function Status({ icon: Icon, title, text, ok }: { icon: typeof Landmark; title: string; text: string; ok: boolean }) { return <div className="rounded-2xl border border-line bg-panel p-4"><Icon className={`mb-3 h-5 w-5 ${ok ? "text-mint" : "text-[#777]"}`} /><p className="text-xs font-bold text-[#888]">{title}</p><p className="mt-1 font-black">{text}</p></div>; }
