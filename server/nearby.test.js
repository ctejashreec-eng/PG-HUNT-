import test from "node:test";
import assert from "node:assert/strict";
import { buildPhotonSearchUrl, resolveNearbyPlace, searchNearby } from "./nearby.js";

test("resolves the requested areas and the user's Bagaluru spelling", () => {
  assert.equal(resolveNearbyPlace("Bagaluru Cross").id, "bagalur-cross");
  assert.equal(resolveNearbyPlace("REVA Circle").id, "reva-circle");
  assert.equal(resolveNearbyPlace("Kattengenhalli")?.id, "kattigenahalli");
  assert.equal(resolveNearbyPlace("Koramangala"), undefined);
});

test("builds a location-biased OpenStreetMap accommodation search", () => {
  const place = resolveNearbyPlace("Bagalur Cross");
  const url = buildPhotonSearchUrl(place, "paying guest");
  assert.equal(url.hostname, "photon.komoot.io");
  assert.equal(url.searchParams.get("q"), "paying guest");
  assert.equal(url.searchParams.get("lat"), "13.121902");
  assert.equal(url.searchParams.get("lon"), "77.6108084");
});

test("returns only mapped accommodation and location-matched images", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("photon.komoot.io")) {
      return {
        ok: true,
        json: async () => ({
          features: [
            {
              properties: { name: "Mapped Hostel", osm_key: "amenity", osm_value: "hostel", osm_type: "N", osm_id: 8 },
              geometry: { coordinates: [77.636, 13.116] },
            },
            {
              properties: { osm_key: "amenity", osm_value: "hostel", osm_type: "N", osm_id: 9 },
              geometry: { coordinates: [77.636, 13.116] },
            },
            {
              properties: { name: "Far Hostel", osm_key: "amenity", osm_value: "hostel", osm_type: "N", osm_id: 10 },
              geometry: { coordinates: [77.67, 13.15] },
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        query: {
          pages: {
            1: {
              pageid: 1,
              title: "File:REVA UNIVERSITY.jpg",
              imageinfo: [{ thumburl: "https://images.example/reva.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:REVA_UNIVERSITY.jpg" }],
            },
            2: {
              pageid: 2,
              title: "File:Maria Reva portrait.jpg",
              imageinfo: [{ thumburl: "https://images.example/person.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Maria_Reva.jpg" }],
            },
          },
        },
      }),
    };
  };

  const result = await searchNearby("REVA Circle", "2000", fetchImpl);
  assert.equal(result.place.name, "REVA Circle");
  assert.equal(result.accommodationCount, 1);
  assert.equal(result.accommodations[0].name, "Mapped Hostel");
  assert.equal(result.accommodations[0].source, "OpenStreetMap");
  assert.equal(result.images.length, 1);
  assert.equal(result.images[0].title, "REVA UNIVERSITY.jpg");
  assert.match(result.googleMapsUrl, /google\.com\/maps\/search/);
  assert.equal(calls.length, 5);
});

test("keeps live map results when Wikimedia Commons is unavailable", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("commons.wikimedia.org")) throw new Error("offline");
    return { ok: true, json: async () => ({ features: [] }) };
  };
  const result = await searchNearby("Bagalur Cross", 2000, fetchImpl);
  assert.equal(result.accommodationCount, 0);
  assert.match(result.imageError, /temporarily unavailable/);
});

test("shows sourced PG listings when live map services fail and filters them by radius", async () => {
  const fetchImpl = async () => {
    throw new Error("offline");
  };
  const result = await searchNearby("Bagaluru Cross", 3000, fetchImpl);
  assert.equal(result.providerListings.length, 3);
  assert.deepEqual(
    result.providerListings.map((listing) => listing.name).sort(),
    ["Incheon House", "Ronda House", "Vernon House"],
  );
  assert.ok(result.providerListings.every((listing) => listing.distanceKm <= 3 && listing.sourceUrl.startsWith("https://www.stanzaliving.com/")));
  assert.equal(result.providerListings.find((listing) => listing.name === "Incheon House").rentFrom, 7399);
  assert.match(result.mapError, /temporarily unavailable/);
  const smallerArea = await searchNearby("Bagalur Cross", 1000, fetchImpl);
  assert.equal(smallerArea.providerListings.length, 0);
});

test("keeps real photos available when all live map searches fail", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("commons.wikimedia.org")) {
      return {
        ok: true,
        json: async () => ({
          query: {
            pages: {
              3: {
                pageid: 3,
                title: "File:Bagalur Cross Bengaluru.jpg",
                imageinfo: [{ thumburl: "https://images.example/bagalur.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Bagalur_Cross.jpg" }],
              },
            },
          },
        }),
      };
    }
    throw new Error("offline");
  };
  const result = await searchNearby("Bagalur Cross", 2000, fetchImpl);
  assert.equal(result.accommodationCount, 0);
  assert.match(result.mapError, /temporarily unavailable/);
  assert.equal(result.images.length, 1);
});

test("rejects unsupported locations and radii before querying external sources", async () => {
  await assert.rejects(() => searchNearby("Somewhere else"), { statusCode: 400 });
  await assert.rejects(() => searchNearby("Bagalur Cross", 50), { statusCode: 400 });
});
