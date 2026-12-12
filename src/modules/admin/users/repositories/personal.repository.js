import BaseRepository from "../../../../core/repositories/baseRepository.js";

class PersonalRepository extends BaseRepository {
  constructor() {
    super("user");
  }
  updateMe(id, data, tx) {
    const { firstName, lastName, email, password, tokenVersion, updatedAt } =
      data;
    return this.update(
      id,
      { firstName, lastName, email, password, tokenVersion, updatedAt },
      tx,
    );
  }
}
export default new PersonalRepository();
