const express        = require("express");
const router         = express.Router();
const auth           = require("../middleware/auth");
const AdminVendorNote = require("../models/AdminVendorNote");

router.use(auth);

// GET /api/vendor-notes — historique des notes pour ce vendeur
router.get("/", async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const notes = await AdminVendorNote.find({ vendorId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(Number(limit));
    await AdminVendorNote.updateMany(
      { vendorId: req.user._id, fromRole: "admin", readByVendor: false },
      { readByVendor: true }
    );
    res.json(notes.reverse());
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/vendor-notes/unread — nb messages admin non lus
router.get("/unread", async (req, res) => {
  try {
    const count = await AdminVendorNote.countDocuments({
      vendorId:    req.user._id,
      fromRole:    "admin",
      readByVendor: false,
    });
    res.json({ count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/vendor-notes — vendeur envoie un message à l'admin
router.post("/", async (req, res) => {
  try {
    const { message } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "Message requis" });
    const note = await AdminVendorNote.create({
      vendorId:     req.user._id,
      fromRole:     "vendor",
      message:      message.trim(),
      readByVendor: true,
    });
    const io = req.app.get("io");
    if (io) io.to("admin").emit("note:new", note);
    res.status(201).json(note);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
