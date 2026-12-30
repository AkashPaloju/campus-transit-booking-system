import { balance, reset } from "./seed.mjs";

const msgFull = "No seats available on the selected shuttle";
const id = String;

async function audit(f, attempts, previous) {
  const { db } = f;
  const [tickets, ledger, users, shuttle] = await Promise.all([
    db.collection("bookings").find().toArray(), db.collection("transactions").find().toArray(),
    db.collection("users").find({ role: "student" }).toArray(), db.collection("shuttles").findOne({ _id: f.shuttles[0]._id }),
  ]);
  const failed = [];
  const verify = (ok, label) => { if (!ok) failed.push(label); };
  const ticketByUser = new Map(tickets.map(ticket => [id(ticket.userId), ticket]));
  const ticketById = new Map(tickets.map(ticket => [id(ticket._id), ticket]));
  const ledgerByTicket = new Map();
  const delta = new Map();
  for (const entry of ledger) {
    const key = id(entry.bookingId);
    const user = id(entry.userId);
    const ticket = ticketById.get(key);
    verify(ticket && id(ticket.userId) === user && entry.status === "success" && entry.amount === ticket.fare, "unmatched ledger entry");
    const entries = ledgerByTicket.get(key) ?? [];
    entries.push(entry);
    ledgerByTicket.set(key, entries);
    delta.set(user, (delta.get(user) ?? 0) + (entry.type === "credit" ? entry.amount : -entry.amount));
  }
  const confirmed = tickets.filter(ticket => ticket.status === "upcoming").length;
  verify(confirmed <= shuttle.capacity && shuttle.occupancy === confirmed && shuttle.occupancy >= 0, "seat capacity or counter invariant");
  verify(tickets.length === ticketByUser.size, "duplicate ticket for a student");
  for (const ticket of tickets) {
    const entries = ledgerByTicket.get(id(ticket._id)) ?? [];
    verify(entries.filter(entry => entry.type === "debit").length === 1, "ticket debit count");
    verify(entries.filter(entry => entry.type === "credit").length === Number(ticket.status === "cancelled"), "ticket refund count");
  }
  for (const user of users) {
    verify(user.walletBalance === balance + (delta.get(id(user._id)) ?? 0), "wallet reconciliation");
  }
  for (const row of attempts) {
    const ticket = ticketByUser.get(id(row.user._id));
    if (row.kind === "booking") {
      verify(row.status === 201 ? ticket?.status === "upcoming" : !ticket && !delta.has(id(row.user._id)), "booking response versus stored ticket or charge");
    } else {
      verify(previous.has(id(row.user._id)) && ticket?.status === (row.status === 200 ? "cancelled" : "upcoming"), "cancellation response versus stored ticket");
    }
  }
  return { confirmed, seatsLeft: shuttle.capacity - shuttle.occupancy, tickets: tickets.length, ledger: ledger.length, issues: [...new Set(failed)] };
}

async function conflicts(db) {
  const result = await db.admin().serverStatus();
  return result.metrics?.operation?.writeConflicts ?? null;
}

export async function correctness(f, request, body, emit) {
  for (const mixed of [false, true]) {
    for (let trial = 1; trial <= 10; trial++) {
      await reset(f);
      const previous = new Map();
      if (mixed) {
        for (const user of f.students.slice(0, 20)) {
          const response = await request("POST", "/booking", user, body(0));
          if (response.status !== 201) throw new Error("Mixed-run setup failed to book an initial seat");
        }
        const tickets = await f.db.collection("bookings").find().toArray();
        for (const ticket of tickets) previous.set(id(ticket.userId), id(ticket._id));
      }
      const conflictBefore = await conflicts(f.db);
      const started = performance.now();
      const attempts = await Promise.all(f.students.map(async (user) => {
        const bookingId = previous.get(id(user._id));
        const response = bookingId
          ? await request("POST", "/booking/cancel", user, { bookingId })
          : await request("POST", "/booking", user, body(0));
        return { user, kind: bookingId ? "cancel" : "booking", ...response };
      }));
      const elapsedMs = performance.now() - started;
      const conflictAfter = await conflicts(f.db);
      const outcome = { booked: 0, full: 0, cancelled: 0, unexpected: 0, http5xx: 0, timeouts: 0, other: 0 };
      const unexpectedTypes = {};
      for (const row of attempts) {
        if (row.kind === "booking" && row.status === 201) outcome.booked++;
        else if (row.kind === "booking" && row.status === 409 && row.json?.msg === msgFull) outcome.full++;
        else if (row.kind === "cancel" && row.status === 200) outcome.cancelled++;
        else {
          outcome.unexpected++;
          const category = row.status >= 500 ? "http5xx" : row.timeout ? "timeouts" : "other";
          outcome[category]++;
          const key = `${row.kind}:${row.status || row.error}`;
          unexpectedTypes[key] = (unexpectedTypes[key] ?? 0) + 1;
        }
      }
      const checked = await audit(f, attempts, previous);
      emit({ stage: "A", mixed, trial, elapsedMs, ...outcome, ...checked, unexpectedTypes,
        emptySeatsWithErrors: outcome.unexpected ? checked.seatsLeft : 0,
        mongoWriteConflicts: conflictBefore == null || conflictAfter == null ? null : conflictAfter - conflictBefore });
      if (checked.issues.length) throw new Error("Booking invariant failed. Benchmark stopped before further runs.");
    }
  }
}
