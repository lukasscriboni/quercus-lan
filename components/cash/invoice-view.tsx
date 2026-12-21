"use client";

import { ArrowLeft, Printer } from "lucide-react";
import { useEffect } from "react";

type Invoice = {
  orderId: string;
  orderNumber: number;
  branchName: string;
  branchAddress: string | null;
  legalName: string;
  taxId: string;
  taxCondition: string;
  grossIncomeNumber: string | null;
  activityStartDate: string | null;
  environment: string;
  status: string;
  documentType: string;
  pointOfSale: number;
  number: number | null;
  receiverDocumentType: string | null;
  receiverDocumentNumber: string | null;
  receiverName: string | null;
  receiverTaxCondition: string | null;
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
  cae: string | null;
  caeExpiresAt: string | null;
  issuedAt: string | null;
  paymentMethod: string;
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" });

export function InvoiceView({ invoice, autoPrint }: { invoice: Invoice; autoPrint: boolean }) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => window.print(), 300);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  function goBack() {
    if (window.opener) window.close();
    else window.history.back();
  }

  const simulated = invoice.environment === "SIMULATION";
  return <main className="receipt-screen min-h-screen bg-[#0c0c0c] px-4 py-8 text-[#171b19] sm:py-12">
    <div className="no-print mx-auto mb-4 flex w-full max-w-[420px] items-center justify-between gap-3"><button type="button" onClick={goBack} className="button-secondary"><ArrowLeft className="h-4 w-4" />Volver</button><button type="button" onClick={() => window.print()} className="button-primary"><Printer className="h-4 w-4" />Imprimir factura</button></div>
    <article className="receipt-paper mx-auto w-full max-w-[420px] bg-white px-7 py-8 text-[#171b19] shadow-2xl sm:px-9">
      {simulated && <div className="mb-5 border-2 border-[#9d3333] p-2 text-center text-xs font-black uppercase text-[#9d3333]">Simulación local · Sin validez fiscal</div>}
      <header className="border-b-2 border-dashed border-[#b8b8b8] pb-5 text-center"><p className="text-xl font-black uppercase tracking-[.08em]">{invoice.legalName}</p><p className="mt-2 text-xs font-bold">CUIT {formatTaxId(invoice.taxId)}</p><p className="mt-1 text-xs text-[#545454]">{taxConditionLabel(invoice.taxCondition)}</p>{invoice.branchAddress && <p className="mt-1 text-xs text-[#545454]">{invoice.branchAddress}</p>}<div className="mx-auto mt-4 grid h-12 w-12 place-items-center border-2 border-[#222] text-2xl font-black">{invoice.documentType}</div><p className="mt-2 text-xs font-black uppercase">Factura {invoice.documentType}</p></header>
      <section className="border-b-2 border-dashed border-[#b8b8b8] py-4 text-xs"><InvoiceLine label="Punto de venta" value={String(invoice.pointOfSale).padStart(5, "0")} /><InvoiceLine label="Comprobante" value={invoice.number ? String(invoice.number).padStart(8, "0") : "Pendiente"} strong /><InvoiceLine label="Fecha" value={dateTime.format(new Date(invoice.issuedAt ?? Date.now()))} /><InvoiceLine label="Pedido interno" value={`#${invoice.orderNumber}`} /><InvoiceLine label="Medio de pago" value={invoice.paymentMethod} /></section>
      <section className="border-b-2 border-dashed border-[#b8b8b8] py-4 text-xs"><p className="mb-3 text-[10px] font-black uppercase tracking-wider text-[#666]">Receptor</p><InvoiceLine label="Nombre" value={invoice.receiverName || "Consumidor final"} /><InvoiceLine label={invoice.receiverDocumentType || "Documento"} value={invoice.receiverDocumentNumber || "No informado"} /><InvoiceLine label="Condición fiscal" value={taxConditionLabel(invoice.receiverTaxCondition)} /></section>
      <section className="border-b-2 border-dashed border-[#b8b8b8] py-4"><div className="grid grid-cols-[1fr_auto] gap-3 text-xs"><div><p className="font-bold">Consumo gastronómico</p><p className="mt-0.5 text-[10px] text-[#6c6c6c]">Detalle en ticket de consumo separado</p></div><p className="font-bold">{money.format(invoice.totalAmount)}</p></div></section>
      <section className="space-y-2 py-4 text-xs">{invoice.taxAmount > 0 && <><InvoiceLine label="Neto gravado" value={money.format(invoice.netAmount)} /><InvoiceLine label="IVA" value={money.format(invoice.taxAmount)} /></>}<div className="mt-3 flex items-end justify-between border-t border-[#c7c7c7] pt-3"><span className="text-sm font-black uppercase">Total</span><span className="text-2xl font-black">{money.format(invoice.totalAmount)}</span></div>{invoice.cae && <InvoiceLine label={simulated ? "CAE simulado" : "CAE"} value={invoice.cae} strong />}{invoice.caeExpiresAt && <InvoiceLine label={simulated ? "Vencimiento simulado" : "Vencimiento CAE"} value={new Date(invoice.caeExpiresAt).toLocaleDateString("es-AR")} />}</section>
      <footer className="border-t-2 border-dashed border-[#b8b8b8] pt-5 text-center">{simulated ? <p className="text-[10px] font-black uppercase text-[#9d3333]">No informado a ARCA · Documento exclusivo para pruebas</p> : invoice.status === "AUTHORIZED" ? <p className="text-xs font-black">Comprobante autorizado electrónicamente</p> : <p className="text-xs font-black">Autorización fiscal pendiente</p>}<p className="mt-2 break-all text-[9px] text-[#858987]">Ref. {invoice.orderId}</p></footer>
    </article>
  </main>;
}

function InvoiceLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) { return <div className="mb-2 flex items-start justify-between gap-4 last:mb-0"><span className="text-[#636363]">{label}</span><span className={`text-right ${strong ? "font-black" : "font-semibold"}`}>{value}</span></div>; }
function formatTaxId(value: string) { return value.length === 11 ? `${value.slice(0, 2)}-${value.slice(2, 10)}-${value.slice(10)}` : value; }
function taxConditionLabel(value?: string | null) { return ({ RESPONSABLE_INSCRIPTO: "Responsable inscripto", MONOTRIBUTO: "Monotributista", EXENTO: "IVA exento", CONSUMIDOR_FINAL: "Consumidor final" } as Record<string, string>)[value ?? ""] ?? value ?? "No informada"; }
