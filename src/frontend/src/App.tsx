import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity, AlertTriangle, ArrowDownToLine, Bot, Boxes, CarFront, Check, ChevronDown,
  CircleHelp, ClipboardCheck, CloudRain, Command, FileBarChart2, LayoutDashboard,
  LogOut, MapPinned, Menu, MessageCircle, PackageCheck, Plus, Radio, RefreshCw,
  Search, Send, Settings, ShieldCheck, Siren, Truck, X,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { api, post, setAccessToken } from "./api";
import type { Analysis, Emergency, User, Vehicle, Warehouse } from "./types";

type PageId = "overview" | "emergencies" | "agents" | "supplies" | "warehouses" | "fleet" | "routes" | "analytics" | "notifications" | "settings";
type DashboardData = {
  metrics: Record<string, number>;
  priority_distribution: { name: string; value: number }[];
  disaster_distribution: { name: string; value: number }[];
  emergencies: Emergency[];
  activity: { id: number; message: string; level: string; created_at: string }[];
};

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, group: "Command" },
  { id: "emergencies", label: "Emergencies", icon: Siren, group: "Command" },
  { id: "agents", label: "AI agent network", icon: Bot, group: "Intelligence" },
  { id: "supplies", label: "Supply inventory", icon: Boxes, group: "Logistics" },
  { id: "warehouses", label: "Warehouses", icon: PackageCheck, group: "Logistics" },
  { id: "fleet", label: "Fleet management", icon: Truck, group: "Logistics" },
  { id: "routes", label: "Route intelligence", icon: MapPinned, group: "Logistics" },
  { id: "analytics", label: "Analytics & reports", icon: FileBarChart2, group: "Insights" },
  { id: "notifications", label: "Notifications", icon: Radio, group: "Insights" },
  { id: "settings", label: "Profile & settings", icon: Settings, group: "System" },
];

const palette = ["#33d5d3", "#ffab68", "#7d95ff", "#ff6c7d", "#8fd69b"];
const fmt = new Intl.NumberFormat("en-US");

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [page, setPage] = useState<PageId>("overview");
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem("resq_token")) {
      setAuthReady(true);
      return;
    }
    api<User>("/auth/me")
      .then(setUser)
      .catch(() => setAccessToken(null))
      .finally(() => setAuthReady(true));
  }, []);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);
  useEffect(() => {
    const handleRefresh = () => refresh();
    const handleNavigate = (event: Event) => {
      const target = (event as CustomEvent<PageId>).detail;
      if (navigation.some((item) => item.id === target)) setPage(target);
    };
    window.addEventListener("resq-refresh", handleRefresh);
    window.addEventListener("resq-navigate", handleNavigate);
    return () => {
      window.removeEventListener("resq-refresh", handleRefresh);
      window.removeEventListener("resq-navigate", handleNavigate);
    };
  }, [refresh]);
  const onLogin = (nextUser: User, token: string) => {
    setAccessToken(token);
    setUser(nextUser);
    setError("");
  };
  const signOut = () => {
    setAccessToken(null);
    setUser(null);
  };

  if (!authReady) return <div className="loading-screen"><div className="brand-mark"><ShieldCheck size={23} /></div><span>Starting command center…</span></div>;
  if (!user) return <LoginScreen onLogin={onLogin} />;

  const active = navigation.find((item) => item.id === page) ?? navigation[0];
  const PageIcon = active.icon;
  const canOperate = user.role !== "viewer";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><ShieldCheck size={23} strokeWidth={2.2} /></div>
          <div><strong>RESQ<span> AI</span></strong><small>RESPONSE NETWORK</small></div>
          <button className="icon-btn mobile-close" aria-label="Close navigation" onClick={() => document.body.classList.remove("nav-open")}><X size={18} /></button>
        </div>
        <div className="environment-pill"><span className="pulse-dot" /> SIMULATION ENVIRONMENT</div>
        <nav className="nav-list" aria-label="Main navigation">
          {["Command", "Intelligence", "Logistics", "Insights", "System"].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-heading">{group}</p>
              {navigation.filter((item) => item.group === group).map(({ id, label, icon: Icon }) => (
                <button key={id} className={`nav-item ${page === id ? "active" : ""}`} onClick={() => { setPage(id); document.body.classList.remove("nav-open"); }}>
                  <Icon size={17} strokeWidth={1.8} /><span>{label}</span>{id === "emergencies" && <span className="nav-count">!</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="system-status"><span className="status-indicator" /><span>Systems operational</span><span className="status-meta">LOCAL</span></div>
          <div className="user-card">
            <div className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta"><strong>{user.full_name}</strong><span>{user.role}</span></div>
            <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => document.body.classList.remove("nav-open")} />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title">
            <button className="icon-btn mobile-menu" aria-label="Open navigation" onClick={() => document.body.classList.add("nav-open")}><Menu size={19} /></button>
            <div className="breadcrumb"><span>RESQ COMMAND</span><span className="crumb-slash">/</span><strong><PageIcon size={14} />{active.label}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="live-clock"><span className="pulse-dot" /> SIMULATION ACTIVE</div>
            <button className="icon-btn help-btn" aria-label="Open assistant" onClick={() => setAssistantOpen(true)}><CircleHelp size={18} /></button>
            <div className="top-user"><span>{user.full_name}</span><ChevronDown size={14} /></div>
          </div>
        </header>
        {error && <div className="global-error"><AlertTriangle size={16} />{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        <div className="page-content">
          <motion.div key={page} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
            {page === "overview" && <OverviewPage refreshKey={refreshKey} canOperate={canOperate} onRefresh={refresh} onError={setError} />}
            {page === "emergencies" && <EmergenciesPage refreshKey={refreshKey} canOperate={canOperate} isAdmin={user.role === "admin"} onRefresh={refresh} onError={setError} />}
            {page === "agents" && <AgentsPage refreshKey={refreshKey} canOperate={canOperate} onRefresh={refresh} onError={setError} />}
            {page === "supplies" && <SuppliesPage refreshKey={refreshKey} canOperate={canOperate} onError={setError} />}
            {page === "warehouses" && <WarehousesPage refreshKey={refreshKey} onError={setError} />}
            {page === "fleet" && <FleetPage refreshKey={refreshKey} canOperate={canOperate} onRefresh={refresh} onError={setError} />}
            {page === "routes" && <RoutesPage refreshKey={refreshKey} onError={setError} />}
            {page === "analytics" && <AnalyticsPage refreshKey={refreshKey} onError={setError} />}
            {page === "notifications" && <NotificationsPage refreshKey={refreshKey} onError={setError} />}
            {page === "settings" && <SettingsPage user={user} />}
          </motion.div>
        </div>
      </main>
      <button className="assistant-fab" onClick={() => setAssistantOpen(true)} aria-label="Ask RESQ Assistant"><MessageCircle size={19} /><span>RESQ Assistant</span></button>
      {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} onError={setError} />}
    </div>
  );
}

function LoginScreen({ onLogin }: { onLogin: (user: User, token: string) => void }) {
  const [registering, setRegistering] = useState(false);
  const [email, setEmail] = useState("admin@resq.ai");
  const [password, setPassword] = useState("ResqAdmin!2026");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (registering) {
        await post("/auth/register", { email, password, full_name: name });
      }
      const result = await post<{ access_token: string; user: User }>("/auth/login", { email, password });
      onLogin(result.user, result.access_token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-decoration decoration-one" /><div className="login-decoration decoration-two" />
      <div className="login-aside">
        <div className="brand-lockup login-brand"><div className="brand-mark"><ShieldCheck size={23} /></div><div><strong>RESQ<span> AI</span></strong><small>RESPONSE NETWORK</small></div></div>
        <div className="login-message"><span className="eyebrow"><span className="pulse-dot" /> DISASTER RESPONSE PLATFORM</span><h1>When every<br />minute <em>matters.</em></h1><p>One connected network for emergency intelligence, relief resources, and coordinated response.</p></div>
        <div className="login-footer"><span>SIMULATION MODE</span><span>BUILT FOR RESILIENCE <Activity size={14} /></span></div>
      </div>
      <div className="login-form-side">
        <form className="login-card" onSubmit={submit}>
          <div className="login-card-heading"><span className="eyebrow">COMMAND ACCESS</span><h2>{registering ? "Create your account" : "Welcome back"}</h2><p>{registering ? "Register for a read-only RESQ account." : "Sign in to your operations workspace."}</p></div>
          {registering && <label>Full name<input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>}
          <label>Email address<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
          <label>Password<input required type="password" minLength={registering ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? "new-password" : "current-password"} /></label>
          {error && <div className="form-error"><AlertTriangle size={15} />{error}</div>}
          <button className="primary-btn login-submit" disabled={busy}>{busy ? "Please wait…" : registering ? "Create account" : "Enter command center"}<span>→</span></button>
          <button type="button" className="text-button register-toggle" onClick={() => { setRegistering(!registering); setError(""); }}>{registering ? "Back to sign in" : "Need an account? Register as viewer"}</button>
          {!registering && <div className="demo-credential"><ShieldCheck size={15} /><span>Demo access uses the prefilled admin account.</span></div>}
          <div className="simulation-note"><span className="pulse-dot" /> All operations shown are simulated</div>
        </form>
      </div>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function usePageData<T>(path: string, refreshKey: number, onError: (message: string) => void) {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let active = true;
    api<T>(path).then((value) => { if (active) setData(value); }).catch((reason) => { if (active) onError(reason instanceof Error ? reason.message : "Unable to load project data."); });
    return () => { active = false; };
  }, [path, refreshKey, onError]);
  return data;
}

function OverviewPage({ refreshKey, canOperate, onRefresh, onError }: { refreshKey: number; canOperate: boolean; onRefresh: () => void; onError: (message: string) => void }) {
  const data = usePageData<DashboardData>("/dashboard", refreshKey, onError);
  const metrics = data?.metrics;
  const cards = [
    { label: "Emergency requests", key: "total_emergencies", icon: Siren, color: "coral" },
    { label: "Active incidents", key: "active_incidents", icon: Activity, color: "orange" },
    { label: "Awaiting approval", key: "pending_approvals", icon: ClipboardCheck, color: "blue" },
    { label: "Available supplies", key: "available_supplies", icon: Boxes, color: "teal" },
    { label: "Vehicles available", key: "available_vehicles", icon: Truck, color: "purple" },
    { label: "Critical stock alerts", key: "critical_stock_alerts", icon: AlertTriangle, color: "yellow" },
  ];
  const act = async (endpoint: string, message: string) => {
    try { await post(endpoint); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : message); }
  };
  return <>
    <PageHeading eyebrow="OPERATIONS OVERVIEW" title="Command center" description="Monitor incidents, resources, and response coordination from one place." action={<button className="secondary-btn" onClick={onRefresh}><RefreshCw size={15} /> Refresh data</button>} />
    <div className="simulation-banner"><div className="banner-icon"><CloudRain size={20} /></div><div><strong>Simulation environment</strong><span>All incidents, vehicle movement, and delivery activity are simulated for demonstration.</span></div><div className="simulation-actions">
      {canOperate && <button className="banner-btn" onClick={() => void act("/simulation/start", "Could not start the simulation.")}><Plus size={14} /> Start scenario</button>}
      {canOperate && <button className="banner-btn subdued" onClick={() => void act("/simulation/step", "No delivery is ready for the next step.")}>Advance delivery</button>}
      {canOperate && <button className="icon-btn banner-reset" title="Reset simulation" onClick={() => void act("/simulation/reset", "Could not reset the simulation.")}><RefreshCw size={15} /></button>}
    </div></div>
    <div className="metric-grid">
      {cards.map(({ label, key, icon: Icon, color }, index) => <motion.div className="metric-card" key={key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
        <div className="metric-top"><span className={`metric-icon ${color}`}><Icon size={17} /></span><span className="metric-label">{label}</span><span className="metric-more">•••</span></div>
        <strong className="metric-number">{metrics ? fmt.format(metrics[key] ?? 0) : "—"}</strong>
        <div className="metric-foot"><span className="metric-context">Current database total</span><span className="metric-spark">↗</span></div>
      </motion.div>)}
    </div>
    <div className="dashboard-grid">
      <section className="panel chart-panel"><div className="panel-heading"><div><span className="eyebrow">LIVE QUEUE</span><h2>Recent incidents</h2></div><button className="quiet-link" onClick={() => window.dispatchEvent(new CustomEvent("resq-navigate", { detail: "emergencies" }))}>View all <span>→</span></button></div>
        <EmergencyTable emergencies={data?.emergencies ?? []} compact />
      </section>
      <section className="panel chart-panel priority-panel"><div className="panel-heading"><div><span className="eyebrow">TRIAGE SNAPSHOT</span><h2>Priority distribution</h2></div><span className="muted-mini">From current records</span></div>
        <div className="pie-wrap">{data?.priority_distribution.length ? <ResponsiveContainer width="100%" height={190}><PieChart><Pie data={data.priority_distribution} dataKey="value" nameKey="name" innerRadius={56} outerRadius={78} paddingAngle={4} stroke="none">{data.priority_distribution.map((item, i) => <Cell key={item.name} fill={palette[i % palette.length]} />)}</Pie><Tooltip contentStyle={{ background: "#0c1929", border: "1px solid #25384a", borderRadius: 10, color: "#e8f0f6" }} /></PieChart></ResponsiveContainer> : <div className="empty-chart">No incident data yet</div>}</div>
        <div className="chart-legend">{(data?.priority_distribution ?? []).map((item, i) => <span key={item.name}><i style={{ background: palette[i % palette.length] }} />{item.name}<b>{item.value}</b></span>)}</div>
      </section>
    </div>
    <section className="panel activity-panel"><div className="panel-heading"><div><span className="eyebrow">SYSTEM FEED</span><h2>Recent activity</h2></div><span className="live-indicator"><i /> DATABASE</span></div>
      <div className="activity-list">{data?.activity.length ? data.activity.map((item) => <div className="activity-row" key={item.id}><span className={`activity-dot ${item.level}`} /><span className="activity-message">{item.message}</span><time>{new Date(item.created_at).toLocaleString()}</time></div>) : <div className="empty-state">Activity notifications will appear here as operations run.</div>}</div>
    </section>
  </>;
}

function EmergencyTable({ emergencies, compact = false, onStatus, onDelete, isAdmin = false }: { emergencies: Emergency[]; compact?: boolean; onStatus?: (id: number, status: string) => void; onDelete?: (id: number) => void; isAdmin?: boolean }) {
  if (!emergencies.length) return <div className="empty-state">No emergency requests recorded. Start a simulation or create a request.</div>;
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>INCIDENT</th><th>LOCATION</th><th>PRIORITY</th><th>STATUS</th><th>PEOPLE</th>{!compact && <th>MODE</th>}{!compact && <th>ACTIONS</th>}</tr></thead><tbody>
    {emergencies.map((item) => <tr key={item.id}><td><div className="incident-name"><strong>{item.title}</strong><span>{item.disaster_type} · #{item.id}</span></div></td><td>{item.location}</td><td><span className={`priority-badge ${item.priority}`}>{item.priority}</span></td><td><span className={`status-badge ${item.status}`}>{item.status.replaceAll("_", " ")}</span></td><td>{fmt.format(item.affected_people)}</td>{!compact && <td>{item.is_simulation ? <span className="mode-tag">SIMULATED</span> : <span className="mode-tag muted">REPORTED</span>}</td>}{!compact && <td><div className="row-actions">{onStatus && <select aria-label={`Update status for ${item.title}`} value={item.status} onChange={(event) => onStatus(item.id, event.target.value)}><option value="open">Open</option><option value="under_review">Review</option><option value="approved">Approved</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="cancelled">Cancelled</option></select>}{isAdmin && onDelete && <button className="icon-btn danger-icon" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item.id)}><X size={15} /></button>}</div></td>}</tr>)}
  </tbody></table></div>;
}

function EmergenciesPage({ refreshKey, canOperate, isAdmin, onRefresh, onError }: { refreshKey: number; canOperate: boolean; isAdmin: boolean; onRefresh: () => void; onError: (message: string) => void }) {
  const emergencies = usePageData<Emergency[]>("/emergencies", refreshKey, onError) ?? [];
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const filtered = emergencies.filter((item) => `${item.title} ${item.location} ${item.disaster_type}`.toLowerCase().includes(search.toLowerCase()));
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    for (const key of ["latitude", "longitude", "affected_people", "food_needed", "water_needed", "medicine_needed"]) payload[key] = Number(payload[key] || 0) as unknown as FormDataEntryValue;
    try { await post("/emergencies", payload); setShowForm(false); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : "Unable to create emergency."); }
  }
  async function updateStatus(id: number, status: string) {
    try { await api(`/emergencies/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : "Unable to update emergency."); }
  }
  async function remove(id: number) {
    if (!window.confirm("Delete this emergency record? This cannot be undone.")) return;
    try { await api(`/emergencies/${id}`, { method: "DELETE" }); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : "Unable to delete emergency."); }
  }
  return <>
    <PageHeading eyebrow="INCIDENT MANAGEMENT" title="Emergency requests" description="Review, prioritize, and track incoming disaster response needs." action={canOperate && <button className="primary-btn" onClick={() => setShowForm(!showForm)}><Plus size={16} /> New request</button>} />
    {showForm && <form className="panel form-panel" onSubmit={(event) => void create(event)}><div className="panel-heading"><div><span className="eyebrow">NEW INTAKE</span><h2>Emergency details</h2></div><button className="icon-btn" type="button" onClick={() => setShowForm(false)} aria-label="Close form"><X size={17} /></button></div>
      <div className="form-grid"><label>Title<input name="title" required minLength={3} placeholder="Incident name" /></label><label>Disaster type<select name="disaster_type"><option value="flood">Flood</option><option value="earthquake">Earthquake</option><option value="cyclone">Cyclone</option><option value="heavy rainfall">Heavy rainfall</option><option value="other">Other</option></select></label><label>Location<input name="location" required placeholder="Area or district" /></label><label>Affected people<input name="affected_people" type="number" min="0" defaultValue="100" /></label><label>Latitude<input name="latitude" type="number" step="any" defaultValue="12.9716" /></label><label>Longitude<input name="longitude" type="number" step="any" defaultValue="77.5946" /></label><label>Food units<input name="food_needed" type="number" min="0" defaultValue="20" /></label><label>Water units<input name="water_needed" type="number" min="0" defaultValue="30" /></label><label>Medicine units<input name="medicine_needed" type="number" min="0" defaultValue="5" /></label><label className="span-two">Additional information<textarea name="details" rows={2} placeholder="Optional context" /></label></div>
      <div className="form-footer"><span>Priority is recommended using deterministic triage rules.</span><button className="primary-btn">Save request <ArrowDownToLine size={15} /></button></div>
    </form>}
    <section className="panel table-panel"><div className="panel-heading"><div><span className="eyebrow">RESPONSE QUEUE</span><h2>All requests <span className="count-chip">{filtered.length}</span></h2></div><div className="search-box"><Search size={15} /><input placeholder="Search title or location" value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      <EmergencyTable emergencies={filtered} onStatus={canOperate ? updateStatus : undefined} onDelete={remove} isAdmin={isAdmin} />
    </section>
  </>;
}

function AgentsPage({ refreshKey, canOperate, onRefresh, onError }: { refreshKey: number; canOperate: boolean; onRefresh: () => void; onError: (message: string) => void }) {
  const emergencies = usePageData<Emergency[]>("/emergencies", refreshKey, onError) ?? [];
  const [selectedId, setSelectedId] = useState<number | "">("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (emergencies.length && selectedId === "") setSelectedId(emergencies[0].id); }, [emergencies, selectedId]);
  async function run() {
    if (!selectedId) return;
    setBusy(true);
    try { const result = await post<Analysis>("/agents/analyze", { emergency_id: selectedId }); setAnalysis(result); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : "AI analysis failed."); }
    finally { setBusy(false); }
  }
  async function approve() {
    if (!analysis) return;
    try {
      await post(`/agents/executions/${analysis.execution_id}/approve`);
      setAnalysis({ ...analysis, status: "approved" });
      onRefresh();
    } catch (error) { onError(error instanceof Error ? error.message : "Unable to approve plan."); }
  }
  return <>
    <PageHeading eyebrow="COORDINATED INTELLIGENCE" title="AI agent network" description="Seven specialist agents produce one structured plan. Human approval is required for every allocation." action={<span className="mode-tag">SIMULATION ONLY</span>} />
    <div className="agent-toolbar panel"><div className="agent-toolbar-copy"><div className="agent-orbit"><Bot size={21} /></div><div><strong>Central orchestration</strong><span>Structured agent outputs · explainable recommendations · human approval gate</span></div></div><div className="agent-controls"><select aria-label="Select emergency for analysis" value={selectedId} onChange={(e) => setSelectedId(Number(e.target.value) || "")}><option value="">Select an emergency</option>{emergencies.map((item) => <option key={item.id} value={item.id}>#{item.id} · {item.title}</option>)}</select>{canOperate && <button className="primary-btn" disabled={busy || !selectedId} onClick={() => void run()}><Bot size={16} />{busy ? "Analyzing…" : "Run AI analysis"}</button>}</div></div>
    <div className="agent-grid">{AGENT_CARDS.map((agent, index) => { const result = analysis?.agents.find((item) => item.name === agent.name); return <motion.div key={agent.name} className="agent-card panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.035 }}>
      <div className="agent-card-top"><span className={`agent-icon ${agent.color}`}>{agent.icon}</span><span className={`agent-state ${result ? "complete" : "idle"}`}><i />{result?.status ?? "idle"}</span></div><h3>{agent.name}</h3><p>{agent.description}</p><div className="agent-output">{result?.output ?? "Waiting for analysis run."}</div>
    </motion.div>; })}</div>
    {analysis && <section className="panel recommendation-panel"><div className="panel-heading"><div><span className="eyebrow">ORCHESTRATOR OUTPUT</span><h2>Operational recommendation</h2></div><span className={`status-badge ${analysis.status}`}>{analysis.status.replaceAll("_", " ")}</span></div>
      <div className="recommendation-body"><div><span className={`priority-badge ${analysis.priority}`}>{analysis.priority} priority</span><p>{analysis.rationale}</p>{analysis.gemini_summary && <blockquote>{analysis.gemini_summary}</blockquote>}<span className="muted-mini">Reasoning mode: {analysis.provider}</span></div>
        <div className="proposal-box"><span className="eyebrow">PROPOSED PLAN</span><p><strong>Warehouse</strong><span>{analysis.proposal.warehouse ?? "Needs review"}</span></p><p><strong>Vehicle</strong><span>{analysis.proposal.vehicle_code ?? "Unavailable"}</span></p><p><strong>Allocation</strong><span>{Object.entries(analysis.proposal.allocations).filter(([, amount]) => amount > 0).map(([name, amount]) => `${name}: ${amount}`).join(" · ") || "No allocation proposed"}</span></p><p className="route-disclaimer"><MapPinned size={14} />{analysis.proposal.route_note}</p></div></div>
      <div className="approval-footer"><span><ShieldCheck size={15} />No stock is reserved until an authorized person approves.</span>{canOperate && analysis.status === "pending_approval" && <button className="approve-btn" onClick={() => void approve()}><Check size={16} /> Approve simulated plan</button>}</div>
    </section>}
  </>;
}

const AGENT_CARDS = [
  { name: "Weather Intelligence", icon: <CloudRain size={18} />, color: "blue", description: "Reports configured weather data; does not assert live conditions without a provider." },
  { name: "Emergency Analysis", icon: <Siren size={18} />, color: "coral", description: "Prioritizes need using affected people and requested supplies, with an explanation." },
  { name: "Resource Management", icon: <Boxes size={18} />, color: "teal", description: "Checks current warehouse inventory and identifies stock gaps." },
  { name: "Vehicle Management", icon: <Truck size={18} />, color: "orange", description: "Selects an available recorded vehicle for the simulated plan." },
  { name: "Route Intelligence", icon: <MapPinned size={18} />, color: "purple", description: "Shows a simulated route only; road safety and live traffic are unverified." },
  { name: "Supply Chain Coordination", icon: <PackageCheck size={18} />, color: "green", description: "Combines stock and fleet results into a single proposed delivery." },
  { name: "Central Orchestrator", icon: <Command size={18} />, color: "yellow", description: "Validates agent outputs and enforces the human approval gate." },
];

function SuppliesPage({ refreshKey, canOperate, onError }: { refreshKey: number; canOperate: boolean; onError: (message: string) => void }) {
  const warehouses = usePageData<Warehouse[]>("/warehouses", refreshKey, onError) ?? [];
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const total = warehouses.reduce((sum, warehouse) => sum + warehouse.inventory.reduce((inner, item) => inner + item.quantity, 0), 0);
  async function save(warehouseId: number, item: Warehouse["inventory"][number]) {
    const quantity = Number(drafts[item.id] ?? item.quantity);
    if (!Number.isInteger(quantity) || quantity < 0) { onError("Quantity must be a non-negative whole number."); return; }
    try { await api(`/warehouses/${warehouseId}/inventory/${item.category}`, { method: "PUT", body: JSON.stringify({ quantity, low_stock_threshold: item.low_stock_threshold }) }); setDrafts({ ...drafts, [item.id]: String(quantity) }); window.dispatchEvent(new Event("resq-refresh")); }
    catch (error) { onError(error instanceof Error ? error.message : "Unable to update stock."); }
  }
  return <>
    <PageHeading eyebrow="RELIEF RESOURCE CONTROL" title="Supply inventory" description="Monitor stock by warehouse and update quantities with a complete audit trail." action={<span className="summary-pill"><Boxes size={15} />{fmt.format(total)} total units</span>} />
    <div className="stock-warning"><AlertTriangle size={17} /><span><strong>Allocation safety active</strong>AI proposals are checked again against database stock at approval time. Negative inventory is rejected.</span></div>
    <div className="warehouse-grid">{warehouses.map((warehouse) => <section key={warehouse.id} className="panel warehouse-card"><div className="warehouse-title"><div className="warehouse-pin"><MapPinned size={18} /></div><div><h2>{warehouse.name}</h2><span>{warehouse.location}</span></div><span className="warehouse-count">{warehouse.inventory.length} categories</span></div>
      <div className="stock-list">{warehouse.inventory.map((item) => { const low = item.quantity <= item.low_stock_threshold; return <div className="stock-row" key={item.id}><div className="stock-name"><span className={`stock-dot ${low ? "low" : ""}`} /><span>{item.category}</span>{low && <span className="low-label">LOW</span>}</div><div className="stock-control"><input aria-label={`${item.category} units at ${warehouse.name}`} disabled={!canOperate} type="number" min="0" value={drafts[item.id] ?? item.quantity} onChange={(e) => setDrafts({ ...drafts, [item.id]: e.target.value })} /><span>units</span>{canOperate && <button className="quiet-link" onClick={() => void save(warehouse.id, item)}>Save</button>}</div></div>; })}</div>
    </section>)}</div>
  </>;
}

function WarehousesPage({ refreshKey, onError }: { refreshKey: number; onError: (message: string) => void }) {
  const warehouses = usePageData<Warehouse[]>("/warehouses", refreshKey, onError) ?? [];
  return <>
    <PageHeading eyebrow="DISTRIBUTION NETWORK" title="Warehouses" description="Relief hubs and their current verified inventory positions." />
    <div className="warehouse-grid">{warehouses.map((warehouse) => <div className="panel warehouse-overview" key={warehouse.id}><div className="warehouse-pin large"><Boxes size={21} /></div><span className="eyebrow">RELIEF HUB · #{warehouse.id}</span><h2>{warehouse.name}</h2><p><MapPinned size={15} />{warehouse.location}</p><div className="warehouse-total">{fmt.format(warehouse.inventory.reduce((sum, item) => sum + item.quantity, 0))}<span>units available</span></div><div className="warehouse-mini-list">{warehouse.inventory.slice(0, 4).map((item) => <span key={item.id}>{item.category}<b>{fmt.format(item.quantity)}</b></span>)}</div></div>)}</div>
    {!warehouses.length && <div className="panel empty-state">Warehouse records are loading or unavailable.</div>}
  </>;
}

function FleetPage({ refreshKey, canOperate, onRefresh, onError }: { refreshKey: number; canOperate: boolean; onRefresh: () => void; onError: (message: string) => void }) {
  const vehicles = usePageData<Vehicle[]>("/vehicles", refreshKey, onError) ?? [];
  const [showForm, setShowForm] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const body = { ...values, capacity_kg: Number(values.capacity_kg), latitude: Number(values.latitude), longitude: Number(values.longitude) };
    try { await post("/vehicles", body); setShowForm(false); onRefresh(); }
    catch (error) { onError(error instanceof Error ? error.message : "Unable to register vehicle."); }
  }
  return <>
    <PageHeading eyebrow="TRANSPORT OPERATIONS" title="Fleet management" description="Available capacity and simulated assignment state across the response fleet." action={canOperate && <button className="primary-btn" onClick={() => setShowForm(!showForm)}><Plus size={16} /> Register vehicle</button>} />
    {showForm && <form className="panel form-panel" onSubmit={(event) => void create(event)}><div className="form-grid"><label>Vehicle ID<input name="vehicle_code" required placeholder="RESQ-04" /></label><label>Vehicle type<input name="vehicle_type" required placeholder="Relief truck" /></label><label>Capacity (kg)<input name="capacity_kg" type="number" min="1" defaultValue="1000" /></label><label>Current location<input name="location" required placeholder="City / area" /></label><label>Latitude<input name="latitude" type="number" step="any" defaultValue="12.9716" /></label><label>Longitude<input name="longitude" type="number" step="any" defaultValue="77.5946" /></label></div><div className="form-footer"><span>Vehicle positions are simulated.</span><button className="primary-btn">Save vehicle</button></div></form>}
    <div className="fleet-summary"><div className="panel fleet-stat"><span className="metric-icon teal"><Truck size={17} /></span><div><strong>{vehicles.length}</strong><span>Registered units</span></div></div><div className="panel fleet-stat"><span className="metric-icon green"><Check size={17} /></span><div><strong>{vehicles.filter((vehicle) => vehicle.status === "available").length}</strong><span>Available now</span></div></div><div className="panel fleet-stat"><span className="metric-icon orange"><CarFront size={17} /></span><div><strong>{fmt.format(vehicles.reduce((sum, vehicle) => sum + vehicle.capacity_kg, 0))} kg</strong><span>Total capacity</span></div></div></div>
    <div className="vehicle-grid">{vehicles.map((vehicle) => <div className="panel vehicle-card" key={vehicle.id}><div className="vehicle-illustration"><Truck size={28} /><span className={`status-badge ${vehicle.status}`}>{vehicle.status.replaceAll("_", " ")}</span></div><div className="vehicle-main"><span className="eyebrow">{vehicle.vehicle_type}</span><h2>{vehicle.vehicle_code}</h2><p><MapPinned size={14} />{vehicle.location}</p></div><div className="vehicle-capacity"><span>PAYLOAD CAPACITY</span><strong>{fmt.format(vehicle.capacity_kg)} <small>kg</small></strong></div></div>)}</div>
    {!vehicles.length && <div className="panel empty-state">No fleet vehicles found.</div>}
  </>;
}

function RoutesPage({ refreshKey, onError }: { refreshKey: number; onError: (message: string) => void }) {
  const emergencies = usePageData<Emergency[]>("/emergencies", refreshKey, onError) ?? [];
  const warehouses = usePageData<Warehouse[]>("/warehouses", refreshKey, onError) ?? [];
  const vehicles = usePageData<Vehicle[]>("/vehicles", refreshKey, onError) ?? [];
  const points = useMemo(() => [
    ...emergencies.map((item) => ({ title: item.title, subtitle: `${item.priority} · ${item.is_simulation ? "simulated incident" : "reported incident"}`, pos: [item.latitude, item.longitude] as [number, number], color: "#ff9d55" })),
    ...warehouses.map((item) => ({ title: item.name, subtitle: "Relief warehouse", pos: [item.latitude, item.longitude] as [number, number], color: "#32d6d5" })),
    ...vehicles.map((item) => ({ title: item.vehicle_code, subtitle: `Vehicle · ${item.status}`, pos: [item.latitude, item.longitude] as [number, number], color: "#91a4ff" })),
  ], [emergencies, warehouses, vehicles]);
  return <>
    <PageHeading eyebrow="GEOSPATIAL OPERATIONS" title="Route intelligence" description="OpenStreetMap locations for incidents, warehouses, and fleet. Movement and route lines are simulated." />
    <div className="map-disclaimer"><AlertTriangle size={15} /><span>Map markers use stored coordinates. This view does not verify live traffic, road closures, or route safety.</span></div>
    <div className="map-layout"><section className="panel map-panel"><MapContainer center={[12.9716, 77.5946]} zoom={10} scrollWheelZoom className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />{points.map((point, index) => <CircleMarker key={`${point.title}-${index}`} center={point.pos} radius={8} pathOptions={{ color: point.color, fillColor: point.color, fillOpacity: 0.85 }}><Popup><strong>{point.title}</strong><br />{point.subtitle}</Popup></CircleMarker>)}</MapContainer></section>
      <aside className="panel map-legend"><span className="eyebrow">MAP LAYERS</span><h2>Operational locations</h2><div className="legend-row"><i className="legend-dot incident" />Incidents<span>{emergencies.length}</span></div><div className="legend-row"><i className="legend-dot warehouse" />Warehouses<span>{warehouses.length}</span></div><div className="legend-row"><i className="legend-dot vehicle" />Vehicles<span>{vehicles.length}</span></div><div className="map-place-list">{points.slice(0, 12).map((point, i) => <div key={`${point.title}-${i}`}><i style={{ background: point.color }} /><span>{point.title}</span></div>)}</div></aside></div>
  </>;
}

function AnalyticsPage({ refreshKey, onError }: { refreshKey: number; onError: (message: string) => void }) {
  const dashboard = usePageData<DashboardData>("/dashboard", refreshKey, onError);
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  useEffect(() => { api<Emergency[]>("/emergencies").then(setEmergencies).catch((error) => onError(error.message)); }, [refreshKey, onError]);
  const categories = dashboard?.disaster_distribution ?? [];
  const priorities = dashboard?.priority_distribution ?? [];
  function downloadCsv() {
    const columns = ["id", "title", "disaster_type", "location", "priority", "status", "affected_people", "is_simulation"];
    const csv = [columns.join(","), ...emergencies.map((item) => columns.map((key) => `"${String(item[key as keyof Emergency] ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a"); link.href = href; link.download = "resq-emergency-report.csv"; link.click(); URL.revokeObjectURL(href);
  }
  return <>
    <PageHeading eyebrow="OPERATIONAL INSIGHTS" title="Analytics & reports" description="Charts and downloadable reports are derived from current database records." action={<><button className="secondary-btn" onClick={downloadCsv}><ArrowDownToLine size={15} /> Export CSV</button><button className="secondary-btn" onClick={() => window.print()}><FileBarChart2 size={15} /> Save PDF</button></>} />
    <div className="metric-grid analytics-metrics">{[
      ["Emergency requests", dashboard?.metrics.total_emergencies ?? 0],
      ["Active incidents", dashboard?.metrics.active_incidents ?? 0],
      ["Deliveries completed", dashboard?.metrics.completed_deliveries ?? 0],
      ["Available resources", dashboard?.metrics.available_supplies ?? 0],
    ].map(([label, value]) => <div className="panel analytics-metric" key={label}><span>{label}</span><strong>{fmt.format(Number(value))}</strong><small>Current database totals</small></div>)}</div>
    <div className="dashboard-grid analytics-charts"><section className="panel chart-panel"><div className="panel-heading"><div><span className="eyebrow">INCIDENT MIX</span><h2>By disaster category</h2></div></div>{categories.length ? <ResponsiveContainer width="100%" height={280}><BarChart data={categories} margin={{ top: 12, right: 12, left: -18, bottom: 5 }}><CartesianGrid stroke="#203247" vertical={false} /><XAxis dataKey="name" stroke="#71859a" tickLine={false} axisLine={false} /><YAxis stroke="#71859a" tickLine={false} axisLine={false} allowDecimals={false} /><Tooltip contentStyle={{ background: "#0c1929", border: "1px solid #25384a", borderRadius: 10 }} /><Bar dataKey="value" name="Requests" radius={[5, 5, 0, 0]}>{categories.map((entry, i) => <Cell fill={palette[i % palette.length]} key={entry.name} />)}</Bar></BarChart></ResponsiveContainer> : <div className="empty-chart">No incident data yet</div>}</section>
      <section className="panel chart-panel"><div className="panel-heading"><div><span className="eyebrow">TRIAGE PROFILE</span><h2>By priority</h2></div></div>{priorities.length ? <div className="analytics-priorities">{priorities.map((item, i) => <div key={item.name}><span><i style={{ background: palette[i % palette.length] }} />{item.name}</span><strong>{item.value}</strong><div className="progress-track"><span style={{ width: `${emergencies.length ? Math.max(4, item.value / emergencies.length * 100) : 0}%`, background: palette[i % palette.length] }} /></div></div>)}</div> : <div className="empty-chart">No priority data yet</div>}</section></div>
    <section className="panel table-panel"><div className="panel-heading"><div><span className="eyebrow">REPORT DATASET</span><h2>Emergency records</h2></div><span className="muted-mini">{emergencies.length} rows</span></div><EmergencyTable emergencies={emergencies} compact /></section>
  </>;
}

function NotificationsPage({ refreshKey, onError }: { refreshKey: number; onError: (message: string) => void }) {
  const notifications = usePageData<{ id: number; message: string; level: string; is_read: boolean; created_at: string }[]>("/notifications", refreshKey, onError) ?? [];
  return <>
    <PageHeading eyebrow="OPERATIONS FEED" title="Notifications" description="System events, stock alerts, simulation progress, and approval activity." />
    <section className="panel notifications-panel">{notifications.length ? notifications.map((item) => <div className="notification-row" key={item.id}><span className={`notification-icon ${item.level}`}><Radio size={16} /></span><div><strong>{item.message}</strong><span>{new Date(item.created_at).toLocaleString()}</span></div><span className={`priority-dot ${item.level}`} /></div>) : <div className="empty-state">No notifications to display.</div>}</section>
  </>;
}

function SettingsPage({ user }: { user: User }) {
  const [audit, setAudit] = useState<{ id: number; action: string; entity_type: string; created_at: string }[]>([]);
  const [auditError, setAuditError] = useState("");
  useEffect(() => { if (user.role === "admin") api<typeof audit>("/audit").then(setAudit).catch((error) => setAuditError(error.message)); }, [user.role]);
  return <>
    <PageHeading eyebrow="ACCOUNT & SECURITY" title="Profile & settings" description="Manage the signed-in profile and review access boundaries." />
    <div className="settings-grid"><section className="panel profile-panel"><div className="profile-large-avatar">{user.full_name.slice(0, 1).toUpperCase()}</div><span className="eyebrow">SIGNED-IN USER</span><h2>{user.full_name}</h2><p>{user.email}</p><span className={`role-pill ${user.role}`}>{user.role}</span><div className="profile-security"><ShieldCheck size={17} /><div><strong>Role-based permissions</strong><span>Current role controls write, approval, and delete access.</span></div></div></section>
      <section className="panel settings-info"><div className="panel-heading"><div><span className="eyebrow">SYSTEM CONFIGURATION</span><h2>Environment</h2></div></div><div className="settings-line"><span>Operating mode</span><strong><i className="pulse-dot" /> Simulation only</strong></div><div className="settings-line"><span>Data store</span><strong>Application database</strong></div><div className="settings-line"><span>Gemini integration</span><strong>Server-side optional</strong></div><div className="settings-line"><span>External dispatch</span><strong>Disabled</strong></div><p className="settings-note">Configure private service credentials in the backend <code>.env</code> file. Never add keys to frontend environment variables or commit them.</p></section>
    </div>
    {user.role === "admin" && <section className="panel table-panel audit-panel"><div className="panel-heading"><div><span className="eyebrow">ADMIN ACCESS</span><h2>Recent audit log</h2></div></div>{auditError ? <div className="form-error">{auditError}</div> : audit.length ? <div className="activity-list">{audit.map((entry) => <div className="activity-row" key={entry.id}><span className="activity-dot info" /><span className="activity-message">{entry.action} · {entry.entity_type}</span><time>{new Date(entry.created_at).toLocaleString()}</time></div>)}</div> : <div className="empty-state">No audit records yet.</div>}</section>}
    <div className="safety-notice"><ShieldCheck size={18} /><div><strong>Human control is enforced</strong><span>AI does not dispatch real-world vehicles or perform unapproved allocations. Stock changes and simulated delivery assignment require operator approval.</span></div></div>
  </>;
}

function AssistantPanel({ onClose, onError }: { onClose: () => void; onError: (message: string) => void }) {
  const [messages, setMessages] = useState<{ role: "assistant" | "user"; text: string }[]>([{ role: "assistant", text: "Ask me about current incidents, warehouse stock, vehicles, or simulation status. I use the application database for facts." }]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(event: FormEvent) {
    event.preventDefault();
    const question = value.trim();
    if (!question || busy) return;
    setValue("");
    setMessages((items) => [...items, { role: "user", text: question }]);
    setBusy(true);
    try {
      const result = await post<{ answer: string }>("/assistant", { message: question });
      setMessages((items) => [...items, { role: "assistant", text: result.answer }]);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Assistant request failed.");
      setMessages((items) => [...items, { role: "assistant", text: "I couldn't retrieve a response. Please check the service status and try again." }]);
    } finally { setBusy(false); }
  }
  return <div className="assistant-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><aside className="assistant-panel"><div className="assistant-header"><div className="assistant-avatar"><Bot size={19} /></div><div><strong>RESQ Assistant</strong><span><i className="pulse-dot" /> Grounded in app data</span></div><button className="icon-btn" aria-label="Close assistant" onClick={onClose}><X size={18} /></button></div><div className="assistant-disclaimer">No invented inventory or live status. Simulation data is labelled.</div><div className="chat-messages">{messages.map((message, index) => <div className={`chat-bubble ${message.role}`} key={index}>{message.text}</div>)}{busy && <div className="chat-bubble assistant typing">Checking current data…</div>}</div><form className="chat-form" onSubmit={(e) => void send(e)}><input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Ask about operations…" maxLength={2000} /><button className="send-btn" disabled={busy || !value.trim()} aria-label="Send message"><Send size={16} /></button></form></aside></div>;
}

export default App;
