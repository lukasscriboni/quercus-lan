import { KitchenTicketStatus, OrderItemStatus, OrderStatus, PaymentStatus, Prisma, PurchaseOrderStatus } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { classifyPaymentMethod } from "@/lib/sales-report";

const schema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.REPORTS_VIEW);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const parsed = schema.safeParse({ from: url.searchParams.get("from"), to: url.searchParams.get("to") });
  if (!parsed.success) return Response.json({ error: "Seleccioná un rango de fechas válido" }, { status: 400 });
  const from = new Date(`${parsed.data.from}T00:00:00.000-03:00`);
  const to = new Date(`${parsed.data.to}T23:59:59.999-03:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    return Response.json({ error: "La fecha desde debe ser anterior o igual a la fecha hasta" }, { status: 400 });
  }

  const delayedSince = new Date(Date.now() - 15 * 60_000);
  const overduePurchaseSince = new Date(Date.now() - 3 * 86_400_000);
  const [reports, payments, accountCounts, alertProducts, overduePurchases, delayedTickets] = await Promise.all([db.salesReport.findMany({
    where: { branch: { organizationId: auth.user.organizationId }, periodEnd: { gte: from, lte: to } },
    orderBy: { periodEnd: "desc" },
    take: 1000,
    select: {
      id: true,
      periodStart: true,
      periodEnd: true,
      cashTotal: true,
      virtualTotal: true,
      grandTotal: true,
      expectedCash: true,
      declaredCash: true,
      declaredVirtual: true,
      cashDifference: true,
      virtualDifference: true,
      totalDifference: true,
      saleCount: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      createdBy: { select: { id: true, displayName: true } },
      cashShift: { select: { id: true, cashRegister: { select: { id: true, name: true } } } },
    },
  }), db.payment.findMany({
    where: { status: PaymentStatus.COMPLETED, createdAt: { gte: from, lte: to }, order: { branch: { organizationId: auth.user.organizationId } } },
    orderBy: { createdAt: "desc" },
    take: 5000,
    select: {
      id: true,
      amount: true,
      createdAt: true,
      paymentMethod: { select: { id: true, name: true } },
      order: {
        select: {
          id: true,
          number: true,
          type: true,
          subtotal: true,
          discount: true,
          total: true,
          tax: true,
          guestCount: true,
          notes: true,
          diningTable: { select: { name: true } },
          openedBy: { select: { displayName: true } },
          fiscalDocument: { select: { id: true, status: true, documentType: true, number: true, taxAmount: true, totalAmount: true } },
          items: {
            where: { status: { not: OrderItemStatus.CANCELLED } },
            orderBy: { createdAt: "asc" },
            select: { id: true, productId: true, nameSnapshot: true, quantity: true, unitPrice: true, total: true, product: { select: { category: { select: { id: true, name: true } } } } },
          },
        },
      },
    },
  }),
  Promise.all([
    db.order.count({ where: { branch: { organizationId: auth.user.organizationId }, status: OrderStatus.OPEN } }),
    db.order.count({ where: { branch: { organizationId: auth.user.organizationId }, status: OrderStatus.BILL_REQUESTED } }),
    db.order.count({ where: { branch: { organizationId: auth.user.organizationId }, status: OrderStatus.PAID, closedAt: { gte: from, lte: to } } }),
  ]),
  db.product.findMany({
    where: { organizationId: auth.user.organizationId, isActive: true },
    select: {
      id: true, name: true, price: true, cost: true, supplierId: true,
      stocks: { select: { quantity: true, minimum: true, ideal: true, suggestedOrderQty: true } },
      stockMovements: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      orderItems: { where: { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) }, status: { not: OrderItemStatus.CANCELLED }, order: { status: OrderStatus.PAID } }, select: { quantity: true } },
    },
  }),
  db.purchaseOrder.findMany({
    where: { branch: { organizationId: auth.user.organizationId }, status: { in: [PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.ORDERED, PurchaseOrderStatus.PARTIALLY_RECEIVED] }, createdAt: { lt: overduePurchaseSince } },
    orderBy: { createdAt: "asc" }, take: 20, select: { id: true, number: true, status: true, createdAt: true, supplier: { select: { name: true } } },
  }),
  db.kitchenTicket.findMany({
    where: { order: { branch: { organizationId: auth.user.organizationId } }, status: KitchenTicketStatus.NEW, createdAt: { lt: delayedSince } },
    orderBy: { createdAt: "asc" }, take: 20, select: { id: true, number: true, createdAt: true, kitchenStation: { select: { name: true } }, order: { select: { number: true, diningTable: { select: { name: true } } } } },
  })]);
  const totals = payments.reduce((summary, payment) => {
    const category = classifyPaymentMethod(payment.paymentMethod.name);
    if (category === "CASH") summary.cash = summary.cash.add(payment.amount);
    else summary.virtual = summary.virtual.add(payment.amount);
    summary.grand = summary.grand.add(payment.amount);
    summary.orderIds.add(payment.order.id);
    return summary;
  }, { cash: new Prisma.Decimal(0), virtual: new Prisma.Decimal(0), grand: new Prisma.Decimal(0), orderIds: new Set<string>() });
  const rangeDays = Math.max(1, Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1);
  const registryTotal = payments.reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0));
  const registryUnits = payments.reduce((sum, payment) => payment.order.items.reduce((itemSum, item) => itemSum.add(item.quantity), sum), new Prisma.Decimal(0));
  const weekFactor = new Prisma.Decimal(7).div(rangeDays);
  const yearFactor = new Prisma.Decimal(365).div(rangeDays);
  const paidOrders = Array.from(new Map(payments.map((payment) => [payment.order.id, payment.order])).values());
  const productSummary = new Map<string, { productId: string; name: string; units: Prisma.Decimal; amount: Prisma.Decimal; saleIds: Set<string> }>();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const current = productSummary.get(item.productId) ?? { productId: item.productId, name: item.nameSnapshot, units: new Prisma.Decimal(0), amount: new Prisma.Decimal(0), saleIds: new Set<string>() };
      current.units = current.units.add(item.quantity);
      current.amount = current.amount.add(item.total);
      current.saleIds.add(order.id);
      productSummary.set(item.productId, current);
    }
  }

  const categorySummary = new Map<string, { id: string; name: string; units: Prisma.Decimal; amount: Prisma.Decimal }>();
  const employeeSummary = new Map<string, { name: string; sales: number; amount: Prisma.Decimal }>();
  const sourceSummary = { table: { sales: 0, amount: new Prisma.Decimal(0) }, counter: { sales: 0, amount: new Prisma.Decimal(0) } };
  let tableGuests = 0;
  let tableAmount = new Prisma.Decimal(0);
  for (const order of paidOrders) {
    const employee = employeeSummary.get(order.openedBy.displayName) ?? { name: order.openedBy.displayName, sales: 0, amount: new Prisma.Decimal(0) };
    employee.sales += 1; employee.amount = employee.amount.add(order.total); employeeSummary.set(employee.name, employee);
    const source = order.type === "TABLE" ? sourceSummary.table : sourceSummary.counter;
    source.sales += 1; source.amount = source.amount.add(order.total);
    if (order.type === "TABLE") { tableGuests += Math.max(1, order.guestCount); tableAmount = tableAmount.add(order.total); }
    for (const item of order.items) {
      const category = item.product.category ?? { id: "UNCATEGORIZED", name: "Sin categoría" };
      const current = categorySummary.get(category.id) ?? { ...category, units: new Prisma.Decimal(0), amount: new Prisma.Decimal(0) };
      current.units = current.units.add(item.quantity); current.amount = current.amount.add(item.total); categorySummary.set(category.id, current);
    }
  }
  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, sales: 0, amount: new Prisma.Decimal(0) }));
  const weekdayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const byWeekday = weekdayNames.map((name, day) => ({ day, name, sales: 0, amount: new Prisma.Decimal(0) }));
  const paymentMethodSummary = new Map<string, { id: string; name: string; sales: number; amount: Prisma.Decimal }>();
  for (const payment of payments) {
    const local = new Date(payment.createdAt.getTime() - 3 * 60 * 60_000);
    const hour = local.getUTCHours(); const weekday = local.getUTCDay();
    byHour[hour].sales += 1; byHour[hour].amount = byHour[hour].amount.add(payment.amount);
    byWeekday[weekday].sales += 1; byWeekday[weekday].amount = byWeekday[weekday].amount.add(payment.amount);
    const method = paymentMethodSummary.get(payment.paymentMethod.id) ?? { ...payment.paymentMethod, sales: 0, amount: new Prisma.Decimal(0) };
    method.sales += 1; method.amount = method.amount.add(payment.amount); paymentMethodSummary.set(method.id, method);
  }
  const fiscalOrders = paidOrders.filter((order) => order.fiscalDocument);
  const fiscalTax = fiscalOrders.reduce((sum, order) => sum.add(order.fiscalDocument?.taxAmount ?? 0), new Prisma.Decimal(0));
  const [openAccounts, billRequestedAccounts, paidAccounts] = accountCounts;
  const productAlerts = alertProducts.flatMap((product) => {
    const stock = product.stocks.reduce((sum, row) => sum + Number(row.quantity), 0);
    const minimum = product.stocks.reduce((sum, row) => sum + Number(row.minimum), 0);
    const ideal = product.stocks.reduce((sum, row) => sum + Number(row.ideal), 0);
    const suggested = product.stocks.reduce((sum, row) => sum + Number(row.suggestedOrderQty), 0);
    const sold30 = product.orderItems.reduce((sum, item) => sum + Number(item.quantity), 0);
    const lastMovementAt = product.stockMovements[0]?.createdAt ?? null;
    const inactiveDays = lastMovementAt ? Math.floor((Date.now() - lastMovementAt.getTime()) / 86_400_000) : null;
    const days = sold30 > 0 ? Math.max(0, Math.floor(stock / (sold30 / 30))) : null;
    const alerts: { type: string; severity: "HIGH" | "MEDIUM"; productId: string; label: string; detail: string }[] = [];
    if (minimum > 0 && stock <= minimum) alerts.push({ type: "CRITICAL_STOCK", severity: "HIGH", productId: product.id, label: product.name, detail: `Stock ${stock.toLocaleString("es-AR")} · mínimo ${minimum.toLocaleString("es-AR")}` });
    if (!product.supplierId && sold30 > 0) alerts.push({ type: "NO_SUPPLIER", severity: "MEDIUM", productId: product.id, label: product.name, detail: "Se vendió recientemente y no tiene proveedor principal" });
    if (Number(product.cost) > 0 && Number(product.cost) > Number(product.price)) alerts.push({ type: "COST_ABOVE_PRICE", severity: "HIGH", productId: product.id, label: product.name, detail: "El costo supera al precio de venta" });
    else if (Number(product.cost) > 0 && Number(product.price) > 0 && ((Number(product.price) - Number(product.cost)) / Number(product.price)) * 100 < 20) alerts.push({ type: "LOW_MARGIN", severity: "MEDIUM", productId: product.id, label: product.name, detail: "Margen menor al 20 %" });
    if (days !== null && days <= 7 && stock > minimum) alerts.push({ type: "FAST_DEPLETION", severity: "MEDIUM", productId: product.id, label: product.name, detail: `${days} días estimados · ideal ${ideal.toLocaleString("es-AR")} · sugerido ${suggested.toLocaleString("es-AR")}` });
    if (stock > 0 && (inactiveDays === null || inactiveDays >= 90)) alerts.push({ type: "NO_MOVEMENT", severity: "MEDIUM", productId: product.id, label: product.name, detail: inactiveDays === null ? "Tiene stock pero no registra movimientos" : `Sin movimientos desde hace ${inactiveDays} días` });
    return alerts;
  });

  return Response.json({
    from: parsed.data.from,
    to: parsed.data.to,
    totals: { cash: totals.cash.toString(), virtual: totals.virtual.toString(), grand: totals.grand.toString(), sales: totals.orderIds.size },
    registry: {
      totals: {
        amount: registryTotal.toDecimalPlaces(2).toString(),
        sales: payments.length,
        units: registryUnits.toDecimalPlaces(3).toString(),
        weeklySalesAverage: new Prisma.Decimal(payments.length).mul(weekFactor).toDecimalPlaces(2).toString(),
        annualSalesAverage: new Prisma.Decimal(payments.length).mul(yearFactor).toDecimalPlaces(2).toString(),
        weeklyAmountAverage: registryTotal.mul(weekFactor).toDecimalPlaces(2).toString(),
        annualAmountAverage: registryTotal.mul(yearFactor).toDecimalPlaces(2).toString(),
        dailySalesAverage: new Prisma.Decimal(payments.length).div(rangeDays).toDecimalPlaces(2).toString(),
        dailyAmountAverage: registryTotal.div(rangeDays).toDecimalPlaces(2).toString(),
        monthlySalesAverage: new Prisma.Decimal(payments.length).mul(new Prisma.Decimal(30).div(rangeDays)).toDecimalPlaces(2).toString(),
        monthlyAmountAverage: registryTotal.mul(new Prisma.Decimal(30).div(rangeDays)).toDecimalPlaces(2).toString(),
      },
      paymentMethods: Array.from(new Map(payments.map((payment) => [payment.paymentMethod.id, payment.paymentMethod])).values()),
      products: Array.from(productSummary.values()).map((product) => ({
        productId: product.productId,
        name: product.name,
        units: product.units.toDecimalPlaces(3).toString(),
        amount: product.amount.toDecimalPlaces(2).toString(),
        sales: product.saleIds.size,
        weeklyUnitsAverage: product.units.mul(weekFactor).toDecimalPlaces(2).toString(),
        annualUnitsAverage: product.units.mul(yearFactor).toDecimalPlaces(2).toString(),
      })).sort((first, second) => Number(second.units) - Number(first.units)),
      sales: payments.map((payment) => ({
        paymentId: payment.id,
        orderId: payment.order.id,
        orderNumber: payment.order.number,
        source: payment.order.diningTable?.name ?? (payment.order.type === "COUNTER" ? "Venta directa" : "Pedido sin mesa"),
        openedBy: payment.order.openedBy.displayName,
        paymentMethodId: payment.paymentMethod.id,
        paymentMethod: payment.paymentMethod.name,
        category: classifyPaymentMethod(payment.paymentMethod.name),
        amount: payment.amount.toString(),
        subtotal: payment.order.subtotal.toString(),
        discount: payment.order.discount.toString(),
        total: payment.order.total.toString(),
        notes: payment.order.notes,
        paidAt: payment.createdAt,
        items: payment.order.items.map((item) => ({ id: item.id, productId: item.productId, name: item.nameSnapshot, quantity: item.quantity.toString(), unitPrice: item.unitPrice.toString(), total: item.total.toString() })),
      })),
      analytics: {
        categories: Array.from(categorySummary.values()).map((row) => ({ ...row, units: row.units.toString(), amount: row.amount.toString() })).sort((a, b) => Number(b.amount) - Number(a.amount)),
        byHour: byHour.map((row) => ({ ...row, amount: row.amount.toString() })),
        byWeekday: byWeekday.map((row) => ({ ...row, amount: row.amount.toString() })),
        sources: { table: { sales: sourceSummary.table.sales, amount: sourceSummary.table.amount.toString() }, counter: { sales: sourceSummary.counter.sales, amount: sourceSummary.counter.amount.toString() } },
        averagePerGuest: tableGuests ? tableAmount.div(tableGuests).toDecimalPlaces(2).toString() : "0",
        employees: Array.from(employeeSummary.values()).map((row) => ({ ...row, amount: row.amount.toString() })).sort((a, b) => Number(b.amount) - Number(a.amount)),
        paymentMethods: Array.from(paymentMethodSummary.values()).map((row) => ({ ...row, amount: row.amount.toString() })).sort((a, b) => Number(b.amount) - Number(a.amount)),
        fiscal: { issued: fiscalOrders.length, tax: fiscalTax.toString(), total: fiscalOrders.reduce((sum, order) => sum.add(order.fiscalDocument?.totalAmount ?? 0), new Prisma.Decimal(0)).toString() },
        accounts: { open: openAccounts, billRequested: billRequestedAccounts, paid: paidAccounts },
      },
    },
    alerts: {
      products: productAlerts,
      overduePurchases: overduePurchases.map((order) => ({ ...order, ageDays: Math.floor((Date.now() - order.createdAt.getTime()) / 86_400_000) })),
      delayedTickets: delayedTickets.map((ticket) => ({ ...ticket, delayMinutes: Math.floor((Date.now() - ticket.createdAt.getTime()) / 60_000) })),
    },
    reports: reports.map((report) => ({
      id: report.id,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      cashTotal: report.cashTotal.toString(),
      virtualTotal: report.virtualTotal.toString(),
      grandTotal: report.grandTotal.toString(),
      expectedCash: report.expectedCash?.toString() ?? null,
      declaredCash: report.declaredCash?.toString() ?? null,
      declaredVirtual: report.declaredVirtual?.toString() ?? null,
      cashDifference: report.cashDifference?.toString() ?? null,
      virtualDifference: report.virtualDifference?.toString() ?? null,
      totalDifference: report.totalDifference?.toString() ?? null,
      saleCount: report.saleCount,
      createdAt: report.createdAt,
      branch: report.branch,
      createdBy: report.createdBy,
      shift: { id: report.cashShift.id, register: report.cashShift.cashRegister },
    })),
  });
}
