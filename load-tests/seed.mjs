import { createRequire } from "node:module";

const require = createRequire(new URL("../backend/package.json", import.meta.url));
export const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { ObjectId } = mongoose.mongo;
export const balance = 10_000_000;

export async function seed(uri) {
  const url = new URL(uri);
  if (url.protocol !== "mongodb:" || url.hostname !== "127.0.0.1" ||
      url.pathname !== "/shuttle_demo_integration" || url.searchParams.get("replicaSet") !== "shuttle-local") {
    throw new Error("Benchmark requires the disposable loopback replica set");
  }
  await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  if ((await db.listCollections().toArray()).length) throw new Error("Benchmark database must start empty");
  const universityId = new ObjectId();
  const password = "disposable-load-fixture";
  const hash = await bcrypt.hash(password, 10);
  const studentCount = 500;
  const students = Array.from({ length: studentCount }, (_, index) => ({
    _id: new ObjectId(), name: `Student ${index + 1}`, email: `student${index + 1}@load.example`,
    password: hash, role: "student", universityId, walletBalance: balance,
  }));
  const admin = { ...students[0], _id: new ObjectId(), name: "Benchmark Admin",
    email: "admin@load.example", role: "admin", walletBalance: 0 };
  const stops = Array.from({ length: 50 }, (_, index) => ({
    _id: new ObjectId(), universityId, name: `Campus Stop ${index + 1}`,
    location: { lat: 23 + index / 1000, lng: 80 + index / 1000 }, campusZone: "Campus",
  }));
  const source = stops[0]._id;
  const destination = stops[1]._id;
  const routes = Array.from({ length: 201 }, (_, index) => ({
    _id: new ObjectId(), universityId, name: `Route ${index + 1}`, stops: [source, destination],
    timingSlots: [{ startTime: "08:00", endTime: "08:10", days: ["Mon"] }],
  }));
  const shuttles = routes.map((route, index) => ({
    _id: new ObjectId(), universityId, shuttleNumber: `LOAD-${index + 1}`,
    currentRoute: route._id, occupancy: 0, active: true, capacity: index === 0 ? 40 : 1_000_000,
  }));
  await db.collection("universities").insertOne({
    _id: universityId, universityId: "LOAD", universityName: "Benchmark Campus",
    universityLocation: "Local Test", universityDomain: "load.example", universityAdminEmails: [admin.email],
  });
  await db.collection("users").insertMany([...students, admin]);
  await db.collection("stops").insertMany(stops);
  await db.collection("routes").insertMany(routes);
  await db.collection("shuttles").insertMany(shuttles);
  return { db, students, admin, password, stops, routes, shuttles, source, destination, universityId };
}

export async function reset(fixture) {
  const { db } = fixture;
  await db.collection("bookings").deleteMany({});
  await db.collection("transactions").deleteMany({});
  await db.collection("shuttles").updateMany({}, { $set: { occupancy: 0 } });
  await db.collection("users").updateMany({ role: "student" }, { $set: { walletBalance: balance } });
}
