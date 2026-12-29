const adminMiddleware = (req, res, next) => {
  if (!req.user?.userId || !req.universityId) {
    return res.status(401).json({ msg: "Not authenticated" });
  }
  if (req.user.role !== "admin") {
    return res.status(403).json({ msg: "Access denied: Admins only" });
  }

  next();
};

export default adminMiddleware;
