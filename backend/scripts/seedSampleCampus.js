import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import University from "../models/University.js";
import User from "../models/User.js";
import Stop from "../models/Stop.js";
import Route from "../models/Route.js";
import Shuttle from "../models/Shuttle.js";
import Transaction from "../models/Transaction.js";

async function createMissing(Model, filter, fields, session) {
  const existing = await Model.findOne(filter).session(session);
  if (existing) return existing;

  const [created] = await Model.create([{ ...filter, ...fields }], { session });
  return created;
}

function mapFixtureKey(ids, key, id, label) {
  if (!key || ids.has(key)) {
    throw new Error(`Each ${label} must have a unique, non-empty key within its campus.`);
  }
  ids.set(key, id);
}

function referencedId(ids, key, label) {
  const id = ids.get(key);
  if (!id) throw new Error(`Unknown ${label} key "${key}" in campus fixture.`);
  return id;
}

async function seedCampus({ university, users, stops, routes, shuttles }, session) {
  const campus = await createMissing(University, { universityId: university.universityId }, {
    ...university,
    universityAdminEmails: users.filter(({ role }) => role === "admin").map(({ email }) => email),
  }, session);
  if (campus.universityDomain !== university.universityDomain) {
    throw new Error(`Domain mismatch for university "${university.universityId}".`);
  }
  const universityId = campus._id;

  const stopIds = new Map();
  for (const { key, name, ...fields } of stops) {
    const stop = await createMissing(Stop, { universityId, name }, fields, session);
    mapFixtureKey(stopIds, key, stop._id, "stop");
  }

  const routeIds = new Map();
  for (const { key, name, stopKeys, ...fields } of routes) {
    const route = await createMissing(Route, { universityId, name }, {
      ...fields,
      stops: stopKeys.map((stopKey) => referencedId(stopIds, stopKey, "stop")),
    }, session);
    mapFixtureKey(routeIds, key, route._id, "route");
  }

  for (const { shuttleNumber, routeKey, ...fields } of shuttles) {
    const shuttle = await createMissing(Shuttle, { shuttleNumber }, {
      ...fields,
      universityId,
      currentRoute: referencedId(routeIds, routeKey, "route"),
    }, session);
    if (!shuttle.universityId.equals(universityId)) {
      throw new Error(`Shuttle "${shuttleNumber}" belongs to another campus.`);
    }
  }

  for (const { email, password, ...account } of users) {
    if (!email.endsWith(`@${campus.universityDomain}`)) {
      throw new Error(`Fixture account "${email}" must use the campus domain.`);
    }

    const existing = await User.findOne({ email }).session(session);
    if (existing) {
      if (!existing.universityId.equals(universityId) || existing.role !== account.role) {
        throw new Error(`Account "${email}" has a different campus or role.`);
      }
      continue;
    }

    const [user] = await User.create([{
      ...account,
      email,
      password: await bcrypt.hash(password, 10),
      universityId,
    }], { session });
    if (user.walletBalance > 0) {
      await Transaction.create([{
        userId: user.id,
        amount: user.walletBalance,
        type: "credit",
        paymentMethod: "admin",
        description: "Opening wallet balance",
      }], { session });
    }
  }
}

export async function seedCampusFixtures(campuses) {
  await mongoose.connection.transaction(async (session) => {
    for (const campus of campuses) {
      await seedCampus(campus, session);
    }
  });
}

async function main() {
  const { positionals: [uri = "", fixturePath], values: { extend } } = parseArgs({
    allowPositionals: true,
    options: { extend: { type: "boolean" } },
  });
  if (!/^mongodb:\/\/127\.0\.0\.1:37017\/shuttle_demo_[a-z0-9_]+(?:\?replicaSet=shuttle-local)?$/.test(uri)) {
    throw new Error("Pass a shuttle_demo_* database URI on 127.0.0.1:37017.");
  }

  const fixture = JSON.parse(await readFile(
    fixturePath || new URL("../fixtures/sample-campus.json", import.meta.url),
    "utf8"
  ));
  const campuses = fixture.campuses ?? [fixture];

  try {
    await mongoose.connect(uri, {
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 5000,
    });
    if (!extend) {
      const collections = await mongoose.connection.db.listCollections().toArray();
      if (collections.length > 0) {
        throw new Error("Database already contains collections. Pass --extend to add missing campus records.");
      }
    }

    await seedCampusFixtures(campuses);
    console.log(`Campus fixtures ready in ${mongoose.connection.name}: ${campuses.map(({ university }) => university.universityName).join(", ")}.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
