import BaseRepository from "../../../../core/repositories/baseRepository.js";

class AuthRepository extends BaseRepository {
  constructor() {
    super("user");
  }

  findByEmail(email) {
    return this.findFirst({
      where: {
        email,
      },

      select: {
        id: true,

        uuid: true,

        firstName: true,

        lastName: true,

        email: true,

        password: true,

        status: true,

        permissions: true,

        isMainAdmin: true,

        tokenVersion: true,

        createdAt: true,

        updatedAt: true,
      },
    });
  }

  create(data, tx) {
    return super.create(
      data,

      tx,
    );
  }
}

export default new AuthRepository();
