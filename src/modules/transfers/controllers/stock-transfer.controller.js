import { balance, movement } from "../services/stock-transfer.service.js";
import prisma from "../../../core/database/prisma.js";
import { serializableTransaction } from "../../common/transaction.js";
function bad(message, status = 400) {
  return Object.assign(new Error(message), {
    status,
  });
}
function id(value) {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw bad("Invalid ID.");
  return result;
}
function validateItems(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw bad("Add at least one product.");
  }
  const items = input.map((item) => ({
    productId: id(item.productId),
    quantity: id(item.quantity),
  }));
  if (new Set(items.map((item) => item.productId)).size !== items.length) {
    throw bad("Combine duplicate products into one line.");
  }
  return items;
}
function authorize(req, record) {
  req.branchContext.requireAccess(record.sourceBranchId);
  req.branchContext.requireAccess(record.destinationBranchId);
}
export const listTransfers = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const branchIds = req.branchContext.selectedId
    ? [req.branchContext.selectedId]
    : req.branchContext.branchIds;
  const where = {
    sourceBranchId: {
      in: req.branchContext.branchIds,
    },
    destinationBranchId: {
      in: req.branchContext.branchIds,
    },
    OR: [
      {
        sourceBranchId: {
          in: branchIds,
        },
      },
      {
        destinationBranchId: {
          in: branchIds,
        },
      },
    ],
  };
  const [items, total] = await prisma.$transaction([
    prisma.stockTransfer.findMany({
      where,
      include: {
        sourceBranch: true,
        destinationBranch: true,
        items: {
          include: {
            product: true,
          },
        },
      },
      orderBy: {
        id: "desc",
      },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.stockTransfer.count({
      where,
    }),
  ]);
  res.json({
    data: {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
};
export const getTransfer = async (req, res) => {
  const record = await prisma.stockTransfer.findUnique({
    where: {
      id: id(req.params.id),
    },
    include: {
      items: {
        include: {
          product: true,
        },
      },
      sourceBranch: true,
      destinationBranch: true,
    },
  });
  if (!record) throw bad("Transfer not found.", 404);
  authorize(req, record);
  res.json({
    data: record,
  });
};
export const createTransfer = async (req, res) => {
  const sourceBranchId = req.branchContext.resolveWriteBranch(
    req.body.sourceBranchId,
  );
  const destinationBranchId = req.branchContext.resolveWriteBranch(
    req.body.destinationBranchId,
  );
  if (sourceBranchId === destinationBranchId)
    throw bad("Branches must differ.");
  const items = validateItems(req.body.items);
  const products = await prisma.product.count({
    where: {
      id: {
        in: items.map((item) => item.productId),
      },
      isActive: true,
    },
  });
  if (products !== items.length) throw bad("Every product must be active.");
  const transferNumber = String(req.body.transferNumber || "").trim();
  if (!transferNumber || transferNumber.length > 100)
    throw bad("Transfer number is required.");
  const record = await prisma.stockTransfer.create({
    data: {
      transferNumber,
      sourceBranchId,
      destinationBranchId,
      notes: String(req.body.notes || "").trim() || null,
      createdById: req.user.id,
      items: {
        create: items,
      },
    },
    include: {
      items: true,
    },
  });
  res.status(201).json({
    data: record,
  });
};
export const updateDraft = async (req, res) => {
  const transferId = id(req.params.id);
  const current = await prisma.stockTransfer.findUnique({
    where: {
      id: transferId,
    },
  });
  if (!current) throw bad("Transfer not found.", 404);
  authorize(req, current);
  if (current.status !== "DRAFT")
    throw bad("Only draft transfers can be edited.", 409);
  const sourceBranchId = req.branchContext.resolveWriteBranch(
    req.body.sourceBranchId,
  );
  const destinationBranchId = req.branchContext.resolveWriteBranch(
    req.body.destinationBranchId,
  );
  if (sourceBranchId === destinationBranchId)
    throw bad("Branches must differ.");
  const items = validateItems(req.body.items);
  const products = await prisma.product.count({
    where: {
      id: {
        in: items.map((item) => item.productId),
      },
      isActive: true,
    },
  });
  if (products !== items.length) throw bad("Every product must be active.");
  const updated = await serializableTransaction(async (tx) => {
    const changed = await tx.stockTransfer.updateMany({
      where: {
        id: transferId,
        status: "DRAFT",
      },
      data: {
        sourceBranchId,
        destinationBranchId,
        notes: String(req.body.notes || "").trim() || null,
      },
    });
    if (changed.count !== 1)
      throw bad("Transfer status changed. Reload it.", 409);
    await tx.stockTransferItem.deleteMany({
      where: {
        stockTransferId: transferId,
      },
    });
    await tx.stockTransferItem.createMany({
      data: items.map((item) => ({
        ...item,
        stockTransferId: transferId,
      })),
    });
    return tx.stockTransfer.findUniqueOrThrow({
      where: {
        id: transferId,
      },
      include: {
        items: true,
      },
    });
  });
  res.json({
    data: updated,
  });
};
export const changeStatus = async (req, res) => {
  const action = req.params.action;
  if (!["dispatch", "receive", "cancel"].includes(action))
    throw bad("Unknown action.", 404);
  const result = await serializableTransaction(async (tx) => {
    const record = await tx.stockTransfer.findUnique({
      where: {
        id: id(req.params.id),
      },
      include: {
        items: true,
      },
    });
    if (!record) throw bad("Transfer not found.", 404);
    authorize(req, record);
    const expected =
      action === "dispatch"
        ? "DRAFT"
        : action === "receive"
          ? "DISPATCHED"
          : record.status;
    if (
      action === "cancel" &&
      !["DRAFT", "DISPATCHED"].includes(record.status)
    ) {
      throw bad("Only draft or in-transit transfers can be cancelled.", 409);
    }
    const nextStatus =
      action === "dispatch"
        ? "DISPATCHED"
        : action === "receive"
          ? "RECEIVED"
          : "CANCELLED";
    const changed = await tx.stockTransfer.updateMany({
      where: {
        id: record.id,
        status: expected,
      },
      data: {
        status: nextStatus,
        ...(action === "dispatch"
          ? {
              dispatchedAt: new Date(),
            }
          : {}),
        ...(action === "receive"
          ? {
              receivedAt: new Date(),
            }
          : {}),
        ...(action === "cancel"
          ? {
              cancelledAt: new Date(),
            }
          : {}),
      },
    });
    if (changed.count !== 1)
      throw bad("Transfer status changed. Reload it.", 409);
    for (const item of [...record.items].sort(
      (a, b) => a.productId - b.productId,
    )) {
      if (action === "dispatch") {
        const current = await balance(
          tx,
          record.sourceBranchId,
          item.productId,
        );
        await tx.stockTransferItem.update({
          where: {
            id: item.id,
          },
          data: {
            unitCost: current.averageCost,
          },
        });
        await movement(
          tx,
          record,
          item,
          record.sourceBranchId,
          "TRANSFER_OUT",
          -item.quantity,
          current.averageCost,
          req.user.id,
        );
      } else if (action === "receive") {
        await movement(
          tx,
          record,
          item,
          record.destinationBranchId,
          "TRANSFER_IN",
          item.quantity,
          item.unitCost,
          req.user.id,
        );
      } else if (record.status === "DISPATCHED") {
        await movement(
          tx,
          record,
          item,
          record.sourceBranchId,
          "REVERSAL",
          item.quantity,
          item.unitCost,
          req.user.id,
        );
      }
    }
    return tx.stockTransfer.findUniqueOrThrow({
      where: {
        id: record.id,
      },
      include: {
        items: true,
      },
    });
  });
  res.json({
    data: result,
  });
};
