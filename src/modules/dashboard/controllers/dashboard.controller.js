import { dashboardSummary } from "../services/dashboard.service.js";

export async function getSummary(req, res) {
  const data = await dashboardSummary(req.user, req.branchContext);
  res.json({ data });
}
