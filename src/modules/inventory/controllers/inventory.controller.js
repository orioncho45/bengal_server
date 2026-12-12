import {
  findBalances,
  findBalancesForExport,
  findMovements,
  summarizeByBranch,
} from "../services/inventory.service.js";

function page(query) {
  const number = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  return { number, limit, skip: (number - 1) * limit };
}

function filters(req) {
  const product = {};
  for (const field of ["supplierId", "colorId", "sizeId", "categoryId"]) {
    if (!req.query[field]) continue;
    const value = Number(req.query[field]);
    if (!Number.isSafeInteger(value) || value < 1) {
      throw Object.assign(new Error(`Invalid ${field}.`), { status: 400 });
    }
    product[field] = value;
  }
  const branchId = req.query.branchId
    ? req.branchContext.requireAccess(req.query.branchId)
    : req.branchContext.selectedId;
  return {
    branchId: branchId || { in: req.branchContext.branchIds },
    ...(Object.keys(product).length ? { product } : {}),
  };
}

function withSearch(where, keyword) {
  if (!keyword) return where;
  return {
    ...where,
    product: {
      ...where.product,
      OR: [
        { name: { contains: keyword, mode: "insensitive" } },
        { sku: { contains: keyword, mode: "insensitive" } },
      ],
    },
  };
}

function response(items, total, number, limit) {
  return {
    items,
    pagination: {
      total,
      page: number,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getSummary(req, res) {
  const branchIds = req.branchContext.selectedId
    ? [req.branchContext.selectedId]
    : req.branchContext.branchIds;
  const data = await summarizeByBranch(filters(req), branchIds);
  res.json({ data });
}

export async function getBalances(req, res) {
  const { number, limit, skip } = page(req.query);
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const result = await findBalances(
    withSearch(filters(req), keyword),
    skip,
    limit,
  );
  res.json({
    data: response(
      result.items.map((item) => ({
        ...item,
        id: `${item.branchId}:${item.productId}`,
      })),
      result.total,
      number,
      limit,
    ),
  });
}

export async function getMovements(req, res) {
  const { number, limit, skip } = page(req.query);
  const keyword = String(req.query.keyword || "")
    .trim()
    .slice(0, 100);
  const result = await findMovements(
    withSearch(req.branchContext.filter, keyword),
    skip,
    limit,
  );
  res.json({
    data: response(
      result.items.map((item) => ({ ...item, id: String(item.id) })),
      result.total,
      number,
      limit,
    ),
  });
}

export async function exportBalances(req, res) {
  const records = await findBalancesForExport(req.branchContext.filter);
  if (records.length > 10000) {
    res.status(400).json({
      message: "Narrow the branch before exporting more than 10000 balances.",
    });
    return;
  }
  const cell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = [
    ["Branch", "SKU", "Product", "Quantity", "Average cost"]
      .map(cell)
      .join(","),
  ];
  for (const item of records) {
    lines.push(
      [
        item.branch.code,
        item.product.sku,
        item.product.name,
        item.quantity,
        item.averageCost,
      ]
        .map(cell)
        .join(","),
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="inventory.csv"');
  res.send(lines.join("\r\n"));
}
