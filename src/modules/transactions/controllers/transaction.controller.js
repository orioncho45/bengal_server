import {
  createPostedTransaction,
  postPurchase,
  postSale,
} from "../services/transaction.service.js";
import prisma from "../../../core/database/prisma.js";
import { applySaleCommission } from "../../commissions/services/commission.service.js";
import { serializableTransaction } from "../../common/transaction.js";
import {
  bad,
  int,
  page,
  sendPage,
  visibleRecord,
} from "../../common/erp-helpers.js";
export const handleTransactions1 =
  (path, model, permission) => async (req, res) => {
    const result = await serializableTransaction((tx) =>
      createPostedTransaction(
        tx,
        "sale",
        req.body,
        req.user.id,
        req.branchContext.resolveWriteBranch(req.body.branchId),
      ),
    );
    res.status(201).json({
      data: visibleRecord(result, "sale", req.user),
    });
  };
export const handleTransactions2 =
  (path, model, permission) => async (req, res) => {
    const { number, limit, orderBy } = page(req, [
      "id",
      "invoiceNumber",
      path === "sales" ? "saleDate" : "purchaseDate",
      "grandTotal",
      "status",
    ]);
    const keyword = String(req.query.keyword || "")
      .trim()
      .slice(0, 100);
    if (
      req.query.status &&
      !["POSTED", "CANCELLED"].includes(req.query.status)
    ) {
      throw bad("Only posted or reversed transactions can be listed.");
    }
    const where = {
      ...(keyword
        ? {
            invoiceNumber: {
              contains: keyword,
              mode: "insensitive",
            },
          }
        : {}),
      status: req.query.status || {
        in: ["POSTED", "CANCELLED"],
      },
      ...req.branchContext.filter,
      ...(model === "sale" && req.query.salesmanId
        ? {
            salesmanId: int(req.query.salesmanId, "Salesman"),
          }
        : {}),
    };
    const include =
      model === "purchase"
        ? {
            supplier: true,
            branch: true,
            items: {
              include: {
                product: true,
              },
            },
          }
        : {
            customer: true,
            branch: true,
            salesman: true,
            items: {
              include: {
                product: true,
              },
            },
          };
    const [items, total] = await prisma.$transaction([
      prisma[model].findMany({
        where,
        include,
        orderBy,
        skip: (number - 1) * limit,
        take: limit,
      }),
      prisma[model].count({
        where,
      }),
    ]);
    sendPage(
      res,
      items.map((item) => visibleRecord(item, model, req.user)),
      total,
      number,
      limit,
    );
  };
export const handleTransactions3 =
  (path, model, permission) => async (req, res) => {
    const record = await prisma[model].findUnique({
      where: {
        id: int(req.params.id, "ID"),
      },
      include: {
        items: true,
      },
    });
    if (!record || record.status === "DRAFT") {
      throw bad("Transaction not found.", 404);
    }
    req.branchContext.requireAccess(record.branchId);
    res.json({
      data: visibleRecord(record, model, req.user),
    });
  };
export const handleTransactions4 =
  (path, model, permission) => async (req, res) => {
    const record = await serializableTransaction((tx) =>
      createPostedTransaction(
        tx,
        model,
        req.body,
        req.user.id,
        req.branchContext.resolveWriteBranch(req.body.branchId),
      ),
    );
    res.status(201).json({
      data: visibleRecord(record, model, req.user),
    });
  };
export const handleTransactions5 =
  (path, model, permission) => async (req, res) => {
    const recordId = int(req.params.id, "ID");
    const result = await serializableTransaction(async (tx) => {
      const record = await tx[model].findUnique({
        where: {
          id: recordId,
        },
        include: {
          items: true,
        },
      });
      if (!record) throw bad("Transaction not found.", 404);
      req.branchContext.requireAccess(record.branchId);
      if (record.status !== "POSTED")
        throw bad("Transaction is already deleted.", 409);
      const changed = await tx[model].updateMany({
        where: {
          id: recordId,
          status: "POSTED",
        },
        data: {
          status: "CANCELLED",
        },
      });
      if (changed.count !== 1)
        throw bad("Transaction changed. Reload it.", 409);
      if (model === "purchase") {
        await postPurchase(tx, record, req.user.id, true);
      } else {
        await postSale(tx, record, req.user.id, true);
        await applySaleCommission(tx, record, req.user.id, true);
      }
      return record;
    });
    res.json({
      data: visibleRecord(result, model, req.user),
    });
  };
export const handleTransactions6 =
  (path, model, permission) => async (req, res) => {
    const recordId = int(req.params.id, "ID");
    const result = await serializableTransaction(async (tx) => {
      const old = await tx[model].findUnique({
        where: {
          id: recordId,
        },
        include: {
          items: true,
        },
      });
      if (!old) throw bad("Transaction not found.", 404);
      req.branchContext.requireAccess(old.branchId);
      if (old.status !== "POSTED")
        throw bad("Only posted transactions can be edited.", 409);
      if (req.body.invoiceNumber === old.invoiceNumber) {
        throw bad("Use a new invoice number for the corrected transaction.");
      }
      const changed = await tx[model].updateMany({
        where: {
          id: recordId,
          status: "POSTED",
        },
        data: {
          status: "CANCELLED",
        },
      });
      if (changed.count !== 1)
        throw bad("Transaction changed. Reload it.", 409);
      if (model === "purchase") {
        await postPurchase(tx, old, req.user.id, true);
      } else {
        await postSale(tx, old, req.user.id, true);
        await applySaleCommission(tx, old, req.user.id, true);
      }
      return createPostedTransaction(
        tx,
        model,
        req.body,
        req.user.id,
        req.branchContext.resolveWriteBranch(req.body.branchId || old.branchId),
      );
    });
    res.json({
      data: visibleRecord(result, model, req.user),
    });
  };
