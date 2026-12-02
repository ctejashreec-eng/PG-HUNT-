import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { createInitialState } from "./data.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const localFile = path.join(serverDirectory, "data", "pg-hunt.json");
const stateSchema = new mongoose.Schema(
  { key: { type: String, unique: true }, value: mongoose.Schema.Types.Mixed },
  { versionKey: false },
);
const StateModel = mongoose.models.PGHuntState || mongoose.model("PGHuntState", stateSchema);

let state;
let usingMongo = false;

function removeSampleData(currentState) {
  const sampleUserIds = new Set(
    currentState.users.filter((user) => user.email?.endsWith("@pghunt.demo")).map((user) => user.id),
  );
  const retiredListings = currentState.listings.filter((listing) =>
    listing.demo || listing.sourceUrl || sampleUserIds.has(listing.ownerId),
  );
  const retiredIds = new Set(retiredListings.map((listing) => listing.id));
  const originalUserCount = currentState.users.length;
  const originalListingCount = currentState.listings.length;
  const originalEnquiryCount = currentState.enquiries.length;

  currentState.users = currentState.users.filter((user) => !sampleUserIds.has(user.id));
  currentState.listings = currentState.listings.filter((listing) => !retiredIds.has(listing.id));
  currentState.users.forEach((user) => {
    user.saved = (user.saved || []).filter((id) => !retiredIds.has(id));
  });
  currentState.enquiries = currentState.enquiries.filter((enquiry) =>
    !retiredIds.has(enquiry.listingId)
      && !sampleUserIds.has(enquiry.studentId)
      && !sampleUserIds.has(enquiry.ownerId),
  );
  return currentState.users.length !== originalUserCount
    || currentState.listings.length !== originalListingCount
    || currentState.enquiries.length !== originalEnquiryCount;
}

async function persist() {
  if (usingMongo) {
    await StateModel.updateOne({ key: "primary" }, { $set: { value: state } }, { upsert: true });
    return;
  }
  await writeFile(localFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export async function initializeStore() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    usingMongo = true;
    const stored = await StateModel.findOne({ key: "primary" }).lean();
    state = stored?.value ?? (await createInitialState());
    if (!stored || removeSampleData(state)) await persist();
    console.log("PG HUNT storage: MongoDB");
    return;
  }

  await mkdir(path.dirname(localFile), { recursive: true });
  try {
    state = JSON.parse(await readFile(localFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    state = await createInitialState();
    await persist();
  }
  if (removeSampleData(state)) await persist();
  console.log(`PG HUNT storage: local mode (${localFile})`);
}

export function getState() {
  if (!state) throw new Error("Storage has not been initialized.");
  return state;
}

export async function saveState(nextState) {
  state = nextState;
  await persist();
  return state;
}

export function isMongoEnabled() {
  return usingMongo;
}
