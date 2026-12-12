import nodemailer from "nodemailer";

import ServiceUnavailableError from "../../../../core/errors/serviceUnavailable.error.js";

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  const port = Number(process.env.SMTP_PORT || 587);

  return nodemailer.createTransport({
    host,
    port,
    secure:
      String(process.env.SMTP_SECURE).toLowerCase() === "true" || port === 465,
    auth: {
      user,
      pass,
    },
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
  });
}

class EmailService {
  constructor() {
    this.transporter = createTransporter();
  }

  ensureConfigured() {
    if (this.transporter) {
      return;
    }

    if (String(process.env.MAIL_LOG_CODES).toLowerCase() === "true") {
      return;
    }

    throw new ServiceUnavailableError(
      "Email service is not configured. Add the SMTP environment variables.",
    );
  }

  async verifyConnection() {
    this.ensureConfigured();

    if (!this.transporter) {
      console.warn("SMTP is disabled. Development email logging is enabled.");
      return false;
    }

    await this.transporter.verify();
    console.log("Brevo SMTP connection verified");

    return true;
  }

  async sendPasswordResetCode({ email, firstName, code }) {
    this.ensureConfigured();

    if (!this.transporter) {
      console.info(
        `[development mail] Password reset code for ${email}: ${code}`,
      );
      return;
    }

    const sender =
      process.env.MAIL_FROM || "Malenia Watch Shop <noreply@yourdomain.com>";

    const info = await this.transporter.sendMail({
      from: sender,
      to: email,
      subject: "Your Malenia Admin password reset code",
      text:
        `Hello ${firstName},\n\n` +
        `Your Malenia Admin password reset code is: ${code}\n\n` +
        `It expires in 10 minutes.\n\n` +
        `If you did not request this code, you can ignore this email.`,
      html: `
                <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#171717">
                    <h2 style="margin-bottom:24px">Malenia Watch Shop</h2>

                    <p>Hello ${firstName},</p>

                    <p>Your password reset code is:</p>

                    <div
                        style="
                            display:inline-block;
                            margin:12px 0 20px;
                            padding:14px 20px;
                            background:#f3f3f3;
                            border-radius:6px;
                            font-size:28px;
                            font-weight:700;
                            letter-spacing:6px;
                        "
                    >
                        ${code}
                    </div>

                    <p>This code expires in 10 minutes.</p>

                    <p style="color:#666;font-size:13px;margin-top:28px">
                        If you did not request this code, you can safely ignore this email.
                    </p>
                </div>
            `,
    });

    console.log("Password reset email sent:", info.messageId);
  }
}

export default new EmailService();
