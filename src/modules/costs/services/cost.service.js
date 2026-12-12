import { Prisma } from "@prisma/client";
import { dhakaDateKey, parseDateKey } from "../../common/dhaka-time.js";

function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function name(value) {
  const result = String(value ?? "").trim();
  if (!result || result.length > 255)
    throw bad("Name must be 1 to 255 characters.");
  return result;
}
function optionalText(value) {
  const result = String(value ?? "").trim();
  if (result.length > 1000) throw bad("Notes must be at most 1000 characters.");
  return result || null;
}
function amount(value) {
  let result;
  try {
    result = new Prisma.Decimal(value);
  } catch {
    throw bad("Amount must be a valid number.");
  }
  if (!result.isFinite() || result.lte(0) || result.decimalPlaces() > 2) {
    throw bad("Amount must be positive with at most two decimal places.");
  }
  return result;
}
export function fixedData(body) {
  const startDate = parseDateKey(body.startDate, "Start date");
  const endDate = body.endDate ? parseDateKey(body.endDate, "End date") : null;
  if (endDate && endDate < startDate)
    throw bad("End date cannot precede start date.");
  return {
    name: name(body.name),
    amount: amount(body.amount),
    startDate,
    endDate,
    isActive: body.isActive !== false,
    notes: optionalText(body.notes),
  };
}
export function costData(body) {
  return {
    name: name(body.name),
    amount: amount(body.amount),
    date: parseDateKey(body.date || dhakaDateKey()),
    notes: optionalText(body.notes),
  };
}
