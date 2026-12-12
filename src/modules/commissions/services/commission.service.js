import { Prisma } from "@prisma/client";
import { dhakaDateKey, parseDateKey } from "../../common/dhaka-time.js";
import { serializableTransaction } from "../../common/transaction.js";

const decimal = (value) => new Prisma.Decimal(value);

function businessError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function commissionSettings(input) {
  const type = input.commissionType || "PERCENT";

  if (!["PERCENT", "PER_AMOUNT"].includes(type)) {
    throw businessError("Commission type must be percent or per amount.");
  }

  const value = input.commissionRate;
  if (value === undefined || value === null || value === "") {
    throw businessError("Commission rate is required.");
  }

  let rate;
  try {
    rate = decimal(value);
  } catch {
    throw businessError("Commission rate must be a valid number.");
  }

  if (!rate.isFinite() || rate.lt(0) || rate.decimalPlaces() > 2) {
    throw businessError(
      "Commission rate must be nonnegative with at most two decimal places.",
    );
  }

  if (type === "PERCENT") {
    if (rate.gt(100)) {
      throw businessError("Percentage commission cannot exceed 100.");
    }

    return {
      commissionType: type,
      commissionBase: decimal(0),
      commissionRate: rate,
    };
  }

  let base;
  try {
    base = decimal(input.commissionBase);
  } catch {
    throw businessError("Commission base amount must be a valid number.");
  }

  if (!base.isFinite() || base.lte(0) || base.decimalPlaces() > 2) {
    throw businessError(
      "Commission base amount must be positive with at most two decimal places.",
    );
  }

  return { commissionType: type, commissionBase: base, commissionRate: rate };
}

function positiveMoney(value) {
  if (value === undefined || value === null || value === "") {
    throw businessError("Amount is required.");
  }

  let amount;
  try {
    amount = decimal(value);
  } catch {
    throw businessError("Amount must be a valid number.");
  }

  if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2) {
    throw businessError(
      "Amount must be positive with at most two decimal places.",
    );
  }

  return amount;
}

async function lockBalance(tx, salesmanId) {
  await tx.commissionBalance.upsert({
    where: { salesmanId },
    create: { salesmanId },
    update: {},
  });

  await tx.$queryRaw`
    SELECT "salesmanId" FROM "CommissionBalance"
    WHERE "salesmanId" = ${salesmanId} FOR UPDATE
  `;

  return tx.commissionBalance.findUniqueOrThrow({ where: { salesmanId } });
}

async function updateDailySummary(tx, sale, amount, reverse) {
  const date = parseDateKey(dhakaDateKey(sale.saleDate));
  const key = {
    salesmanId_date_branchId: {
      salesmanId: sale.salesmanId,
      date,
      branchId: sale.branchId,
    },
  };

  await tx.dailyCommission.upsert({
    where: key,
    create: { salesmanId: sale.salesmanId, date, branchId: sale.branchId },
    update: {},
  });

  await tx.$queryRaw`
    SELECT "salesmanId" FROM "DailyCommission"
    WHERE "salesmanId" = ${sale.salesmanId} AND "date" = ${date}
      AND "branchId" = ${sale.branchId} FOR UPDATE
  `;

  const current = await tx.dailyCommission.findUniqueOrThrow({ where: key });
  const sign = reverse ? -1 : 1;
  const totalSales = decimal(current.totalSales).plus(
    decimal(sale.grandTotal).mul(sign),
  );
  const totalCommission = decimal(current.totalCommission).plus(
    amount.mul(sign),
  );
  const saleCount = current.saleCount + sign;

  if (totalSales.lt(0) || totalCommission.lt(0) || saleCount < 0) {
    throw businessError(
      "Daily commission summary cannot become negative.",
      409,
    );
  }

  await tx.dailyCommission.update({
    where: key,
    data: { totalSales, totalCommission, saleCount },
  });
}

export async function applySaleCommission(tx, sale, userId, reverse = false) {
  if (!sale.salesmanId) {
    return;
  }

  let rate;
  let amount;
  let type;
  let base;

  if (reverse) {
    rate = decimal(sale.commissionRate);
    amount = decimal(sale.commissionAmount);
    type = sale.commissionType;
    base = decimal(sale.commissionBase);
  } else {
    await tx.$queryRaw`
      SELECT "id" FROM "Salesman" WHERE "id" = ${sale.salesmanId} FOR UPDATE
    `;

    const salesman = await tx.salesman.findUniqueOrThrow({
      where: { id: sale.salesmanId },
    });

    if (!salesman.isActive) {
      throw businessError("The selected salesman is inactive.", 409);
    }

    rate = decimal(salesman.commissionRate);
    type = salesman.commissionType;
    base = decimal(salesman.commissionBase);
    amount =
      type === "PER_AMOUNT"
        ? decimal(sale.grandTotal).div(base).floor().mul(rate)
        : decimal(sale.grandTotal).mul(rate).div(100);
    amount = amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    await tx.sale.update({
      where: { id: sale.id },
      data: {
        commissionType: type,
        commissionBase: base,
        commissionRate: rate,
        commissionAmount: amount,
      },
    });
  }

  await updateDailySummary(tx, sale, amount, reverse);

  const balance = await lockBalance(tx, sale.salesmanId);
  const change = reverse ? amount.negated() : amount;
  const totalEarned = decimal(balance.totalEarned).plus(change);
  const dueAmount = decimal(balance.dueAmount).plus(change);

  if (totalEarned.lt(0)) {
    throw businessError("Commission earned cannot become negative.", 409);
  }

  await tx.commissionBalance.update({
    where: { salesmanId: sale.salesmanId },
    data: { totalEarned, dueAmount },
  });

  await tx.commissionLedger.create({
    data: {
      salesmanId: sale.salesmanId,
      branchId: sale.branchId,
      type: reverse ? "REVERSAL" : "EARNING",
      amountChange: change,
      previousBalance: balance.dueAmount,
      resultingBalance: dueAmount,
      saleId: sale.id,
      userId,
      idempotencyKey: `sale:${sale.id}:commission:${reverse ? "reverse" : "post"}`,
    },
  });
}

export async function createCommissionPayment(input, userId, branchId) {
  const paymentNumber = String(input.paymentNumber ?? "").trim();
  const salesmanId = Number(input.salesmanId);
  const amount = positiveMoney(input.amount);
  const paymentMethods = [
    "CASH",
    "BANK_TRANSFER",
    "CHEQUE",
    "BKASH",
    "NAGAD",
    "OTHER",
  ];

  if (!paymentNumber || paymentNumber.length > 255) {
    throw businessError(
      "Payment number is required and must be at most 255 characters.",
    );
  }

  if (!Number.isSafeInteger(salesmanId) || salesmanId < 1) {
    throw businessError("A valid salesman is required.");
  }

  if (!paymentMethods.includes(input.paymentMethod)) {
    throw businessError("A valid payment method is required.");
  }

  const paymentDate = input.paymentDate
    ? new Date(input.paymentDate)
    : new Date();
  if (!Number.isFinite(paymentDate.getTime())) {
    throw businessError("Payment date is invalid.");
  }

  return serializableTransaction(async (tx) => {
    const salesman = await tx.salesman.findUnique({
      where: { id: salesmanId },
    });

    if (!salesman || !salesman.isActive) {
      throw businessError("The salesman does not exist or is inactive.");
    }

    const balance = await lockBalance(tx, salesmanId);

    if (decimal(balance.dueAmount).lt(amount)) {
      throw businessError("Payment exceeds outstanding commission.", 409);
    }

    const payment = await tx.commissionPayment.create({
      data: {
        paymentNumber,
        salesmanId,
        branchId,
        amount,
        paymentMethod: input.paymentMethod,
        paymentDate,
        status: "POSTED",
        reference: input.reference || null,
        notes: input.notes || null,
        createdById: userId,
      },
    });

    const totalPaid = decimal(balance.totalPaid).plus(amount);
    const dueAmount = decimal(balance.dueAmount).minus(amount);

    await tx.commissionBalance.update({
      where: { salesmanId },
      data: { totalPaid, dueAmount },
    });

    await tx.commissionLedger.create({
      data: {
        salesmanId,
        branchId,
        type: "PAYMENT",
        amountChange: amount.negated(),
        previousBalance: balance.dueAmount,
        resultingBalance: dueAmount,
        paymentId: payment.id,
        userId,
        idempotencyKey: `commission-payment:${payment.id}:post`,
      },
    });

    await tx.cost.create({
      data: {
        name: `Commission payment ${paymentNumber}`,
        amount,
        date: parseDateKey(dhakaDateKey(paymentDate)),
        createdById: userId,
        branchId,
        source: "COMMISSION_PAYMENT",
        commissionPaymentId: payment.id,
      },
    });

    return payment;
  });
}

export async function cancelCommissionPayment(paymentId, userId) {
  return serializableTransaction(async (tx) => {
    const changed = await tx.commissionPayment.updateMany({
      where: { id: paymentId, status: "POSTED" },
      data: { status: "CANCELLED" },
    });

    if (changed.count !== 1) {
      throw businessError(
        "Payment is not posted or is already cancelled.",
        409,
      );
    }

    const payment = await tx.commissionPayment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    const balance = await lockBalance(tx, payment.salesmanId);
    const totalPaid = decimal(balance.totalPaid).minus(payment.amount);
    const dueAmount = decimal(balance.dueAmount).plus(payment.amount);

    if (totalPaid.lt(0)) {
      throw businessError("Commission paid cannot become negative.", 409);
    }

    await tx.commissionBalance.update({
      where: { salesmanId: payment.salesmanId },
      data: { totalPaid, dueAmount },
    });

    await tx.commissionLedger.create({
      data: {
        salesmanId: payment.salesmanId,
        branchId: payment.branchId,
        type: "REVERSAL",
        amountChange: payment.amount,
        previousBalance: balance.dueAmount,
        resultingBalance: dueAmount,
        paymentId: payment.id,
        userId,
        idempotencyKey: `commission-payment:${payment.id}:reverse`,
      },
    });

    await tx.cost.updateMany({
      where: { commissionPaymentId: payment.id, isVoided: false },
      data: { isVoided: true },
    });

    return payment;
  });
}
