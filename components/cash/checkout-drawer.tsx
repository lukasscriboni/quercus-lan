"use client";

import { Banknote, Eye, FileBadge2, LoaderCircle, Printer, ReceiptText, Tag, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MoneyInput } from "@/components/money-input";
import type { DiscountType } from "@/lib/discount";
import { groupSaleLines } from "@/lib/order-item-summary";

export type ReceiptMode = "NONE" | "PREVIEW" | "PRINT";
export type CheckoutResult = { receiptId: string };

type PaymentMethod = { id: string; name: string };
type CheckoutItem = { id: string; productId?: string; name: string; quantity: number; total: number };
export type CheckoutInput = {
  paymentMethodId: string;
  discountType: DiscountType;
  discountValue: number;
  receiptMode: ReceiptMode;
  fiscal: { issueInvoice: boolean; receiverDocumentType: string; receiverDocumentNumber: string; receiverName: string; receiverTaxCondition: string };
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export function CheckoutDrawer({
  title,
  subtitle,
  subtotal,
  methods,
  items,
  close,
  confirm,
}: {
  title: string;
  subtitle?: string;
  subtotal: number;
  methods: PaymentMethod[];
  items?: CheckoutItem[];
  close: () => void;
  confirm: (input: CheckoutInput) => Promise<CheckoutResult>;
}) {
  const [paymentMethodId, setPaymentMethodId] = useState(methods.find((method) => method.name === "Efectivo")?.id ?? methods[0]?.id ?? "");
  const [discountType, setDiscountType] = useState<DiscountType>("NONE");
  const [discountValue, setDiscountValue] = useState("");
  const [receiptMode, setReceiptMode] = useState<ReceiptMode>("NONE");
  const [invoiceMode, setInvoiceMode] = useState<ReceiptMode>("NONE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fiscalStatus, setFiscalStatus] = useState<{ enabled: boolean; ready: boolean; environment: string } | null>(null);
  const [issueInvoice, setIssueInvoice] = useState(false);
  const [receiverDocumentType, setReceiverDocumentType] = useState("DNI");
  const [receiverDocumentNumber, setReceiverDocumentNumber] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [receiverTaxCondition, setReceiverTaxCondition] = useState("CONSUMIDOR_FINAL");
  const displayItems = useMemo(() => groupSaleLines(items ?? []), [items]);

  useEffect(() => { void fetch("/api/fiscal/status", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((payload) => payload && setFiscalStatus(payload)).catch(() => undefined); }, []);

  const totals = useMemo(() => {
    const value = Math.max(0, Number(discountValue) || 0);
    if (discountType === "NONE") return { discount: 0, total: subtotal };
    const rawDiscount = discountType === "PERCENT" ? subtotal * Math.min(value, 100) / 100 : Math.min(value, subtotal);
    const total = Math.floor(Math.max(0, Math.round((subtotal - rawDiscount) * 100) / 100) / 100) * 100;
    return { discount: subtotal - total, total };
  }, [discountType, discountValue, subtotal]);

  const submit = useCallback(async () => {
    if (!paymentMethodId) return;
    // Browsers commonly allow only one new tab per user action. Reserve that
    // tab for the fiscal invoice first, because it used to be the second popup
    // and was silently blocked whenever both documents were requested.
    const invoiceWindow = !issueInvoice || invoiceMode === "NONE" ? null : window.open("", "_blank");
    const receiptWindow = receiptMode === "NONE" ? null : window.open("", "_blank");
    setBusy(true); setError("");
    try {
      const result = await confirm({
        paymentMethodId,
        discountType,
        discountValue: discountType === "NONE" ? 0 : Math.max(0, Number(discountValue) || 0),
        receiptMode,
        fiscal: { issueInvoice, receiverDocumentType, receiverDocumentNumber, receiverName, receiverTaxCondition },
      });
      const receiptUrl = receiptMode === "NONE" ? null : `/receipt/${result.receiptId}${receiptMode === "PRINT" ? "?print=1" : ""}`;
      const invoiceUrl = !issueInvoice || invoiceMode === "NONE" ? null : `/invoice/${result.receiptId}${invoiceMode === "PRINT" ? "?print=1" : ""}`;

      if (receiptUrl && receiptWindow) receiptWindow.location.href = receiptUrl;
      if (issueInvoice && invoiceMode !== "NONE") {
        if (invoiceWindow) invoiceWindow.location.href = invoiceUrl!;
      }

      // Never fail silently when popups are disabled. If one document could
      // not reserve a tab, show it in the current tab after completing payment.
      // With both blocked, the invoice takes priority and remains recoverable.
      const blockedDocumentUrl = (!invoiceWindow && invoiceUrl) || (!receiptWindow && receiptUrl);
      if (blockedDocumentUrl) window.location.assign(blockedDocumentUrl);
    } catch (caught) {
      receiptWindow?.close();
      invoiceWindow?.close();
      setError(caught instanceof Error ? caught.message : "No se pudo completar el cobro");
    } finally { setBusy(false); }
  }, [confirm, discountType, discountValue, invoiceMode, issueInvoice, paymentMethodId, receiptMode, receiverDocumentNumber, receiverDocumentType, receiverName, receiverTaxCondition]);

  useEffect(() => {
    function handleConfirmShortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "c" || !event.ctrlKey || !event.shiftKey || event.altKey || event.repeat) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (!busy && paymentMethodId) void submit();
    }

    window.addEventListener("keydown", handleConfirmShortcut, true);
    return () => window.removeEventListener("keydown", handleConfirmShortcut, true);
  }, [busy, paymentMethodId, submit]);

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-4 backdrop-blur-[2px] sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
      <aside role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="relative flex max-h-[calc(100vh-2rem)] w-full max-w-[820px] flex-col overflow-hidden rounded-2xl border border-line bg-[#101010] shadow-2xl sm:max-h-[calc(100vh-3rem)]">
        <header className="flex items-start gap-3 border-b border-line p-5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber/10 text-amber"><Banknote className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><p className="eyebrow mb-1">Confirmación de cobro</p><h2 id="checkout-title" className="truncate text-xl font-black">{title}</h2>{subtitle && <p className="mt-1 text-xs text-[#888888]">{subtitle}</p>}</div>
          <button type="button" disabled={busy} onClick={close} className="rounded-xl border border-line p-2.5 text-[#929292] hover:text-cream disabled:opacity-40"><X className="h-4 w-4" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {displayItems.length > 0 && <section><p className="mb-2 text-[10px] font-bold uppercase tracking-[.15em] text-[#787878]">Detalle</p><div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-line bg-ink p-3">{displayItems.map((item) => <div key={item.id} className="flex items-start justify-between gap-3 py-1.5 text-sm"><p className="min-w-0 truncate"><span className="mr-2 font-black text-amber">{item.quantity}×</span>{item.name}</p><p className="shrink-0 font-bold">{money.format(item.total)}</p></div>)}</div></section>}

          <section>
            <div className="mb-2 flex items-center gap-2"><Tag className="h-4 w-4 text-mint" /><p className="text-sm font-black">Descuento</p></div>
            <div className="grid grid-cols-3 gap-2">{(["NONE", "PERCENT", "FIXED"] as DiscountType[]).map((type) => <button type="button" key={type} disabled={busy} onClick={() => { setDiscountType(type); if (type === "NONE") setDiscountValue(""); }} className={`rounded-xl border px-2 py-2.5 text-xs font-bold transition ${discountType === type ? "border-amber bg-amber/10 text-amber" : "border-line bg-ink text-[#949494]"}`}>{type === "NONE" ? "Sin descuento" : type === "PERCENT" ? "Porcentaje" : "Importe fijo"}</button>)}</div>
            {discountType !== "NONE" && <label className="mt-3 block"><span className="mb-1.5 block text-xs font-semibold text-[#989898]">{discountType === "PERCENT" ? "Porcentaje de descuento" : "Importe a descontar"}</span>{discountType === "PERCENT" ? <div className="relative"><input autoFocus type="number" min="0" max="100" step="0.01" className="field pr-12" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} placeholder="0" /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 select-none text-xs font-bold text-[#787878]">%</span></div> : <MoneyInput autoFocus min="0" max={subtotal} step="0.01" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} placeholder="0" />}</label>}
          </section>

          <section><label><span className="mb-2 block text-sm font-black">Medio de pago</span><select className="field" disabled={busy} value={paymentMethodId} onChange={(event) => setPaymentMethodId(event.target.value)}>{methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label></section>

          {fiscalStatus?.enabled && <section className="rounded-xl border border-line bg-ink p-4">
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1" checked={issueInvoice} disabled={!fiscalStatus.ready || busy} onChange={(event) => { setIssueInvoice(event.target.checked); if (!event.target.checked) setInvoiceMode("NONE"); }} /><span><span className="flex items-center gap-2 text-sm font-black"><FileBadge2 className="h-4 w-4 text-mint" />{fiscalStatus.environment === "SIMULATION" ? "Generar factura de prueba" : "Emitir factura electrónica"}</span><span className="mt-1 block text-[11px] text-[#818181]">{fiscalStatus.ready ? fiscalStatus.environment === "SIMULATION" ? "Simulador local · sin validez fiscal" : `ARCA · ${fiscalStatus.environment === "HOMOLOGATION" ? "entorno de homologación" : "producción"}` : fiscalStatus.environment === "SIMULATION" ? "Falta guardar los datos fiscales de prueba" : "Falta completar la configuración o instalar el certificado ARCA"}</span></span></label>
            {issueInvoice && <><div className="mt-4 grid gap-3 sm:grid-cols-2"><label><span className="mb-1 block text-[11px] font-bold text-[#888]">Documento</span><select className="field" value={receiverDocumentType} onChange={(e) => setReceiverDocumentType(e.target.value)}><option value="DNI">DNI</option><option value="CUIT">CUIT</option></select></label><label><span className="mb-1 block text-[11px] font-bold text-[#888]">Número</span><input className="field" inputMode="numeric" value={receiverDocumentNumber} onChange={(e) => setReceiverDocumentNumber(e.target.value)} placeholder="Opcional para consumidor final" /></label><label><span className="mb-1 block text-[11px] font-bold text-[#888]">Nombre o razón social</span><input className="field" value={receiverName} onChange={(e) => setReceiverName(e.target.value)} /></label><label><span className="mb-1 block text-[11px] font-bold text-[#888]">Condición fiscal</span><select className="field" value={receiverTaxCondition} onChange={(e) => setReceiverTaxCondition(e.target.value)}><option value="CONSUMIDOR_FINAL">Consumidor final</option><option value="RESPONSABLE_INSCRIPTO">Responsable inscripto</option><option value="MONOTRIBUTO">Monotributista</option><option value="EXENTO">IVA exento</option></select></label></div><div className="mt-4"><p className="mb-2 text-xs font-black">Ticket de factura</p><div className="space-y-2"><ReceiptOption active={invoiceMode === "NONE"} icon={X} title="No imprimir" description="Genera la factura sin abrir su ticket." select={() => setInvoiceMode("NONE")} /><ReceiptOption active={invoiceMode === "PREVIEW"} icon={Eye} title="Vista previa" description="Abre el ticket fiscal para revisarlo." select={() => setInvoiceMode("PREVIEW")} /><ReceiptOption active={invoiceMode === "PRINT"} icon={Printer} title="Imprimir al cobrar" description="Abre el ticket fiscal y muestra el cuadro de impresión." select={() => setInvoiceMode("PRINT")} /></div></div></>}
          </section>}

          <section>
            <div className="mb-2 flex items-center gap-2"><ReceiptText className="h-4 w-4 text-mint" /><div><p className="text-sm font-black">Ticket de consumo</p><p className="text-[10px] text-[#7f7f7f]">Detalle separado con los artículos consumidos.</p></div></div>
            <div className="space-y-2">
              <ReceiptOption active={receiptMode === "NONE"} icon={X} title="No imprimir" description="Finaliza el cobro sin abrir el recibo." select={() => setReceiptMode("NONE")} />
              <ReceiptOption active={receiptMode === "PREVIEW"} icon={Eye} title="Vista previa" description="Abre el recibo para revisarlo o imprimirlo manualmente." select={() => setReceiptMode("PREVIEW")} />
              <ReceiptOption active={receiptMode === "PRINT"} icon={Printer} title="Imprimir al cobrar" description="Abre el recibo y muestra el cuadro de impresión." select={() => setReceiptMode("PRINT")} />
            </div>
          </section>

          {error && <div className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs font-semibold text-[#ffb4a5]">{error}</div>}
        </div>

        <footer className="border-t border-line bg-[#181818] p-5">
          <div className="space-y-2 text-sm"><div className="flex justify-between text-[#979797]"><span>Subtotal</span><span>{money.format(subtotal)}</span></div>{totals.discount > 0 && <div className="flex justify-between text-mint"><span>Descuento</span><span>− {money.format(totals.discount)}</span></div>}<div className="flex items-end justify-between border-t border-line pt-3"><span className="font-black">Total a cobrar</span><span className="text-3xl font-black text-amber">{money.format(totals.total)}</span></div></div>
          <div className="mt-4 grid grid-cols-[auto_1fr] gap-2"><button type="button" disabled={busy} onClick={close} className="button-secondary">Cancelar</button><button type="button" disabled={busy || !paymentMethodId} onClick={submit} className="button-primary">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4" />}Confirmar cobro <kbd className="rounded border border-black/20 bg-black/10 px-1.5 py-0.5 text-[10px] font-black">Ctrl ⇧ C</kbd></button></div>
        </footer>
      </aside>
    </div>
  );
}

function ReceiptOption({ active, icon: Icon, title, description, select }: { active: boolean; icon: typeof Printer; title: string; description: string; select: () => void }) {
  return <button type="button" onClick={select} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${active ? "border-amber bg-amber/10" : "border-line bg-ink hover:border-[#4e4e4e]"}`}><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active ? "bg-amber text-ink" : "bg-panel text-[#888888]"}`}><Icon className="h-4 w-4" /></span><span className="min-w-0"><span className={`block text-sm font-black ${active ? "text-amber" : "text-cream"}`}>{title}</span><span className="mt-0.5 block text-[10px] leading-relaxed text-[#787878]">{description}</span></span></button>;
}
