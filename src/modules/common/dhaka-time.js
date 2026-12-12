const dhakaFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function badDate(message) {
  return Object.assign(new Error(message), { status: 400 });
}

export function dhakaDateKey(value = new Date()) {
  const parts = Object.fromEntries(
    dhakaFormatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );

  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function parseDateKey(value, label = "Date") {
  const text = String(value ?? "");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw badDate(`${label} must use YYYY-MM-DD.`);
  }

  const date = new Date(`${text}T00:00:00.000Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== text
  ) {
    throw badDate(`${label} is invalid.`);
  }

  return date;
}

export function nextDateKey(key) {
  const date = parseDateKey(key);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function dhakaDayStart(key) {
  parseDateKey(key);
  return new Date(`${key}T00:00:00+06:00`);
}

export function periodFromQuery(query = {}) {
  const today = dhakaDateKey();
  const mode = String(query.period || "monthly");
  let from;
  let to;

  if (mode === "daily") {
    from = query.date || today;
    to = from;
  } else if (mode === "monthly") {
    const month = String(query.month || today.slice(0, 7));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw badDate("Month must use YYYY-MM.");
    }
    from = `${month}-01`;
    const [year, monthNumber] = month.split("-").map(Number);
    to = `${month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, "0")}`;
  } else if (mode === "yearly") {
    const year = String(query.year || today.slice(0, 4));
    if (!/^\d{4}$/.test(year)) {
      throw badDate("Year must use YYYY.");
    }
    from = `${year}-01-01`;
    to = `${year}-12-31`;
  } else if (mode === "custom") {
    from = query.from;
    to = query.to;
  } else {
    throw badDate("Invalid reporting period.");
  }

  const fromDate = parseDateKey(from, "From date");
  const toDate = parseDateKey(to, "To date");

  if (fromDate > toDate) {
    throw badDate("From date cannot be after to date.");
  }

  return {
    fromDate,
    toDate,
    fromTimestamp: dhakaDayStart(from),
    toTimestamp: dhakaDayStart(nextDateKey(to)),
    from,
    to,
  };
}

export function monthDates(month) {
  const period = periodFromQuery({ period: "monthly", month });
  const dates = [];

  for (let key = period.from; key <= period.to; key = nextDateKey(key)) {
    dates.push(key);
  }

  return dates;
}
