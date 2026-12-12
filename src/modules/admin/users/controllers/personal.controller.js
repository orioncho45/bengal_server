import personalService from "../services/personal.service.js";

class PersonalController {
  async me(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await personalService.getMe(req.user.id),
      });
    } catch (error) {
      next(error);
    }
  }

  async updateMe(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await personalService.updateMe(req.user.id, req.body),
        message: "Profile updated successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req, res, next) {
    try {
      return res.json({
        success: true,
        data: await personalService.changePassword(req.user.id, req.body),
        message: "Password changed successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  async requestPasswordReset(req, res, next) {
    try {
      await personalService.requestPasswordReset(req.body.email);
      return res.json({
        success: true,
        message: "If that email exists, a reset code has been sent.",
      });
    } catch (error) {
      next(error);
    }
  }

  async resetPassword(req, res, next) {
    try {
      await personalService.resetPassword(req.body);
      return res.json({
        success: true,
        message: "Password reset successfully. You can now sign in.",
      });
    } catch (error) {
      next(error);
    }
  }
}

export default new PersonalController();
