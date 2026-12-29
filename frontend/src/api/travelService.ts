import type { StructuredPlan } from '../types/travel.ts';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'https://mcp-bot-backend.vercel.app';

const SESSION_STORAGE_KEY = 'tripmate_session_id';

/**
 * Return one stable session ID for the current browser tab session.
 * sessionStorage survives page refreshes and is cleared when the tab session ends.
 */
export function getTripMateSessionId(): string {
  const existingSessionId = sessionStorage.getItem(SESSION_STORAGE_KEY);

  if (existingSessionId) {
    return existingSessionId;
  }

  const sessionId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `session_${crypto.randomUUID()}`
      : `session_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;

  sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  return sessionId;
}

export interface TravelRequest {
  message: string;
  thread_id?: string | null;
  session_id?: string;
}

export interface SavedTripReference {
  trip_id: string;
  status: 'draft' | 'approved' | 'completed' | string;
}

export interface SavedTripSummary {
  _id: string;
  trip_id: string;
  thread_id: string;
  title: string;
  destination: string;
  status: 'draft' | 'approved' | 'completed' | string;
  created_at: string;
  updated_at: string;
  plan_is_complete: boolean;
}

export interface SavedTrip extends SavedTripSummary {
  session_id: string;
  user_query: string;
  answer: string;
  structured_plan: StructuredPlan | null;
  missing_fields: string[];
  approved_at?: string | null;
}

export interface SavedTripsResponse {
  success: boolean;
  count: number;
  trips: SavedTripSummary[];
  error?: string;
}

export interface SavedTripResponse {
  success: boolean;
  trip: SavedTrip | null;
  error?: string;
}

export interface DeleteSavedTripResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export interface TravelResponse {
  success: boolean;
  error?: string;
  message?: string;
  answer?: string;
  plan?: StructuredPlan | null;
  structured_plan?: StructuredPlan | null;
  status?: string;
  requires_approval?: boolean;
  approval_request?: string;
  thread_id?: string | null;
  itinerary?: string;
  flight_results?: unknown;
  hotel_results?: unknown;
  weather_results?: unknown;
  budget_results?: unknown;
  plan_is_complete?: boolean;
  missing_fields?: string[];
  llm_calls?: number;
  selected_agents?: string[];
  supervisor_reasoning?: string;
  saved_trip?: SavedTripReference;
}

export interface ApprovalRequest {
  thread_id: string;
  approved: boolean;
  feedback: string;
  session_id?: string;
}

export type AgentStatus =
  | 'running'
  | 'completed'
  | 'failed'
  | 'waiting_approval';

export type CacheStatus = 'HIT' | 'MISS' | 'SET' | 'ERROR';

export type TravelStreamEvent =
  | {
      event: 'agent';
      request_id?: string;
      thread_id?: string;
      agent: string;
      status: AgentStatus;
    }
  | {
      event: 'cache';
      request_id?: string;
      namespace: string;
      status: CacheStatus;
    }
  | {
      event: 'result';
      request_id?: string;
      data: TravelResponse;
    }
  | {
      event: 'error';
      request_id?: string;
      message: string;
    };

type StreamEventHandler = (event: TravelStreamEvent) => void;

export const travelService = {
  async sendTravelRequest(data: TravelRequest): Promise<TravelResponse> {
    const response = await fetch(`${API_BASE_URL}/api/travel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        session_id: getTripMateSessionId(),
      }),
    });

    return response.json();
  },

  async streamTravelRequest(
    data: TravelRequest,
    onEvent: StreamEventHandler,
    signal?: AbortSignal,
  ): Promise<TravelResponse> {
    const response = await fetch(`${API_BASE_URL}/api/travel/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({
        ...data,
        session_id: getTripMateSessionId(),
      }),
      signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      let message = `Travel stream failed (${response.status})`;

      try {
        const errorData = JSON.parse(errorText);
        message = errorData.detail || errorData.error || message;
      } catch {
        if (errorText) message = errorText;
      }

      throw new Error(message);
    }

    if (!response.body) {
      throw new Error('Streaming response body is unavailable.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = '';
    let finalResponse: TravelResponse | null = null;

    const processFrame = (frame: string) => {
      const dataLines = frame
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());

      // Ignore heartbeat comments and empty frames.
      if (dataLines.length === 0) return;

      const event = JSON.parse(dataLines.join('\n')) as TravelStreamEvent;
      onEvent(event);

      if (event.event === 'error') {
        throw new Error(event.message || 'Travel planning failed.');
      }

      if (event.event === 'result') {
        finalResponse = {
          ...event.data,
          success: true,
        };
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (value) {
          buffer += decoder.decode(value, { stream: !done });
        }

        if (done) {
          buffer += decoder.decode();
        }

        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          processFrame(frame);
        }

        if (done) {
          if (buffer.trim()) {
            processFrame(buffer);
          }
          break;
        }
      }
    } finally {
      reader.releaseLock();
    }

    if (!finalResponse) {
      throw new Error('Stream ended without a final travel result.');
    }

    return finalResponse;
  },

  async approveTravelPlan(data: ApprovalRequest): Promise<TravelResponse> {
    const response = await fetch(`${API_BASE_URL}/api/travel/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        session_id: getTripMateSessionId(),
      }),
    });

    return response.json();
  },

  async getSavedTrips(limit = 50): Promise<SavedTripsResponse> {
    const sessionId = getTripMateSessionId();
    const params = new URLSearchParams({
      session_id: sessionId,
      limit: String(Math.min(Math.max(limit, 1), 100)),
    });

    const response = await fetch(`${API_BASE_URL}/api/trips?${params}`);
    const data = (await response.json()) as SavedTripsResponse;

    if (!response.ok || !data.success) {
      throw new Error(data.error || `Unable to load saved trips (${response.status}).`);
    }

    return data;
  },

  async getSavedTrip(tripId: string): Promise<SavedTripResponse> {
    const sessionId = getTripMateSessionId();
    const params = new URLSearchParams({ session_id: sessionId });

    const response = await fetch(
      `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}?${params}`,
    );
    const data = (await response.json()) as SavedTripResponse;

    if (!response.ok || !data.success) {
      throw new Error(data.error || `Unable to load this trip (${response.status}).`);
    }

    return data;
  },

  async deleteSavedTrip(tripId: string): Promise<DeleteSavedTripResponse> {
    const sessionId = getTripMateSessionId();
    const params = new URLSearchParams({ session_id: sessionId });

    const response = await fetch(
      `${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}?${params}`,
      { method: 'DELETE' },
    );
    const data = (await response.json()) as DeleteSavedTripResponse;

    if (!response.ok || !data.success) {
      throw new Error(data.error || `Unable to delete this trip (${response.status}).`);
    }

    return data;
  },

  async checkHealth(): Promise<{ status: string; message: string }> {
    const response = await fetch(`${API_BASE_URL}/health`);
    return response.json();
  },
};
