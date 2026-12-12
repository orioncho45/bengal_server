import { Prisma } from "@prisma/client";

function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export async function balance(tx, branchId, productId) {
  const key = {
    branchId_productId: {
      branchId,
      productId,
    },
  };
  await tx.inventoryBalance.upsert({
    where: key,
    create: {
      branchId,
      productId,
    },
    update: {},
  });
  await tx.$queryRaw`
    SELECT "productId" FROM "InventoryBalance"
    WHERE "branchId" = ${branchId} AND "productId" = ${productId}
    FOR UPDATE
  `;
  return tx.inventoryBalance.findUniqueOrThrow({
    where: key,
  });
}
export async function movement(
  tx,
  record,
  item,
  branchId,
  type,
  amount,
  unitCost,
  userId,
) {
  const current = await balance(tx, branchId, item.productId);
  const quantity = current.quantity + amount;
  if (quantity < 0) throw bad("Insufficient stock for this transfer.", 409);
  let averageCost = current.averageCost;
  if (amount > 0) {
    const value = new Prisma.Decimal(current.averageCost)
      .mul(current.quantity)
      .plus(new Prisma.Decimal(unitCost).mul(amount));
    averageCost = value.div(quantity).toDecimalPlaces(6);
  } else if (quantity === 0) {
    averageCost = new Prisma.Decimal(0);
  }
  await tx.inventoryBalance.update({
    where: {
      branchId_productId: {
        branchId,
        productId: item.productId,
      },
    },
    data: {
      quantity,
      averageCost,
    },
  });
  await tx.inventoryMovement.create({
    data: {
      branchId,
      productId: item.productId,
      type,
      quantityChange: amount,
      previousQuantity: current.quantity,
      resultingQuantity: quantity,
      unitCost,
      stockTransferId: record.id,
      userId,
      idempotencyKey: `transfer:${record.id}:${type}:${branchId}:${item.id}`,
    },
  });
  return current;
}
