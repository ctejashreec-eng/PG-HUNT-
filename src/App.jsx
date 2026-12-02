import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  BrowserRouter,
  Link,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  Activity, ArrowDown, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight, Bath, BedDouble,
  Bell, Bookmark, Building2, Bus, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, Clock3, Coffee, Compass, DoorOpen, Filter, GraduationCap, Heart, Home, House,
  ImagePlus, LayoutDashboard, LogIn, LogOut, Map as MapIcon, MapPin, Menu, MessageSquare,
  Minus, MoreHorizontal, Navigation, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, Star, TrainFront, Trash2, User, UserRound, Users, Utensils, Wifi, X, Zap,
} from "lucide-react";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";

const API_BASE = import.meta.env.VITE_API_BASE || "";
const AuthContext = createContext(null);
const CompareContext = createContext(null);
const defaultCenter = [12.9716, 77.5946];

const areaCoordinates = {
  Koramangala: [12.9347, 77.6182],
  "HSR Layout": [12.9187, 77.6387],
  Indiranagar: [12.9784, 77.6408],
  "BTM Layout": [12.9166, 77.6101],
  Whitefield: [12.9698, 77.7499],
  Marathahalli: [12.9564, 77.7019],
  Bellandur: [12.925, 77.676],
  "Electronic City": [12.8452, 77.6632],
  "Electronic City Phase 1": [12.8452, 77.6632],
  Mathikere: [13.0334, 77.5649],
  "Magrath Road": [12.9663, 77.6051],
  "Vasanth Nagar": [12.991, 77.5888],
  "Shanti Nagar": [12.961, 77.601],
  Kattigenahalli: [13.1174, 77.603],
  Munnekollal: [12.9564, 77.7019],
  Jayanagar: [12.925, 77.5838],
  Malleswaram: [13.0035, 77.564],
  "Banashankari": [12.925, 77.564],
  "Hosur Road": [12.9345, 77.6069],
};

const collegeOptions = [
  "Christ University",
  "PES University",
  "PES University, Electronic City",
  "CMR University",
  "New Horizon College of Engineering",
  "Garden City University",
  "RV College of Engineering",
  "Jain University",
  "REVA University",
  "St Joseph's College of Business Administration",
];

const navGroups = [
  {
    label: "MENU",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/explore", label: "Explore PGs", icon: Compass },
      { to: "/near-college", label: "Find Near College", icon: GraduationCap },
    ],
  },
  {
    label: "YOUR ACTIVITY",
    items: [
      { to: "/saved", label: "Saved PGs", icon: Bookmark },
      { to: "/compare", label: "Compare PGs", icon: ArrowDownUp },
      { to: "/enquiries", label: "My Enquiries", icon: MessageSquare },
    ],
  },
  {
    label: "ACCOUNT",
    items: [
      { to: "/profile", label: "Student Profile", icon: UserRound },
      { to: "/owner", label: "List Your PG", icon: Building2 },
    ],
  },
];

async function api(path, options = {}) {
  const token = localStorage.getItem("pghunt-token");
  const headers = { ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API_BASE}/api${path}`, {
    ...options,
    headers,
    body: options.body instanceof FormData
      ? options.body
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body),
  });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

function useAuth() {
  return useContext(AuthContext);
}

function useCompare() {
  return useContext(CompareContext);
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("pghunt-token");
    if (!token) {
      setAuthLoading(false);
      return;
    }
    api("/auth/me")
      .then(setUser)
      .catch(() => localStorage.removeItem("pghunt-token"))
      .finally(() => setAuthLoading(false));
  }, []);

  const signIn = useCallback(async (credentials) => {
    const result = await api("/auth/login", { method: "POST", body: credentials });
    localStorage.setItem("pghunt-token", result.token);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (details) => {
    const result = await api("/auth/register", { method: "POST", body: details });
    localStorage.setItem("pghunt-token", result.token);
    setUser(result.user);
    return result.user;
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem("pghunt-token");
    setUser(null);
  }, []);

  const updateUser = useCallback(async (values) => {
    const updated = await api("/users/me", { method: "PUT", body: values });
    setUser(updated);
    return updated;
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, authLoading, signIn, register, signOut, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

function CompareProvider({ children }) {
  const [ids, setIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("pghunt-compare") || "[]").slice(0, 3);
    } catch {
      return [];
    }
  });
  useEffect(() => localStorage.setItem("pghunt-compare", JSON.stringify(ids)), [ids]);
  useEffect(() => {
    let active = true;
    api("/listings").then((listings) => {
      if (!active) return;
      const availableIds = new Set(listings.map((listing) => listing.id));
      setIds((current) => current.filter((id) => availableIds.has(id)));
      if (ids.some((id) => !availableIds.has(id))) {
        notify("Unavailable PGs were removed from your comparison list.", "warning");
      }
    }).catch((error) => {
      if (active) notify(`Could not refresh your comparison list: ${error.message}`, "error");
    });
    return () => { active = false; };
  }, []);
  const toggle = useCallback((id) => {
    if (ids.includes(id)) {
      setIds(ids.filter((value) => value !== id));
      return;
    }
    if (ids.length >= 3) {
      window.dispatchEvent(new CustomEvent("pghunt-toast", {
        detail: { message: "You can compare up to three PGs at a time.", tone: "warning" },
      }));
      return;
    }
    setIds([...ids, id]);
  }, [ids]);
  return <CompareContext.Provider value={{ ids, toggle }}>{children}</CompareContext.Provider>;
}

export function App() {
  return (
    <AuthProvider>
      <CompareProvider>
        <BrowserRouter>
          <ToastHost />
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/near-college" element={<NearCollegePage />} />
              <Route path="/saved" element={<SavedPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/enquiries" element={<EnquiriesPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/owner" element={<OwnerPage />} />
              <Route path="/pg/:id" element={<DetailsPage />} />
            </Route>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </CompareProvider>
    </AuthProvider>
  );
}

function ToastHost() {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const show = (event) => {
      setToast(event.detail);
      window.setTimeout(() => setToast(null), 3600);
    };
    window.addEventListener("pghunt-toast", show);
    return () => window.removeEventListener("pghunt-toast", show);
  }, []);
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.tone || "success"}`} role="status">
      {toast.tone === "error" ? <CircleHelp size={17} /> : <CheckCircle2 size={17} />}
      {toast.message}
      <button onClick={() => setToast(null)} aria-label="Dismiss message"><X size={15} /></button>
    </div>
  );
}

function notify(message, tone = "success") {
  window.dispatchEvent(new CustomEvent("pghunt-toast", { detail: { message, tone } }));
}

function AppShell() {
  const location = useLocation();
  const { user, signOut, authLoading } = useAuth();
  const { ids } = useCompare();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => setMobileNavOpen(false), [location.pathname]);

  const pageTitle =
    location.pathname === "/"
      ? "Dashboard"
      : location.pathname.startsWith("/pg/")
        ? "PG Details"
        : navGroups.flatMap((group) => group.items).find((item) => item.to === location.pathname)?.label ||
          (location.pathname === "/owner" ? "Owner dashboard" : "PG Hunt");

  if (authLoading) return <LoadingScreen />;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <Link className="logo" to="/" aria-label="PG Hunt dashboard">
          <span className="logo-symbol"><House size={20} strokeWidth={2.2} /></span>
          <span className="logo-copy">PG <b>HUNT</b><small>STUDENT LIVING, FOUND.</small></span>
        </Link>
        <div className="sidebar-city"><MapPin size={14} /> Bengaluru, India <ChevronDown size={13} /></div>
        <nav className="side-nav">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-heading">{group.label}</p>
              {group.items.map(({ to, label, icon: Icon }) => (
                <Link
                  className={`nav-item ${location.pathname === to || (to === "/explore" && location.pathname.startsWith("/pg/")) ? "nav-active" : ""}`}
                  to={to}
                  key={to}
                >
                  <Icon size={17} strokeWidth={1.85} />
                  <span>{label}</span>
                  {to === "/compare" && ids.length > 0 && <span className="nav-count">{ids.length}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon"><CircleHelp size={17} /></span>
            <strong>Need a hand?</strong>
            <p>We're here to make your move easier.</p>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Map data credits <ArrowRight size={13} /></a>
          </div>
          {user ? (
            <button className="sidebar-user" onClick={signOut}>
              <span className="avatar">{initials(user.name)}</span>
              <span className="sidebar-user-copy"><b>{user.name}</b><small>{user.role === "owner" ? "PG OWNER" : "STUDENT"}</small></span>
              <LogOut size={15} />
            </button>
          ) : (
            <Link className="sidebar-user" to="/login">
              <span className="avatar"><UserRound size={17} /></span>
              <span className="sidebar-user-copy"><b>Welcome, explorer</b><small>SIGN IN / JOIN</small></span>
              <LogIn size={15} />
            </Link>
          )}
        </div>
      </aside>

      <div className="mobile-topbar">
        <button className="icon-button mobile-menu-button" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="Toggle navigation">
          {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Link className="logo" to="/"><span className="logo-symbol"><House size={18} /></span><span className="logo-copy">PG <b>HUNT</b></span></Link>
        <Link to={user ? "/profile" : "/login"} className="avatar">{user ? initials(user.name) : <UserRound size={17} />}</Link>
      </div>

      {mobileNavOpen && <button className="mobile-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" />}

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>PG HUNT</span><ChevronRight size={13} /><b>{pageTitle}</b></div>
          <div className="topbar-actions">
            <Link className="mode-pill" to={user?.role === "owner" ? "/owner" : "/register?role=owner"}>
              <Building2 size={15} /> List your PG
            </Link>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => notify("You're all caught up.")}>
              <Bell size={17} /><span />
            </button>
            {user ? (
              <Link className="top-user" to="/profile">
                <span className="avatar">{initials(user.name)}</span>
                <span><b>{user.name}</b><small>{user.role === "owner" ? "PG OWNER" : "STUDENT"}</small></span>
                <ChevronDown size={14} />
              </Link>
            ) : (
              <Link className="signin-link" to="/login">Sign in <ArrowUpRight size={14} /></Link>
            )}
          </div>
        </header>
        <div className="page-content">        <Outlet /></div>
      </main>
    </div>
  );
}

function initials(name = "PG") {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function LoadingScreen() {
  return <div className="loading-screen"><span className="logo-symbol"><House size={19} /></span><span>Getting your space ready…</span></div>;
}

function useListings(query = "") {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api(`/listings${query ? `?${query}` : ""}`);
      setListings(data);
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [query]);
  useEffect(() => { load(); }, [load]);
  return { listings, setListings, loading, error, reload: load };
}

function DashboardPage() {
  return <NearbySearchPage />;
}

function StatCard({ label, value, icon: Icon, tone, foot }) {
  return (
    <article className="stat-card">
      <div className="stat-top"><span className={`stat-icon tone-${tone}`}><Icon size={18} strokeWidth={1.8} /></span><span className="stat-more"><MoreHorizontal size={17} /></span></div>
      <p>{label}</p><strong>{value}</strong><small>{foot}</small>
    </article>
  );
}

function ExplorePage() {
  return <NearbySearchPage />;
}

const nearbyAreas = ["Bagalur Cross", "REVA Circle", "Kattigenahalli"];

function NearbySearchPage() {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(routerLocation.search);
  const initialLocation = params.get("location") || nearbyAreas[0];
  const [query, setQuery] = useState(initialLocation);
  const [place, setPlace] = useState(initialLocation);
  const [radius, setRadius] = useState(Number(params.get("radius")) || 3000);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const searchParams = new URLSearchParams(routerLocation.search);
    if (!searchParams.has("location")) return;
    const nextPlace = searchParams.get("location");
    setQuery(nextPlace);
    setPlace(nextPlace);
    const nextRadius = Number(searchParams.get("radius"));
    if ([1000, 2000, 3000, 5000].includes(nextRadius)) setRadius(nextRadius);
  }, [routerLocation.search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api(`/nearby?location=${encodeURIComponent(place)}&radius=${radius}`)
      .then((data) => { if (active) setResult(data); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [place, radius, refreshKey]);

  const search = (event) => {
    event.preventDefault();
    const nextPlace = query.trim();
    if (!nextPlace) return;
    setPlace(nextPlace);
    setRefreshKey((current) => current + 1);
    navigate(`/explore?location=${encodeURIComponent(nextPlace)}&radius=${radius}`);
  };
  const chooseArea = (area) => {
    setQuery(area);
    setPlace(area);
    setRefreshKey((current) => current + 1);
    navigate(`/explore?location=${encodeURIComponent(area)}&radius=${radius}`);
  };

  const mappedImages = [
    ...(result?.providerListings || [])
      .filter((listing) => listing.image)
      .map((listing) => ({
        id: listing.id,
        title: listing.name,
        image: listing.image,
        sourceUrl: listing.sourceUrl,
        source: listing.provider,
      })),
    ...(result?.accommodations || [])
      .filter((accommodation) => accommodation.image)
      .map((accommodation) => ({
        id: accommodation.id,
        title: accommodation.name,
        image: accommodation.image,
        sourceUrl: accommodation.mapUrl,
        source: accommodation.source,
      })),
    ...(result?.images || []),
  ];

  return (
    <div className="nearby-page">
      <section className="nearby-hero">
        <div className="nearby-hero-copy">
          <span className="nearby-kicker"><span className="live-dot" /> LIVE MAP DATA · NORTH BENGALURU</span>
          <h1>Find your next place,<br /><em>around your campus.</em></h1>
          <p>Search Bagalur Cross, REVA Circle or Kattigenahalli. Find official PG listings with source-linked photos and prices, alongside mapped nearby accommodation.</p>
        </div>
        <div className="nearby-search-panel">
          <form className="nearby-search-form" onSubmit={search}>
            <label htmlFor="nearby-location"><MapPin size={18} /><span><small>SEARCH A CAMPUS AREA</small><input id="nearby-location" value={query} onChange={(event) => setQuery(event.target.value)} list="nearby-area-options" placeholder="Type a location" /></span></label>
            <datalist id="nearby-area-options">{nearbyAreas.map((area) => <option value={area} key={area} />)}</datalist>
            <label htmlFor="nearby-radius"><span><small>SEARCH RADIUS</small><select id="nearby-radius" value={radius} onChange={(event) => setRadius(Number(event.target.value))}><option value="1000">1 km</option><option value="2000">2 km</option><option value="3000">3 km</option><option value="5000">5 km</option></select></span></label>
            <button type="submit"><Search size={17} /> Search area</button>
          </form>
          <div className="nearby-shortcuts" aria-label="Choose a campus area">
            {nearbyAreas.map((area) => <button type="button" className={place.toLowerCase() === area.toLowerCase() ? "nearby-shortcut active" : "nearby-shortcut"} key={area} onClick={() => chooseArea(area)}>{area}<ArrowUpRight size={13} /></button>)}
          </div>
          <a className="nearby-search-external" href={`https://www.google.com/maps/search/${encodeURIComponent(`PG near ${query || "Bengaluru"}, Bengaluru`)}`} target="_blank" rel="noreferrer"><MapIcon size={14} /> Open live PG listings and photos <ArrowUpRight size={13} /></a>
        </div>
      </section>

      <section className="nearby-results">
        <div className="nearby-section-heading">
          <div><span className="section-kicker"><Compass size={13} /> YOUR NEIGHBOURHOOD RADAR</span><h2>{loading ? place : result?.place?.name || place}</h2><p>Official provider listings and mapped accommodation · distances are straight-line estimates</p></div>
          <div className="nearby-result-count"><strong>{loading ? "…" : result?.providerListings?.length ?? 0}</strong><span>official PG listings<br />within {radius / 1000} km</span></div>
        </div>

        {error ? <ErrorPanel message={error} /> : loading ? <div className="nearby-loading"><LoadingRows count={3} /><span>Checking live map and image sources…</span></div> : (
          <>
            {result.mapError && <div className="nearby-image-warning" role="status"><span>{result.mapError}</span><button type="button" onClick={() => setRefreshKey((current) => current + 1)}>Retry live map</button></div>}
            <div className="nearby-map-layout">
              <NearbyMap result={result} radius={radius} />
              <div className="nearby-place-list">
                <div className="nearby-list-heading"><span>OFFICIAL PROVIDER PG LISTINGS</span><span>{result.providerListings.length} found</span></div>
                {result.providerListings.length ? result.providerListings.map((item) => (
                  <article className="nearby-provider-card" key={item.id}>
                    <a className="nearby-provider-photo" href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label={`View ${item.name} photos on ${item.provider}`}>
                      <img src={item.image} alt={`${item.name}, photo from ${item.provider}`} loading="lazy" onError={(event) => event.currentTarget.closest(".nearby-provider-photo")?.classList.add("photo-unavailable")} />
                    </a>
                    <div className="nearby-provider-details">
                      <b>{item.name}</b>
                      <small>{item.provider} · {item.gender} · approx. {item.distanceKm.toFixed(1)} km</small>
                      <small>{item.address}</small>
                      <strong>From ₹{item.rentFrom.toLocaleString("en-IN")}/month</strong>
                      <small>{item.rentOptions.map((option) => `${option.occupancy} sharing ₹${option.rent.toLocaleString("en-IN")}`).join(" · ")}</small>
                      <a className="nearby-provider-link" href={item.sourceUrl} target="_blank" rel="noreferrer">Check current details with provider <ArrowUpRight size={13} /></a>
                    </div>
                  </article>
                )) : <div className="nearby-empty nearby-provider-empty"><Building2 size={19} /><b>No sourced provider listings within this radius</b><p>Try a wider radius. We show a PG here only when its official provider page gives a nearby location.</p></div>}
                <div className="nearby-list-heading"><span>OPENSTREETMAP PLACES</span><span>{result.accommodationCount} found</span></div>
                {result.accommodations.length ? result.accommodations.map((item) => (
                  <article className="nearby-place-card" key={item.id}>
                    <span className="nearby-place-icon"><Building2 size={17} /></span>
                    <div><b>{item.name}</b><small>{item.category.replaceAll("_", " ")} · {item.distanceKm} km away</small>{item.address && <small>{item.address}</small>}</div>
                    <a href={item.mapUrl} target="_blank" rel="noreferrer" aria-label={`Open ${item.name} in OpenStreetMap`}><ArrowUpRight size={15} /></a>
                  </article>
                )) : <div className="nearby-empty"><MapPin size={19} /><b>{result.mapError ? "Live map places are unavailable" : "No accommodation tagged nearby yet"}</b><p>{result.mapError || `No matching hostel or guest-house records are tagged in OpenStreetMap within ${radius / 1000} km. Map coverage is community-maintained and incomplete.`}</p></div>}
                <p className="nearby-source-note">Prices are snapshots from official provider pages; availability and rent can change. Mapped places are not confirmed PG vacancies.</p>
              </div>
            </div>

            <section className="nearby-gallery-section">
              <div className="nearby-section-heading"><div><span className="section-kicker"><ImagePlus size={13} /> REAL PHOTOS, TRACEABLE SOURCES</span><h2>Nearby images</h2><p>Photos come from official PG pages, mapped places or matching Wikimedia Commons pages.</p></div><div className="nearby-photo-actions"><span className="nearby-photo-count">{mappedImages.length} photos found</span><a className="nearby-google-link" href={result.googleMapsUrl} target="_blank" rel="noreferrer">Live PG photos on Google Maps <ArrowUpRight size={13} /></a></div></div>
              {result.imageError && <p className="nearby-image-warning" role="status">{result.imageError}</p>}
              {mappedImages.length ? <div className="nearby-photo-grid">{mappedImages.map((photo) => (
                <a className="nearby-photo-card" href={photo.sourceUrl} target="_blank" rel="noreferrer" key={photo.id}>
                  <img src={photo.image} alt={photo.title} loading="lazy" onError={(event) => event.currentTarget.closest(".nearby-photo-card")?.classList.add("photo-unavailable")} />
                  <span><b>{photo.title}</b><small>{photo.source} · view source and attribution <ArrowUpRight size={12} /></small></span>
                </a>
              ))}</div> : <div className="nearby-empty nearby-empty-photo"><ImagePlus size={19} /><b>{result.imageError ? "Photo source is unavailable right now" : "No nearby photos are mapped for this search"}</b><p>{result.imageError || "We don't use stock or generated room photos as if they were real. Photos will appear here when an accommodation owner or Commons contributor links genuine images."}</p></div>}
            </section>

            <footer className="nearby-data-note"><ShieldCheck size={15} /><span>{result.note} Data queried {new Date(result.fetchedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="https://commons.wikimedia.org/" target="_blank" rel="noreferrer">Wikimedia Commons</a></span></footer>
          </>
        )}
      </section>
    </div>
  );
}

function NearbyMap({ result, radius }) {
  const [tileError, setTileError] = useState(false);
  const points = useMemo(() => [
    ...(result?.providerListings || []).map((item) => [item.lat, item.lon]),
    ...(result?.accommodations || []).map((item) => [item.lat, item.lon]),
  ], [result?.providerListings, result?.accommodations]);
  if (!result?.place) return <div className="nearby-map-placeholder"><MapPin size={20} />Map data unavailable</div>;
  const center = [result.place.lat, result.place.lon];
  const placeIcon = L.divIcon({
    className: "leaflet-div-icon-clean",
    html: '<span class="nearby-map-marker"><i></i></span>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
  return (
    <div className="nearby-map-frame">
      <MapContainer key={result.place.id} center={center} zoom={15} scrollWheelZoom className="leaflet-map">
        <FitNearbyBounds center={center} radius={radius} points={points} />
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" eventHandlers={{ tileerror: () => setTileError(true), load: () => setTileError(false) }} />
        <Circle center={center} radius={radius} pathOptions={{ color: "#4f835e", fillColor: "#84a975", fillOpacity: 0.1, weight: 2 }} />
        <Marker position={center} icon={L.divIcon({ className: "leaflet-div-icon-clean", html: '<span class="nearby-map-center"></span>', iconSize: [16, 16], iconAnchor: [8, 8] })}><Popup>{result.place.name} · search centre</Popup></Marker>
        {result.providerListings.map((item) => <Marker key={item.id} position={[item.lat, item.lon]} icon={placeIcon}><Popup><b>{item.name}</b><br />{item.provider} · from ₹{item.rentFrom.toLocaleString("en-IN")}/month<br /><a href={item.sourceUrl} target="_blank" rel="noreferrer">View official provider listing</a> · <a href={item.mapUrl} target="_blank" rel="noreferrer">Map</a></Popup></Marker>)}
        {result.accommodations.map((item) => <Marker key={item.id} position={[item.lat, item.lon]} icon={placeIcon}><Popup><b>{item.name}</b><br />{item.category.replaceAll("_", " ")} · {item.distanceKm} km away<br /><a href={item.mapUrl} target="_blank" rel="noreferrer">View OpenStreetMap entry</a></Popup></Marker>)}
      </MapContainer>
      <span className="nearby-map-label"><span className="live-dot" /> PG + MAP RESULTS · {result.providerListings.length + result.accommodationCount} PLACES</span>
      {tileError && <div className="nearby-map-tile-warning" role="status">Map tiles are unavailable. <a href={result.googleMapsUrl} target="_blank" rel="noreferrer">Open this area in Google Maps <ArrowUpRight size={12} /></a></div>}
    </div>
  );
}

function FitNearbyBounds({ center, radius, points }) {
  const map = useMap();
  useEffect(() => {
    const bounds = L.latLng(center[0], center[1]).toBounds(radius * 2);
    points.forEach((point) => bounds.extend(point));
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
  }, [center[0], center[1], map, points, radius]);
  return null;
}

function NearCollegePage() {
  return <NearbySearchPage />;
}

function ListingsPage({ title, subtitle, mode }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const { listings, loading, error } = useListings();
  const [filters, setFilters] = useState(() => ({
    q: params.get("q") || "",
    kind: params.get("kind") || "all",
    area: params.get("area") || "",
    minRent: "",
    maxRent: "",
    sharing: "all",
    food: false,
    wifi: false,
    ac: false,
    maxDistance: "",
    college: "",
    sort: "price-asc",
  }));
  const { ids: selectedIds, toggle } = useCompare();
  const [showFilters, setShowFilters] = useState(false);
  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const matched = listings.filter((listing) => {
      const queryMatches = !q || [listing.name, listing.area, listing.address, listing.college, listing.sourceName]
        .some((value) => value?.toLowerCase().includes(q));
      const areaMatches = !filters.area || listing.area.toLowerCase().includes(filters.area.toLowerCase());
      const sharingRent = filters.sharing === "all"
        ? listing.rent
        : listing.rentOptions?.find((option) => option.sharing === filters.sharing)?.rent ?? listing.rent;
      const distanceMatches = !filters.maxDistance ||
        (Number.isFinite(listing.distanceKm) && listing.distanceKm <= Number(filters.maxDistance));
      return queryMatches &&
        (filters.kind === "all" || listing.kind === filters.kind) &&
        areaMatches &&
        (!filters.minRent || sharingRent >= Number(filters.minRent)) &&
        (!filters.maxRent || sharingRent <= Number(filters.maxRent)) &&
        (filters.sharing === "all" || listing.sharing.includes(filters.sharing)) &&
        (!filters.food || listing.food) &&
        (!filters.wifi || listing.wifi) &&
        (!filters.ac || listing.ac === true) &&
        distanceMatches &&
        (mode !== "college" || !filters.college || listing.college === filters.college);
    });
    const priceForSort = (listing) => filters.sharing === "all"
      ? listing.rent
      : listing.rentOptions?.find((option) => option.sharing === filters.sharing)?.rent ?? listing.rent;
    if (filters.sort === "price-desc") return matched.sort((a, b) => priceForSort(b) - priceForSort(a));
    if (filters.sort === "distance") return matched.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    if (filters.sort === "rating") return matched.sort((a, b) => (b.sourceRating || 0) - (a.sourceRating || 0));
    return matched.sort((a, b) => a.rent - b.rent);
  }, [filters, listings, mode]);
  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }));

  return (
    <div className="explore-page">
      <PageIntro eyebrow={mode === "college" ? "CLOSER TO CAMPUS" : "MAKE YOURSELF AT HOME"} title={title} subtitle={subtitle} />
      <label className="explore-search"><Search size={18} /><input value={filters.q} onChange={(event) => update("q", event.target.value)} placeholder="Search college, area or PG name..." /><button className="filter-toggle" onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={16} /> Filters</button></label>
      <div className="explore-content">
        <aside className={`filter-panel ${showFilters ? "filter-panel-open" : ""}`}>
          <div className="filter-head"><span><Filter size={15} /> Filters</span><button onClick={() => setFilters({ q: "", kind: "all", area: "", minRent: "", maxRent: "", sharing: "all", food: false, wifi: false, ac: false, maxDistance: "", college: "", sort: "price-asc" })}>Reset</button></div>
          <FilterControl label="STAY TYPE">
            <select value={filters.kind} onChange={(e) => update("kind", e.target.value)}><option value="all">All stay types</option><option value="boys">Boys PG</option><option value="girls">Girls PG</option><option value="coliving">Co-living</option></select>
          </FilterControl>
          <FilterControl label="NEIGHBOURHOOD"><input value={filters.area} onChange={(e) => update("area", e.target.value)} placeholder="e.g. HSR Layout" list="bengaluru-areas" /></FilterControl>
          <datalist id="bengaluru-areas">{Object.keys(areaCoordinates).map((area) => <option value={area} key={area} />)}</datalist>
          {mode === "college" && <FilterControl label="COLLEGE"><select value={filters.college} onChange={(e) => update("college", e.target.value)}><option value="">All colleges</option>{collegeOptions.map((college) => <option value={college} key={college}>{college}</option>)}</select></FilterControl>}
          <FilterControl label="MONTHLY BUDGET (STARTING PRICE)">
            <div className="range-inputs"><label>Min<input type="number" min="0" value={filters.minRent} onChange={(e) => update("minRent", e.target.value)} placeholder="₹ 0" /></label><span>—</span><label>Max<input type="number" min="0" value={filters.maxRent} onChange={(e) => update("maxRent", e.target.value)} placeholder="₹ 30,000" /></label></div>
          </FilterControl>
          <FilterControl label="ROOM SHARING"><select value={filters.sharing} onChange={(e) => update("sharing", e.target.value)}><option value="all">Any room type</option><option value="single">Single sharing</option><option value="double">Double sharing</option><option value="triple">Triple sharing</option><option value="quadruple">Four sharing</option></select></FilterControl>
          <FilterControl label="DISTANCE TO COLLEGE"><select value={filters.maxDistance} onChange={(e) => update("maxDistance", e.target.value)}><option value="">Any distance</option><option value="1">Within 1 km</option><option value="2">Within 2 km</option><option value="3">Within 3 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option></select></FilterControl>
          <div className="filter-group"><span className="filter-label">AMENITIES</span>{[["food", "Food available", Utensils], ["wifi", "Wi-Fi", Wifi], ["ac", "Air conditioning", Zap]].map(([key, label, Icon]) => <label className="check-option" key={key}><input type="checkbox" checked={filters[key]} onChange={(e) => update(key, e.target.checked)} /><span className="custom-checkbox"><Check size={11} /></span><Icon size={15} /><span>{label}</span></label>)}</div>
        </aside>
        <div className="results-column">
          <div className="results-toolbar"><span><b>{filtered.length}</b> matching stays <span className="toolbar-note">· source snapshots; confirm availability with provider</span></span><label>Sort by <select value={filters.sort} onChange={(e) => update("sort", e.target.value)}><option value="price-asc">Lowest starting price</option><option value="price-desc">Highest starting price</option><option value="distance">Nearest college</option><option value="rating">Highest source rating</option></select></label></div>
          {error ? <ErrorPanel message={error} /> : loading ? <LoadingRows /> : filtered.length ? (
            <div className="listing-grid">
              {filtered.map((listing) => <ListingCard listing={listing} key={listing.id} showCompare selected={selectedIds.includes(listing.id)} onCompare={() => toggle(listing.id)} />)}
            </div>
          ) : <EmptyState icon={Search} title="No stays found" copy="Try widening your budget or changing a filter." />}
          {selectedIds.length > 0 && <div className="compare-bar"><span>{selectedIds.length} of 3 stays selected</span><Link to="/compare" className="button-primary">Compare now <ArrowRight size={15} /></Link><button className="button-ghost" onClick={() => selectedIds.forEach((id) => toggle(id))}>Clear</button></div>}
        </div>
      </div>
      <div className="college-data-note"><MapPin size={14} /> Provider prices were checked on 1 Dec 2026. PG Hunt pins show neighbourhoods, not exact door locations; use the original listing for current details.</div>
    </div>
  );
}

function FilterControl({ label, children }) {
  return <div className="filter-group"><span className="filter-label">{label}</span>{children}</div>;
}

function ListingCard({ listing, compact = false, showCompare = false, selected = false, onCompare, onFocus }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [saving, setSaving] = useState(false);
  const saved = user?.saved?.includes(listing.id) || false;
  const save = async () => {
    if (!user || user.role !== "student") {
      navigate("/login", { state: { from: location.pathname, message: "Sign in as a student to save PGs." } });
      return;
    }
    setSaving(true);
    try {
      const next = await api(`/saved/${listing.id}`, { method: saved ? "DELETE" : "POST" });
      setUser((current) => ({ ...current, saved: next.saved }));
      notify(saved ? "Removed from your saved PGs." : "Saved to your PG shortlist.");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setSaving(false);
    }
  };
  const typeLabel = { boys: "Boys PG", girls: "Girls PG", coliving: "Co-living" }[listing.kind] || "Student stay";
  return (
    <article className={`listing-card ${compact ? "listing-card-compact" : ""}`} onMouseEnter={onFocus} onFocus={onFocus}>
      <div className="listing-image-wrap">
        <ListingArtwork listing={listing} />
        <span className={`stay-badge stay-${listing.kind}`}>{typeLabel}</span>
        {listing.sourceUrl && <span className="source-badge">{listing.sourceName}</span>}
        <button className={`save-button ${saved ? "save-active" : ""}`} onClick={save} disabled={saving} aria-label={saved ? "Remove saved PG" : "Save PG"}><Heart size={16} fill={saved ? "currentColor" : "none"} /></button>
      </div>
      <div className="listing-info">
        <div className="listing-title-line"><Link to={`/pg/${listing.id}`} className="listing-name">{listing.name}</Link>{listing.sourceRating ? <span className="rating"><Star size={13} fill="currentColor" />{listing.sourceRating} source</span> : listing.sourceUrl ? <span className="source-name">{listing.sourceName}</span> : <span className="rating"><Star size={13} fill={listing.reviews?.length ? "currentColor" : "none"} />{listing.reviews?.length ? averageRating(listing.reviews) : "New"}</span>}</div>
        <p className="listing-location"><MapPin size={13} />{listing.area}, Bengaluru <span>·</span> {listing.locationApproximate ? "area pin" : Number.isFinite(listing.distanceKm) ? `${listing.distanceKm} km to college` : "distance not listed"}</p>
        {!compact && <div className="amenity-row"><Amenity active={listing.food} icon={Coffee} label="Food" /><Amenity active={listing.wifi} icon={Wifi} label="Wi-Fi" /><Amenity active={listing.ac === true} icon={Zap} label={listing.ac === true ? "AC" : listing.ac === false ? "Non-AC" : "AC not listed"} /></div>}
        {!compact && <div className="sharing-options">{listing.sharing.map(sharingLabel).join(" · ")}</div>}
        <div className="listing-bottom">
          <div><strong className="price">{listing.sourceUrl ? "From " : ""}₹{Number(listing.rent).toLocaleString("en-IN")}<small>/mo</small></strong><span className="beds"><BedDouble size={13} /> {listing.beds > 0 ? `${listing.beds} beds` : listing.sourceUrl ? "Check availability" : "No beds listed"}</span></div>
          {showCompare && <button className={`compare-check ${selected ? "compare-check-active" : ""}`} onClick={onCompare} aria-label="Add to compare"><Check size={13} /> Compare</button>}
          <Link className="details-link" to={`/pg/${listing.id}`}>Details <ArrowRight size={13} /></Link>
        </div>
      </div>
    </article>
  );
}

function ListingArtwork({ listing, className = "" }) {
  if (listing.photos?.length) {
    return <img src={listing.photos[0]} alt={`Room at ${listing.name}`} className={`listing-image ${className}`} />;
  }
  return (
    <div className={`listing-artwork ${className}`} aria-label={`Approximate location in ${listing.area}`}>
      <span className="artwork-kicker">BENGALURU · {listing.kind === "coliving" ? "CO-LIVING" : `${listing.kind.toUpperCase()} PG`}</span>
      <MapPin size={25} />
      <b>{listing.area}</b>
      <small>Neighbourhood preview</small>
    </div>
  );
}

function sharingLabel(sharing) {
  return {
    single: "Single",
    double: "Double",
    triple: "Triple",
    quadruple: "Four sharing",
  }[sharing] || `${sharing} sharing`;
}

function Amenity({ active, icon: Icon, label }) {
  return <span className={`amenity ${active ? "" : "amenity-muted"}`}><Icon size={13} />{label}</span>;
}

function averageRating(reviews = []) {
  if (!reviews.length) return "New";
  return (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1);
}

function MapLegend() {
  return <div className="map-legend"><span><i className="legend-dot legend-girls" /> Girls PG</span><span><i className="legend-dot legend-boys" /> Boys PG</span><span><i className="legend-dot legend-coliving" /> Co-living</span><span>Area pins are approximate</span><span><i className="legend-dot legend-college" /> College</span><span><i className="legend-dot legend-metro" /> Metro</span><span><i className="legend-dot legend-bus" /> Bus stop</span></div>;
}

function makeMarkerIcon(kind) {
  const className = kind === "girls" ? "map-pin map-pin-girls" : kind === "boys" ? "map-pin map-pin-boys" : kind === "coliving" ? "map-pin map-pin-coliving" : `map-pin map-pin-${kind}`;
  const glyph = kind === "girls" ? "♀" : kind === "boys" ? "♂" : kind === "coliving" ? "⌂" : kind === "college" ? "C" : kind === "metro" ? "M" : "B";
  return L.divIcon({ className: "leaflet-div-icon-clean", html: `<span class="${className}"><i>${glyph}</i></span>`, iconSize: [32, 38], iconAnchor: [16, 36], popupAnchor: [0, -32] });
}

function MapRecenter({ position, zoom = 14 }) {
  const map = useMap();
  useEffect(() => { if (position) map.flyTo(position, zoom, { duration: 0.6 }); }, [map, position, zoom]);
  return null;
}

function MapFitListings({ listings, enabled }) {
  const map = useMap();
  const listingsKey = listings.map((listing) => listing.id).join("|");
  useEffect(() => {
    if (!enabled || !listings.length) return;
    const bounds = L.latLngBounds(listings.map((listing) => [listing.lat, listing.lng]));
    map.fitBounds(bounds.pad(0.12), { maxZoom: 12, animate: false });
  }, [enabled, listingsKey, map]);
  return null;
}

function BengaluruMap({ listings = [], focus, onFocus, compact = false, center }) {
  const [metadata, setMetadata] = useState({ colleges: [], transit: [] });
  const [layers, setLayers] = useState({ colleges: true, metro: true, bus: true });
  const [focusedListing, setFocusedListing] = useState(null);
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => { api("/metadata").then(setMetadata).catch(() => {}); }, []);
  useEffect(() => {
    if (!focus) {
      setFocusedListing(null);
      return;
    }
    const listing = listings.find((item) => item.id === focus);
    setFocusedListing(listing || null);
  }, [focus, listings]);
  const focusPosition = focusedListing
    ? [focusedListing.lat, focusedListing.lng]
    : resetKey > 0
      ? center || defaultCenter
      : null;
  return (
    <div className={`map-frame ${compact ? "map-frame-compact" : ""}`}>
      <MapContainer center={center || defaultCenter} zoom={12} scrollWheelZoom={!compact} zoomControl={true} className="leaflet-map">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapRecenter position={focusPosition} zoom={focusedListing ? 14 : 12} />
        <MapFitListings listings={listings} enabled={compact && !center} />
        {listings.map((listing) => (
          <Marker key={listing.id} position={[listing.lat, listing.lng]} icon={makeMarkerIcon(listing.kind)} eventHandlers={{ click: () => { setFocusedListing(listing); onFocus?.(listing.id); } }}>
            <Popup className="pg-popup">
              <div className="popup-card">
                <ListingArtwork listing={listing} />
                {listing.sourceUrl && <span className="popup-source-note">SOURCE: {listing.sourceName} · APPROXIMATE PIN</span>}
                <b>{listing.name}</b><span>{listing.area}, Bengaluru</span>
                <strong>{listing.sourceUrl ? "From " : ""}₹{Number(listing.rent).toLocaleString("en-IN")} <small>/ month</small></strong>
                <span>{listing.sharing.map(sharingLabel).join(" / ")} occupancy · {listing.beds > 0 ? `${listing.beds} beds` : "availability at source"}</span>
                <Link to={`/pg/${listing.id}`} className="popup-details">View details <ArrowRight size={13} /></Link>
              </div>
            </Popup>
          </Marker>
        ))}
        {layers.colleges && metadata.colleges.map((college) => (
          <Marker key={college.name} position={[college.lat, college.lng]} icon={makeMarkerIcon("college")}>
            <Popup><b>{college.name}</b><br />{college.area}<br /><span className="popup-source-note">COLLEGE LANDMARK</span></Popup>
          </Marker>
        ))}
        {metadata.transit.filter((stop) => layers[stop.kind]).map((stop) => (
          <Marker key={stop.name} position={[stop.lat, stop.lng]} icon={makeMarkerIcon(stop.kind)}>
            <Popup><b>{stop.name}</b><br /><span>{stop.kind === "metro" ? "Metro station" : "Bus stop"} · map reference</span></Popup>
          </Marker>
        ))}
      </MapContainer>
      <div className="map-overlay-top"><span><span className="map-live-dot" /> BENGALURU, KARNATAKA</span><button className="map-overlay-action" onClick={() => { setFocusedListing(null); setResetKey((key) => key + 1); onFocus?.(null); }}><Navigation size={13} /> Reset view</button></div>
      <div className="map-layers">
        {[["colleges", GraduationCap, "Colleges"], ["metro", TrainFront, "Metro"], ["bus", Bus, "Bus stops"]].map(([key, Icon, label]) => (
          <button key={key} className={layers[key] ? "layer-on" : ""} onClick={() => setLayers((value) => ({ ...value, [key]: !value[key] }))}><Icon size={13} />{label}</button>
        ))}
      </div>
      {compact && <div className="map-control-note"><MapIcon size={13} /> Drag to explore · Select a marker for details</div>}
    </div>
  );
}

function SavedPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { listings, loading, error } = useListings();
  if (!user) return <SignInPrompt title="Your shortlist is waiting." subtitle="Sign in to save the PGs you want to come back to." />;
  const saved = listings.filter((listing) => user.saved?.includes(listing.id));
  return <div className="standard-page"><PageIntro eyebrow="YOUR SHORTLIST" title="Saved PGs" subtitle="All the places you want to keep in mind." action={<Link className="button-primary" to="/explore"><Search size={15} /> Explore stays</Link>} />{error ? <ErrorPanel message={error} /> : loading ? <LoadingRows /> : saved.length ? <div className="listing-grid">{saved.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <EmptyState icon={Bookmark} title="No saved PGs yet" copy="Tap the heart on a stay to add it to your shortlist." action={<button className="button-primary" onClick={() => navigate("/explore")}>Explore PGs <ArrowRight size={15} /></button>} />}</div>;
}

function ComparePage() {
  const { ids, toggle } = useCompare();
  const { listings, loading, error } = useListings();
  const selected = listings.filter((listing) => ids.includes(listing.id));
  const rows = [
    ["Starting rent", (item) => `${item.sourceUrl ? "From " : ""}₹${Number(item.rent).toLocaleString("en-IN")} / month`],
    ["Neighbourhood", (item) => `${item.area}, Bengaluru`],
    ["Distance to college", (item) => Number.isFinite(item.distanceKm) ? `${item.distanceKm} km · ${item.college}` : item.college ? `Near ${item.college}; exact distance not listed` : "Not listed"],
    ["Stay type", (item) => ({ boys: "Boys PG", girls: "Girls PG", coliving: "Co-living" })[item.kind]],
    ["Room options", (item) => item.rentOptions?.length ? item.rentOptions.map((option) => `${sharingLabel(option.sharing)} · ₹${Number(option.rent).toLocaleString("en-IN")}`).join(", ") : item.sharing.map(sharingLabel).join(", ")],
    ["Food", (item) => item.food ? item.foodDetails : "Not included"],
    ["Wi-Fi", (item) => item.wifi ? "Available" : "Not listed"],
    ["Air conditioning", (item) => item.ac === true ? "Available" : item.ac === false ? "Non-AC" : "Not listed"],
    ["Amenities", (item) => item.amenities.join(", ") || "Not listed"],
    ["Rating", (item) => item.sourceRating ? `${item.sourceRating} / 5 · ${item.sourceName} rating` : item.reviews?.length ? `${averageRating(item.reviews)} / 5 · ${item.reviews.length} reviews` : "No rating listed"],
    ["Availability", (item) => item.beds > 0 ? `${item.beds} beds listed` : "Confirm on original listing"],
    ["Listing source", (item) => item.sourceName || "Owner listed"],
  ];
  return <div className="standard-page"><PageIntro eyebrow="SIDE BY SIDE" title="Compare PGs" subtitle="A clearer way to find the stay that fits your priorities." />
    {error ? <ErrorPanel message={error} /> : loading ? <LoadingRows /> : selected.length ? (
      <div className="comparison-wrap"><table className="comparison-table"><thead><tr><th>Compare</th>{selected.map((item) => <th key={item.id}><div className="compare-heading-card"><ListingArtwork listing={item} /><span><b>{item.name}</b><small>{item.sourceName || "Owner listing"}</small></span><button onClick={() => toggle(item.id)} aria-label={`Remove ${item.name}`}><X size={15} /></button></div></th>)}{Array.from({ length: 3 - selected.length }, (_, i) => <th className="compare-empty-head" key={`empty-${i}`}><Link to="/explore"><Plus size={19} /> Add another PG</Link></th>)}</tr></thead><tbody>{rows.map(([label, getter]) => <tr key={label}><th>{label}</th>{selected.map((item) => <td key={item.id}>{getter(item)}</td>)}{Array.from({ length: 3 - selected.length }, (_, i) => <td className="compare-empty-cell" key={`empty-${i}`}>Add a stay to compare</td>)}</tr>)}</tbody></table></div>
    ) : <EmptyState icon={ArrowDownUp} title="Your comparison starts here" copy="Choose up to three PGs and compare rent, distance, amenities and more." action={<Link className="button-primary" to="/explore">Browse PGs <ArrowRight size={15} /></Link>} />}
  </div>;
}

function DetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState("");
  const [activePhoto, setActivePhoto] = useState(0);
  const [enquireOpen, setEnquireOpen] = useState(false);
  useEffect(() => {
    setListing(null);
    api(`/listings/${encodeURIComponent(id)}`).then(setListing).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { if (location.state?.pendingEnquiry && user?.role === "student") setEnquireOpen(true); }, [location.state, user]);
  if (error) return <div className="standard-page"><ErrorPanel message={error} /><Link className="button-ghost" to="/explore"><ArrowLeft size={15} /> Back to explore</Link></div>;
  if (!listing) return <LoadingScreen />;
  const photos = listing.photos || [];
  return (
    <div className="details-page">
      <Link to="/explore" className="back-link"><ArrowLeft size={15} /> Back to explore</Link>
      <div className="details-title-row"><div><div className="detail-pills"><span className={`stay-badge stay-${listing.kind}`}>{({ boys: "Boys PG", girls: "Girls PG", coliving: "Co-living" })[listing.kind]}</span>{listing.sourceUrl && <span className="source-pill">Listed on {listing.sourceName}</span>}{listing.verified && <span className="verified-badge"><ShieldCheck size={13} /> Verified</span>}</div><h1>{listing.name}</h1><p className="listing-location"><MapPin size={14} />{listing.address}</p></div><div className="detail-price"><b>{listing.sourceUrl ? "From " : ""}₹{Number(listing.rent).toLocaleString("en-IN")}</b><span>per month · confirm current price</span></div></div>
      <div className={`photo-gallery ${photos.length ? "" : "photo-gallery-source"}`}>{photos.length ? <><div className="gallery-main"><img src={photos[activePhoto]} alt={`${listing.name} accommodation`} />{photos.length > 1 && <><span className="gallery-count"><ImagePlus size={14} /> {activePhoto + 1} / {photos.length}</span><button className="gallery-prev" onClick={() => setActivePhoto((activePhoto + photos.length - 1) % photos.length)} aria-label="Previous photo"><ChevronLeft size={20} /></button><button className="gallery-next" onClick={() => setActivePhoto((activePhoto + 1) % photos.length)} aria-label="Next photo"><ChevronRight size={20} /></button></>}</div>{photos.length > 1 && <div className="gallery-thumbs">{photos.slice(0, 3).map((photo, index) => <button className={activePhoto === index ? "thumb-active" : ""} onClick={() => setActivePhoto(index)} key={`${photo}-${index}`}><img src={photo} alt={`Photo ${index + 1}`} /></button>)}</div>}</> : <div className="source-gallery-card"><ListingArtwork listing={listing} /><div><b>View the actual property photos</b><span>Photos are kept on the original listing source.</span><a href={listing.sourceUrl} target="_blank" rel="noreferrer">Open {listing.sourceName} <ArrowUpRight size={14} /></a></div></div>}</div>
      <div className="detail-content-grid"><div className="detail-main-column">
        <section className="surface-card detail-facts"><div className="fact-item"><span><BedDouble size={17} /></span><b>{listing.beds > 0 ? `${listing.beds} beds listed` : "Availability unlisted"}</b><small>{listing.sourceUrl ? "Check current status with provider" : "Owner-listed availability"}</small></div><div className="fact-item"><span><Navigation size={17} /></span><b>{Number.isFinite(listing.distanceKm) ? `${listing.distanceKm} km away` : "Approximate area pin"}</b><small>{listing.college ? `Near ${listing.college}` : "Confirm exact address on source"}</small></div><div className="fact-item"><span><Star size={17} /></span><b>{listing.sourceRating ? `${listing.sourceRating} / 5` : listing.reviews?.length ? `${averageRating(listing.reviews)} / 5` : "No rating listed"}</b><small>{listing.sourceRating ? `${listing.sourceName} rating` : "No reviews collected here"}</small></div></section>
        <section className="surface-card detail-section"><SectionHeading title="About this stay" kicker="THE DETAILS" /><p className="detail-description">{listing.sourceUrl ? `${listing.name} is listed by ${listing.sourceName} in ${listing.area}, Bengaluru. PG HUNT links to the public offer; room prices, facilities and availability may change. Check the original listing before making a decision.` : `${listing.name} is a ${listing.kind === "coliving" ? "co-living" : `${listing.kind === "girls" ? "girls" : "boys"}' PG`} owner listing in ${listing.area}, Bengaluru. Confirm the price, facilities and availability directly with the owner.`}</p><div className="detail-info-grid"><InfoLine label="Neighbourhood" value={listing.area} icon={MapPin} /><InfoLine label="Nearby college" value={listing.college || "Not specified by source"} icon={GraduationCap} /><InfoLine label="Room options" value={listing.rentOptions?.length ? listing.rentOptions.map((option) => `${sharingLabel(option.sharing)} · ₹${Number(option.rent).toLocaleString("en-IN")}`).join(", ") : listing.sharing.map(sharingLabel).join(", ")} icon={Users} /><InfoLine label="Meals" value={listing.foodDetails || (listing.food ? "Food available" : "Not included")} icon={Utensils} /></div></section>
        <section className="surface-card detail-section"><SectionHeading title="Amenities & facilities" kicker="THE EVERYDAY EXTRAS" /><div className="amenities-grid"><Amenity active={listing.food} icon={Utensils} label={listing.food ? "Food listed" : "Food not listed"} /><Amenity active={listing.wifi} icon={Wifi} label={listing.wifi ? "Wi-Fi listed" : "Wi-Fi not listed"} /><Amenity active={listing.ac === true} icon={Zap} label={listing.ac === true ? "Air conditioning" : listing.ac === false ? "Non-AC rooms" : "AC not listed"} />{listing.amenities.map((amenity) => <Amenity active icon={CheckCircle2} label={amenity} key={amenity} />)}</div></section>
        <section className="surface-card detail-section"><SectionHeading title="House rules" kicker="GOOD TO KNOW" />{listing.rules?.length ? <ul className="rules-list">{listing.rules.map((rule) => <li key={rule}><Check size={14} />{rule}</li>)}</ul> : <p className="detail-description">{listing.sourceUrl ? "House rules are not included in this source snapshot. Confirm them with the provider before booking." : "Confirm house rules directly with the owner."}</p>}</section>
        <section className="surface-card detail-section"><SectionHeading title="Location" kicker="GET YOUR BEARINGS" /><div className="detail-map"><BengaluruMap listings={[listing]} center={[listing.lat, listing.lng]} /></div><p className="map-disclaimer">{listing.locationApproximate ? "Approximate neighbourhood pin, not the property's door. Open the source listing for the exact address and directions." : "Confirm the exact address and commute with the owner."}</p></section>
        <section className="surface-card detail-section"><SectionHeading title="Student reviews" kicker="REAL EXPERIENCES" />{listing.reviews?.length ? listing.reviews.map((review) => <div className="review-row" key={review.id}><span className="avatar">{initials(review.name)}</span><div><b>{review.name}</b><p>{review.comment}</p></div><span className="rating"><Star size={13} fill="currentColor" />{review.rating}</span></div>) : <EmptyState icon={MessageSquare} title="No reviews yet" copy="There are no student reviews for this listing yet. We don't display invented ratings." />}</section>
      </div><aside className="detail-aside">
        <div className="surface-card booking-card">
          <span className="section-kicker">{listing.sourceUrl ? "STARTING MONTHLY RENT" : "MONTHLY RENT"}</span>
          <div className="booking-price">{listing.sourceUrl ? "From " : ""}₹{Number(listing.rent).toLocaleString("en-IN")}<small> / person / month</small></div>
          <p className="availability-note"><span className="live-dot" /> {listing.sourceUrl ? "Check current availability with the provider" : `${listing.beds} beds listed`}</p>
          <div className="booking-details">
            <span><BedDouble size={15} /> {listing.sharing.map(sharingLabel).join(" · ")}</span>
            <span><MapPin size={15} /> {listing.locationApproximate ? `${listing.area} · approximate map pin` : Number.isFinite(listing.distanceKm) ? `${listing.distanceKm} km to ${listing.college}` : listing.area}</span>
          </div>
          {listing.rentOptions?.length > 0 && <div className="detail-rent-options">{listing.rentOptions.map((option) => <span key={option.sharing}><b>{sharingLabel(option.sharing)}</b><strong>₹{Number(option.rent).toLocaleString("en-IN")}</strong></span>)}</div>}
          {listing.sourceUrl ? <a className="button-primary button-wide" href={listing.sourceUrl} target="_blank" rel="noreferrer">View original listing <ArrowUpRight size={15} /></a> : <button className="button-primary button-wide" onClick={() => user?.role === "student" ? setEnquireOpen(true) : navigate("/login", { state: { from: `/pg/${id}`, pendingEnquiry: id } })}><MessageSquare size={16} /> Enquire now</button>}
          <p className="booking-foot"><ShieldCheck size={13} /> {listing.sourceUrl ? `Price snapshot from ${listing.sourceName}; confirm current terms before paying.` : "No payment required to enquire. Inspect before you commit."}</p>
        </div>
        {listing.sourceUrl ? <div className="surface-card source-owner-card"><span className="section-kicker">ORIGINAL LISTING SOURCE</span><b>{listing.sourceName}</b><small>Checked {new Date(`${listing.sourceCheckedAt}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. PG HUNT has not verified availability or property details.</small><a href={listing.sourceUrl} target="_blank" rel="noreferrer">Open provider page <ArrowUpRight size={14} /></a></div> : <div className="surface-card owner-card"><span className="avatar owner-avatar"><Building2 size={17} /></span><div><span className="section-kicker">LISTED BY</span><b>{listing.ownerName || "PG owner"}</b><small>Owner listing · not verified</small><a href={`tel:${listing.ownerPhone}`}><small>Call: {listing.ownerPhone}</small></a><a href={`mailto:${listing.ownerEmail}`}><small>Email: {listing.ownerEmail}</small></a></div></div>}
      </aside></div>
      {enquireOpen && <EnquiryModal listing={listing} onClose={() => setEnquireOpen(false)} />}
    </div>
  );
}

function EnquiryModal({ listing, onClose }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (!user || user.role !== "student") {
      navigate("/login", { state: { from: `/pg/${listing.id}`, pendingEnquiry: listing.id } });
      return;
    }
    setBusy(true);
    try {
      await api("/enquiries", { method: "POST", body: { listingId: listing.id, message } });
      notify("Your enquiry was sent. You can follow up from My Enquiries.");
      onClose();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return <Modal onClose={onClose} title="Ask about this PG"><form onSubmit={submit} className="enquiry-form"><div className="enquiry-listing-preview">{listing.photos?.[0] ? <img src={listing.photos[0]} alt="" /> : <span className="no-listing-photo"><ImagePlus size={18} /></span>}<span><b>{listing.name}</b><small>{listing.area} · ₹{Number(listing.rent).toLocaleString("en-IN")}/month</small></span></div><label>Your message<textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Hi, I'd like to know more about room availability and visiting..." rows="4" maxLength="1000" /></label><p className="form-note">Your name and contact details from your account will be shared with the listing owner.</p><button className="button-primary button-wide" disabled={busy}>{busy ? "Sending…" : "Send enquiry"} <ArrowRight size={15} /></button></form></Modal>;
}

function OwnerPage() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!user || user.role !== "owner") return;
    setLoading(true);
    try {
      const [owned, messages] = await Promise.all([api("/owner/listings"), api("/enquiries")]);
      setListings(owned);
      setEnquiries(messages);
      setError("");
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  if (!user) return <SignInPrompt title="Manage your PG from one place." subtitle="Sign in or create a PG owner account to add and manage your accommodation." owner />;
  if (user.role !== "owner") return <div className="standard-page"><PageIntro eyebrow="PG OWNER STUDIO" title="List and manage PGs" subtitle="Create your separate PG owner profile to add accommodation." /><div className="surface-card owner-cta"><Building2 size={22} /><div><b>You're signed in as a student.</b><p>Owner tools use a separate account role.</p></div><Link className="button-primary" to="/register?role=owner">Create owner account <ArrowRight size={15} /></Link></div></div>;
  return <div className="standard-page"><PageIntro eyebrow="PG OWNER STUDIO" title="Your PG dashboard" subtitle="Add a listing, update details, and keep up with student enquiries." action={<button className="button-primary" onClick={() => setModal({ mode: "create" })}><Plus size={16} /> Add a PG</button>} />
    <div className="stats-grid owner-stats"><StatCard label="Your listings" value={listings.length} icon={House} tone="green" foot="Demo and owner-created stays" /><StatCard label="New enquiries" value={enquiries.length} icon={MessageSquare} tone="blue" foot="Messages from students" /><StatCard label="Available beds" value={listings.reduce((sum, item) => sum + Number(item.beds || 0), 0)} icon={BedDouble} tone="peach" foot="Update as availability changes" /><StatCard label="Listing status" value="Active" icon={Activity} tone="violet" foot="Review details before publishing" /></div>
    {error && <ErrorPanel message={error} />}
    <section className="owner-management surface-card"><div className="section-title-row"><div><span className="section-kicker">YOUR ACCOMMODATION</span><h3>Manage listings <span className="count-pill">{listings.length}</span></h3></div><button className="button-secondary" onClick={load}><Activity size={14} /> Refresh</button></div>
      {loading ? <LoadingRows /> : listings.length ? <div className="owner-list">{listings.map((listing) => <OwnerListingRow key={listing.id} listing={listing} onEdit={() => setModal({ mode: "edit", listing })} onDelete={async () => { if (!window.confirm(`Delete "${listing.name}"? This can't be undone.`)) return; try { await api(`/listings/${listing.id}`, { method: "DELETE" }); notify("Listing deleted."); load(); } catch (e) { notify(e.message, "error"); } }} />)}</div> : <EmptyState icon={Building2} title="No PGs added yet" copy="Start with a listing for your accommodation. Your details are not marked verified." action={<button className="button-primary" onClick={() => setModal({ mode: "create" })}><Plus size={15} /> Add your first PG</button>} />}
    </section>
    <section className="owner-management surface-card"><div className="section-title-row"><div><span className="section-kicker">STUDENT MESSAGES</span><h3>Recent enquiries <span className="count-pill">{enquiries.length}</span></h3></div><Link to="/enquiries" className="text-link">All enquiries <ArrowRight size={14} /></Link></div>{enquiries.length ? <EnquiryList enquiries={enquiries} ownerView /> : <EmptyState icon={MessageSquare} title="No enquiries yet" copy="Student messages about your listings will show up here." />}</section>
    {modal && <ListingFormModal listing={modal.listing} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
  </div>;
}

function OwnerListingRow({ listing, onEdit, onDelete }) {
  return <div className="owner-list-row">{listing.photos?.[0] ? <img src={listing.photos[0]} alt="" /> : <span className="owner-placeholder"><House size={18} /></span>}<div className="owner-list-text"><b>{listing.name}</b><span>{listing.area} · ₹{Number(listing.rent).toLocaleString("en-IN")}/month · {listing.beds} beds</span><small>Owner listing · not verified</small></div><span className="owner-status">ACTIVE</span><div className="owner-row-actions"><button onClick={onEdit} aria-label="Edit listing"><Settings2 size={15} /></button><button onClick={onDelete} aria-label="Delete listing"><Trash2 size={15} /></button></div></div>;
}

function ListingFormModal({ listing, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: listing?.name || "",
    kind: listing?.kind || "boys",
    area: listing?.area || "Koramangala",
    address: listing?.address || "",
    college: listing?.college || collegeOptions[0],
    rent: listing?.rent || "",
    beds: listing?.beds ?? 1,
    lat: listing?.lat || areaCoordinates.Koramangala[0],
    lng: listing?.lng || areaCoordinates.Koramangala[1],
    distanceKm: listing?.distanceKm || 2,
    sharing: listing?.sharing || ["double"],
    food: listing?.food ?? false,
    wifi: listing?.wifi ?? true,
    ac: listing?.ac ?? false,
    amenities: listing?.amenities || [],
    foodDetails: listing?.foodDetails || "",
    rules: listing?.rules || [],
    photos: listing?.photos || [],
  }));
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const handleArea = (area) => {
    const coordinates = areaCoordinates[area];
    setForm((current) => ({ ...current, area, ...(coordinates ? { lat: coordinates[0], lng: coordinates[1] } : {}) }));
  };
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      let photoUrls = form.photos;
      if (files.length) {
        const uploadForm = new FormData();
        [...files].forEach((file) => uploadForm.append("photos", file));
        const uploaded = await api("/uploads", { method: "POST", body: uploadForm });
        photoUrls = [...photoUrls, ...uploaded.photos];
      }
      const payload = {
        ...form, rent: Number(form.rent), beds: Number(form.beds), distanceKm: Number(form.distanceKm),
        lat: Number(form.lat), lng: Number(form.lng), photos: photoUrls,
      };
      await api(listing ? `/listings/${listing.id}` : "/listings", { method: listing ? "PUT" : "POST", body: payload });
      notify(listing ? "PG listing updated." : "PG listing created. It is not marked verified.");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally { setBusy(false); }
  };
  return <Modal onClose={onClose} title={listing ? "Edit your PG" : "Add a PG listing"} wide><form className="listing-form" onSubmit={submit}>
    {error && <ErrorPanel message={error} />}
    <div className="form-grid"><label>PG name<input required value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Sunrise Student Home" /></label><label>Stay type<select value={form.kind} onChange={(e) => set("kind", e.target.value)}><option value="boys">Boys PG</option><option value="girls">Girls PG</option><option value="coliving">Co-living</option></select></label>
      <label>Neighbourhood<input required list="owner-areas" value={form.area} onChange={(e) => handleArea(e.target.value)} placeholder="Area name" /><datalist id="owner-areas">{Object.keys(areaCoordinates).map((area) => <option key={area} value={area} />)}</datalist></label><label>Street address<input required value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="Building, street and area" /></label>
      <label>Nearby college<select value={form.college} onChange={(e) => set("college", e.target.value)}>{collegeOptions.map((college) => <option key={college}>{college}</option>)}</select></label><label>Distance to college (km)<input type="number" required min="0" step="0.1" value={form.distanceKm} onChange={(e) => set("distanceKm", e.target.value)} /></label>
      <label>Monthly rent (₹)<input type="number" required min="1" value={form.rent} onChange={(e) => set("rent", e.target.value)} placeholder="12000" /></label><label>Available beds<input type="number" required min="0" value={form.beds} onChange={(e) => set("beds", e.target.value)} /></label></div>
    <fieldset className="form-fieldset"><legend>Room sharing options</legend>{["single", "double", "triple", "quadruple"].map((value) => <label className="inline-check" key={value}><input type="checkbox" checked={form.sharing.includes(value)} onChange={(e) => set("sharing", e.target.checked ? [...form.sharing, value] : form.sharing.filter((item) => item !== value))} />{sharingLabel(value)}</label>)}</fieldset>
    <fieldset className="form-fieldset"><legend>Facilities</legend>{[["food", "Food available"], ["wifi", "Wi-Fi"], ["ac", "Air conditioning"]].map(([key, label]) => <label className="inline-check" key={key}><input type="checkbox" checked={form[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>)}</fieldset>
    <div className="form-grid"><label className="form-full">Amenities, comma-separated<input value={form.amenities.join(", ")} onChange={(e) => set("amenities", e.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="CCTV, laundry, study room" /></label><label className="form-full">Food details<input value={form.foodDetails} onChange={(e) => set("foodDetails", e.target.value)} placeholder="e.g. Breakfast and dinner included" /></label><label className="form-full">House rules, comma-separated<input value={form.rules.join(", ")} onChange={(e) => set("rules", e.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="Visitor hours, quiet hours..." /></label>
      <label className="form-full">Photo URLs, comma-separated<input value={form.photos.join(", ")} onChange={(e) => set("photos", e.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="https://... (or upload photos below)" /></label>
      <label className="form-full file-upload"><ImagePlus size={17} /> Upload photographs<input type="file" accept="image/*" multiple onChange={(e) => setFiles(e.target.files)} /><small>{files.length ? `${files.length} photo${files.length > 1 ? "s" : ""} selected · 5 MB max each` : "Select image files from your device (up to 8)"}</small></label>
    </div>
    <p className="form-note">Your listing will be labeled owner-listed, not verified. Availability, rent and reviews are your responsibility to keep accurate.</p>
    <div className="modal-actions"><button type="button" className="button-ghost" onClick={onClose}>Cancel</button><button disabled={busy} className="button-primary">{busy ? "Saving…" : listing ? "Save changes" : "Create listing"} <ArrowRight size={15} /></button></div>
  </form></Modal>;
}

function EnquiriesPage() {
  const { user } = useAuth();
  const [enquiries, setEnquiries] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api("/enquiries").then(setEnquiries).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [user]);
  if (!user) return <SignInPrompt title="Your messages, all in one place." subtitle="Sign in to send and keep track of PG enquiries." />;
  return <div className="standard-page"><PageIntro eyebrow="KEEP THE CONVERSATION GOING" title={user.role === "owner" ? "Student enquiries" : "My enquiries"} subtitle="Follow up directly and make sure you have the details you need." />{error ? <ErrorPanel message={error} /> : loading ? <LoadingRows /> : enquiries.length ? <section className="surface-card enquiries-card"><EnquiryList enquiries={enquiries} ownerView={user.role === "owner"} /></section> : <EmptyState icon={MessageSquare} title="No enquiries yet" copy={user.role === "owner" ? "Messages from students will appear here." : "When you enquire about a stay, you can follow up here."} action={user.role === "student" && <Link className="button-primary" to="/explore">Find a PG <ArrowRight size={15} /></Link>} />}</div>;
}

function EnquiryList({ enquiries, ownerView = false }) {
  if (!enquiries.length) return null;
  return <div className="enquiry-list">{enquiries.map((item) => <article className="enquiry-row" key={item.id}><span className="enquiry-icon"><MessageSquare size={17} /></span><div className="enquiry-main"><div><b>{item.listingName}</b><span className="enquiry-date">{new Date(item.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div><p>{item.message || "I'd like to know more about availability and visiting."}</p><small>{ownerView ? `From ${item.studentName} · ${item.studentEmail} · ${item.studentPhone}` : "Your enquiry was sent to the PG owner."}</small></div><Link className="enquiry-open" to={`/pg/${item.listingId}`}><ArrowUpRight size={15} /></Link></article>)}</div>;
}

function ProfilePage() {
  const { user, updateUser, signOut } = useAuth();
  const [form, setForm] = useState({ name: user?.name || "", phone: user?.phone || "", college: user?.college || "", gender: user?.gender || "" });
  const [busy, setBusy] = useState(false);
  if (!user) return <SignInPrompt title="Make PG hunting yours." subtitle="Sign in to manage your student profile and shortlist." />;
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try { await updateUser(form); notify("Your profile has been updated."); }
    catch (e) { notify(e.message, "error"); }
    finally { setBusy(false); }
  };
  return <div className="standard-page"><PageIntro eyebrow="YOUR ACCOUNT" title="Student profile" subtitle="Keep your contact and campus details up to date." /><div className="profile-layout"><div className="surface-card profile-card"><div className="profile-avatar">{initials(user.name)}</div><h3>{user.name}</h3><span className="profile-role">{user.role === "owner" ? "PG OWNER" : "STUDENT"}</span><p>{user.email}</p><div className="profile-divider" /><div className="profile-meta"><span>Saved stays</span><b>{user.saved?.length || 0}</b></div><div className="profile-meta"><span>Account type</span><b>{user.role === "owner" ? "PG owner" : "Student"}</b></div><button className="button-ghost button-wide signout-button" onClick={signOut}><LogOut size={15} /> Sign out</button></div>
    <form className="surface-card profile-form" onSubmit={save}><SectionHeading title="Personal information" kicker="YOUR DETAILS" /><label>Full name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Email address<input disabled value={user.email} /></label><label>Phone number<input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>{user.role === "student" && <><label>College / university<input list="profile-colleges" value={form.college} onChange={(e) => setForm({ ...form, college: e.target.value })} placeholder="Your college" /><datalist id="profile-colleges">{collegeOptions.map((college) => <option key={college} value={college} />)}</datalist></label><label>Gender, if you wish to share<select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}><option value="">No preference saved</option><option value="unspecified">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label></>}<button disabled={busy} className="button-primary">{busy ? "Saving…" : "Save profile"} <ArrowRight size={15} /></button></form></div></div>;
}

function AuthPage({ mode }) {
  const isRegister = mode === "register";
  const [role, setRole] = useState(new URLSearchParams(window.location.search).get("role") === "owner" ? "owner" : "student");
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", college: "", gender: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { signIn, register, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const signedIn = isRegister
        ? await register({ ...form, role })
        : await signIn({ email: form.email, password: form.password, role });
      const destination = location.state?.from || (signedIn.role === "owner" ? "/owner" : "/");
      navigate(destination, { replace: true, state: location.state?.pendingEnquiry ? { pendingEnquiry: location.state.pendingEnquiry } : undefined });
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const update = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }));
  return <div className="auth-page"><div className="auth-left"><Link className="logo" to="/"><span className="logo-symbol"><House size={20} /></span><span className="logo-copy">PG <b>HUNT</b><small>STUDENT LIVING, FOUND.</small></span></Link><div className="auth-hero"><span className="auth-art"><Home size={36} /></span><span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span><h1>A place to belong.<br /><em>A city to become.</em></h1><p>Find thoughtful student stays around Bengaluru, with room to make this city your own.</p><div className="auth-proof"><span><CheckCircle2 size={15} /> Explore the city on an interactive map</span><span><CheckCircle2 size={15} /> Keep your favourites together</span><span><CheckCircle2 size={15} /> Enquire directly with owners</span></div></div><span className="auth-footnote">PG HUNT · BENGALURU, INDIA</span></div><div className="auth-right"><Link to="/" className="auth-back"><ArrowLeft size={15} /> Back to PG Hunt</Link><div className="auth-form-wrap"><span className="section-kicker">{isRegister ? "GET STARTED" : "WELCOME BACK"}</span><h2>{isRegister ? "Create your account" : "Good to see you again."}</h2><p>{isRegister ? "A few details and you're ready to explore." : "Sign in to pick up where you left off."}</p>
      <div className="role-switch">{["student", "owner"].map((value) => <button className={role === value ? "role-active" : ""} key={value} onClick={() => setRole(value)} type="button">{value === "student" ? <UserRound size={15} /> : <Building2 size={15} />}{value === "student" ? "Student" : "PG owner"}</button>)}</div>
      {error && <ErrorPanel message={error} />}
      <form className="auth-form" onSubmit={submit}>{isRegister && <label>Full name<input required value={form.name} onChange={update("name")} placeholder="Your name" autoComplete="name" /></label>}<label>Email address<input type="email" required value={form.email} onChange={update("email")} placeholder="you@example.com" autoComplete="email" /></label>{isRegister && <><label>Phone number<input type="tel" required value={form.phone} onChange={update("phone")} placeholder="+91 90000 00000" autoComplete="tel" /></label>{role === "student" && <><label>College / university<input required value={form.college} onChange={update("college")} placeholder="Your college name" /></label><label>Gender<select required value={form.gender} onChange={update("gender")}><option value="">Choose an option</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="unspecified">Prefer not to say</option></select></label></>}</>}<label>Password<input type="password" minLength="8" required value={form.password} onChange={update("password")} placeholder={isRegister ? "At least 8 characters" : "Enter your password"} autoComplete={isRegister ? "new-password" : "current-password"} /></label><button className="button-primary button-wide" disabled={busy}>{busy ? "Please wait…" : isRegister ? "Create account" : "Sign in"} <ArrowRight size={16} /></button></form>
      <p className="auth-switch">{isRegister ? "Already have an account?" : "New to PG HUNT?"} <Link to={isRegister ? "/login" : "/register"}>{isRegister ? "Sign in" : "Create an account"}</Link></p></div><span className="auth-legal">Source listings are snapshots; owner listings are not verified. Confirm details before booking.</span></div></div>;
}

function SignInPrompt({ title, subtitle, owner = false }) {
  return <div className="standard-page"><section className="sign-in-prompt surface-card"><span className="prompt-icon">{owner ? <Building2 size={22} /> : <UserRound size={22} />}</span><span className="section-kicker">{owner ? "PG OWNER STUDIO" : "YOUR PG HUNT ACCOUNT"}</span><h1>{title}</h1><p>{subtitle}</p><div><Link to="/login" className="button-primary">Sign in <ArrowRight size={15} /></Link><Link to={`/register${owner ? "?role=owner" : ""}`} className="button-ghost">Create account</Link></div></section></div>;
}

function PageIntro({ eyebrow, title, subtitle, action }) {
  return <div className="page-intro-row standard-intro"><div><p className="eyebrow"><span className="live-dot" /> {eyebrow}</p><h1>{title}</h1><p className="page-subtitle">{subtitle}</p></div>{action && <div className="intro-action">{action}</div>}</div>;
}

function SectionHeading({ title, kicker }) {
  return <div className="section-heading-block"><span className="section-kicker">{kicker}</span><h3>{title}</h3></div>;
}

function InfoLine({ label, value, icon: Icon }) {
  return <div className="info-line"><Icon size={16} /><span><small>{label}</small><b>{value}</b></span></div>;
}

function Modal({ children, onClose, title, wide = false }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.classList.add("modal-open");
    return () => { window.removeEventListener("keydown", onKey); document.body.classList.remove("modal-open"); };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><div className="modal-content">{children}</div></section></div>;
}

function ErrorPanel({ message }) {
  return <div className="error-panel" role="alert"><CircleHelp size={17} /><span>{message}</span></div>;
}

function EmptyState({ icon: Icon = CircleHelp, title, copy, action }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={21} /></span><h3>{title}</h3><p>{copy}</p>{action && <div className="empty-action">{action}</div>}</div>;
}

function LoadingRows({ count = 3 }) {
  return <div className="loading-rows">{Array.from({ length: count }, (_, i) => <div className="skeleton-row" key={i}><span /><div><i /><i /></div></div>)}</div>;
}

function NotFoundPage() {
  return <div className="not-found"><Link className="logo" to="/"><span className="logo-symbol"><House size={20} /></span><span className="logo-copy">PG <b>HUNT</b></span></Link><div><span className="section-kicker">404 · THIS PLACE ISN'T ON THE MAP</span><h1>Let's get you<br />back on track.</h1><Link to="/" className="button-primary">Back to dashboard <ArrowRight size={15} /></Link></div></div>;
}
