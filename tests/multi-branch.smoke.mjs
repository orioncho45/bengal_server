import "dotenv/config";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import prisma from "../src/core/database/prisma.js";

const unique = `SMOKE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
let server;
let branch;
let user;
let product;
let salesman;
let commissionPayment;
let sale;
let correctedSale;
let purchase;
let correctedPurchase;
let holiday;
const transferIds = [];

function token(account) {
  return jwt.sign(
    { id: account.id, tokenVersion: account.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "5m" },
  );
}

async function request(path, account, method = "GET", body, branchHeader = "all") {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token(account)}`,
      "X-Branch-Id": String(branchHeader),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

try {
  const admin = await prisma.user.findFirst({ where: { isMainAdmin: true, status: "ACTIVE" } });
  const main = await prisma.branch.findUniqueOrThrow({ where: { code: "MAIN" } });
  const reference = await prisma.product.findFirstOrThrow();
  assert.ok(admin, "An active main administrator is required for this smoke test.");

  branch = await prisma.branch.create({
    data: { code: unique, name: unique },
  });
  user = await prisma.user.create({
    data: {
      firstName: "Branch smoke",
      email: `${unique.toLowerCase()}@example.invalid`,
      password: "unused",
      status: "ACTIVE",
      branches: { create: { branchId: main.id } },
    },
  });
  product = await prisma.product.create({
    data: {
      name: unique,
      sku: unique,
      supplierId: reference.supplierId,
      categoryId: reference.categoryId,
      sellingPrice: 15,
      purchasePrice: 10,
      inventory: { create: { branchId: main.id, quantity: 5, averageCost: 10 } },
    },
  });

  process.env.NODE_ENV = "test";
  const { default: app } = await import("../app.js");
  server = app.listen(0);

  async function createTransfer(suffix) {
    const result = await request("/stock-transfers", admin, "POST", {
      transferNumber: `${unique}-${suffix}`,
      sourceBranchId: main.id,
      destinationBranchId: branch.id,
      items: [{ productId: product.id, quantity: 3 }],
    });
    assert.equal(result.status, 201, JSON.stringify(result.body));
    transferIds.push(result.body.data.id);
    return result.body.data.id;
  }

  const first = await createTransfer("A");
  const second = await createTransfer("B");
  const revised = await request(`/stock-transfers/${first}`, admin, "PATCH", {
    sourceBranchId: main.id,
    destinationBranchId: branch.id,
    items: [{ productId: product.id, quantity: 3 }],
  });
  assert.equal(revised.status, 200, JSON.stringify(revised.body));
  assert.equal((await request(`/stock-transfers/${first}`, user)).status, 403);
  const isolatedList = await request("/stock-transfers", user);
  assert.equal(isolatedList.status, 200, JSON.stringify(isolatedList.body));
  assert.equal(isolatedList.body.data.pagination.total, 0);

  const dispatches = await Promise.all([
    request(`/stock-transfers/${first}/dispatch`, admin, "POST"),
    request(`/stock-transfers/${second}/dispatch`, admin, "POST"),
  ]);
  assert.deepEqual(dispatches.map((result) => result.status).sort(), [200, 409]);
  const posted = dispatches[0].status === 200 ? first : second;
  const stockInTransit = await prisma.inventoryBalance.findUniqueOrThrow({
    where: { branchId_productId: { branchId: main.id, productId: product.id } },
  });
  assert.equal(stockInTransit.quantity, 2);
  assert.equal((await request(`/stock-transfers/${posted}/receive`, admin, "POST")).status, 200);
  assert.equal((await request(`/stock-transfers/${posted}/receive`, admin, "POST")).status, 409);
  const destination = await prisma.inventoryBalance.findUniqueOrThrow({
    where: { branchId_productId: { branchId: branch.id, productId: product.id } },
  });
  assert.equal(destination.quantity, 3);
  assert.equal(Number(destination.averageCost), 10);
  const consolidated = await request("/inventory/balances", admin);
  assert.equal(consolidated.status, 200);
  assert.equal(consolidated.body.data.items.filter((item) => item.productId === product.id).length, 2);
  const mainOnly = await request("/inventory/balances", admin, "GET", undefined, main.id);
  assert.equal(mainOnly.body.data.items.filter((item) => item.productId === product.id).length, 1);
  const unauthorizedBranch = await request("/inventory/balances", user, "GET", undefined, branch.id);
  assert.equal(unauthorizedBranch.status, 403);
  const authorizedInventory = await request("/inventory/balances", user);
  assert.equal(authorizedInventory.body.data.items.some((item) => item.branchId === branch.id), false);
  const supplierSummary = await request(
    `/inventory/summary?supplierId=${reference.supplierId}`,
    admin,
  );
  assert.equal(supplierSummary.status, 200, JSON.stringify(supplierSummary.body));
  assert.ok(supplierSummary.body.data.find((item) => item.id === branch.id).quantity >= 3);
  const supplierDetails = await request(
    `/inventory/balances?branchId=${branch.id}&supplierId=${reference.supplierId}`,
    admin,
  );
  assert.equal(supplierDetails.body.data.items.some((item) => item.productId === product.id), true);
  const consolidatedDashboard = await request("/dashboard/summary", admin);
  const mainDashboard = await request("/dashboard/summary", admin, "GET", undefined, main.id);
  assert.equal(consolidatedDashboard.status, 200, JSON.stringify(consolidatedDashboard.body));
  assert.equal(mainDashboard.status, 200, JSON.stringify(mainDashboard.body));
  assert.ok(
    consolidatedDashboard.body.data.stockQuantity - mainDashboard.body.data.stockQuantity >= 3,
  );
  const exactSku = await request(`/products/resolve-sku?sku=${encodeURIComponent(product.sku)}&branchId=${main.id}`, admin);
  assert.equal(exactSku.status, 200, JSON.stringify(exactSku.body));
  assert.equal(exactSku.body.data.id, product.id);

  const holidayResponse = await request("/holidays", admin, "POST", {
    date: "2030-01-02",
    name: unique,
    branchId: branch.id,
  });
  assert.equal(holidayResponse.status, 201, JSON.stringify(holidayResponse.body));
  holiday = holidayResponse.body.data;
  const holidayCalendar = await request("/holidays?year=2030&month=1", admin);
  assert.equal(holidayCalendar.body.data.some((item) => item.id === holiday.id), true);

  const saleResponse = await request("/sales", admin, "POST", {
    invoiceNumber: `${unique}-SALE`,
    branchId: main.id,
    paymentMethod: "CASH",
    items: [{ productId: product.id, quantity: 1, unitPrice: 15, discount: 0 }],
  });
  assert.equal(saleResponse.status, 201, JSON.stringify(saleResponse.body));
  sale = saleResponse.body.data;
  const correction = await request(`/sales/${sale.id}`, admin, "PATCH", {
    invoiceNumber: `${unique}-SALE-CORRECTED`,
    branchId: main.id,
    paymentMethod: "CASH",
    items: [{ productId: product.id, quantity: 1, unitPrice: 16, discount: 0 }],
  });
  assert.equal(correction.status, 200, JSON.stringify(correction.body));
  correctedSale = correction.body.data;
  assert.equal((await request(`/sales/${correctedSale.id}`, admin, "DELETE")).status, 200);
  const afterReversal = await prisma.inventoryBalance.findUniqueOrThrow({
    where: { branchId_productId: { branchId: main.id, productId: product.id } },
  });
  assert.equal(afterReversal.quantity, 2);

  const purchaseResponse = await request("/purchases", admin, "POST", {
    invoiceNumber: `${unique}-PURCHASE`,
    branchId: branch.id,
    supplierId: reference.supplierId,
    items: [{ productId: product.id, quantity: 1, unitPrice: 10, discount: 0 }],
  });
  assert.equal(purchaseResponse.status, 201, JSON.stringify(purchaseResponse.body));
  purchase = purchaseResponse.body.data;
  const correctedPurchaseResponse = await request(`/purchases/${purchase.id}`, admin, "PATCH", {
    invoiceNumber: `${unique}-PURCHASE-CORRECTED`,
    branchId: branch.id,
    supplierId: reference.supplierId,
    items: [{ productId: product.id, quantity: 2, unitPrice: 10, discount: 0 }],
  });
  assert.equal(correctedPurchaseResponse.status, 200, JSON.stringify(correctedPurchaseResponse.body));
  correctedPurchase = correctedPurchaseResponse.body.data;
  assert.equal((await request(`/purchases/${correctedPurchase.id}`, admin, "DELETE")).status, 200);
  const afterPurchaseDeletion = await prisma.inventoryBalance.findUniqueOrThrow({
    where: { branchId_productId: { branchId: branch.id, productId: product.id } },
  });
  assert.equal(afterPurchaseDeletion.quantity, 3);

  const draft = posted === first ? second : first;
  assert.equal((await request(`/stock-transfers/${draft}/cancel`, admin, "POST")).status, 200);

  salesman = await prisma.salesman.create({
    data: { code: unique, name: unique, branchId: branch.id },
  });
  const holidayAttendance = await request(
    "/attendance/daily?date=2030-01-02",
    admin,
    "GET",
    undefined,
    branch.id,
  );
  assert.equal(holidayAttendance.status, 200, JSON.stringify(holidayAttendance.body));
  assert.equal(
    holidayAttendance.body.data.items.find((item) => item.salesmanId === salesman.id)?.status,
    "HOLIDAY",
  );
  await prisma.commissionBalance.create({
    data: { salesmanId: salesman.id, totalEarned: 100, dueAmount: 100 },
  });
  const { createCommissionPayment, cancelCommissionPayment } = await import(
    "../src/modules/commissions/services/commission.service.js"
  );
  commissionPayment = await createCommissionPayment({
    paymentNumber: unique,
    salesmanId: salesman.id,
    amount: 25,
    paymentMethod: "CASH",
  }, admin.id, main.id);
  const linkedCost = await prisma.cost.findUniqueOrThrow({
    where: { commissionPaymentId: commissionPayment.id },
  });
  assert.equal(Number(linkedCost.amount), 25);
  assert.equal(linkedCost.source, "COMMISSION_PAYMENT");
  await cancelCommissionPayment(commissionPayment.id, admin.id);
  const voidedCost = await prisma.cost.findUniqueOrThrow({
    where: { commissionPaymentId: commissionPayment.id },
  });
  assert.equal(voidedCost.isVoided, true);
  console.log("Multi-branch smoke test passed.");
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (holiday) await prisma.holiday.delete({ where: { id: holiday.id } });
  if (transferIds.length) {
    await prisma.inventoryMovement.deleteMany({ where: { stockTransferId: { in: transferIds } } });
    await prisma.stockTransferItem.deleteMany({ where: { stockTransferId: { in: transferIds } } });
    await prisma.stockTransfer.deleteMany({ where: { id: { in: transferIds } } });
  }
  if (product) {
    if (purchase || correctedPurchase) {
      const purchaseIds = [purchase?.id, correctedPurchase?.id].filter(Boolean);
      await prisma.inventoryMovement.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      await prisma.supplierLedger.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      await prisma.purchaseItem.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      await prisma.purchase.deleteMany({ where: { id: { in: purchaseIds } } });
    }
    if (sale || correctedSale) {
      const saleIds = [sale?.id, correctedSale?.id].filter(Boolean);
      await prisma.inventoryMovement.deleteMany({ where: { saleId: { in: saleIds } } });
      await prisma.saleItem.deleteMany({ where: { saleId: { in: saleIds } } });
      await prisma.sale.deleteMany({ where: { id: { in: saleIds } } });
    }
    await prisma.inventoryBalance.deleteMany({ where: { productId: product.id } });
    await prisma.product.delete({ where: { id: product.id } });
  }
  if (commissionPayment) {
    await prisma.cost.deleteMany({ where: { commissionPaymentId: commissionPayment.id } });
    await prisma.commissionLedger.deleteMany({ where: { paymentId: commissionPayment.id } });
    await prisma.commissionPayment.delete({ where: { id: commissionPayment.id } });
  }
  if (salesman) {
    await prisma.commissionBalance.deleteMany({ where: { salesmanId: salesman.id } });
    await prisma.salesman.delete({ where: { id: salesman.id } });
  }
  if (user) {
    await prisma.userBranch.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
  if (branch) await prisma.branch.delete({ where: { id: branch.id } });
  await prisma.$disconnect();
}
