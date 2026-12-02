import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import University from "../models/University.js";
import User from "../models/User.js";
import Stop from "../models/Stop.js";
import Route from "../models/Route.js";
import Shuttle from "../models/Shuttle.js";
import Transaction from "../models/Transaction.js";

const uri = process.argv[2] || "";
if (!/^mongodb:\/\/127\.0\.0\.1:37017\/shuttle_demo_[a-z0-9_]+(?:\?replicaSet=shuttle-local)?$/.test(uri)) {
  throw new Error("Pass a new shuttle_demo_* database URI on 127.0.0.1:37017.");
}

const fixturePath = process.argv[3] || new URL("../fixtures/sample-campus.json", import.meta.url);
const { university, users, stops, routes, shuttles } = JSON.parse(
  await readFile(fixturePath, "utf8")
);

function fixtureIds(records, label) {
  const ids = new Map();
  for (const { key } of records) {
    if (!key || ids.has(key)) {
      throw new Error(`Each ${label} must have a unique, non-empty key.`);
    }
    ids.set(key, new mongoose.Types.ObjectId());
  }
  return ids;
}

function referencedId(ids, key, label) {
  const id = ids.get(key);
  if (!id) throw new Error(`Unknown ${label} key "${key}" in demo fixture.`);
  return id;
}

const universityId = new mongoose.Types.ObjectId();
const stopIds = fixtureIds(stops, "stop");
const routeIds = fixtureIds(routes, "route");
const routeDocuments = routes.map(({ key, stopKeys, ...route }) => ({
  ...route,
  _id: routeIds.get(key),
  universityId,
  stops: stopKeys.map((stopKey) => referencedId(stopIds, stopKey, "stop")),
}));
const shuttleDocuments = shuttles.map(({ routeKey, ...shuttle }) => ({
  ...shuttle,
  universityId,
  currentRoute: referencedId(routeIds, routeKey, "route"),
}));

try {
  await mongoose.connect(uri, {
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 5000,
  });
  const collections = await mongoose.connection.db.listCollections().toArray();
  if (collections.length > 0) {
    throw new Error("Demo database already contains collections. Choose a new database name.");
  }

  await University.create({
    ...university,
    _id: universityId,
    universityAdminEmails: users.filter(({ role }) => role === "admin").map(({ email }) => email),
  });
  await Stop.insertMany(stops.map(({ key, ...stop }) => ({
    ...stop,
    _id: stopIds.get(key),
    universityId,
  })));
  await Route.insertMany(routeDocuments);
  await Shuttle.insertMany(shuttleDocuments);

  for (const { password, ...account } of users) {
    const user = await User.create({
      ...account,
      password: await bcrypt.hash(password, 10),
      universityId,
    });
    if (user.walletBalance > 0) {
      await Transaction.create({
        userId: user.id,
        amount: user.walletBalance,
        type: "credit",
        paymentMethod: "admin",
        description: "Opening wallet balance",
      });
    }
  }
  console.log(`Demo fixture ready in ${mongoose.connection.name}.`);
} finally {
  await mongoose.disconnect();
}
