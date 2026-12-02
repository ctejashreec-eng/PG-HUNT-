const places = [
  {
    id: "bagalur-cross",
    name: "Bagalur Cross",
    aliases: ["bagalur cross", "bagaluru cross", "bagaluru"],
    lat: 13.121902,
    lon: 77.6108084,
    commonsQuery: '"Bagalur" Bengaluru',
  },
  {
    id: "reva-circle",
    name: "REVA Circle",
    aliases: ["reva circle", "reva university", "reva"],
    lat: 13.1154027,
    lon: 77.6357699,
    commonsQuery: '"REVA University Bangalore"',
  },
  {
    id: "kattigenahalli",
    name: "Kattigenahalli",
    aliases: ["kattengenhalli", "kattigenahalli"],
    lat: 13.1177735,
    lon: 77.6261222,
    commonsQuery: '"Kattigenahalli" Bengaluru',
  },
];

const accommodationSearches = ["hostel", "PG", "paying guest", "guest house"];
const providerListings = [
  {
    id: "stanza-vernon-house",
    name: "Vernon House",
    provider: "Stanza Living",
    gender: "Boys PG",
    address: "Kattigenahalli, near REVA University, Bengaluru 560064",
    lat: 13.117674664953096,
    lon: 77.63328909873962,
    image: "https://asset-cdn.stanzaliving.com/stanza-living/image/upload/v1667977225/Website/CMS-Uploads/_MG_1817_8_9_fsa65w.jpg",
    sourceUrl: "https://www.stanzaliving.com/bengaluru/pg-hostel-near-reva-university/male/vernon-hoouse",
    mapUrl: "https://maps.app.goo.gl/EWW1M7rNcersSsJv5",
    rentOptions: [
      { occupancy: "Triple", rent: 8999 },
      { occupancy: "Quadruple", rent: 8399 },
    ],
  },
  {
    id: "stanza-incheon-house",
    name: "Incheon House",
    provider: "Stanza Living",
    gender: "Boys PG",
    address: "Site No. 4, Kattigenahalli Panchyath Katha No. 101 (14, 15/1 & 15/2), Jala Hobli, Yelahanka, Bengaluru 560064",
    lat: 13.118346,
    lon: 77.633397,
    image: "https://asset-cdn.stanzaliving.com/stanza-living/image/upload/q_auto/v574901/Website/CMS-Uploads/8-bb55d53d-41b3-401d-a143-f49c92971e1c.png",
    sourceUrl: "https://www.stanzaliving.com/bengaluru/pg-hostel-near-reva-university/male/incheon-house",
    mapUrl: "https://goo.gl/maps/GhjYtUH6kCfaenS76",
    rentOptions: [
      { occupancy: "Triple", rent: 7799 },
      { occupancy: "Quadruple", rent: 7399 },
    ],
  },
  {
    id: "stanza-ronda-house",
    name: "Ronda House",
    provider: "Stanza Living",
    gender: "Boys PG",
    address: "No. 2, 1st Cross Road, opposite REVA University, Kattigenahalli, Yelahanka, Bengaluru 560064",
    lat: 13.1183,
    lon: 77.63344,
    image: "https://asset-cdn.stanzaliving.com/stanza-living/image/upload/f_auto,q_auto/v1638168207/Website/CMS-Uploads/btbln1s2b5cebgerivza.jpg",
    sourceUrl: "https://www.stanzaliving.com/bengaluru/pg-hostel-near-reva-university/male/ronda-house",
    mapUrl: "https://goo.gl/maps/ugKYJpqb8kBgBFQN9",
    rentOptions: [
      { occupancy: "Double", rent: 10499 },
      { occupancy: "Triple", rent: 8499 },
    ],
  },
];
const resultCache = new Map();
const cacheDurationMs = 5 * 60 * 1000;
const userAgent = "PGHunt/1.0 (student accommodation discovery; OpenStreetMap and Wikimedia Commons)";

function normalized(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function resolveNearbyPlace(value) {
  const query = normalized(value);
  return places.find((place) =>
    [place.id, place.name, ...place.aliases].some((alias) => normalized(alias) === query),
  );
}

function distanceKm(fromLat, fromLon, toLat, toLon) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latDelta = radians(toLat - fromLat);
  const lonDelta = radians(toLon - fromLon);
  const value = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(fromLat)) * Math.cos(radians(toLat)) * Math.sin(lonDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function providerListingsNear(place, radius) {
  return providerListings
    .map((listing) => ({
      ...listing,
      distanceKm: Number(distanceKm(place.lat, place.lon, listing.lat, listing.lon).toFixed(2)),
      rentFrom: Math.min(...listing.rentOptions.map((option) => option.rent)),
    }))
    .filter((listing) => listing.distanceKm <= radius / 1000)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

function imageFromTags(tags) {
  if (/^https?:\/\//i.test(tags.image || "")) return tags.image;
  const commonsFile = tags.wikimedia_commons?.replace(/^File:/i, "");
  return commonsFile
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(commonsFile)}`
    : "";
}

function accommodationPlace(feature, center, radius) {
  const properties = feature.properties || {};
  const [lon, lat] = feature.geometry?.coordinates || [];
  const name = properties.name;
  const category = properties.osm_value || properties.category || "mapped place";
  const isAccommodation = /^(hostel|guest_house|dormitory|boarding_house)$/i.test(category)
    || /\bpg\b|paying guest|hostel/i.test(name || "");
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || !isAccommodation) return null;

  const distance = distanceKm(center.lat, center.lon, lat, lon);
  if (distance > radius / 1000) return null;
  const typeNames = { N: "node", W: "way", R: "relation" };
  const osmType = typeNames[properties.osm_type];
  const id = osmType && properties.osm_id != null ? `${osmType}/${properties.osm_id}` : "";
  const address = [
    properties.street,
    properties.suburb || properties.district,
    properties.city,
  ].filter(Boolean).join(", ");

  return {
    id: id || `${lat},${lon},${name}`,
    name,
    category,
    address,
    lat,
    lon,
    distanceKm: Number(distance.toFixed(2)),
    image: imageFromTags(properties),
    mapUrl: id
      ? `https://www.openstreetmap.org/${id}`
      : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`,
    source: "OpenStreetMap",
  };
}

function commonsImages(data, place) {
  const pages = Object.values(data.query?.pages || {});
  return pages.flatMap((page) => {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl || !info.descriptionurl) return [];
    const title = page.title.toLowerCase();
    const matchesLocation = place.id === "reva-circle"
      ? title.includes("reva") && /(university|main block|bangalore|bengaluru)/.test(title)
      : title.includes(place.id === "bagalur-cross" ? "bagalur" : "kattigenahalli");
    if (!matchesLocation || !/\.(jpe?g|png|webp)$/i.test(page.title)) return [];
    return [{
      id: String(page.pageid),
      title: page.title.replace(/^File:/, ""),
      image: info.thumburl,
      sourceUrl: info.descriptionurl,
      source: "Wikimedia Commons",
    }];
  }).slice(0, 12);
}

export function buildPhotonSearchUrl(place, query) {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({
    q: query,
    lat: String(place.lat),
    lon: String(place.lon),
    limit: "50",
    lang: "en",
  }).toString();
  return url;
}

async function requestJson(fetchImpl, url, options, source) {
  let response;
  try {
    response = await fetchImpl(url, {
      ...options,
      headers: {
        "User-Agent": userAgent,
        ...options?.headers,
      },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    const error = new Error(`${source} is temporarily unavailable. Please try again.`);
    error.statusCode = 502;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(`${source} returned HTTP ${response.status}. Please try again.`);
    error.statusCode = 502;
    throw error;
  }
  try {
    return await response.json();
  } catch {
    const error = new Error(`${source} returned an invalid response. Please try again.`);
    error.statusCode = 502;
    throw error;
  }
}

export async function searchNearby(location, radiusInput, fetchImpl = fetch) {
  const place = resolveNearbyPlace(location);
  if (!place) {
    const error = new Error("Choose Bagalur Cross, REVA Circle or Kattigenahalli.");
    error.statusCode = 400;
    throw error;
  }

  const radius = Number(radiusInput || 2000);
  if (!Number.isInteger(radius) || radius < 500 || radius > 5000) {
    const error = new Error("Search radius must be between 500 and 5000 metres.");
    error.statusCode = 400;
    throw error;
  }

  const cacheKey = `${place.id}:${radius}`;
  const cached = resultCache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < cacheDurationMs) return cached.result;

  const photoUrl = new URL("https://commons.wikimedia.org/w/api.php");
  photoUrl.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: place.commonsQuery,
    gsrnamespace: "6",
    gsrlimit: "20",
    prop: "imageinfo",
    iiprop: "url",
    iiurlwidth: "720",
    format: "json",
  }).toString();
  const mapRequests = accommodationSearches.map((query) =>
    requestJson(fetchImpl, buildPhotonSearchUrl(place, query), {}, "OpenStreetMap"),
  );
  const [mapResults, imageResult] = await Promise.all([
    Promise.allSettled(mapRequests),
    requestJson(fetchImpl, photoUrl, {}, "Wikimedia Commons").then(
      (data) => ({ data }),
      (error) => ({ error }),
    ),
  ]);
  const successfulMapResults = mapResults.filter((item) => item.status === "fulfilled");
  const accommodations = successfulMapResults
    .flatMap((item) => item.value.features || [])
    .map((feature) => accommodationPlace(feature, place, radius))
    .filter(Boolean)
    .filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const result = {
    place: { id: place.id, name: place.name, lat: place.lat, lon: place.lon },
    radius,
    providerListings: providerListingsNear(place, radius),
    accommodationCount: accommodations.length,
    accommodations,
    images: imageResult.data ? commonsImages(imageResult.data, place) : [],
    imageError: imageResult.error?.message || "",
    mapError: !successfulMapResults.length
      ? mapResults[0].reason?.message || "OpenStreetMap is temporarily unavailable. Please try again."
      : successfulMapResults.length < mapResults.length
        ? "Some OpenStreetMap search terms did not respond; results may be incomplete."
      : "",
    googleMapsUrl: `https://www.google.com/maps/search/${encodeURIComponent(`PG near ${place.name}, Bengaluru`)}`,
    dataSource: "OpenStreetMap and official Stanza Living listing pages",
    fetchedAt: new Date().toISOString(),
    note: "OpenStreetMap coverage is community-maintained and may be incomplete. Provider prices are snapshots from official listing pages and can change; mapped places are not confirmed vacancies. Verify details with each source before visiting or paying.",
  };
  if (!result.mapError && !result.imageError) {
    resultCache.set(cacheKey, { result, savedAt: Date.now() });
  }
  return result;
}
