
import type { ReactNode } from 'react';
import type { StructuredPlan } from '../types/travel';
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CloudSun,
  Coffee,
  Hotel,
  Lightbulb,
  MapPin,
  Moon,
  Plane,
  Sun,
  Wallet,
} from 'lucide-react';

interface TripPlanProps {
  plan: StructuredPlan;
  isDraft?: boolean;
}

function hasText(value?: string) {
  return Boolean(value && value.trim());
}

function Section({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: typeof Plane;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0c1928]">
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-400/[0.09] text-teal-300">
          <Icon size={18} />
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function InfoTile({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof MapPin;
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
      <Icon size={15} className="mb-3 text-teal-300" />
      <p className="text-[10px] font-medium uppercase tracking-[0.15em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-slate-200">{value}</p>
    </div>
  );
}

export function TripPlan({ plan, isDraft = false }: TripPlanProps) {
  const summary = plan.trip_summary;
  const flights = plan.flights;
  const weather = plan.weather;
  const budget = plan.budget;

  const summaryItems = [
    {
      label: 'Origin',
      value: summary?.origin,
      icon: Plane,
    },
    {
      label: 'Destination',
      value: summary?.destination,
      icon: MapPin,
    },
    {
      label: 'Duration',
      value: summary?.duration,
      icon: CalendarDays,
    },
    {
      label: 'Travel style',
      value: summary?.travel_style,
      icon: Coffee,
    },
  ].filter(
    (item): item is typeof item & { value: string } =>
      hasText(item.value),
  );

  return (
    <div className="space-y-5 text-slate-200">

      {/* TRIP INTRO */}
      <section className="relative overflow-hidden rounded-2xl border border-teal-300/10 bg-gradient-to-br from-[#173b43] via-[#142b3c] to-[#111c2e] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-teal-300/[0.09] blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-20 h-32 w-32 rounded-full bg-cyan-300/[0.07] blur-2xl" />

        <div className="relative">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.17em] text-teal-200">
              <MapPin size={13} />
              Your journey
            </div>

            <span
              className={`rounded-full border px-3 py-1 text-[10px] font-semibold ${
                isDraft
                  ? 'border-amber-300/20 bg-amber-300/10 text-amber-200'
                  : 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200'
              }`}
            >
              {isDraft ? 'Draft itinerary' : 'Travel plan'}
            </span>
          </div>

          <h2 className="max-w-2xl font-display text-2xl font-bold leading-tight text-white sm:text-3xl">
            {plan.headline || summary?.destination || 'Your travel itinerary'}
          </h2>

          {plan.overview && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
              {plan.overview}
            </p>
          )}

          {summary?.best_for && (
            <p className="mt-3 text-xs text-teal-100/80">
              Ideal for: {summary.best_for}
            </p>
          )}

          {plan.highlights && plan.highlights.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {plan.highlights.map((highlight, index) => (
                <span
                  key={`${highlight}-${index}`}
                  className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] text-slate-200"
                >
                  {highlight}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* TRIP QUICK DETAILS */}
      {summaryItems.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {summaryItems.map((item) => (
            <InfoTile
              key={item.label}
              label={item.label}
              value={item.value}
              icon={item.icon}
            />
          ))}
        </div>
      )}

      {/* FLIGHTS */}
      {flights && (
        <Section
          icon={Plane}
          title="Getting there"
          subtitle="Flight information and travel details"
        >
          {flights.route && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-white">
                  {flights.route}
                </p>
                {flights.summary && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {flights.summary}
                  </p>
                )}
              </div>

              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-400/10 text-teal-300">
                <Plane size={19} />
              </div>
            </div>
          )}

          {(flights.duration ||
            flights.price_range ||
            flights.airlines) && (
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {flights.duration && (
                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Clock3 size={15} className="mb-2 text-teal-300" />
                  <p className="text-[10px] text-slate-500">Duration</p>
                  <p className="mt-1 text-xs font-semibold text-white">
                    {flights.duration}
                  </p>
                </div>
              )}

              {flights.price_range && (
                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Wallet size={15} className="mb-2 text-teal-300" />
                  <p className="text-[10px] text-slate-500">Estimated fare</p>
                  <p className="mt-1 text-xs font-semibold text-white">
                    {flights.price_range}
                  </p>
                </div>
              )}

              {flights.airlines && flights.airlines.length > 0 && (
                <div className="rounded-xl bg-white/[0.035] p-3">
                  <BadgeCheck size={15} className="mb-2 text-teal-300" />
                  <p className="text-[10px] text-slate-500">Airlines</p>
                  <p className="mt-1 text-xs font-semibold text-white">
                    {flights.airlines.join(', ')}
                  </p>
                </div>
              )}
            </div>
          )}

          {flights.tips && flights.tips.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Flight tips
              </p>

              {flights.tips.map((tip, index) => (
                <div key={`${tip}-${index}`} className="flex gap-2 text-xs leading-relaxed text-slate-400">
                  <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-teal-300" />
                  {tip}
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* HOTELS */}
      {plan.hotels && plan.hotels.length > 0 && (
        <Section
          icon={Hotel}
          title="Places to stay"
          subtitle={`${plan.hotels.length} accommodation suggestions`}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {plan.hotels.map((hotel, index) => (
              <article
                key={`${hotel.name}-${hotel.area}-${index}`}
                className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4 transition hover:border-teal-300/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      {hotel.name}
                    </h4>

                    {hotel.area && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin size={11} />
                        {hotel.area}
                      </p>
                    )}
                  </div>

                  <Hotel size={17} className="shrink-0 text-teal-300" />
                </div>

                {hotel.price_range && (
                  <p className="mt-3 inline-flex rounded-lg bg-emerald-400/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-emerald-200">
                    {hotel.price_range}
                  </p>
                )}

                {hotel.why && (
                  <p className="mt-3 text-xs leading-relaxed text-slate-400">
                    {hotel.why}
                  </p>
                )}
              </article>
            ))}
          </div>
        </Section>
      )}

      {/* WEATHER */}
      {weather && (
        <Section
          icon={CloudSun}
          title="Weather and packing"
          subtitle="Things to consider before departure"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-400/10 text-sky-300">
              <CloudSun size={24} />
            </div>

            <div className="min-w-0">
              {weather.summary && (
                <p className="text-sm leading-relaxed text-slate-200">
                  {weather.summary}
                </p>
              )}

              {weather.forecast && (
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {weather.forecast}
                </p>
              )}
            </div>
          </div>

          {weather.packing_tips && weather.packing_tips.length > 0 && (
            <div className="mt-4">
              <p className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Packing recommendations
              </p>

              <div className="flex flex-wrap gap-2">
                {weather.packing_tips.map((tip, index) => (
                  <span
                    key={`${tip}-${index}`}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.035] px-3 py-2 text-xs text-slate-300"
                  >
                    {tip}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* DAY BY DAY ITINERARY */}
      {plan.itinerary && plan.itinerary.length > 0 && (
        <Section
          icon={CalendarDays}
          title="Your itinerary"
          subtitle={`${plan.itinerary.length} days of travel experiences`}
        >
          <div className="space-y-3">
            {plan.itinerary.map((day, index) => (
              <article
                key={`${day.day}-${index}`}
                className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025] p-4"
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-400/10">
                      <span className="text-[9px] uppercase text-teal-300">
                        Day
                      </span>
                      <span className="text-sm font-bold text-white">
                        {day.day}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-semibold text-white">
                        {day.title || `Explore destination · Day ${day.day}`}
                      </h4>
                      <p className="mt-1 text-[10px] text-slate-500">
                        Daily travel plan
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pl-1">
                  {day.morning && (
                    <div className="flex gap-3">
                      <Sun size={16} className="mt-0.5 shrink-0 text-amber-300" />
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Morning
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">
                          {day.morning}
                        </p>
                      </div>
                    </div>
                  )}

                  {day.afternoon && (
                    <div className="flex gap-3">
                      <Coffee size={16} className="mt-0.5 shrink-0 text-teal-300" />
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Afternoon
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">
                          {day.afternoon}
                        </p>
                      </div>
                    </div>
                  )}

                  {day.evening && (
                    <div className="flex gap-3">
                      <Moon size={16} className="mt-0.5 shrink-0 text-indigo-300" />
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Evening
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">
                          {day.evening}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {day.tips && (
                  <div className="mt-4 flex gap-2 rounded-lg bg-amber-300/[0.06] p-3">
                    <Lightbulb size={14} className="mt-0.5 shrink-0 text-amber-300" />
                    <p className="text-xs leading-relaxed text-amber-100/80">
                      {day.tips}
                    </p>
                  </div>
                )}
              </article>
            ))}
          </div>
        </Section>
      )}

      {/* BUDGET */}
      {budget && (
        <Section
          icon={Wallet}
          title="Budget breakdown"
          subtitle="Estimated trip expenses"
        >
          <div className="rounded-xl border border-emerald-300/10 bg-gradient-to-br from-emerald-400/[0.09] to-teal-400/[0.025] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/70">
              Total estimated budget
            </p>

            {budget.total_estimate ? (
              <p className="mt-2 text-2xl font-bold tracking-tight text-white">
                {budget.total_estimate}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                Estimate not provided
              </p>
            )}

            {typeof budget.feasible === 'boolean' && (
              <div className="mt-3 flex items-center gap-2">
                <CheckCircle2
                  size={14}
                  className={budget.feasible ? 'text-emerald-300' : 'text-amber-300'}
                />
                <span className="text-xs text-slate-300">
                  {budget.feasible
                    ? 'This budget looks realistic'
                    : 'This budget may need adjustment'}
                </span>
              </div>
            )}
          </div>

          {budget.breakdown && budget.breakdown.length > 0 && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {budget.breakdown.map((item, index) => (
                <div
                  key={`${item.category}-${index}`}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {item.category}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {item.amount || 'Estimate varies'}
                  </p>
                  {item.notes && (
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      {item.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {budget.saving_tips && budget.saving_tips.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Ways to save
              </p>

              <div className="space-y-2">
                {budget.saving_tips.map((tip, index) => (
                  <div
                    key={`${tip}-${index}`}
                    className="flex gap-2 text-xs leading-relaxed text-slate-400"
                  >
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-300" />
                    {tip}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* RECOMMENDATIONS */}
      {plan.recommendations && plan.recommendations.length > 0 && (
        <Section
          icon={Lightbulb}
          title="Before you go"
          subtitle="Additional recommendations from TripMate"
        >
          <div className="space-y-3">
            {plan.recommendations.map((recommendation, index) => (
              <div
                key={`${recommendation}-${index}`}
                className="flex items-start gap-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-400/10 text-[10px] font-semibold text-teal-300">
                  {index + 1}
                </span>
                <p className="text-xs leading-relaxed text-slate-300">
                  {recommendation}
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-3 text-[10px] text-slate-500">
        <CheckCircle2 size={13} className="text-teal-300" />
        Review estimated prices, travel details and availability before booking.
        <ArrowRight size={13} className="ml-auto shrink-0" />
      </div>
    </div>
  );
}
