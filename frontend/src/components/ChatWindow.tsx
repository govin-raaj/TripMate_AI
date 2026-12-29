
import { useEffect, useRef, useState } from 'react';
import type { Message } from '../hooks/useTravelPlanner';
import type { TravelStreamEvent } from '../api/travelService';
import { MessageComponent } from './Message';
import {
  ArrowUp,
  CalendarDays,
  Compass,
  Hotel,
  Plane,
  RotateCcw,
  Sparkles,
  Wallet,
} from 'lucide-react';

interface ChatWindowProps {
  messages: Message[];
  onSendMessage: (text: string) => void;
  onApprove: (approved: boolean, feedback: string) => void;
  isLoading: boolean;
  error: string | null;
  streamEvents?: TravelStreamEvent[];
}

const SUGGESTIONS = [
  {
    title: 'Explore Japan',
    description: '5 days of culture, food and adventure',
    prompt: 'Plan a 5-day cultural trip to Kyoto, Japan.',
    icon: Compass,
  },
  {
    title: 'Beach getaway',
    description: 'A relaxing trip with beautiful beaches',
    prompt: 'Plan a 5-day beach vacation in Bali with a mid-range budget.',
    icon: Plane,
  },
  {
    title: 'Family vacation',
    description: 'Activities, stays and family experiences',
    prompt: 'Plan a 6-day family vacation in Singapore.',
    icon: Hotel,
  },
  {
    title: 'Budget travel',
    description: 'Make every rupee count',
    prompt: 'Plan an affordable 4-day trip to Jaipur from Delhi.',
    icon: Wallet,
  },
];

function getErrorMessage(error: string | null): string {
  if (!error) return '';

  const lowerError = error.toLowerCase();

  if (lowerError.includes('413') || lowerError.includes('token')) {
    return 'Your request is too large. Try describing your trip more briefly.';
  }

  if (lowerError.includes('rate_limit')) {
    return 'Too many requests. Please wait a moment and try again.';
  }

  if (lowerError.includes('network') || lowerError.includes('fetch')) {
    return 'Unable to connect to TripMate. Check your internet connection.';
  }

  return error;
}

export function ChatWindow({
  messages,
  onSendMessage,
  onApprove,
  isLoading,
  error,
  streamEvents = [],
}: ChatWindowProps) {
  const [inputValue, setInputValue] = useState('');
  const [retryError, setRetryError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages, isLoading, error, streamEvents]);

  const handleSend = (text = inputValue) => {
    const trimmed = text.trim();

    if (!trimmed || isLoading) return;

    setRetryError(null);
    onSendMessage(trimmed);
    setInputValue('');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleRetry = () => {
    const lastUserMessage = [...messages]
      .reverse()
      .find((message) => message.role === 'user');

    if (lastUserMessage && !isLoading) {
      setRetryError(null);
      handleSend(lastUserMessage.content);
    }
  };

  const friendlyError = getErrorMessage(error || retryError);

  const latestAgentEvent = [...streamEvents]
    .reverse()
    .find((event) => event.event === 'agent');

  const agentActivity: Record<string, { title: string; detail: string }> = {
    supervisor: {
      title: 'Understanding your request',
      detail: 'Supervisor is analysing your trip and selecting the right specialists.',
    },
    flight_agent: {
      title: 'Searching flight options',
      detail: 'Checking available travel routes and flight information.',
    },
    hotel_agent: {
      title: 'Finding places to stay',
      detail: 'Searching accommodation options for your destination.',
    },
    weather_agent: {
      title: 'Checking destination weather',
      detail: 'Collecting current conditions and forecast information.',
    },
    budget_agent: {
      title: 'Calculating your trip budget',
      detail: 'Estimating travel, accommodation, food and activity costs.',
    },
    itinerary_agent: {
      title: 'Building your itinerary',
      detail: 'Putting together your day-by-day travel plan.',
    },
    human_approval: {
      title: 'Preparing your draft',
      detail: 'Your itinerary is ready for your review.',
    },
    final_agent: {
      title: 'Finalising your travel plan',
      detail: 'Preparing the final response.',
    },
  };

  const currentActivity = (() => {
    if (!latestAgentEvent) {
      return {
        title: 'Updating your itinerary',
        detail: 'TripMate is processing your request.',
        status: 'In progress',
      };
    }

    const activity = agentActivity[latestAgentEvent.agent] || {
      title: latestAgentEvent.agent.replace(/_/g, ' '),
      detail: 'Working on your travel plan.',
    };

    if (latestAgentEvent.status === 'waiting_approval') {
      return {
        title: 'Your itinerary is ready',
        detail: 'Waiting for you to review the travel plan.',
        status: 'Awaiting review',
      };
    }

    if (latestAgentEvent.status === 'failed') {
      return {
        title: `${activity.title} failed`,
        detail: 'This step could not be completed. Check the error details.',
        status: 'Needs attention',
      };
    }

    if (latestAgentEvent.status === 'completed') {
      return {
        title: `${activity.title} completed`,
        detail: 'Moving to the next planning step.',
        status: 'Completed',
      };
    }

    return {
      ...activity,
      status: 'Running',
    };
  })();

  return (
    <section className="flex h-full min-h-[620px] flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0d1827]/95 shadow-[0_25px_80px_rgba(0,0,0,0.25)]">

      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-5">

        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-300/15 bg-teal-400/10 text-teal-300">
            <Sparkles size={19} />
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white">
              Trip conversation
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Your personal AI travel assistant
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-emerald-300/10 bg-emerald-400/[0.06] px-3 py-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="text-[10px] font-medium text-emerald-300">
            Multi-agent planner
          </span>
        </div>
      </header>

      {/* MESSAGE AREA */}
      <div
        ref={scrollRef}
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
      >

        {/* EMPTY STATE */}
        {messages.length === 0 && (
          <div className="flex min-h-full flex-col justify-center py-5">

            <div className="mx-auto w-full max-w-2xl">

              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-300/15 bg-gradient-to-br from-teal-400/15 to-cyan-400/5 text-teal-300 shadow-lg shadow-teal-500/5">
                <Plane size={26} />
              </div>

              <div className="text-center">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-teal-300">
                  Your next journey starts here
                </p>

                <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Where should we
                  <br />
                  take you next?
                </h2>

                <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-slate-400">
                  Tell us where you want to go, your travel dates and budget.
                  TripMate will coordinate your travel plan.
                </p>
              </div>

              {/* SUGGESTION CARDS */}
              <div className="mt-8">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Get inspired
                  </p>
                  <span className="text-[10px] text-slate-600">
                    Suggested trips
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {SUGGESTIONS.map((suggestion) => {
                    const Icon = suggestion.icon;

                    return (
                      <button
                        key={suggestion.title}
                        type="button"
                        onClick={() => handleSend(suggestion.prompt)}
                        disabled={isLoading}
                        className="group flex min-w-0 items-start gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-300/25 hover:bg-teal-400/[0.045] disabled:opacity-40"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-teal-300 transition group-hover:bg-teal-400/10">
                          <Icon size={19} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-200">
                            {suggestion.title}
                          </p>

                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            {suggestion.description}
                          </p>
                        </div>

                        <ArrowUp
                          size={15}
                          className="mt-1 shrink-0 rotate-45 text-slate-600 transition group-hover:text-teal-300"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[10px] text-slate-600">
                <span className="flex items-center gap-1.5">
                  <Plane size={12} />
                  Flights
                </span>
                <span className="flex items-center gap-1.5">
                  <Hotel size={12} />
                  Hotels
                </span>
                <span className="flex items-center gap-1.5">
                  <CalendarDays size={12} />
                  Itineraries
                </span>
                <span className="flex items-center gap-1.5">
                  <Wallet size={12} />
                  Budgets
                </span>
              </div>
            </div>
          </div>
        )}

        {/* CONVERSATION */}
        {messages.length > 0 && (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((message) => (
              <MessageComponent
                key={message.id}
                message={message}
                onApprove={onApprove}
              />
            ))}
          </div>
        )}

        {/* LIVE AGENT ACTIVITY */}
        {isLoading && (
          <div className="mx-auto mt-5 flex max-w-3xl items-center gap-3 rounded-2xl border border-teal-300/10 bg-teal-400/[0.035] p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-400/10 text-teal-300">
              <Sparkles size={18} className="animate-pulse" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-200">
                  {currentActivity.title}
                </p>
                <span className="rounded-full border border-teal-300/15 bg-teal-300/[0.07] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-teal-200">
                  {currentActivity.status}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {currentActivity.detail}
              </p>
            </div>
          </div>
        )}

        {/* ERROR */}
        {friendlyError && (
          <div
            role="alert"
            className="mx-auto mt-5 max-w-3xl rounded-2xl border border-rose-400/20 bg-rose-500/[0.06] p-4"
          >
            <p className="text-sm font-semibold text-rose-200">
              Something interrupted your trip planning
            </p>

            <p className="mt-1 text-xs leading-relaxed text-rose-200/70">
              {friendlyError}
            </p>

            <button
              type="button"
              onClick={handleRetry}
              disabled={isLoading}
              className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-rose-200 transition hover:text-white disabled:opacity-40"
            >
              <RotateCcw size={13} />
              Retry request
            </button>
          </div>
        )}
      </div>

      {/* MESSAGE COMPOSER */}
      <footer className="border-t border-white/[0.07] bg-[#0a1421]/90 p-3 sm:p-4">

        <div className="mx-auto max-w-3xl">

          <div className="rounded-2xl border border-white/10 bg-[#142236] p-2 transition focus-within:border-teal-300/30 focus-within:shadow-[0_0_0_3px_rgba(32,217,176,0.04)]">

            <textarea
              ref={textareaRef}
              value={inputValue}
              onChange={(event) => {
                setInputValue(event.target.value);

                const element = event.target;
                element.style.height = 'auto';
                element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Describe your dream trip..."
              disabled={isLoading}
              rows={2}
              className="custom-scrollbar max-h-36 min-h-[55px] w-full resize-none bg-transparent px-3 py-3 text-sm leading-relaxed text-white outline-none placeholder:text-slate-500 disabled:opacity-50"
            />

            <div className="flex items-center justify-between px-2 pb-1">
              <p className="text-[10px] text-slate-600">
                Enter to send · Shift + Enter for a new line
              </p>

              <button
                type="button"
                onClick={() => handleSend()}
                disabled={isLoading || !inputValue.trim()}
                aria-label="Send travel request"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-300 to-emerald-400 text-[#07141a] shadow-lg shadow-teal-500/10 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ArrowUp size={20} strokeWidth={2.5} />
              </button>
            </div>
          </div>

          <p className="mt-2 text-center text-[10px] text-slate-600">
            TripMate AI can make mistakes. Review your travel details before booking.
          </p>
        </div>
      </footer>
    </section>
  );
}
