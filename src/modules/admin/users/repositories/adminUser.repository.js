import prisma from "../../../../core/database/prisma.js";
import BaseRepository from "../../../../core/repositories/baseRepository.js";

const SORT_FIELDS = new Set([
  "firstName",
  "email",
  "status",
  "createdAt",
  "updatedAt",
]);

class AdminUserRepository extends BaseRepository {
  constructor() {
    super("user");
  }

  async search(query = {}) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const sortBy = SORT_FIELDS.has(query.sortBy) ? query.sortBy : "createdAt";
    const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
    const keyword = String(query.keyword ?? query.search ?? "").trim();
    const where = {};

    if (query.status) where.status = String(query.status).toUpperCase();
    if (query.isMainAdmin !== undefined) {
      where.isMainAdmin = String(query.isMainAdmin) === "true";
    }
    if (keyword) {
      where.OR = ["firstName", "lastName", "email"].map((field) => ({
        [field]: { contains: keyword, mode: "insensitive" },
      }));
    }

    const select = {
      id: true,
      uuid: true,
      firstName: true,
      lastName: true,
      email: true,
      status: true,
      permissions: true,
      isMainAdmin: true,
      createdAt: true,
      updatedAt: true,
    };
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select,
        orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}

export default new AdminUserRepository();
