import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { newId } from "./data.js";
import { searchNearby } from "./nearby.js";
import { getState, initializeStore, saveState, isMongoEnabled } from "./store.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 4000);
const jwtSecret = process.env.JWT_SECRET || "local-only-change-before-deploy";
const uploadDirectory = path.join(directory, "uploads");
const allowedImageTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
  ["image/avif", ".avif"],
]);

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production.");
}
if (!process.env.JWT_SECRET) {
  console.warn("Using the local JWT secret. Set JWT_SECRET before deploying.");
}

const allowedOrigins = process.env.CORS_ORIGIN?.split(",").map((origin) => origin.trim()).filter(Boolean) || false;
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(uploadDirectory));

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDirectory,
    filename: (_request, file, callback) => {
      callback(null, `${randomUUID()}${allowedImageTypes.get(file.mimetype) || ""}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 8 },
  fileFilter: (_request, file, callback) => {
    if (!allowedImageTypes.has(file.mimetype)) {
      const error = new Error("Only image files are accepted.");
      error.statusCode = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
});

function publicUser(user) {
  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

function requireAuth(request, response, next) {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return response.status(401).json({ error: "Please sign in to continue." });
  try {
    request.auth = jwt.verify(token, jwtSecret);
    next();
  } catch {
    return response.status(401).json({ error: "Your session expired. Please sign in again." });
  }
}

function requireRole(role) {
  return (request, response, next) => {
    if (request.auth?.role !== role) {
      return response.status(403).json({ error: `A ${role} account is required for this action.` });
    }
    next();
  };
}

function listingWithOwner(listing, state) {
  const owner = state.users.find((user) => user.id === listing.ownerId);
  return {
    ...listing,
    ownerName: listing.sourceName || owner?.name || "PG owner",
    ownerEmail: listing.sourceUrl ? "" : owner?.email || "",
    ownerPhone: listing.sourceUrl ? "" : owner?.phone || "",
  };
}

function parseBoolean(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function listingMatches(listing, filters) {
  const normalized = (value) => String(value ?? "").trim().toLowerCase();
  if (filters.q && ![listing.name, listing.area, listing.address, listing.college, listing.sourceName].some((value) => normalized(value).includes(normalized(filters.q)))) return false;
  if (filters.kind && filters.kind !== "all" && listing.kind !== filters.kind) return false;
  if (filters.area && !normalized(listing.area).includes(normalized(filters.area))) return false;
  if (filters.sharing && !listing.sharing.includes(filters.sharing)) return false;
  const rentOption = filters.sharing
    ? listing.rentOptions?.find((option) => option.sharing === filters.sharing)
    : null;
  const rent = rentOption?.rent ?? listing.rent;
  if (filters.minRent != null && rent < filters.minRent) return false;
  if (filters.maxRent != null && rent > filters.maxRent) return false;
  for (const key of ["food", "wifi", "ac"]) {
    if (filters[key] === true && !listing[key]) return false;
  }
  if (filters.maxDistance != null && (listing.distanceKm == null || listing.distanceKm > filters.maxDistance)) return false;
  return true;
}

function sortListings(listings, sort, sharing) {
  const copy = [...listings];
  const price = (listing) => sharing
    ? listing.rentOptions?.find((option) => option.sharing === sharing)?.rent ?? listing.rent
    : listing.rent;
  if (sort === "price-desc") return copy.sort((a, b) => price(b) - price(a));
  if (sort === "distance") {
    return copy.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }
  if (sort === "rating") {
    const rating = (listing) => listing.sourceRating ?? (listing.reviews?.length
      ? listing.reviews.reduce((sum, review) => sum + review.rating, 0) / listing.reviews.length
      : 0);
    return copy.sort((a, b) => rating(b) - rating(a));
  }
  return copy.sort((a, b) => a.rent - b.rent);
}

function safeNumber(value) {
  if (value === undefined || value === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function cleanListingInput(input, existing = {}) {
  const text = (value, fallback = "") => (typeof value === "string" ? value.trim() : fallback);
  const kind = ["boys", "girls", "coliving"].includes(input.kind) ? input.kind : existing.kind;
  if (!kind) throw new Error("Choose boys, girls or co-living.");
  const rent = Number(input.rent ?? existing.rent);
  const beds = Number(input.beds ?? existing.beds);
  const lat = Number(input.lat ?? existing.lat);
  const lng = Number(input.lng ?? existing.lng);
  if (!Number.isFinite(rent) || rent <= 0) throw new Error("Enter a valid monthly rent.");
  if (!Number.isInteger(beds) || beds < 0) throw new Error("Enter a valid number of available beds.");
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error("Enter valid map coordinates.");
  }
  const textArray = (value, fallback = []) =>
    Array.isArray(value) ? value.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean) : fallback;
  return {
    ...existing,
    name: text(input.name, existing.name),
    kind,
    area: text(input.area, existing.area),
    address: text(input.address, existing.address),
    college: text(input.college, existing.college),
    rent,
    beds,
    lat,
    lng,
    distanceKm: Number(input.distanceKm ?? existing.distanceKm ?? 1),
    sharing: textArray(input.sharing, existing.sharing ?? ["double"]),
    food: typeof input.food === "boolean" ? input.food : Boolean(existing.food),
    wifi: typeof input.wifi === "boolean" ? input.wifi : Boolean(existing.wifi),
    ac: typeof input.ac === "boolean" ? input.ac : Boolean(existing.ac),
    amenities: textArray(input.amenities, existing.amenities ?? []),
    foodDetails: text(input.foodDetails, existing.foodDetails),
    rules: textArray(input.rules, existing.rules ?? []),
    photos: textArray(input.photos, existing.photos ?? []),
  };
}

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", storage: isMongoEnabled() ? "mongodb" : "local" });
});

app.get("/api/metadata", (_request, response) => {
  response.json({ colleges: [], transit: [] });
});

app.get("/api/nearby", async (request, response, next) => {
  try {
    response.json(await searchNearby(request.query.location, request.query.radius));
  } catch (error) {
    next(error);
  }
});

app.get("/api/listings", (request, response) => {
  const filters = {
    q: request.query.q,
    kind: request.query.kind,
    area: request.query.area,
    minRent: safeNumber(request.query.minRent),
    maxRent: safeNumber(request.query.maxRent),
    sharing: request.query.sharing,
    food: parseBoolean(request.query.food),
    wifi: parseBoolean(request.query.wifi),
    ac: parseBoolean(request.query.ac),
    maxDistance: safeNumber(request.query.maxDistance),
  };
  const state = getState();
  const results = sortListings(state.listings.filter((listing) => listingMatches(listing, filters)), request.query.sort, request.query.sharing)
    .map((listing) => listingWithOwner(listing, state));
  response.json(results);
});

app.get("/api/listings/:id", (request, response) => {
  const listing = getState().listings.find((item) => item.id === request.params.id);
  if (!listing) return response.status(404).json({ error: "This PG listing could not be found." });
  response.json(listingWithOwner(listing, getState()));
});

app.post("/api/auth/register", async (request, response, next) => {
  try {
    const { name, email, phone, password, college, gender, role } = request.body;
    const normalizedEmail = String(email || "").trim().toLowerCase();
    if (!name?.trim() || !normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !phone?.trim() || !password || password.length < 8) {
      return response.status(400).json({ error: "Name, email, phone and a password of at least 8 characters are required." });
    }
    if (!["student", "owner"].includes(role)) return response.status(400).json({ error: "Choose student or PG owner." });
    if (role === "student" && (!college?.trim() || !["female", "male", "other", "unspecified"].includes(gender))) {
      return response.status(400).json({ error: "Students must choose a college and a gender preference." });
    }
    const state = getState();
    if (state.users.some((user) => user.email.toLowerCase() === normalizedEmail)) {
      return response.status(409).json({ error: "An account with that email already exists." });
    }
    const user = {
      id: newId(),
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      passwordHash: await bcrypt.hash(password, 10),
      role,
      college: college?.trim() || "",
      gender: gender || "",
      saved: [],
    };
    state.users.push(user);
    await saveState(state);
    const token = jwt.sign({ id: user.id, role: user.role }, jwtSecret, { expiresIn: "7d" });
    response.status(201).json({ token, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  try {
    const { email, password, role } = request.body;
    const user = getState().users.find((item) => item.email === String(email || "").trim().toLowerCase());
    if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) {
      return response.status(401).json({ error: "Email or password is incorrect." });
    }
    if (role && user.role !== role) {
      return response.status(403).json({ error: `This account is registered as a ${user.role}.` });
    }
    const token = jwt.sign({ id: user.id, role: user.role }, jwtSecret, { expiresIn: "7d" });
    response.json({ token, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", requireAuth, (request, response) => {
  const user = getState().users.find((item) => item.id === request.auth.id);
  if (!user) return response.status(401).json({ error: "Account not found. Please sign in again." });
  response.json(publicUser(user));
});

app.put("/api/users/me", requireAuth, async (request, response) => {
  const state = getState();
  const user = state.users.find((item) => item.id === request.auth.id);
  if (!user) return response.status(404).json({ error: "Account not found." });
  const { name, phone, college, gender } = request.body;
  if (typeof name !== "string" || !name.trim() || typeof phone !== "string" || !phone.trim()) {
    return response.status(400).json({ error: "Name and phone number are required." });
  }
  user.name = name.trim();
  user.phone = phone.trim();
  if (user.role === "student") {
    user.college = typeof college === "string" ? college.trim() : user.college;
    user.gender = ["female", "male", "other", "unspecified", ""].includes(gender) ? gender : user.gender;
  }
  await saveState(state);
  response.json(publicUser(user));
});

app.post("/api/saved/:id", requireAuth, requireRole("student"), async (request, response) => {
  const state = getState();
  const listing = state.listings.find((item) => item.id === request.params.id);
  const user = state.users.find((item) => item.id === request.auth.id);
  if (!listing) return response.status(404).json({ error: "This PG listing could not be found." });
  if (!user.saved.includes(listing.id)) user.saved.push(listing.id);
  await saveState(state);
  response.json({ saved: user.saved });
});

app.delete("/api/saved/:id", requireAuth, requireRole("student"), async (request, response) => {
  const state = getState();
  const user = state.users.find((item) => item.id === request.auth.id);
  user.saved = user.saved.filter((id) => id !== request.params.id);
  await saveState(state);
  response.json({ saved: user.saved });
});

app.post("/api/enquiries", requireAuth, requireRole("student"), async (request, response) => {
  const state = getState();
  const listing = state.listings.find((item) => item.id === request.body.listingId);
  const student = state.users.find((item) => item.id === request.auth.id);
  if (!listing) return response.status(404).json({ error: "This PG listing could not be found." });
  if (listing.sourceUrl) {
    return response.status(400).json({ error: "Please contact this provider using the original listing." });
  }
  const enquiry = {
    id: newId(),
    listingId: listing.id,
    listingName: listing.name,
    ownerId: listing.ownerId,
    studentId: student.id,
    studentName: student.name,
    studentEmail: student.email,
    studentPhone: student.phone,
    message: String(request.body.message || "").trim().slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  state.enquiries.push(enquiry);
  await saveState(state);
  response.status(201).json(enquiry);
});

app.get("/api/enquiries", requireAuth, async (request, response) => {
  const state = getState();
  const results = state.enquiries.filter((enquiry) =>
    request.auth.role === "owner" ? enquiry.ownerId === request.auth.id : enquiry.studentId === request.auth.id,
  );
  response.json(results.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.get("/api/owner/listings", requireAuth, requireRole("owner"), (request, response) => {
  response.json(getState().listings.filter((listing) => listing.ownerId === request.auth.id));
});

app.post("/api/uploads", requireAuth, requireRole("owner"), upload.array("photos", 8), (request, response) => {
  response.json({ photos: request.files.map((file) => `/uploads/${file.filename}`) });
});

app.post("/api/listings", requireAuth, requireRole("owner"), async (request, response) => {
  try {
    const listing = cleanListingInput(request.body);
    if (!listing.name || !listing.area || !listing.address) {
      return response.status(400).json({ error: "PG name, neighbourhood and address are required." });
    }
    listing.id = newId();
    listing.ownerId = request.auth.id;
    listing.verified = false;
    listing.reviews = [];
    const state = getState();
    state.listings.push(listing);
    await saveState(state);
    response.status(201).json(listing);
  } catch (error) {
    response.status(400).json({ error: error.message });
  }
});

app.put("/api/listings/:id", requireAuth, requireRole("owner"), async (request, response) => {
  try {
    const state = getState();
    const index = state.listings.findIndex((listing) => listing.id === request.params.id);
    if (index < 0 || state.listings[index].ownerId !== request.auth.id) {
      return response.status(404).json({ error: "You can only edit PGs you own." });
    }
    const current = state.listings[index];
    const updated = cleanListingInput(request.body, current);
    if (!updated.name || !updated.area || !updated.address) {
      return response.status(400).json({ error: "PG name, neighbourhood and address are required." });
    }
    state.listings[index] = updated;
    await saveState(state);
    response.json(updated);
  } catch (error) {
    response.status(400).json({ error: error.message });
  }
});

app.delete("/api/listings/:id", requireAuth, requireRole("owner"), async (request, response) => {
  const state = getState();
  const listing = state.listings.find((item) => item.id === request.params.id);
  if (!listing || listing.ownerId !== request.auth.id) {
    return response.status(404).json({ error: "You can only delete PGs you own." });
  }
  state.listings = state.listings.filter((item) => item.id !== request.params.id);
  await saveState(state);
  response.status(204).end();
});

app.use(express.static(path.resolve(directory, "..", "dist")));
app.get("*", (request, response, next) => {
  if (request.path.startsWith("/api/")) {
    return response.status(404).json({ error: "API route not found." });
  }
  response.sendFile(path.resolve(directory, "..", "dist", "index.html"), (error) => {
    if (error) next();
  });
});

app.use((error, _request, response, _next) => {
  console.error(error);
  const status = error.statusCode || (error instanceof multer.MulterError ? 400 : 500);
  response.status(status).json({
    error: status === 400 || status === 502 ? error.message : "Something went wrong. Please try again.",
  });
});

await mkdir(uploadDirectory, { recursive: true });
await initializeStore();
app.listen(port, () => {
  console.log(`PG HUNT API listening on http://localhost:${port}`);
});
