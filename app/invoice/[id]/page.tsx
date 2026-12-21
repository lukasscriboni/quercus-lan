import { PaymentStatus } from "@prisma/client";
import { notFound, redirect } from "next/navigation";
import { InvoiceView } from "@/components/cash/invoice-view";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.includes(PERMISSIONS.CASH_VIEW)) redirect("/");
  const { id } = await params;
  const query = await searchParams;
  const order = await db.order.findFirst({
    where: { id, branch: { organizationId: user.organizationId } },
    include: {
      fiscalDocument: true,
      branch: { include: { organization: { include: { fiscalSettings: true } } } },
      payments: { where: { status: PaymentStatus.COMPLETED }, orderBy: { createdAt: "desc" }, take: 1, include: { paymentMethod: { select: { name: true } } } },
    },
  });
  if (!order?.fiscalDocument) notFound();
  const fiscal = order.fiscalDocument;
  const settings = order.branch.organization.fiscalSettings;
  if (!settings?.legalName || !settings.taxId || !settings.taxCondition) notFound();
  return <InvoiceView autoPrint={query.print === "1"} invoice={{
    orderId: order.id,
    orderNumber: order.number,
    branchName: order.branch.name,
    branchAddress: order.branch.address,
    legalName: settings.legalName,
    taxId: settings.taxId,
    taxCondition: settings.taxCondition,
    grossIncomeNumber: settings.grossIncomeNumber,
    activityStartDate: settings.activityStartDate?.toISOString() ?? null,
    environment: fiscal.environment,
    status: fiscal.status,
    documentType: fiscal.documentType,
    pointOfSale: fiscal.pointOfSale,
    number: fiscal.number,
    receiverDocumentType: fiscal.receiverDocumentType,
    receiverDocumentNumber: fiscal.receiverDocumentNumber,
    receiverName: fiscal.receiverName,
    receiverTaxCondition: fiscal.receiverTaxCondition,
    netAmount: Number(fiscal.netAmount),
    taxAmount: Number(fiscal.taxAmount),
    totalAmount: Number(fiscal.totalAmount),
    cae: fiscal.cae,
    caeExpiresAt: fiscal.caeExpiresAt?.toISOString() ?? null,
    issuedAt: fiscal.issuedAt?.toISOString() ?? null,
    paymentMethod: order.payments[0]?.paymentMethod.name ?? "Sin especificar",
  }} />;
}
