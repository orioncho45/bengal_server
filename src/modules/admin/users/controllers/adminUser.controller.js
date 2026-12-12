import adminUserService from "../services/adminUser.service.js";

class AdminUserController {
  async list(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await adminUserService.list(req.query),
      });
    } catch (error) {
      next(error);
    }
  }

  async get(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await adminUserService.get(req.params.id),
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      return res.status(201).json({
        success: true,
        message: "Administrator created.",
        data: await adminUserService.create(req.body),
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      return res.json({
        success: true,
        message: "Administrator updated.",
        data: await adminUserService.update(
          req.params.id,
          req.body,
          req.user.id,
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  async decide(req, res, next) {
    try {
      const data = await adminUserService.decide(
        req.params.id,
        req.body,
        req.user.id,
      );
      return res.json({
        success: true,
        message:
          String(req.body.decision).toUpperCase() === "REJECT"
            ? "Administrator request rejected."
            : "Administrator request approved.",
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async activate(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await adminUserService.setActive(
          req.params.id,
          "ACTIVE",
          req.body.updatedAt,
          req.user.id,
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  async deactivate(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await adminUserService.setActive(
          req.params.id,
          "SUSPENDED",
          req.body.updatedAt,
          req.user.id,
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  async setPermissions(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await adminUserService.setPermissions(
          req.params.id,
          req.body.permissions,
          req.body.updatedAt,
          req.user.id,
        ),
      });
    } catch (error) {
      next(error);
    }
  }
}

export default new AdminUserController();
