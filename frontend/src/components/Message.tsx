
import { useMemo, useState } from 'react';
import type { Message } from '../hooks/useTravelPlanner';
import { TripPlan } from './TripPlan';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleUserRound,
  PencilLine,
  Send,
  Sparkles,
  X,
} from 'lucide-react';

import {
  isStructuredPlan,
  parseStructuredPlan,
  getCompletenessWarning,
} from '../types/travel';

interface MessageProps {
  message: Message;
  onApprove: (approved: boolean, feedback: string) => void;
}

export function MessageComponent({
  message,
  onApprove,
}: MessageProps) {
  const isUser = message.role === 'user';

  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState('');

  const structured = useMemo(
    () =>
      isStructuredPlan(message.plan)
        ? message.plan
        : parseStructuredPlan(message.content),
    [message.plan, message.content],
  );

  const completenessWarning = message.metadata?.missingFields
    ? getCompletenessWarning(message.metadata.missingFields)
    : '';

  const displayText = useMemo(() => {
    if (structured) return '';

    const text = (message.content || '').trim();

    if (text.startsWith('{') || text.startsWith('```json')) {
      return "I've prepared your itinerary. Please review the trip details below.";
    }

    return message.content;
  }, [structured, message.content]);

  if (isUser) {
    return (
      <article className="flex justify-end animate-[fadeIn_0.25s_ease-out]">
        <div className="max-w-[88%] sm:max-w-[78%]">
          <div className="mb-2 flex items-center justify-end gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.15em] text-slate-500">
              You
            </span>
            <CircleUserRound size={15} className="text-slate-500" />
          </div>

          <div className="rounded-2xl rounded-tr-sm border border-teal-200/20 bg-gradient-to-br from-teal-300 to-emerald-400 px-4 py-3.5 text-sm leading-relaxed text-[#09211e] shadow-lg shadow-teal-500/[0.07]">
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="flex gap-3 animate-[fadeIn_0.3s_ease-out]">
      {/* AI AVATAR */}
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-300/15 bg-teal-400/[0.09] text-teal-300">
        <Sparkles size={18} />
      </div>

      <div className="min-w-0 flex-1">
        {/* MESSAGE HEADER */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-white">
            TripMate AI
          </span>

          <span className="rounded-md border border-teal-300/10 bg-teal-400/[0.07] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-teal-200">
            Travel assistant
          </span>

          {message.type === 'approval' && (
            <span className="rounded-md border border-amber-300/15 bg-amber-400/[0.07] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-200">
              Draft itinerary
            </span>
          )}

          {message.approvalStatus === 'approved' && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300/15 bg-emerald-400/[0.07] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-200">
              <CheckCircle2 size={11} />
              Approved
            </span>
          )}
        </div>

        {/* AI MESSAGE CONTENT */}
        <div className="overflow-hidden rounded-2xl rounded-tl-sm border border-white/[0.075] bg-[#122033]/80 p-4 shadow-lg shadow-black/10 sm:p-5">
          {structured ? (
            <div className="space-y-4">
              {message.approvalStatus === 'approved' && (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-300/15 bg-emerald-400/[0.05] p-3">
                  <CheckCircle2
                    size={17}
                    className="mt-0.5 shrink-0 text-emerald-300"
                  />
                  <div>
                    <p className="text-xs font-semibold text-emerald-200">
                      Itinerary approved
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      Your travel plan has been approved. You can refer to this itinerary here.
                    </p>
                  </div>
                </div>
              )}

              {message.type === 'approval' && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-300/15 bg-amber-400/[0.05] p-3">
                  <AlertCircle
                    size={17}
                    className="mt-0.5 shrink-0 text-amber-300"
                  />
                  <div>
                    <p className="text-xs font-semibold text-amber-200">
                      Ready for your review
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      Your draft is ready. Review the details before approving your trip.
                    </p>
                  </div>
                </div>
              )}

              <TripPlan
                plan={structured}
                isDraft={message.type === 'approval'}
              />

              {completenessWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-400/[0.045] p-3">
                  <AlertCircle
                    size={15}
                    className="mt-0.5 shrink-0 text-amber-300"
                  />
                  <p className="text-xs leading-relaxed text-amber-100/80">
                    {completenessWarning}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="whitespace-pre-wrap text-sm leading-7 text-slate-300">
              {displayText}
            </div>
          )}

          {message.metadata &&
            !message.metadata.planIsComplete &&
            !structured && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-400/[0.045] p-3">
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0 text-amber-300"
                />
                <p className="text-xs text-amber-100/80">
                  This response may be incomplete. Please review the available information.
                </p>
              </div>
            )}

          {/* APPROVAL WORKFLOW */}
          {message.type === 'approval' && (
            <div className="mt-5 border-t border-white/[0.07] pt-5">
              <div className="mb-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={17} className="text-teal-300" />
                  <h4 className="text-sm font-semibold text-white">
                    Your decision
                  </h4>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {message.approvalRequest ||
                    'Are you happy with this itinerary? Approve it or request changes.'}
                </p>
              </div>

              {!showFeedback ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => onApprove(true, '')}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-300 to-emerald-400 px-4 py-3 text-xs font-bold text-[#08201b] shadow-lg shadow-teal-500/[0.08] transition hover:brightness-110"
                  >
                    <Check size={16} />
                    Approve itinerary
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowFeedback(true)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs font-semibold text-slate-200 transition hover:border-teal-300/20 hover:bg-white/[0.07]"
                  >
                    <PencilLine size={15} />
                    Request changes
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <label
                    htmlFor={`feedback-${message.id}`}
                    className="block text-xs font-medium text-slate-300"
                  >
                    What should TripMate improve?
                  </label>

                  <textarea
                    id={`feedback-${message.id}`}
                    value={feedback}
                    onChange={(event) => setFeedback(event.target.value)}
                    placeholder="e.g. Reduce the hotel budget, add more sightseeing, or include more beach activities..."
                    rows={4}
                    className="w-full resize-y rounded-xl border border-white/10 bg-[#0a1523] p-3 text-sm leading-relaxed text-white outline-none placeholder:text-slate-600 focus:border-teal-300/30"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!feedback.trim()}
                      onClick={() => {
                        if (!feedback.trim()) return;

                        onApprove(false, feedback.trim());
                        setShowFeedback(false);
                        setFeedback('');
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-bold text-[#241b09] transition hover:bg-amber-200 disabled:opacity-40"
                    >
                      <Send size={14} />
                      Submit revisions
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowFeedback(false);
                        setFeedback('');
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
                    >
                      <X size={14} />
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RESPONSE FOOTER */}
        {message.type === 'text' && structured && (
          <div className="mt-2 flex items-center gap-1.5 px-1 text-[10px] text-slate-600">
            <CheckCircle2 size={12} />
            {message.approvalStatus === 'approved'
              ? 'Approved itinerary'
              : 'Trip plan generated'}
            <ArrowUpRight size={12} />
          </div>
        )}
      </div>
    </article>
  );
}
