import { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  Plus,
  Briefcase,
  Bookmark,
  BarChart3,
  Settings,
  Plane,
  Sparkles,
  Activity,
  CloudSun,
  BedDouble,
  ArrowUpRight,
  Database,
  Globe2,
  Menu,
  X,
  RefreshCw,
  Trash2,
  ArrowLeft,
  CalendarDays,
  MapPin,
  Eye,
  Loader2,
} from 'lucide-react';

import { useTravelPlanner } from './hooks/useTravelPlanner';
import { ChatWindow } from './components/ChatWindow';
import { TripPlan } from './components/TripPlan';
import { travelService } from './api/travelService';
import type {
  AgentStatus,
  SavedTrip,
  SavedTripSummary,
  TravelStreamEvent,
} from './api/travelService';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'https://mcp-bot-backend.vercel.app';

interface CacheMetrics {
  hits: number;
  misses: number;
  sets: number;
  errors: number;
  total_requests: number;
  hit_ratio: number;
}

interface NamespaceMetric {
  hits: number;
  misses: number;
  hit_ratio: number;
}

interface MetricsSnapshot {
  available: boolean;
  scope: string;
  cache: CacheMetrics;
  namespaces: Record<string, NamespaceMetric>;
  external_api: Record<string, number>;
  total_external_api_calls: number;
}

type WorkspaceView = 'explore' | 'my-trips';

const navigation: {
  label: string;
  icon: typeof Compass;
  view: WorkspaceView | null;
}[] = [
  { label: 'Explore', icon: Compass, view: 'explore' },
  { label: 'New Trip', icon: Plus, view: 'explore' },
  { label: 'My Trips', icon: Briefcase, view: 'my-trips' },
  { label: 'Saved Plans', icon: Bookmark, view: 'my-trips' },
  { label: 'Analytics', icon: BarChart3, view: null },
];

const agentNames = [
  { key: 'supervisor', label: 'Supervisor' },
  { key: 'flight_agent', label: 'Flight Agent' },
  { key: 'hotel_agent', label: 'Hotel Agent' },
  { key: 'weather_agent', label: 'Weather Agent' },
  { key: 'budget_agent', label: 'Budget Agent' },
  { key: 'itinerary_agent', label: 'Itinerary Agent' },
  { key: 'human_approval', label: 'Human Approval' },
];

const namespaceLabels: Record<string, string> = {
  'tavily:search': 'Tavily Search',
  'weather:current': 'Current Weather',
  'weather:forecast': 'Weather Forecast',
  'destination:extraction': 'Destination Extraction',
};

const cacheStatusStyle: Record<string, string> = {
  HIT: 'text-emerald-300',
  MISS: 'text-amber-300',
  SET: 'text-teal-300',
  ERROR: 'text-rose-300',
};

function MetricValue({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon: typeof Activity;
}) {
  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.035] p-3">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-slate-400">{label}</span>
        <Icon size={16} className="text-teal-300" />
      </div>
      <p className="text-2xl font-semibold tracking-tight text-white">
        {value}
      </p>
    </div>
  );
}

function getAgentStatus(status?: AgentStatus) {
  switch (status) {
    case 'running':
      return {
        label: 'Running',
        dot: 'bg-amber-400 animate-pulse',
        text: 'text-amber-300',
      };
    case 'completed':
      return {
        label: 'Done',
        dot: 'bg-emerald-400',
        text: 'text-emerald-300',
      };
    case 'failed':
      return {
        label: 'Failed',
        dot: 'bg-rose-400',
        text: 'text-rose-300',
      };
    case 'waiting_approval':
      return {
        label: 'Approval',
        dot: 'bg-violet-400 animate-pulse',
        text: 'text-violet-300',
      };
    default:
      return {
        label: 'Pending',
        dot: 'bg-slate-600',
        text: 'text-slate-500',
      };
  }
}

function formatTripDate(value?: string) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getTripStatusStyle(status: string) {
  switch (status) {
    case 'approved':
      return 'border-emerald-300/20 bg-emerald-400/10 text-emerald-200';
    case 'draft':
      return 'border-amber-300/20 bg-amber-400/10 text-amber-200';
    case 'completed':
      return 'border-teal-300/20 bg-teal-400/10 text-teal-200';
    default:
      return 'border-white/10 bg-white/[0.05] text-slate-300';
  }
}

function App() {
  const {
    messages,
    isLoading,
    error,
    sendMessage,
    approvePlan,
    streamEvents,
    startNewTrip,
  } = useTravelPlanner();

  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [metricsError, setMetricsError] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeView, setActiveView] = useState<WorkspaceView>('explore');
  const [activeNavLabel, setActiveNavLabel] = useState('Explore');
  const [savedTrips, setSavedTrips] = useState<SavedTripSummary[]>([]);
  const [savedTripsLoading, setSavedTripsLoading] = useState(false);
  const [savedTripsError, setSavedTripsError] = useState<string | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<SavedTrip | null>(null);
  const [selectedTripLoading, setSelectedTripLoading] = useState(false);
  const [deletingTripId, setDeletingTripId] = useState<string | null>(null);

  const loadSavedTrips = useCallback(async () => {
    setSavedTripsLoading(true);
    setSavedTripsError(null);

    try {
      const response = await travelService.getSavedTrips();
      setSavedTrips(response.trips ?? []);
    } catch (loadError) {
      setSavedTripsError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load your saved trips.',
      );
    } finally {
      setSavedTripsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === 'my-trips') {
      setSelectedTrip(null);
      void loadSavedTrips();
    }
  }, [activeView, loadSavedTrips]);

  const handleNavigation = (
  view: WorkspaceView | null,
  label = 'Explore',
) => {
  if (!view) return;

  // Start with a completely fresh conversation.
  if (label === 'New Trip') {
    if (isLoading) return;
    startNewTrip();
    setSelectedTrip(null);
  }

  setActiveView(view);
  setActiveNavLabel(label);
  setMobileNavOpen(false);

  if (view === 'my-trips') {
    setSelectedTrip(null);
  }
};

  const handleOpenSavedTrip = async (tripId: string) => {
    setSelectedTripLoading(true);
    setSavedTripsError(null);

    try {
      const response = await travelService.getSavedTrip(tripId);
      if (!response.trip) {
        throw new Error('This saved trip could not be found.');
      }
      setSelectedTrip(response.trip);
    } catch (loadError) {
      setSavedTripsError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to open this trip.',
      );
    } finally {
      setSelectedTripLoading(false);
    }
  };

  const handleDeleteSavedTrip = async (trip: SavedTripSummary) => {
    const confirmed = window.confirm(`Delete \"${trip.title}\" from My Trips?`);
    if (!confirmed) return;

    setDeletingTripId(trip.trip_id);
    setSavedTripsError(null);

    try {
      await travelService.deleteSavedTrip(trip.trip_id);
      setSavedTrips((current) =>
        current.filter((item) => item.trip_id !== trip.trip_id),
      );
      if (selectedTrip?.trip_id === trip.trip_id) {
        setSelectedTrip(null);
      }
    } catch (deleteError) {
      setSavedTripsError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete this trip.',
      );
    } finally {
      setDeletingTripId(null);
    }
  };

  useEffect(() => {
    let active = true;

    const loadMetrics = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/metrics`);

        if (!response.ok) {
          throw new Error('Metrics request failed');
        }

        const data = await response.json();

        if (!active) return;

        if (data.success && data.metrics) {
          setMetrics(data.metrics);
          setMetricsError(false);
        } else {
          setMetricsError(true);
        }
      } catch {
        if (active) setMetricsError(true);
      }
    };

    void loadMetrics();

    const interval = window.setInterval(loadMetrics, 30000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const cache = metrics?.cache;
  const hitRatio = cache?.hit_ratio ?? 0;

  // Build the latest status for each agent from real LangGraph events.
  const agentStatuses: Record<string, AgentStatus> = {};

  streamEvents.forEach((event) => {
    if (event.event === 'agent') {
      agentStatuses[event.agent] = event.status;
    }
  });

  type CacheStreamEvent = Extract<TravelStreamEvent, { event: 'cache' }>;

  const cacheEvents = streamEvents
    .filter(
      (event): event is CacheStreamEvent => event.event === 'cache',
    )
    .slice(-5)
    .reverse();

  const activeAgentCount = Object.values(agentStatuses).filter(
    (status) => status === 'running',
  ).length;

  return (
    <div className="app-shell min-h-screen text-white lg:grid lg:grid-cols-[240px_minmax(0,1fr)_320px]">
      {/* MOBILE HEADER */}
      <header className="flex items-center justify-between border-b border-white/[0.07] bg-[#091321] px-4 py-3 lg:hidden">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-300 to-emerald-500 text-[#07111d]">
            <Plane size={21} />
          </div>
          <div>
            <h1 className="font-display text-lg font-bold">TripMate AI</h1>
            <p className="text-[10px] text-slate-500">Travel planning studio</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileNavOpen((open) => !open)}
          aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={mobileNavOpen}
          className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-slate-300"
        >
          {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      {/* MOBILE NAVIGATION DRAWER */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />

          <aside className="relative flex h-full w-[min(82vw,290px)] flex-col border-r border-white/10 bg-[#091321] p-5 shadow-2xl">
            <div className="mb-8 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">
                Workspace
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-2 text-slate-400 hover:bg-white/5"
              >
                <X size={19} />
              </button>
            </div>

            <nav className="space-y-2">
              {navigation.map(({ label, icon: Icon, view }) => {
              const active = label === activeNavLabel;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={view === null}
                  onClick={() => handleNavigation(view, label)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${
                    active
                      ? 'border border-teal-300/15 bg-teal-400/10 text-teal-200'
                      : view === null
                        ? 'cursor-not-allowed text-slate-600'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                  }`}
                  title={view === null ? 'Coming soon' : undefined}
                >
                  <Icon size={18} />
                  {label}
                </button>
              );
            })}
            </nav>

            <div className="mt-8 border-t border-white/[0.07] pt-5">
              <p className="mb-4 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                Planning tools
              </p>
              <div className="space-y-4 text-sm text-slate-400">
                <p className="flex items-center gap-3">
                  <Activity size={17} /> Multi-agent planner
                </p>
                <p className="flex items-center gap-3">
                  <Database size={17} /> Global Redis cache
                </p>
                <p className="flex items-center gap-3">
                  <Globe2 size={17} /> Travel discovery
                </p>
              </div>
            </div>

            <div className="mt-auto rounded-xl border border-teal-300/10 bg-teal-400/[0.06] p-4">
              <Sparkles size={19} className="mb-2 text-teal-300" />
              <p className="text-sm font-semibold text-white">Travel smarter</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Your AI-powered travel planning workspace.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* LEFT SIDEBAR */}
      <aside className="hidden min-h-screen flex-col border-r border-white/[0.07] bg-[#091321] px-5 py-6 lg:flex">
        <div className="mb-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-emerald-500 text-[#07111d] shadow-lg shadow-teal-500/20">
            <Plane size={23} />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight">
              TripMate AI
            </h1>
            <p className="text-[11px] text-slate-500">
              Travel planning studio
            </p>
          </div>
        </div>

        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
          Workspace
        </p>

        <nav className="space-y-1">
          {navigation.map(({ label, icon: Icon, view }) => {
            const active = label === activeNavLabel;
            return (
              <button
                key={label}
                type="button"
                disabled={view === null}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNavigation(view, label)}
                title={view === null ? 'Coming soon' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${
                  active
                    ? 'border border-teal-300/15 bg-teal-400/10 font-semibold text-teal-200'
                    : view === null
                      ? 'cursor-not-allowed text-slate-600'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon size={18} />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="my-7 border-t border-white/[0.07]" />

        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
          Your planning tools
        </p>

        <div className="space-y-4 px-3">
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <Activity size={17} />
            Multi-agent planner
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <Database size={17} />
            Global Redis cache
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <Globe2 size={17} />
            Travel discovery
          </div>
        </div>

        <div className="mt-auto rounded-2xl border border-teal-300/15 bg-gradient-to-br from-teal-400/10 to-cyan-400/5 p-4">
          <Sparkles size={19} className="mb-3 text-teal-300" />
          <h3 className="text-sm font-semibold">Travel smarter</h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Let your AI travel team coordinate flights, stays, weather and budgets.
          </p>
        </div>

        <div className="mt-5 flex items-center gap-3 border-t border-white/[0.07] pt-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold">
            TM
          </div>
          <div>
            <p className="text-sm font-medium">Traveler</p>
            <p className="text-[11px] text-slate-500">Personal workspace</p>
          </div>
          <Settings size={17} className="ml-auto text-slate-500" />
        </div>
      </aside>

      {/* CENTRAL WORKSPACE */}
      <main className="flex min-w-0 flex-col p-4 sm:p-6 lg:p-7">
        <header className="mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-teal-300">
              {activeView === 'my-trips' ? 'Your travel library' : 'Your travel workspace'}
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {activeView === 'my-trips'
                ? selectedTrip
                  ? selectedTrip.title
                  : 'Your saved trips.'
                : 'Plan your next adventure.'}
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              {activeView === 'my-trips'
                ? selectedTrip
                  ? selectedTrip.destination || 'Saved itinerary details'
                  : 'Revisit, review, and manage itineraries saved in this browser session.'
                : 'Explore destinations and create smarter trips with AI.'}
            </p>
          </div>

          {activeView === 'my-trips' ? (
            <button
              type="button"
              onClick={() => void loadSavedTrips()}
              disabled={savedTripsLoading}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
            >
              <RefreshCw size={14} className={savedTripsLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          ) : (
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-400 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Travel studio
            </div>
          )}
        </header>

        {activeView === 'explore' ? (
          <>
            {/* CINEMATIC DESTINATION HERO */}
            <section className="group relative mb-6 min-h-[260px] overflow-hidden rounded-3xl border border-white/10 sm:min-h-[290px]">
              <img
                src="https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1800&q=85"
                alt="Traditional Kyoto streets and Japanese architecture"
                className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-1000 group-hover:scale-[1.03]"
              />

              <div className="absolute inset-0 bg-gradient-to-r from-[#07111d] via-[#07111d]/85 to-[#07111d]/20" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07111d]/75 via-transparent to-[#07111d]/10" />

              <div className="relative flex min-h-[260px] flex-col justify-center p-6 sm:min-h-[290px] sm:p-9">
                <div className="mb-5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-teal-300/25 bg-teal-300/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200 backdrop-blur-md">
                    <Sparkles size={13} />
                    Destination inspiration
                  </span>
                  <span className="rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-[10px] font-medium text-white/80 backdrop-blur-md">
                    FEATURED DESTINATION
                  </span>
                </div>

                <p className="mb-2 text-xs font-medium tracking-[0.2em] text-teal-200">
                  JAPAN · EAST ASIA
                </p>
                <h3 className="max-w-xl font-display text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-[42px]">
                  Discover the beauty
                  <br />
                  of <span className="text-gradient">Kyoto, Japan.</span>
                </h3>
                <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-200/80 sm:text-sm">
                  Ancient temples, peaceful gardens and unforgettable Japanese experiences.
                  Let TripMate design your next journey.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4 text-[11px] font-medium text-white/90">
                  <span className="flex items-center gap-2">
                    <Plane size={14} className="text-teal-300" /> Explore destinations
                  </span>
                  <span className="flex items-center gap-2">
                    <BedDouble size={14} className="text-teal-300" /> Find beautiful stays
                  </span>
                  <span className="flex items-center gap-2">
                    <CloudSun size={14} className="text-teal-300" /> Plan your experience
                  </span>
                </div>
              </div>
            </section>

            {/* CHAT WORKSPACE */}
            <div className="min-h-[620px] flex-1">
              <ChatWindow
                messages={messages}
                onSendMessage={sendMessage}
                onApprove={approvePlan}
                isLoading={isLoading}
                error={error}
                streamEvents={streamEvents}
              />
            </div>

            <p className="mt-5 text-center text-[11px] text-slate-600">
              TripMate AI · Plans remain drafts until you approve them.
            </p>
          </>
        ) : (
          <section className="min-h-[620px] flex-1">
            {selectedTrip ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTrip(null)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08]"
                  >
                    <ArrowLeft size={14} /> Back to My Trips
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSavedTrip(selectedTrip)}
                    disabled={deletingTripId === selectedTrip.trip_id}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-300/15 bg-rose-400/[0.05] px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-400/10 disabled:opacity-50"
                  >
                    {deletingTripId === selectedTrip.trip_id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                    Delete trip
                  </button>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#0d1a2a] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-semibold text-white">{selectedTrip.title}</h3>
                      <p className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                        <MapPin size={13} /> {selectedTrip.destination || 'Destination not specified'}
                      </p>
                    </div>
                    <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-wider ${getTripStatusStyle(selectedTrip.status)}`}>
                      {selectedTrip.status}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={13} /> Saved {formatTripDate(selectedTrip.updated_at)}
                    </span>
                    {selectedTrip.structured_plan?.trip_summary?.duration && (
                      <span>{selectedTrip.structured_plan.trip_summary.duration}</span>
                    )}
                  </div>
                </div>

                {selectedTrip.structured_plan ? (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#0d1a2a] p-4 sm:p-6">
                    <TripPlan
                      plan={selectedTrip.structured_plan}
                      isDraft={selectedTrip.status === 'draft'}
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#0d1a2a] p-5 text-sm leading-7 text-slate-300">
                    {selectedTrip.answer || 'No itinerary details were stored for this trip.'}
                  </div>
                )}

                {selectedTrip.user_query && (
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Original request</p>
                    <p className="mt-2 text-sm text-slate-300">{selectedTrip.user_query}</p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="mb-5 flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
                  <div>
                    <p className="text-2xl font-semibold text-white">{savedTrips.length}</p>
                    <p className="mt-1 text-xs text-slate-400">Trips saved in this browser session</p>
                  </div>
                  <Briefcase size={22} className="text-teal-300" />
                </div>

                {savedTripsError && (
                  <div className="mb-4 rounded-xl border border-rose-300/15 bg-rose-400/[0.06] p-3 text-xs text-rose-200">
                    {savedTripsError}
                  </div>
                )}

                {savedTripsLoading ? (
                  <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-slate-400">
                    <Loader2 size={18} className="animate-spin text-teal-300" />
                    Loading your saved trips...
                  </div>
                ) : savedTrips.length === 0 ? (
                  <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 text-center">
                    <Briefcase size={30} className="text-slate-500" />
                    <h3 className="mt-4 text-base font-semibold text-white">No saved trips yet</h3>
                    <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-400">
                      Create a travel plan in Explore. Your itinerary will appear here automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleNavigation('explore')}
                      className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-300 to-emerald-400 px-4 py-2.5 text-xs font-bold text-[#08201b]"
                    >
                      <Plus size={14} /> Plan a trip
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    {savedTrips.map((trip) => (
                      <article key={trip.trip_id} className="rounded-2xl border border-white/[0.08] bg-[#0d1a2a] p-4 transition hover:border-teal-300/20">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-white">{trip.title || 'Untitled trip'}</h3>
                            <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-400">
                              <MapPin size={12} className="shrink-0" /> {trip.destination || 'Destination not specified'}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wider ${getTripStatusStyle(trip.status)}`}>
                            {trip.status}
                          </span>
                        </div>

                        <div className="mt-4 flex items-center gap-1.5 text-[10px] text-slate-500">
                          <CalendarDays size={12} /> Updated {formatTripDate(trip.updated_at)}
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-white/[0.07] pt-3">
                          <button
                            type="button"
                            onClick={() => void handleOpenSavedTrip(trip.trip_id)}
                            disabled={selectedTripLoading}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-300/10 px-3 py-2.5 text-xs font-semibold text-teal-200 transition hover:bg-teal-300/15 disabled:opacity-50"
                          >
                            <Eye size={14} /> Open itinerary
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSavedTrip(trip)}
                            disabled={deletingTripId === trip.trip_id}
                            aria-label={`Delete ${trip.title}`}
                            className="rounded-lg border border-rose-300/10 bg-rose-400/[0.05] p-2.5 text-rose-300 transition hover:bg-rose-400/10 disabled:opacity-50"
                          >
                            {deletingTripId === trip.trip_id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}

            {selectedTripLoading && (
              <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#07111d]/70 backdrop-blur-sm">
                <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0d1a2a] px-5 py-4 text-sm text-slate-300">
                  <Loader2 size={18} className="animate-spin text-teal-300" /> Opening saved itinerary...
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* RIGHT INFORMATION PANEL */}
      <aside className="border-t border-white/[0.07] bg-[#0a1422] p-4 sm:p-6 lg:min-h-screen lg:border-l lg:border-t-0 lg:p-5">
        {/* LIVE AGENT WORKFLOW */}
        <section className="glass-panel rounded-2xl p-4">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-teal-300" />
              <h3 className="text-sm font-semibold">AI travel team</h3>
            </div>
            <span
              className={`rounded-full px-2 py-1 text-[10px] ${
                isLoading
                  ? 'bg-emerald-400/10 text-emerald-300'
                  : 'bg-white/[0.05] text-slate-400'
              }`}
            >
              {isLoading ? 'LIVE' : 'IDLE'}
            </span>
          </div>

          <div className="mb-4 flex items-center justify-between">
            <p className="text-xs text-slate-400">Real LangGraph execution</p>
            <span className="text-[10px] text-teal-300">
              {activeAgentCount} active
            </span>
          </div>

          <div className="space-y-3">
            {agentNames.map((agent, index) => {
              const status = getAgentStatus(agentStatuses[agent.key]);

              return (
                <div key={agent.key} className="flex items-center gap-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.05] text-xs text-teal-300">
                    {index + 1}
                  </div>

                  <span className="text-xs text-slate-300">
                    {agent.label}
                  </span>

                  <div className="ml-auto flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${status.dot}`} />
                    <span className={`text-[10px] ${status.text}`}>
                      {status.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* LIVE REDIS CACHE ACTIVITY */}
        <section className="glass-panel mt-5 rounded-2xl p-4">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database size={17} className="text-teal-300" />
              <h3 className="text-sm font-semibold">Live cache activity</h3>
            </div>
            <span className="text-[10px] text-slate-500">Redis</span>
          </div>

          {cacheEvents.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-500">
              No cache events yet.
              <br />
              Start a trip to see live activity.
            </p>
          ) : (
            <div className="space-y-3">
              {cacheEvents.map((event, index) => (
                <div
                  key={`${event.request_id ?? 'request'}-${event.namespace}-${index}`}
                  className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-3 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs text-slate-300">
                      {namespaceLabels[event.namespace] || event.namespace}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Redis cache event
                    </p>
                  </div>

                  <span
                    className={`shrink-0 text-[10px] font-semibold ${
                      cacheStatusStyle[event.status] || 'text-slate-400'
                    }`}
                  >
                    {event.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* GLOBAL METRICS */}
        <section className="glass-panel mt-5 rounded-2xl p-4">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-teal-300" />
              <h3 className="text-sm font-semibold">Planning metrics</h3>
            </div>
            <span className="text-[10px] text-slate-500">Global</span>
          </div>

          {metricsError && (
            <p className="mb-3 text-xs text-amber-300">
              Metrics unavailable. Check backend connection.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <MetricValue
              label="Cache hits"
              value={cache?.hits ?? '—'}
              icon={Database}
            />
            <MetricValue
              label="External API calls"
              value={metrics?.total_external_api_calls ?? '—'}
              icon={Globe2}
            />
          </div>

          <div className="mt-4 rounded-xl bg-white/[0.035] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs text-slate-400">Cache hit ratio</span>
              <span className="text-sm font-semibold text-teal-300">
                {cache ? `${hitRatio.toFixed(2)}%` : '—'}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-300 transition-all"
                style={{ width: `${Math.min(hitRatio, 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[10px] text-slate-500">
              {cache?.total_requests ?? '—'} total cache lookups
            </p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <MetricValue
              label="Cache misses"
              value={cache?.misses ?? '—'}
              icon={ArrowUpRight}
            />
            <MetricValue
              label="Cache errors"
              value={cache?.errors ?? '—'}
              icon={Activity}
            />
          </div>
        </section>

        {/* NAMESPACE METRICS */}
        <section className="glass-panel mt-5 rounded-2xl p-4">
          <div className="mb-4 flex items-center gap-2">
            <Database size={17} className="text-teal-300" />
            <h3 className="text-sm font-semibold">Cache namespaces</h3>
          </div>

          <div className="space-y-4">
            {Object.entries(namespaceLabels).map(([key, label]) => {
              const item = metrics?.namespaces?.[key];

              return (
                <div key={key}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      {label}
                    </span>
                    <span className="text-[11px] font-medium text-slate-200">
                      {item ? `${item.hit_ratio.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-400 transition-all"
                      style={{
                        width: `${Math.min(item?.hit_ratio ?? 0, 100)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* API PROVIDERS */}
        <section className="glass-panel mt-5 rounded-2xl p-4">
          <div className="mb-4 flex items-center gap-2">
            <Globe2 size={17} className="text-teal-300" />
            <h3 className="text-sm font-semibold">External providers</h3>
          </div>

          {Object.entries(metrics?.external_api ?? {}).map(
            ([provider, count]) => (
              <div
                key={provider}
                className="flex items-center justify-between border-b border-white/[0.05] py-2 last:border-0"
              >
                <span className="text-xs capitalize text-slate-400">
                  {provider}
                </span>
                <span className="text-xs font-semibold text-white">
                  {count}
                </span>
              </div>
            ),
          )}
        </section>

        <p className="mt-5 text-center text-[10px] leading-relaxed text-slate-600">
          Metrics refresh every 30 seconds.
          <br />
          Cache and API figures are global across users.
        </p>
      </aside>
    </div>
  );
}

export default App;
