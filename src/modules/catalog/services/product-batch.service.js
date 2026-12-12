import { Prisma } from "@prisma/client";
import prisma from "../../../core/database/prisma.js";

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function positiveId(value, label) {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id < 1) {
    throw requestError(`${label} must be a positive integer.`);
  }

  return id;
}

function optionIds(value, label) {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw requestError(`${label} must be an array.`);
  }

  const ids = value.map((id) => positiveId(id, label));

  if (new Set(ids).size !== ids.length) {
    throw requestError(`${label} cannot contain duplicates.`);
  }

  return ids;
}

function requiredString(value, label) {
  const result = String(value ?? "").trim();

  if (!result) {
    throw requestError(`${label} is required.`);
  }

  if (result.length > 255) {
    throw requestError(`${label} is too long.`);
  }

  return result;
}

function optionalString(value, label) {
  const result = String(value ?? "").trim();

  if (result.length > 255) {
    throw requestError(`${label} is too long.`);
  }

  return result || null;
}

function price(value, label) {
  if (value === undefined || value === null || value === "") {
    throw requestError(`${label} is required.`);
  }

  const amount = Number(value);

  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    Math.abs(Math.round(amount * 100) - amount * 100) > 1e-7
  ) {
    throw requestError(`${label} must have at most two decimal places.`);
  }

  return new Prisma.Decimal(amount.toFixed(2));
}

async function requireActiveOptions(tx, model, ids, label) {
  if (ids.length === 0) {
    return;
  }

  const count = await tx[model].count({
    where: {
      id: { in: ids },
      isActive: true,
    },
  });

  if (count !== ids.length) {
    throw requestError(`Every selected ${label} must exist and be active.`);
  }
}

export async function createProductBatch(body) {
  const sizeIds = optionIds(body.sizeIds, "Sizes");
  const colorIds = optionIds(body.colorIds, "Colors");
  const supplierId = positiveId(body.supplierId, "Supplier");
  const categoryId = positiveId(body.categoryId, "Category");
  const baseSku = requiredString(body.sku, "Base SKU");
  const sizes = sizeIds.length ? sizeIds : [null];
  const colors = colorIds.length ? colorIds : [null];
  const combinationCount = sizes.length * colors.length;

  if (combinationCount > 100) {
    throw requestError(
      "A product entry can create at most 100 size and color combinations.",
    );
  }

  const common = {
    name: requiredString(body.name, "Product name"),
    description: optionalString(body.description, "Description"),
    image: optionalString(body.image, "Image"),
    supplierId,
    categoryId,
    purchasePrice: price(body.purchasePrice ?? 0, "Purchase price"),
    sellingPrice: price(body.sellingPrice, "Selling price"),
    isActive: body.isActive !== false,
  };

  if (combinationCount > 1 && body.barcode) {
    throw requestError(
      "A shared barcode cannot be used for multiple products.",
    );
  }

  const rows = sizes.flatMap((sizeId) =>
    colors.map((colorId) => ({
      ...common,
      sizeId,
      colorId,
      sku: [
        baseSku,
        sizeId ? `S${sizeId}` : null,
        colorId ? `C${colorId}` : null,
      ]
        .filter(Boolean)
        .join("-"),
      baseSku,
      barcode:
        combinationCount === 1 ? optionalString(body.barcode, "Barcode") : null,
    })),
  );

  if (rows.some((row) => row.sku.length > 255)) {
    throw requestError("Generated SKU is too long.");
  }

  return prisma.$transaction(async (tx) => {
    await requireActiveOptions(tx, "supplier", [supplierId], "supplier");
    await requireActiveOptions(tx, "category", [categoryId], "category");
    await requireActiveOptions(tx, "size", sizeIds, "size");
    await requireActiveOptions(tx, "color", colorIds, "color");

    await tx.product.createMany({ data: rows });

    return tx.product.findMany({
      where: { sku: { in: rows.map((row) => row.sku) } },
      orderBy: { sku: "asc" },
    });
  });
}
