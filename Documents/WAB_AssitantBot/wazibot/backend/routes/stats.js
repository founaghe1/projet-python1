const express   = require("express");
const router    = require("express").Router();
const auth      = require("../middleware/auth");
const Message   = require("../models/Message");
const Order     = require("../models/Order");
const Client    = require("../models/Client");
const AutoReply = require("../models/AutoReply");

router.use(auth);

router.get("/overview", async (req, res) => {
  try {
    const shopId = req.user._id;

    const now  = new Date();
    const tod  = new Date(now); tod.setHours(0,0,0,0);
    const yest = new Date(tod); yest.setDate(yest.getDate()-1);
    const wk   = new Date(tod); wk.setDate(wk.getDate()-6);
    const lwk  = new Date(wk);  lwk.setDate(lwk.getDate()-7);
    const mo   = new Date(now.getFullYear(), now.getMonth(), 1);

    // Filtres de base par boutique
    const msgBase = { shopId };
    const ordBase = { shopId };

    const [
      msgsToday, msgsYest,
      ordToday,  ordYest,
      totClients, newCliWk, newCliLwk,
      revAgg, ordsPDayAgg,
      totOut, botOut,
      dlv, nonCanc,
      trigAgg,
      byStatusAgg,
    ] = await Promise.all([
      Message.countDocuments({ ...msgBase, direction:"inbound",  createdAt:{ $gte:tod } }),
      Message.countDocuments({ ...msgBase, direction:"inbound",  createdAt:{ $gte:yest, $lt:tod } }),
      Order.countDocuments({ ...ordBase, createdAt:{ $gte:tod } }),
      Order.countDocuments({ ...ordBase, createdAt:{ $gte:yest, $lt:tod } }),
      // Clients : ceux qui ont au moins une commande dans ce shop
      Order.distinct("client", ordBase).then(ids => ids.length),
      Order.distinct("client", { ...ordBase, createdAt:{ $gte:wk } }).then(ids => ids.length),
      Order.distinct("client", { ...ordBase, createdAt:{ $gte:lwk, $lt:wk } }).then(ids => ids.length),
      Order.aggregate([{ $match:{ ...ordBase, createdAt:{ $gte:mo }, isPaid:true } }, { $group:{ _id:null, total:{ $sum:"$totalAmount" } } }]),
      Order.aggregate([{ $match:{ ...ordBase, createdAt:{ $gte:wk } } }, { $group:{ _id:{ $dateToString:{ format:"%Y-%m-%d", date:"$createdAt" } }, n:{ $sum:1 }, rev:{ $sum:"$totalAmount" } } }, { $sort:{ _id:1 } }]),
      Message.countDocuments({ ...msgBase, direction:"outbound" }),
      Message.countDocuments({ ...msgBase, direction:"outbound", source:"bot" }),
      Order.countDocuments({ ...ordBase, status:"delivered" }),
      Order.countDocuments({ ...ordBase, status:{ $ne:"cancelled" } }),
      AutoReply.aggregate([{ $match:{ owner: shopId } }, { $group:{ _id:null, total:{ $sum:"$triggerCount" } } }]),
      Order.aggregate([{ $match: ordBase }, { $group:{ _id:"$status", count:{ $sum:1 } } }]),
    ]);

    const DAYS = ["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"];
    const perDay = [];
    for (let i=6; i>=0; i--) {
      const d  = new Date(tod); d.setDate(d.getDate()-i);
      const key = d.toISOString().split("T")[0];
      const found = ordsPDayAgg.find((r) => r._id === key);
      perDay.push({ jour: i===0 ? "Auj" : DAYS[d.getDay()], commandes: found?.n||0, revenus: found?.rev||0 });
    }

    const botRate    = totOut>0 ? Math.round(botOut/totOut*100) : 0;
    const satisfRate = nonCanc>0 ? Math.round(dlv/nonCanc*100) : 0;
    const capRate    = ordToday>0 && msgsToday>0 ? Math.min(100, Math.round(ordToday/msgsToday*100)) : 0;

    const byStatus = byStatusAgg.reduce((acc, s) => ({ ...acc, [s._id]: s.count }), {});

    res.json({
      messages:{ today:msgsToday, yesterday:msgsYest, diff:msgsToday-msgsYest },
      orders:  { today:ordToday, yesterday:ordYest, diff:ordToday-ordYest, perDay, byStatus },
      clients: { total:totClients, newThisWeek:newCliWk, diff:newCliWk-newCliLwk },
      revenue: { month: revAgg[0]?.total||0 },
      bot:     { botReplies:botOut, manualReplies:totOut-botOut, botRate, satisfRate, capRate, totalTriggers:trigAgg[0]?.total||0 },
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
