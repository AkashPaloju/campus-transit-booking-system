import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";

dotenv.config(); 

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ msg: "No token, authorization denied" });
  }

  const token = authHeader.split(" ")[1];
  let userId;
  try {
    ({ userId } = jwt.verify(token, process.env.JWT_SECRET));
  } catch (err) {
    console.error("Token verification failed:", err);
    return res.status(401).json({ msg: "Token is not valid" });
  }
  if (!mongoose.isObjectIdOrHexString(userId)) {
    return res.status(401).json({ msg: "Token is not valid" });
  }

  try {
    const user = await User.findById(userId).select("universityId role").lean();
    if (!user?.universityId) {
      return res.status(401).json({ msg: "User has no campus membership" });
    }

    req.user = { userId: user._id, role: user.role };
    req.universityId = user.universityId;
    next();
  } catch (err) {
    console.error("Error loading authenticated user:", err);
    return res.status(500).json({ msg: "Server error" });
  }
};

export default authMiddleware;
