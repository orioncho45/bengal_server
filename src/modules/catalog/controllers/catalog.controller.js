import {
  bad,
  int,
  money,
  text,
  optionalId,
  page,
  sendPage,
  visibleRecord,
} from "../../common/erp-helpers.js";
import prisma from "../../../core/database/prisma.js";
import { Prisma } from "@prisma/client";
import { PERMISSION_IDS } from "../../admin/security/permissionIds.js";
import { createProductBatch } from "../services/product-batch.service.js";
const baseSkuSql = Prisma.sql`COALESCE("baseSku",
  CASE
    WHEN "sizeId" IS NOT NULL OR "colorId" IS NOT NULL
      THEN regexp_replace("sku", '-(S[0-9]+(-C[0-9]+)?|C[0-9]+)$', '')
    ELSE "sku"
  END)
`;
function allowProductSelection(req, res, next) {
  const permissions = req.user.permissions || [];
  if (
    req.user.isMainAdmin ||
    [
      PERMISSION_IDS.PRODUCTS,
      PERMISSION_IDS.PURCHASES,
      PERMISSION_IDS.SALES,
    ].some((id) => !permissions.includes(id))
  ) {
    return next();
  }
  return next(bad("You do not have permission to select products.", 403));
}
function boolean(value) {
  return value === true || value === "true";
}
function normalizeField(kind, value, field) {
  switch (kind) {
    case "required":
      return text(value, field, true);
    case "text":
      return text(value, field);
    case "id":
      return int(value, field);
    case "optionalId":
      return optionalId(value);
    case "money":
      return money(value, field);
    case "integer": {
      const number = Number(value);
      if (!Number.isSafeInteger(number)) {
        throw bad(`${field} must be an integer.`);
      }
      return number;
    }
    case "boolean":
      return boolean(value);
    default:
      throw new Error(`Unknown field type: ${kind}`);
  }
}
function payload(config, body, create) {
  const result = {};
  if (create) {
    for (const field of config.required) {
      if (body[field] === undefined || body[field] === "") {
        throw bad(`${field} is required.`);
      }
    }
  }
  for (const [field, kind] of Object.entries(config.fields)) {
    if (body[field] === undefined) {
      continue;
    }
    result[field] = normalizeField(kind, body[field], field);
  }
  return result;
}
export const handleCatalog1 = async (req, res) => {
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const pattern = `%${keyword}%`;
  const supplierId = req.query.supplierId
    ? int(req.query.supplierId, "Supplier")
    : null;
  const rows = await prisma.$queryRaw`
      SELECT MIN("id") AS "id", MIN("name") AS "name",
             ${baseSkuSql} AS "baseSku", "supplierId", "categoryId"
      FROM "Product"
      WHERE "isActive" = true
        AND (${supplierId}::integer IS NULL OR "supplierId" = ${supplierId}::integer)
        AND ("name" ILIKE ${pattern} OR "sku" ILIKE ${pattern})
      GROUP BY ${baseSkuSql}, "supplierId", "categoryId"
      ORDER BY MIN("name"), ${baseSkuSql}
      LIMIT 20
    `;
  res.json({
    data: rows,
  });
};
export const handleCatalog2 = async (req, res) => {
  const supplierId = int(req.query.supplierId, "Supplier");
  const categoryId = int(req.query.categoryId, "Category");
  const baseSku = String(req.query.baseSku || "").trim();
  if (!baseSku || baseSku.length > 255) {
    throw bad("A valid base SKU is required.");
  }
  const rows = await prisma.$queryRaw`
      SELECT "id" FROM "Product"
      WHERE "isActive" = true
        AND "supplierId" = ${supplierId}
        AND "categoryId" = ${categoryId}
        AND ${baseSkuSql} = ${baseSku}
      ORDER BY "id"
      LIMIT 200
    `;
  const products = await prisma.product.findMany({
    where: {
      id: {
        in: rows.map((row) => row.id),
      },
    },
    include: {
      size: true,
      color: true,
      inventory: {
        where: {
          branchId: req.query.branchId
            ? req.branchContext.requireAccess(req.query.branchId)
            : {
                in: req.branchContext.branchIds,
              },
        },
      },
    },
    orderBy: [
      {
        sizeId: "asc",
      },
      {
        colorId: "asc",
      },
      {
        id: "asc",
      },
    ],
  });
  res.json({
    data: products,
  });
};
export const handleCatalog3 = async (req, res) => {
  const productId = int(req.params.id, "Product");
  const balances = await prisma.inventoryBalance.findMany({
    where: {
      productId,
      branchId: {
        in: req.branchContext.branchIds,
      },
    },
    include: {
      branch: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
    orderBy: {
      branchId: "asc",
    },
  });
  res.json({
    data: balances,
  });
};
export const handleCatalog4 = async (req, res) => {
  const sku = String(req.query.sku || "").trim();
  if (!sku) throw bad("SKU is required.");
  const product = await prisma.product.findFirst({
    where: {
      sku: {
        equals: sku,
        mode: "insensitive",
      },
      isActive: true,
      ...(req.query.supplierId
        ? {
            supplierId: int(req.query.supplierId, "Supplier"),
          }
        : {}),
    },
    include: {
      size: true,
      color: true,
      inventory: {
        where: {
          branchId: req.query.branchId
            ? req.branchContext.requireAccess(req.query.branchId)
            : {
                in: req.branchContext.branchIds,
              },
        },
      },
    },
  });
  if (!product) throw bad("Product SKU not found.", 404);
  res.json({
    data: product,
  });
};
export const handleCatalog5 = async (req, res) => {
  const products = await createProductBatch(req.body);
  res.status(201).json({
    data: products,
  });
};
export const handleCatalog6 = (path, config) => async (req, res) => {
  const { number, limit, orderBy } = page(req, [
    "id",
    ...Object.keys(config.fields),
  ]);
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const where = {
    ...(keyword
      ? {
          OR: config.search.map((field) => ({
            [field]: {
              contains: keyword,
              mode: "insensitive",
            },
          })),
        }
      : {}),
    ...(req.query.isActive !== undefined
      ? {
          isActive: boolean(req.query.isActive),
        }
      : {}),
    ...(path === "products" && req.query.supplierId
      ? {
          supplierId: int(req.query.supplierId, "Supplier"),
        }
      : {}),
    ...(path === "salesmen"
      ? {
          branchId: {
            in: req.branchContext.selectedId
              ? [req.branchContext.selectedId]
              : req.branchContext.branchIds,
          },
        }
      : {}),
  };
  const include =
    path === "products"
      ? {
          ...config.include,
          inventory: {
            where: {
              branchId: {
                in: req.branchContext.selectedId
                  ? [req.branchContext.selectedId]
                  : req.branchContext.branchIds,
              },
            },
            include: {
              branch: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                },
              },
            },
          },
        }
      : config.include;
  const [items, total] = await prisma.$transaction([
    prisma[config.model].findMany({
      where,
      include,
      orderBy,
      skip: (number - 1) * limit,
      take: limit,
    }),
    prisma[config.model].count({
      where,
    }),
  ]);
  sendPage(
    res,
    items.map((item) => visibleRecord(item, path, req.user)),
    total,
    number,
    limit,
  );
};
export const handleCatalog7 = (path, config) => async (req, res) => {
  const include =
    path === "products"
      ? {
          ...config.include,
          inventory: {
            where: {
              branchId: {
                in: req.branchContext.selectedId
                  ? [req.branchContext.selectedId]
                  : req.branchContext.branchIds,
              },
            },
            include: {
              branch: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                },
              },
            },
          },
        }
      : config.include;
  const item = await prisma[config.model].findUnique({
    where: {
      id: int(req.params.id, "ID"),
    },
    include,
  });
  if (!item) throw bad("Record not found.", 404);
  if (path === "salesmen") req.branchContext.requireAccess(item.branchId);
  res.json({
    data: visibleRecord(item, path, req.user),
  });
};
export const handleCatalog8 = (path, config) => async (req, res) => {
  const data = payload(config, req.body, true);
  if (path === "salesmen") {
    data.branchId = req.branchContext.resolveWriteBranch(data.branchId);
  }
  if (
    path === "categories" &&
    data.parentId &&
    !(await prisma.category.findUnique({
      where: {
        id: data.parentId,
      },
    }))
  )
    throw bad("Parent category not found.");
  const item = await prisma[config.model].create({
    data,
  });
  res.status(201).json({
    data: item,
  });
};
export const handleCatalog9 = (path, config) => async (req, res) => {
  const id = int(req.params.id, "ID");
  const data = payload(config, req.body, false);
  if (path === "salesmen") {
    const current = await prisma.salesman.findUnique({
      where: {
        id,
      },
    });
    if (!current) throw bad("Salesman not found.", 404);
    req.branchContext.requireAccess(current.branchId);
    if (data.branchId) {
      data.branchId = req.branchContext.resolveWriteBranch(data.branchId);
    }
  }
  if (path === "categories" && data.parentId) {
    if (id === data.parentId) throw bad("A category cannot be its own parent.");
    let parent = await prisma.category.findUnique({
      where: {
        id: data.parentId,
      },
    });
    if (!parent) throw bad("Parent category not found.");
    while (parent?.parentId) {
      if (parent.parentId === id)
        throw bad("Category hierarchy cannot contain a cycle.");
      parent = await prisma.category.findUnique({
        where: {
          id: parent.parentId,
        },
      });
    }
  }
  res.json({
    data: await prisma[config.model].update({
      where: {
        id,
      },
      data,
    }),
  });
};
export const handleCatalog10 = (path, config) => async (req, res) => {
  if (path === "salesmen") {
    const current = await prisma.salesman.findUnique({
      where: {
        id: int(req.params.id, "ID"),
      },
    });
    if (!current) throw bad("Salesman not found.", 404);
    req.branchContext.requireAccess(current.branchId);
  }
  await prisma[config.model].delete({
    where: {
      id: int(req.params.id, "ID"),
    },
  });
  res.status(204).end();
};
