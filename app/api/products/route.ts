import { OrderItemStatus, OrderStatus, Prisma, StockMovementType } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalizeText } from "@/lib/normalize";
import { PERMISSIONS } from "@/lib/permissions";
import { isValidProductPrice } from "@/lib/pricing-rules";
import { productSearchFilters } from "@/lib/product-search";
import { publishEvent } from "@/lib/realtime";

const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().max(80).optional().or(z.literal("")),
  barcode: z.string().trim().max(80).optional().or(z.literal("")),
  categoryId: z.string().trim().optional().or(z.literal("")),
  subcategory: z.string().trim().max(120).optional().or(z.literal("")),
  supplierId: z.string().trim().optional().or(z.literal("")),
  alternateSupplierIds: z.array(z.string().min(1)).max(20).default([]),
  kitchenStationId: z.string().trim().optional().or(z.literal("")),
  price: z.coerce.number().refine(isValidProductPrice, "El precio debe ser un múltiplo de $100"),
  cost: z.coerce.number().min(0).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(21),
  stockMode: z.enum(["NONE", "DIRECT", "RECIPE"]).default("NONE"),
  unit: z.enum(["UNIT", "GRAM", "KILOGRAM", "MILLILITER", "LITER"]).default("UNIT"),
  isActive: z.boolean().default(true),
  availability: z.enum(["ACTIVE", "TEMPORARY", "OUT_OF_SALE"]).default("ACTIVE"),
  stockMinimum: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  stockIdeal: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  suggestedOrderQty: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
});

const productInclude = {
  category: { select: { id: true, name: true } },
  kitchenStation: { select: { id: true, name: true, type: true } },
  supplier: { select: { id: true, name: true } },
  alternateSuppliers: { select: { supplier: { select: { id: true, name: true } } } },
  stocks: { select: { quantity: true, minimum: true, ideal: true, suggestedOrderQty: true, warehouseId: true } },
} as const;

async function withProductMetrics<T extends { id: string; stocks: { quantity: Prisma.Decimal }[] }>(products: T[]) {
  if (!products.length) return products;
  const ids = products.map((product) => product.id);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const [lastEntries, lastSales, recentSales] = await Promise.all([
    db.stockMovement.findMany({
      where: { productId: { in: ids }, type: { in: [StockMovementType.INITIAL_IMPORT, StockMovementType.PURCHASE, StockMovementType.ENTRY, StockMovementType.TRANSFER_IN] } },
      orderBy: { createdAt: "desc" },
      distinct: ["productId"],
      select: { productId: true, createdAt: true },
    }),
    db.orderItem.findMany({
      where: { productId: { in: ids }, status: { not: OrderItemStatus.CANCELLED }, order: { status: OrderStatus.PAID } },
      orderBy: { createdAt: "desc" },
      distinct: ["productId"],
      select: { productId: true, createdAt: true },
    }),
    db.orderItem.groupBy({
      by: ["productId"],
      where: { productId: { in: ids }, createdAt: { gte: thirtyDaysAgo }, status: { not: OrderItemStatus.CANCELLED }, order: { status: OrderStatus.PAID } },
      _sum: { quantity: true },
    }),
  ]);
  const entryByProduct = new Map(lastEntries.map((row) => [row.productId, row.createdAt]));
  const saleByProduct = new Map(lastSales.map((row) => [row.productId, row.createdAt]));
  const recentUnitsByProduct = new Map(recentSales.map((row) => [row.productId, Number(row._sum.quantity ?? 0)]));
  return products.map((product) => {
    const available = product.stocks.reduce((sum, stock) => sum + Number(stock.quantity), 0);
    const dailyConsumption = (recentUnitsByProduct.get(product.id) ?? 0) / 30;
    return {
      ...product,
      metrics: {
        stockAvailable: available.toString(),
        lastEntryAt: entryByProduct.get(product.id) ?? null,
        lastSaleAt: saleByProduct.get(product.id) ?? null,
        estimatedDaysRemaining: dailyConsumption > 0 ? Math.max(0, Math.floor(available / dailyConsumption)) : null,
        averageDailyConsumption: dailyConsumption.toFixed(3),
      },
    };
  });
}

export async function GET(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_VIEW);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize") ?? 30)));
  const q = url.searchParams.get("q")?.trim();
  const searchMode = url.searchParams.get("searchMode") === "barcode" ? "barcode" : "name";
  const categoryId = url.searchParams.get("categoryId")?.trim();
  const supplierId = url.searchParams.get("supplierId")?.trim();
  const includeInactive = url.searchParams.get("includeInactive") === "1";
  const parsedSort = z.enum(["name", "stock", "price", "sku"]).safeParse(url.searchParams.get("sortBy"));
  const parsedDirection = z.enum(["asc", "desc"]).safeParse(url.searchParams.get("sortDirection"));
  const sortBy = parsedSort.success ? parsedSort.data : "name";
  const sortDirection = parsedDirection.success ? parsedDirection.data : "asc";
  const combinedFilters: Prisma.ProductWhereInput[] = productSearchFilters(q, searchMode);
  if (supplierId && supplierId !== "UNASSIGNED") {
    combinedFilters.push({ OR: [{ supplierId }, { alternateSuppliers: { some: { supplierId } } }, { stockMovements: { some: { referenceType: "SUPPLIER", referenceId: supplierId } } }] });
  }
  const where: Prisma.ProductWhereInput = {
    organizationId: auth.user.organizationId,
    ...(!includeInactive ? { isActive: true } : {}),
    ...(categoryId === "UNCATEGORIZED" ? { categoryId: null } : categoryId ? { categoryId } : {}),
    ...(supplierId === "UNASSIGNED"
      ? { supplierId: null, alternateSuppliers: { none: {} }, stockMovements: { none: { referenceType: "SUPPLIER" } } }
      : {}),
    ...(combinedFilters.length ? { AND: combinedFilters } : {}),
  };
  if (sortBy === "stock") {
    const stockRows = await db.product.findMany({
      where,
      select: { id: true, name: true, stocks: { select: { quantity: true } } },
    });
    const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
    stockRows.sort((first, second) => {
      const firstStock = first.stocks.reduce((sum, row) => sum + Number(row.quantity), 0);
      const secondStock = second.stocks.reduce((sum, row) => sum + Number(row.quantity), 0);
      const difference = firstStock - secondStock;
      if (difference !== 0) return sortDirection === "asc" ? difference : -difference;
      return collator.compare(first.name, second.name);
    });
    const total = stockRows.length;
    const pageIds = stockRows.slice((page - 1) * pageSize, page * pageSize).map((product) => product.id);
    const pageProducts = pageIds.length ? await db.product.findMany({ where: { id: { in: pageIds } }, include: productInclude }) : [];
    const productsById = new Map(pageProducts.map((product) => [product.id, product]));
    const products = pageIds.flatMap((id) => { const product = productsById.get(id); return product ? [product] : []; });
    return Response.json({ products: await withProductMetrics(products), pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput[] = sortBy === "price"
    ? [{ price: sortDirection }, { normalizedName: "asc" }]
    : sortBy === "sku"
      ? [{ normalizedSku: { sort: sortDirection, nulls: "last" } }, { normalizedName: "asc" }]
      : [{ normalizedName: sortDirection }, { id: "asc" }];
  const [products, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: productInclude,
    }),
    db.product.count({ where }),
  ]);
  return Response.json({ products: await withProductMetrics(products), pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}

export async function POST(request: Request) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = productSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues.find((issue) => issue.path[0] === "price")?.message ?? "Revisá los datos del producto", details: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  try {
    if (data.kitchenStationId) {
      const station = await db.kitchenStation.findFirst({ where: { id: data.kitchenStationId, branch: { organizationId: auth.user.organizationId }, isActive: true } });
      if (!station) return Response.json({ error: "La estación de comanda no es válida" }, { status: 400 });
    }
    const supplierIds = Array.from(new Set([data.supplierId, ...data.alternateSupplierIds].filter(Boolean))) as string[];
    if (supplierIds.length) {
      const validSuppliers = await db.supplier.count({ where: { id: { in: supplierIds }, organizationId: auth.user.organizationId, isActive: true } });
      if (validSuppliers !== supplierIds.length) return Response.json({ error: "Hay proveedores seleccionados que ya no están disponibles" }, { status: 400 });
    }
    const warehouse = await db.warehouse.findFirst({ where: { branch: { organizationId: auth.user.organizationId }, isActive: true }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
    const product = await db.product.create({
      data: {
        organizationId: auth.user.organizationId,
        name: data.name,
        normalizedName: normalizeText(data.name),
        sku: data.sku || null,
        normalizedSku: data.sku ? normalizeText(data.sku) : null,
        barcode: data.barcode || null,
        categoryId: data.categoryId || null,
        subcategory: data.subcategory || null,
        supplierId: data.supplierId || null,
        alternateSuppliers: { create: data.alternateSupplierIds.filter((id) => id !== data.supplierId).map((supplierId) => ({ supplierId })) },
        kitchenStationId: data.kitchenStationId || null,
        price: data.price,
        cost: data.cost,
        taxRate: data.taxRate,
        stockMode: data.stockMode,
        unit: data.unit,
        availability: data.availability,
        isActive: data.availability !== "OUT_OF_SALE" && data.isActive,
        ...(warehouse ? { stocks: { create: { warehouseId: warehouse.id, minimum: data.stockMinimum, ideal: data.stockIdeal, suggestedOrderQty: data.suggestedOrderQty } } } : {}),
      },
      include: productInclude,
    });
    await db.auditLog.create({
      data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_CREATED", entityType: "Product", entityId: product.id, after: { name: product.name, sku: product.sku } },
    });
    publishEvent("products.changed", { productId: product.id });
    return Response.json({ product }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("Unique constraint") ? "Ya existe un producto con ese SKU" : "No se pudo crear el producto";
    return Response.json({ error: message }, { status: 409 });
  }
}
