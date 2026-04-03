import { swagger } from "@elysiajs/swagger"
import { Elysia, t } from "elysia"
import { PrismaClient } from "@prisma/client"

const db = new PrismaClient()

const app = new Elysia()

.use(swagger({
  path: "/docs",
  documentation: {
    info: { title: "Inventory Management API", version: "1.0.0" }
  }
}))

  .get("/inventory", async ({ query }) => {
    const isLowStock = query.low_stock === "true"
    const products = await db.product.findMany({
      where: isLowStock ? { quantity: { lte: 10 } } : undefined,
      orderBy: { name: "asc" },
    })
    return {
      success: true,
      filter: isLowStock ? "low_stock" : "all",
      count: products.length,
      data: products,
    }
  }, {
    query: t.Object({
      low_stock: t.Optional(t.String()),
    }),
  })

  .post("/inventory", async ({ body, set }) => {
    const existing = await db.product.findUnique({
      where: { sku: body.sku },
    })
    if (existing) {
      set.status = 409
      return { success: false, message: `SKU "${body.sku}" มีในระบบแล้ว` }
    }
    const product = await db.product.create({
      data: {
        name:     body.name,
        sku:      body.sku,
        quantity: body.quantity ?? 0,
        zone:     body.zone,
      },
    })
    set.status = 201
    return { success: true, message: "เพิ่มสินค้าสำเร็จ", data: product }
  }, {
    body: t.Object({
      name:     t.String({ minLength: 1 }),
      sku:      t.String({ minLength: 1 }),
      zone:     t.String({ minLength: 1 }),
      quantity: t.Optional(t.Number({ minimum: 0, default: 0 })),
    }),
  })

  .patch("/inventory/:id/adjust", async ({ params, body, set }) => {
    const product = await db.product.findUnique({
      where: { id: params.id },
    })
    if (!product) {
      set.status = 404
      return { success: false, message: "ไม่พบสินค้า ID นี้" }
    }
    const newQty = product.quantity + body.change
    if (newQty < 0) {
      set.status = 400
      return {
        success: false,
        message: `สต็อกไม่พอ มีแค่ ${product.quantity} ชิ้น`,
      }
    }
    const updated = await db.product.update({
      where: { id: params.id },
      data: { quantity: newQty },
    })
    return {
      success: true,
      message: body.change > 0
        ? `รับเข้า ${body.change} ชิ้น`
        : `เบิกออก ${Math.abs(body.change)} ชิ้น`,
      previous_quantity: product.quantity,
      new_quantity: updated.quantity,
      data: updated,
    }
  }, {
    params: t.Object({ id: t.String() }),
    body: t.Object({
      change: t.Number(),
    }),
  })

  .delete("/inventory/:id", async ({ params, set }) => {
    const product = await db.product.findUnique({
      where: { id: params.id },
    })
    if (!product) {
      set.status = 404
      return { success: false, message: "ไม่พบสินค้า ID นี้" }
    }
    if (product.quantity > 0) {
      set.status = 400
      return {
        success: false,
        message: "ไม่สามารถลบสินค้าที่ยังมีอยู่ในสต็อกได้",
      }
    }
    await db.product.delete({ where: { id: params.id } })
    return { success: true, message: `ลบสินค้า "${product.name}" สำเร็จ` }
  }, {
    params: t.Object({ id: t.String() }),
  })

  .listen(3000)

console.log(`Server running at http://localhost:${app.server?.port}`)