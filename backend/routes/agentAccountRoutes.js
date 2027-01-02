const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  listAccountContexts,
  AccountAccessError,
} = require("../services/agentAccountService");

const router = express.Router();
router.use(protect, authorize("agent"));
router.get("/accounts", async (req, res, next) => {
  try {
    const contexts = await listAccountContexts(req.user);
    return res.json({
      accounts: contexts.map(({ account, role }) => ({
        _id: account._id,
        type: account.type,
        name: account.name,
        ownerUserId: account.ownerUserId,
        role,
        status: account.status,
      })),
    });
  } catch (error) {
    if (error instanceof AccountAccessError)
      return res
        .status(error.status)
        .json({ code: error.code, message: error.message });
    return next(error);
  }
});
module.exports = router;
