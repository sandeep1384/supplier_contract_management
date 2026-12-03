import type { Tone } from "@/lib/domain";

/** Tailwind classes per tone. Text stays in dark inks; the colour sits in the tint and the dot. */
export const TONE_CLASSES: Record<Tone, { badge: string; dot: string; soft: string; ring: string }> = {
  neutral: {
    badge: "bg-slate-100 text-slate-700 ring-slate-200",
    dot: "bg-slate-400",
    soft: "bg-slate-50",
    ring: "ring-slate-200",
  },
  info: {
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
    soft: "bg-brand-50",
    ring: "ring-brand-200",
  },
  good: {
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-status-good",
    soft: "bg-emerald-50",
    ring: "ring-emerald-200",
  },
  warning: {
    badge: "bg-amber-50 text-amber-900 ring-amber-200",
    dot: "bg-status-warning",
    soft: "bg-amber-50",
    ring: "ring-amber-200",
  },
  serious: {
    badge: "bg-orange-50 text-orange-900 ring-orange-200",
    dot: "bg-status-serious",
    soft: "bg-orange-50",
    ring: "ring-orange-200",
  },
  critical: {
    badge: "bg-red-50 text-red-800 ring-red-200",
    dot: "bg-status-critical",
    soft: "bg-red-50",
    ring: "ring-red-200",
  },
};
