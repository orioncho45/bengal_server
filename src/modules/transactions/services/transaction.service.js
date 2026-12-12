import { Prisma } from "@prisma/client";
import { applySaleCommission } from "../../commissions/services/commission.service.js";
import { bad, int, money, text, optionalId } from "../../common/erp-helpers.js";

const D = (value) => new Prisma.Decimal(value);
const round = (value) => D(value).toDecimalPlaces(6);
async function lockInventory(tx, branchId, productId) {
  await tx.inventoryBalance.upsert({
    where: { branchId_productId: { branchId, productId } },
    create: { branchId, productId, quantity: 0, averageCost: 0 },
    update: {},
  });
  await tx.$queryRaw`SELECT "productId" FROM "InventoryBalance" WHERE "branchId" = ${branchId} AND "productId" = ${productId} FOR UPDATE`;
  return tx.inventoryBalance.findUniqueOrThrow({
    where: { branchId_productId: { branchId, productId } },
  });
}
async function lockSupplier(tx, supplierId) {
  await tx.supplierBalance.upsert({
    where: { supplierId },
    create: { supplierId, dueAmount: 0 },
    update: {},
  });
  await tx.$queryRaw`SELECT "supplierId" FROM "SupplierBalance" WHERE "supplierId" = ${supplierId} FOR UPDATE`;
  return tx.supplierBalance.findUniqueOrThrow({ where: { supplierId } });
}
function lines(body) {
  if (!Array.isArray(body.items) || !body.items.length)
    throw bad("At least one item is required.");
  const items = body.items.map((item) => ({
    productId: int(item.productId, "Product"),
    quantity: int(item.quantity, "Quantity"),
    unitPrice: money(item.unitPrice, "Unit price"),
    discount: money(item.discount ?? 0, "Discount"),
  }));
  if (new Set(items.map((item) => item.productId)).size !== items.length)
    throw bad("Combine duplicate products into one line.");
  for (const item of items) {
    item.lineTotal = item.unitPrice.mul(item.quantity).minus(item.discount);
    if (item.lineTotal.lt(0)) throw bad("Discount exceeds line total.");
  }
  return items;
}
const sum = (items, selector) =>
  items.reduce((total, item) => total.plus(selector(item)), D(0));
function transactionData(body, type, userId) {
  const items = lines(body);
  const invoiceNumber = text(body.invoiceNumber, "Invoice number", true);
  const subtotal = sum(items, (item) => item.unitPrice.mul(item.quantity));
  const discountTotal = sum(items, (item) => item.discount);
  const base = {
    invoiceNumber,
    createdById: userId,
    subtotal,
    discountTotal,
    grandTotal: subtotal.minus(discountTotal),
    notes: text(body.notes, "Notes"),
  };
  if (type === "purchase")
    return {
      ...base,
      supplierId: int(body.supplierId, "Supplier"),
      supplierInvoiceNumber: text(
        body.supplierInvoiceNumber,
        "Supplier invoice",
      ),
      items: { create: items },
    };
  if (
    !["CASH", "BANK_TRANSFER", "CHEQUE", "BKASH", "NAGAD", "OTHER"].includes(
      body.paymentMethod,
    )
  )
    throw bad("Valid payment method is required.");
  return {
    ...base,
    customerId: optionalId(body.customerId),
    salesmanId: optionalId(body.salesmanId),
    paymentMethod: body.paymentMethod,
    items: { create: items.map((item) => ({ ...item, unitCost: 0 })) },
  };
}
export async function postPurchase(tx, record, userId, reverse = false) {
  const sign = reverse ? -1 : 1;
  for (const item of [...record.items].sort(
    (a, b) => a.productId - b.productId,
  )) {
    const balance = await lockInventory(tx, record.branchId, item.productId);
    const quantity = balance.quantity + sign * item.quantity;
    if (quantity < 0) throw bad("Reversal would make inventory negative.", 409);
    const unitCost = D(item.lineTotal).div(item.quantity);
    const previousValue = D(balance.averageCost).mul(balance.quantity);
    const nextValue = previousValue.plus(unitCost.mul(sign * item.quantity));
    const averageCost = quantity ? round(nextValue.div(quantity)) : D(0);
    if (averageCost.lt(0))
      throw bad("Reversal would make inventory value negative.", 409);
    await tx.inventoryBalance.update({
      where: {
        branchId_productId: {
          branchId: record.branchId,
          productId: item.productId,
        },
      },
      data: { quantity, averageCost },
    });
    await tx.inventoryMovement.create({
      data: {
        productId: item.productId,
        branchId: record.branchId,
        type: reverse ? "REVERSAL" : "PURCHASE",
        quantityChange: sign * item.quantity,
        previousQuantity: balance.quantity,
        resultingQuantity: quantity,
        unitCost,
        purchaseId: record.id,
        userId,
        idempotencyKey: `purchase:${record.id}:${reverse ? "reverse" : "post"}:${item.id}`,
      },
    });
  }
  const balance = await lockSupplier(tx, record.supplierId);
  const change = D(record.grandTotal).mul(sign);
  const dueAmount = D(balance.dueAmount).plus(change);
  if (dueAmount.lt(0))
    throw bad("Reversal would make supplier dues negative.", 409);
  await tx.supplierBalance.update({
    where: { supplierId: record.supplierId },
    data: { dueAmount },
  });
  await tx.supplierLedger.create({
    data: {
      supplierId: record.supplierId,
      type: reverse ? "REVERSAL" : "PURCHASE",
      amountChange: change,
      previousBalance: balance.dueAmount,
      resultingBalance: dueAmount,
      purchaseId: record.id,
      userId,
      idempotencyKey: `purchase:${record.id}:${reverse ? "reverse" : "post"}:ledger`,
    },
  });
}
export async function postSale(tx, record, userId, reverse = false) {
  for (const item of [...record.items].sort(
    (a, b) => a.productId - b.productId,
  )) {
    const balance = await lockInventory(tx, record.branchId, item.productId);
    const quantity =
      balance.quantity + (reverse ? item.quantity : -item.quantity);
    if (quantity < 0) throw bad("Insufficient inventory.", 409);
    const unitCost = reverse ? D(item.unitCost) : D(balance.averageCost);
    const averageCost = reverse
      ? round(
          D(balance.averageCost)
            .mul(balance.quantity)
            .plus(unitCost.mul(item.quantity))
            .div(quantity),
        )
      : balance.averageCost;
    await tx.inventoryBalance.update({
      where: {
        branchId_productId: {
          branchId: record.branchId,
          productId: item.productId,
        },
      },
      data: { quantity, averageCost },
    });
    if (!reverse)
      await tx.saleItem.update({ where: { id: item.id }, data: { unitCost } });
    await tx.inventoryMovement.create({
      data: {
        productId: item.productId,
        branchId: record.branchId,
        type: reverse ? "REVERSAL" : "SALE",
        quantityChange: reverse ? item.quantity : -item.quantity,
        previousQuantity: balance.quantity,
        resultingQuantity: quantity,
        unitCost,
        saleId: record.id,
        userId,
        idempotencyKey: `sale:${record.id}:${reverse ? "reverse" : "post"}:${item.id}`,
      },
    });
  }
}

export async function createPostedTransaction(
  tx,
  model,
  body,
  userId,
  branchId,
) {
  const data = transactionData(body, model, userId);
  data.branchId = branchId;
  const productIds = data.items.create.map((item) => item.productId);
  const products = await tx.product.findMany({
    where: {
      id: { in: productIds },
      isActive: true,
      ...(model === "purchase" ? { supplierId: data.supplierId } : {}),
    },
    select: { id: true },
  });

  if (products.length !== productIds.length) {
    throw bad(
      model === "purchase"
        ? "Every product must be active and belong to the selected supplier."
        : "Every product must be active to complete a sale.",
    );
  }

  if (model === "sale") {
    if (data.salesmanId) {
      const salesman = await tx.salesman.findUnique({
        where: { id: data.salesmanId },
        select: { branchId: true, isActive: true },
      });
      if (!salesman?.isActive || salesman.branchId !== branchId) {
        throw bad(
          "The salesman must be active and assigned to this branch.",
          409,
        );
      }
    }
    const customerName = text(body.customerName, "Customer name");
    const customerPhone = text(body.customerPhone, "Customer phone");

    if (customerName || customerPhone) {
      const customer = await tx.customer.create({
        data: {
          name: customerName || "Walk-in customer",
          phone: customerPhone,
        },
      });
      data.customerId = customer.id;
    }
  }

  const record = await tx[model].create({
    data: { ...data, status: "POSTED" },
    include: { items: true },
  });

  if (model === "purchase") {
    await postPurchase(tx, record, userId);
  } else {
    await postSale(tx, record, userId);
    await applySaleCommission(tx, record, userId);
  }

  return tx[model].findUniqueOrThrow({
    where: { id: record.id },
    include: {
      items: true,
      ...(model === "sale" ? { customer: true } : { supplier: true }),
    },
  });
}
