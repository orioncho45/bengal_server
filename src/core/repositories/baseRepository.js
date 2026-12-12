import prisma from "../database/prisma.js";
import { guardedUpdate } from "../utils/optimisticConcurrency.js";
export default class BaseRepository {
  constructor(model) { this.model = model; }
  findFirst(options = {}) { return prisma[this.model].findFirst(options); }
  findById(id, tx = prisma) { return tx[this.model].findUnique({ where: { id: Number(id) } }); }
  create(data, tx = prisma) { return tx[this.model].create({ data }); }
  update(id, data, tx = prisma) {
    const { updatedAt, ...values } = data;
    if (this.model === "user") return guardedUpdate(tx.user, id, updatedAt, values, "user");
    return tx[this.model].update({ where: { id: Number(id) }, data: values });
  }
  delete(id, tx = prisma) { return tx[this.model].delete({ where: { id: Number(id) } }); }
}
