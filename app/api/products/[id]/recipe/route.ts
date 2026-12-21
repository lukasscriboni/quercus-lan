import { Prisma, StockMode } from "@prisma/client";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { publishEvent } from "@/lib/realtime";

const schema = z.object({
  ingredients: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.coerce.number().finite().positive().max(1_000_000),
  })).max(100),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_VIEW);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const [product, products] = await Promise.all([
    db.product.findFirst({
      where: { id, organizationId: auth.user.organizationId },
      select: {
        id: true,
        stockMode: true,
        recipe: {
          select: {
            id: true,
            version: true,
            ingredients: {
              orderBy: { ingredient: { product: { name: "asc" } } },
              select: {
                quantity: true,
                unit: true,
                ingredient: { select: { product: { select: { id: true, name: true, barcode: true, unit: true } } } },
              },
            },
          },
        },
      },
    }),
    db.product.findMany({
      where: { organizationId: auth.user.organizationId, isActive: true, stockMode: StockMode.DIRECT, id: { not: id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, barcode: true, unit: true },
    }),
  ]);
  if (!product) return Response.json({ error: "Producto inexistente" }, { status: 404 });
  return Response.json({
    stockMode: product.stockMode,
    version: product.recipe?.version ?? null,
    ingredients: product.recipe?.ingredients.map((row) => ({
      productId: row.ingredient.product.id,
      name: row.ingredient.product.name,
      barcode: row.ingredient.product.barcode,
      unit: row.unit,
      quantity: row.quantity.toString(),
    })) ?? [],
    products,
  });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(PERMISSIONS.PRODUCTS_WRITE);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "Revisá los ingredientes y sus cantidades" }, { status: 400 });
  const { id } = await context.params;
  const consolidated = new Map<string, number>();
  for (const row of parsed.data.ingredients) consolidated.set(row.productId, (consolidated.get(row.productId) ?? 0) + row.quantity);
  if (consolidated.has(id)) return Response.json({ error: "Un producto no puede ser ingrediente de sí mismo" }, { status: 400 });
  try {
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id, organizationId: auth.user.organizationId }, select: { id: true, name: true, stockMode: true } });
      if (!product) throw new Error("NOT_FOUND");
      const componentIds = [...consolidated.keys()];
      const components = componentIds.length ? await tx.product.findMany({
        where: { id: { in: componentIds }, organizationId: auth.user.organizationId, isActive: true, stockMode: StockMode.DIRECT },
        select: { id: true, unit: true },
      }) : [];
      if (components.length !== componentIds.length) throw new Error("INVALID_COMPONENT");
      const componentMap = new Map(components.map((component) => [component.id, component]));
      if (componentIds.length === 0) {
        await tx.recipe.deleteMany({ where: { productId: id } });
        await tx.product.update({ where: { id }, data: { stockMode: StockMode.NONE, version: { increment: 1 } } });
      } else {
        const recipe = await tx.recipe.upsert({
          where: { productId: id },
          create: { productId: id, yield: 1 },
          update: { yield: 1, version: { increment: 1 } },
          select: { id: true },
        });
        await tx.recipeIngredient.deleteMany({ where: { recipeId: recipe.id } });
        await tx.ingredient.createMany({ data: componentIds.map((productId) => ({ productId })), skipDuplicates: true });
        const ingredientRows = await tx.ingredient.findMany({ where: { productId: { in: componentIds } }, select: { id: true, productId: true } });
        const ingredientMap = new Map(ingredientRows.map((ingredient) => [ingredient.productId, ingredient.id]));
        await tx.recipeIngredient.createMany({ data: [...consolidated.entries()].map(([productId, quantity]) => ({
          recipeId: recipe.id,
          ingredientId: ingredientMap.get(productId)!,
          quantity: new Prisma.Decimal(quantity).toDecimalPlaces(3),
          unit: componentMap.get(productId)!.unit,
        })) });
        await tx.product.update({ where: { id }, data: { stockMode: StockMode.RECIPE, version: { increment: 1 } } });
      }
      await tx.auditLog.create({ data: { organizationId: auth.user.organizationId, userId: auth.user.id, action: "PRODUCT_RECIPE_UPDATED", entityType: "Product", entityId: id, after: { ingredientCount: componentIds.length, ingredients: [...consolidated.entries()] } } });
      return { productId: id, ingredientCount: componentIds.length };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    publishEvent("products.changed", result);
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "NOT_FOUND") return Response.json({ error: "Producto inexistente" }, { status: 404 });
    if (message === "INVALID_COMPONENT") return Response.json({ error: "Todos los ingredientes deben ser productos activos con control directo de stock" }, { status: 400 });
    return Response.json({ error: "No se pudo guardar la receta" }, { status: 409 });
  }
}
