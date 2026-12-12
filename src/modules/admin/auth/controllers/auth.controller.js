import authService from "../services/auth.service.js";
class AuthController {
  async login(req, res, next) {
    try {
      const { email, password } = req.body;

      const data = await authService.login(email, password);

      return res.json({
        success: true,

        message: "Login successful.",

        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async signup(req, res, next) {
    try {
      const user = await authService.signup(req.body);

      return res.status(201).json({
        success: true,

        message: "Administrator request submitted for approval.",

        data: user,
      });
    } catch (err) {
      next(err);
    }
  }
}

export default new AuthController();
