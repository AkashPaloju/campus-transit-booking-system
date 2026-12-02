import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";

const port = Number(process.argv[2] ?? 37017);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Pass a valid local MongoDB port.");
}

const setName = "shuttle-local";
const client = new mongoose.mongo.MongoClient(
  `mongodb://127.0.0.1:${port}/?directConnection=true`,
  { serverSelectionTimeoutMS: 5000 }
);

try {
  await client.connect();
  const admin = client.db("admin");
  const status = await admin.command({ replSetGetStatus: 1 }).catch((err) => {
    if (err.code === 94) return null; // NotYetInitialized
    throw err;
  });

  if (status && status.set !== setName) {
    throw new Error(`MongoDB on port ${port} uses replica set "${status.set}".`);
  }
  if (!status) {
    await admin.command({
      replSetInitiate: {
        _id: setName,
        members: [{ _id: 0, host: `localhost:${port}` }],
      },
    });
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    const hello = await admin.command({ hello: 1 });
    if (hello.setName === setName && hello.isWritablePrimary) {
      console.log(`Local replica set "${setName}" is writable on port ${port}.`);
      break;
    }
    if (attempt === 49) throw new Error("Timed out waiting for the local primary.");
    await delay(200);
  }
} finally {
  await client.close();
}
