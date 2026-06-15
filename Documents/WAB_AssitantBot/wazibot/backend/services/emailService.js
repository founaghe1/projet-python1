const nodemailer = require("nodemailer");

let _transporter = null;

function getTransporter() {
  if (!_transporter) {
    _transporter = nodemailer.createTransport({
      host:   process.env.SMTP_HOST || "smtp.gmail.com",
      port:   parseInt(process.env.SMTP_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return _transporter;
}

function maskEmail(email) {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}***@${domain}`;
}

async function sendOTPEmail(to, code, type = "verify") {
  const isReset  = type === "reset";
  const subject  = isReset ? "Réinitialisation de mot de passe — WaziBot" : "Code de vérification — WaziBot";
  const title    = isReset ? "Réinitialisation de mot de passe" : "Vérification de votre numéro";
  const subtitle = isReset
    ? "Vous avez demandé à réinitialiser votre mot de passe WaziBot."
    : "Entrez ce code pour finaliser la création de votre boutique.";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">

        <!-- Logo -->
        <tr><td align="center" style="padding-bottom:24px">
          <div style="display:inline-flex;align-items:center;gap:8px">
            <div style="background:#10b981;width:40px;height:40px;border-radius:10px;display:inline-block;text-align:center;line-height:40px;font-size:20px">💬</div>
            <span style="font-size:20px;font-weight:700;color:#0f172a">WaziBot</span>
          </div>
        </td></tr>

        <!-- Card -->
        <tr><td style="background:#ffffff;border-radius:16px;padding:36px 32px;box-shadow:0 4px 24px rgba(0,0,0,0.06)">

          <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;text-align:center">${title}</h2>
          <p style="margin:0 0 28px;color:#64748b;font-size:14px;text-align:center;line-height:1.5">${subtitle}</p>

          <!-- Code -->
          <div style="background:#f0fdf4;border:2px dashed #10b981;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px">
            <div style="font-size:40px;font-weight:800;letter-spacing:12px;color:#0f172a;font-family:monospace">${code}</div>
          </div>

          <p style="margin:0 0 8px;color:#94a3b8;font-size:12px;text-align:center">
            Ce code expire dans <strong style="color:#64748b">10 minutes</strong>.
          </p>
          <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center">
            Si vous n'avez pas demandé ce code, ignorez cet email.
          </p>
        </td></tr>

        <!-- Footer -->
        <tr><td align="center" style="padding-top:20px">
          <p style="margin:0;color:#94a3b8;font-size:11px">
            © ${new Date().getFullYear()} WaziBot · Assistant commercial WhatsApp
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

  await getTransporter().sendMail({
    from:    `"WaziBot" <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
  });

  console.log(`[EMAIL] OTP envoyé à ${maskEmail(to)} — code: ${code}`);
}

module.exports = { sendOTPEmail, maskEmail };
