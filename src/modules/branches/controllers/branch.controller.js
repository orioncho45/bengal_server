import {
  assignedBranchIds,
  createBranch,
  findBranch,
  listBranches,
  replaceAssignments,
  updateBranch,
} from "../services/branch.service.js";

function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function id(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw bad("Invalid ID.");
  return number;
}

function values(body) {
  const code = String(body.code || "")
    .trim()
    .toUpperCase();
  const name = String(body.name || "").trim();
  if (!code || code.length > 30 || !/^[A-Z0-9_-]+$/.test(code)) {
    throw bad(
      "Branch code must be 1 to 30 letters, digits, dashes or underscores.",
    );
  }
  if (!name || name.length > 255) throw bad("Branch name is required.");
  return { code, name, isActive: body.isActive !== false };
}

export function authorized(req, res) {
  res.json({ data: req.branchContext.branches });
}

export async function list(req, res) {
  res.json({ data: await listBranches() });
}

export async function create(req, res) {
  const branch = await createBranch(values(req.body));
  res.status(201).json({ data: branch });
}

export async function update(req, res) {
  const branchId = id(req.params.id);
  const current = await findBranch(branchId);
  if (!current) throw bad("Branch not found.", 404);
  const data = values(req.body);
  if (current.isDefault && !data.isActive) {
    throw bad("The default branch cannot be deactivated.");
  }
  res.json({ data: await updateBranch(branchId, data) });
}

export async function userAssignments(req, res) {
  res.json({ data: await assignedBranchIds(id(req.params.id)) });
}

export async function assignUser(req, res) {
  const branchIds = req.body.branchIds;
  if (!Array.isArray(branchIds) || !branchIds.length) {
    throw bad("Assign at least one branch.");
  }
  const uniqueIds = [...new Set(branchIds.map(id))];
  const result = await replaceAssignments(id(req.params.id), uniqueIds);
  if (result.error) throw bad(result.error, result.status);
  res.json({ data: result.data });
}
