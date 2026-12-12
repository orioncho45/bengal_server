import { Prisma } from "@prisma/client";
import prisma from "../../core/database/prisma.js";

export async function serializableTransaction(callback) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(callback, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 15000,
      });
    } catch (error) {
      if (error.code !== "P2034" || attempt === 2) {
        throw error;
      }
    }
  }
}
