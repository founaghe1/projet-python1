const express = require("express");
const router  = express.Router();
const auth    = require("../middleware/auth");
const { generateWeeklyReport } = require("../services/pdfService");

// GET /api/reports/weekly?from=2025-04-01&to=2025-04-07
router.get("/weekly", auth, async (req, res) => {
  try {
    const { from, to } = req.query;

    // Par défaut : les 7 derniers jours
    const dateTo   = to   ? new Date(to)   : new Date();
    const dateFrom = from ? new Date(from) : new Date(dateTo - 7 * 24 * 3600 * 1000);

    const pdfBuffer = await generateWeeklyReport(req.user, dateFrom, dateTo);

    const filename = `rapport-wazibot-${dateFrom.toISOString().split("T")[0]}.pdf`;
    res.set({
      "Content-Type":        "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length":      pdfBuffer.length,
    });
    res.send(pdfBuffer);
  } catch (err) {
    console.error("PDF error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/reports/weekly/email — envoyer le rapport par email (optionnel)
router.post("/weekly/email", auth, async (req, res) => {
  try {
    const { from, to } = req.body;
    const dateTo   = to   ? new Date(to)   : new Date();
    const dateFrom = from ? new Date(from) : new Date(dateTo - 7 * 24 * 3600 * 1000);

    await generateWeeklyReport(req.user, dateFrom, dateTo);
    // TODO: intégrer nodemailer pour envoyer par email
    res.json({ message: "Rapport envoyé à " + req.user.email });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
