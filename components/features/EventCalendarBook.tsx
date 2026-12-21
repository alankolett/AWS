'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Variants,
} from 'framer-motion';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Sparkles,
  User,
  Video,
} from 'lucide-react';
import type { EventSession } from '@/lib/types';
import { cleanEventDescription, isEventPast, isOnlineEvent } from '@/lib/utils';

type CalendarView = 'month' | 'week' | 'day';

interface EventCalendarBookProps {
  events: EventSession[];
  initialDateKey?: string;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const FULL_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const SPIRAL_RINGS = Array.from({ length: 12 }, (_, idx) => idx);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fromDateKey(key: string): Date {
  const match = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function parseEventDateKey(eventDate?: string | null): string | null {
  if (!eventDate) return null;
  const trimmed = eventDate.trim();
  const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return toDateKey(parsed);
  }
  return null;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function startOfWeek(date: Date): Date {
  return addDays(date, -date.getDay());
}

function getMonthGridCells(year: number, month: number) {
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const startDate = addDays(firstOfMonth, -startOffset);
  return Array.from({ length: totalCells }, (_, i) => {
    const cellDate = addDays(startDate, i);
    return {
      date: cellDate,
      key: toDateKey(cellDate),
      inMonth: cellDate.getMonth() === month,
    };
  });
}

function getPeriodKey(view: CalendarView, cursor: Date): string {
  if (view === 'month') return `m-${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`;
  if (view === 'week') return `w-${toDateKey(startOfWeek(cursor))}`;
  return `d-${toDateKey(cursor)}`;
}

function getPeriodTitle(view: CalendarView, cursor: Date): string {
  if (view === 'month') {
    return `${MONTHS[cursor.getMonth()].toUpperCase()} ${cursor.getFullYear()}`;
  }
  if (view === 'week') {
    const ws = startOfWeek(cursor);
    const we = addDays(ws, 6);
    const sameMonth = ws.getMonth() === we.getMonth();
    const sameYear = ws.getFullYear() === we.getFullYear();
    const range = sameMonth
      ? `${SHORT_MONTHS[ws.getMonth()]} ${ws.getDate()} – ${we.getDate()}, ${ws.getFullYear()}`
      : sameYear
        ? `${SHORT_MONTHS[ws.getMonth()]} ${ws.getDate()} – ${SHORT_MONTHS[we.getMonth()]} ${we.getDate()}, ${ws.getFullYear()}`
        : `${SHORT_MONTHS[ws.getMonth()]} ${ws.getDate()}, ${ws.getFullYear()} – ${SHORT_MONTHS[we.getMonth()]} ${we.getDate()}, ${we.getFullYear()}`;
    return range.toUpperCase();
  }
  return `${FULL_WEEKDAYS[cursor.getDay()]}, ${SHORT_MONTHS[cursor.getMonth()]} ${cursor.getDate()}, ${cursor.getFullYear()}`.toUpperCase();
}

interface EventWithMeta extends EventSession {
  dateKey: string | null;
  computedPast: boolean;
}

/**
 * Metallic Wire-O Twin-Loop Spiral Binding Bar anchored across the top edge.
 * Center rings pick up warm AWS Smile Orange specular reflections.
 */
const SpiralBindingBar: React.FC = () => (
  <div
    aria-hidden="true"
    className="relative z-40 flex items-end justify-between px-6 sm:px-12 md:px-16 h-11 -mb-4 pointer-events-none select-none"
  >
    {SPIRAL_RINGS.map((ring) => {
      const isGoldCoil = ring === 4 || ring === 5 || ring === 6 || ring === 7;
      return (
        <div
          key={ring}
          className={`flex flex-col items-center ${ring % 2 === 1 ? 'hidden sm:flex' : 'flex'}`}
        >
          <svg
            width="24"
            height="42"
            viewBox="0 0 24 42"
            fill="none"
            className="overflow-visible drop-shadow-[0_8px_10px_rgba(0,0,0,0.8)]"
          >
            <defs>
              <linearGradient id={`spiral-coil-${ring}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="28%" stopColor={isGoldCoil ? '#ffd36b' : '#cbd5e1'} />
                <stop offset="50%" stopColor={isGoldCoil ? '#ff9900' : '#ffffff'} />
                <stop offset="76%" stopColor={isGoldCoil ? '#b45309' : '#64748b'} />
                <stop offset="100%" stopColor="#020617" />
              </linearGradient>
            </defs>
            {/* Dark back-loop passing behind protruding rear sheet */}
            <path
              d="M5.5 29 C 5.5 4, 18.5 4, 18.5 29"
              stroke="#05080f"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* Brushed metallic coil */}
            <path
              d="M7 33 C 7 5.5, 17 5.5, 17 33"
              stroke={`url(#spiral-coil-${ring})`}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            {/* Crisp specular glint on top of coil */}
            <path
              d="M9.5 18 C 10 8.5, 13.8 8.5, 14.8 14.5"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </svg>
          {/* Punched binding slot sitting on the top sheet edge */}
          <div className="w-4 h-3 -mt-2.5 rounded-[3px] bg-[#030508] border border-white/[0.18] shadow-[inset_0_2px_4px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.14)]" />
        </div>
      );
    })}
  </div>
);

/**
 * Corner Rivet Brackets for glossy physical desk-calendar hardware bling
 */
const CornerBracket: React.FC<{ pos: 'tl' | 'tr' | 'bl' | 'br' }> = ({ pos }) => {
  const posClasses = {
    tl: 'top-2.5 left-2.5 border-t-2 border-l-2 rounded-tl-md',
    tr: 'top-2.5 right-2.5 border-t-2 border-r-2 rounded-tr-md',
    bl: 'bottom-2.5 left-2.5 border-b-2 border-l-2 rounded-bl-md',
    br: 'bottom-2.5 right-2.5 border-b-2 border-r-2 rounded-br-md',
  }[pos];

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute w-3.5 h-3.5 border-[#ff9900]/45 z-20 ${posClasses}`}
    />
  );
};

interface DateTileProps {
  dayNum: number;
  isToday: boolean;
  isSelected: boolean;
  inMonth: boolean;
  dayEvents: EventWithMeta[];
  size?: 'md' | 'lg';
  index: number;
  reducedMotion: boolean;
  onClick: () => void;
  title: string;
  ariaLabel: string;
}

/**
 * Minecraft-circle pixel-stepped date tile.
 * - Normal days: chunky voxel-rounded glass button with crisp stepped border.
 * - Event days: glowing 3D double-sided spinning & bouncing Mario Coin!
 */
const PixelDateTile: React.FC<DateTileProps> = ({
  dayNum,
  isToday,
  isSelected,
  inMonth,
  dayEvents,
  size = 'md',
  index,
  reducedMotion,
  onClick,
  title,
  ariaLabel,
}) => {
  const hasEvents = dayEvents.length > 0;
  const hasUpcoming = dayEvents.some((e) => !e.computedPast);

  const dimClasses =
    size === 'lg'
      ? 'w-11 h-11 sm:w-12 sm:h-12 text-sm'
      : 'w-10 h-10 sm:w-[56px] sm:h-[56px] md:w-[66px] md:h-[66px] lg:w-[72px] lg:h-[72px] text-xs sm:text-sm md:text-base';

  // --- MARIO COIN EVENT DAY ---
  if (hasEvents) {
    const isTodayUpcoming = isToday && hasUpcoming;
    const outerGradient = isTodayUpcoming
      ? 'aws-green-gold-flow'
      : hasUpcoming
        ? 'bg-gradient-to-br from-[#fff5b8] via-[#ff9900] to-[#b45309]'
        : 'bg-gradient-to-br from-[#f5d0fe] via-[#a855f7] to-[#581c87]';
    const innerGradient = isTodayUpcoming
      ? 'aws-green-gold-flow'
      : hasUpcoming
        ? 'bg-gradient-to-b from-[#ffd54f] via-[#ff9900] to-[#d97706]'
        : 'bg-gradient-to-b from-[#c084fc] via-[#9333ea] to-[#6b21a8]';
    const glowFilter = isTodayUpcoming
      ? 'drop-shadow(0 0 14px rgba(16,185,129,0.65)) drop-shadow(0 0 10px rgba(255,153,0,0.55))'
      : hasUpcoming
        ? 'drop-shadow(0 0 12px rgba(255,153,0,0.65)) drop-shadow(0 0 6px rgba(251,191,36,0.4))'
        : 'drop-shadow(0 0 12px rgba(168,85,247,0.65))';
    const shadowColor = isTodayUpcoming
      ? 'bg-emerald-400/50'
      : hasUpcoming
        ? 'bg-[#ff9900]/45'
        : 'bg-[#a855f7]/45';
    const sparkleColor = isTodayUpcoming
      ? 'bg-[#34d399]'
      : hasUpcoming
        ? 'bg-[#fde047]'
        : 'bg-[#ffd54f]';
    const numColor = isTodayUpcoming
      ? 'text-[#061810]'
      : hasUpcoming
        ? 'text-[#2a1200]'
        : 'text-white';

    return (
      <motion.button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        aria-pressed={isSelected}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{
          duration: 0.28,
          delay: reducedMotion ? 0 : Math.min(index * 0.01, 0.2),
          type: 'spring',
          stiffness: 320,
          damping: 20,
        }}
        whileHover={{ scale: 1.2, y: -6 }}
        whileTap={{ scale: 0.92 }}
        className={`group relative flex items-center justify-center ${dimClasses} cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00f0ff] rounded-lg`}
        style={{ perspective: '420px', filter: glowFilter }}
      >
        {/* Pixel sparkle dots around coin */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -top-1 -left-0.5 w-1.5 h-1.5 ${sparkleColor} coin-twinkle`}
          style={{ animationDelay: `${(index % 5) * 0.25}s` }}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-0.5 -right-0.5 w-1 h-1 bg-white coin-twinkle`}
          style={{ animationDelay: `${(index % 4) * 0.35 + 0.4}s` }}
        />

        {/* Dynamic ground shadow that shrinks as the coin bounces up */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-1.5 w-7 h-1.5 rounded-full blur-[2px] ${shadowColor} coin-shadow`}
          style={{ animationDelay: `${(index % 6) * 0.14}s` }}
        />

        {/* Bouncing wrapper */}
        <span
          className="relative w-full h-full flex items-center justify-center coin-bounce"
          style={{ animationDelay: `${(index % 6) * 0.14}s` }}
        >
          {/* 3D Spinning double-sided Mario Coin */}
          <span
            className="relative w-full h-full block coin-spin-3d"
            style={{ animationDelay: `${(index % 7) * 0.22}s` }}
          >
            {/* FRONT COIN FACE (Minecraft stepped circle border + inner bevel) */}
            <span
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
              className={`absolute inset-0 mc-circle ${outerGradient} p-[3px] flex items-center justify-center`}
            >
              <span className={`relative w-full h-full mc-circle ${innerGradient} flex items-center justify-center`}>
                {/* Retro pixel highlight glint */}
                <span
                  aria-hidden="true"
                  className="absolute top-[14%] left-[22%] w-1.5 h-1.5 bg-white/80"
                />
                <span
                  aria-hidden="true"
                  className="absolute top-[22%] left-[15%] w-1 h-2 bg-white/55"
                />
                <span className={`relative z-10 font-mono font-black tracking-tight tabular-nums ${numColor} drop-shadow-[0_1px_0_rgba(255,255,255,0.4)]`}>
                  {dayNum}
                </span>
              </span>
            </span>

            {/* BACK COIN FACE (same upright date number so coin stays readable mid-spin!) */}
            <span
              style={{
                transform: 'rotateY(180deg)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              className={`absolute inset-0 mc-circle ${outerGradient} p-[3px] flex items-center justify-center`}
            >
              <span className={`relative w-full h-full mc-circle ${innerGradient} flex items-center justify-center`}>
                <span
                  aria-hidden="true"
                  className="absolute top-[14%] right-[22%] w-1.5 h-1.5 bg-white/80"
                />
                <span className={`relative z-10 font-mono font-black tracking-tight tabular-nums ${numColor} drop-shadow-[0_1px_0_rgba(255,255,255,0.4)]`}>
                  {dayNum}
                </span>
              </span>
            </span>
          </span>
        </span>

        {/* Multi-event pixel badge */}
        {dayEvents.length > 1 && (
          <span className="absolute -top-1.5 -right-1.5 z-20 min-w-[18px] h-[18px] px-1 bg-[#080b10] border-2 border-[#00f0ff] text-[9px] font-mono font-black text-[#00f0ff] flex items-center justify-center shadow-[0_0_8px_rgba(0,240,255,0.65)]">
            {dayEvents.length}
          </span>
        )}
      </motion.button>
    );
  }

  // --- STANDARD MINECRAFT-CIRCLE DATE TILE ---
  const shellColor = isToday
    ? 'bg-gradient-to-br from-[#6ee7b7] via-[#10b981] to-[#047857]'
    : isSelected
      ? 'bg-gradient-to-br from-white/[0.4] via-white/[0.2] to-white/[0.1]'
      : inMonth
        ? 'bg-gradient-to-br from-white/[0.18] via-white/[0.08] to-white/[0.05] group-hover:from-[#10b981]/75 group-hover:to-[#ff9900]/65'
        : 'bg-white/[0.03] group-hover:bg-white/[0.12]';

  const fillColor = isToday
    ? 'bg-[#05291c] text-[#6ee7b7] font-extrabold group-hover:bg-[#063b28]'
    : isSelected
      ? 'bg-white/[0.1] text-white font-bold'
      : inMonth
        ? 'bg-[#0e1522]/90 text-slate-200 font-bold group-hover:bg-[#162033] group-hover:text-white'
        : 'bg-[#080b10]/50 text-slate-600 font-medium group-hover:text-slate-400';

  const tileShadow = isToday
    ? 'drop-shadow(0 0 12px rgba(16,185,129,0.55))'
    : undefined;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={isSelected}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{
        duration: 0.2,
        delay: reducedMotion ? 0 : Math.min(index * 0.007, 0.18),
        ease: 'easeOut',
      }}
      whileHover={{ scale: 1.14, y: -3 }}
      whileTap={{ scale: 0.92 }}
      style={{ filter: tileShadow }}
      className={`group relative ${dimClasses} cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff9900] rounded-lg`}
    >
      <span className={`block w-full h-full mc-circle p-[2.5px] transition-colors ${shellColor}`}>
        <span className={`relative w-full h-full mc-circle flex items-center justify-center font-mono tabular-nums tracking-tight transition-colors ${fillColor}`}>
          {/* Tiny top pixel specular notch on active/in-month tiles */}
          {(inMonth || isToday || isSelected) && (
            <span
              aria-hidden="true"
              className={`absolute top-[11%] left-[25%] right-[25%] h-[2px] ${
                isSelected ? 'bg-white/60' : 'bg-white/15'
              }`}
            />
          )}
          <span className="relative z-10">{dayNum}</span>
        </span>
      </span>
    </motion.button>
  );
};

export const EventCalendarBook: React.FC<EventCalendarBookProps> = ({
  events,
  initialDateKey,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const fallbackKey = initialDateKey || '2026-01-01';
  const [todayKey, setTodayKey] = useState<string>(fallbackKey);
  const [cursorDate, setCursorDate] = useState<Date>(() => fromDateKey(fallbackKey));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [view, setView] = useState<CalendarView>('month');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [turnSeq, setTurnSeq] = useState<number>(0);

  // Sync client's real local date right after mount to avoid hydration mismatches
  useEffect(() => {
    const localKey = toDateKey(new Date());
    setTodayKey(localKey);
    if (!initialDateKey || initialDateKey !== localKey) {
      setCursorDate(fromDateKey(localKey));
    }
  }, [initialDateKey]);

  const enrichedEvents = useMemo<EventWithMeta[]>(() => {
    return events.map((event) => {
      const dateKey = parseEventDateKey(event.eventDate || event.date);
      const computedPast = Boolean(
        event.isPast || isEventPast(event.eventDate || event.date, event.isPast)
      );
      return { ...event, dateKey, computedPast };
    });
  }, [events]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventWithMeta[]>();
    for (const ev of enrichedEvents) {
      if (!ev.dateKey) continue;
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return map;
  }, [enrichedEvents]);

  const monthCells = useMemo(
    () => getMonthGridCells(cursorDate.getFullYear(), cursorDate.getMonth()),
    [cursorDate]
  );

  const weekDays = useMemo(() => {
    const ws = startOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(ws, i);
      return { date: d, key: toDateKey(d) };
    });
  }, [cursorDate]);

  const periodStats = useMemo(() => {
    const prefix = `${cursorDate.getFullYear()}-${pad2(cursorDate.getMonth() + 1)}`;
    let upcoming = 0;
    let past = 0;
    for (const ev of enrichedEvents) {
      if (ev.dateKey && ev.dateKey.startsWith(prefix)) {
        if (ev.computedPast) past += 1;
        else upcoming += 1;
      }
    }
    return { upcoming, past, total: upcoming + past };
  }, [enrichedEvents, cursorDate]);

  const selectedDateEvents = useMemo(
    () => (selectedKey ? eventsByDate.get(selectedKey) || [] : []),
    [eventsByDate, selectedKey]
  );

  const nearestEvent = useMemo(() => {
    const withKeys = enrichedEvents.filter(
      (e): e is EventWithMeta & { dateKey: string } => Boolean(e.dateKey)
    );
    if (withKeys.length === 0) return null;
    const upcoming = withKeys
      .filter((e) => !e.computedPast)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    if (upcoming.length > 0) return upcoming[0];
    return withKeys.sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
  }, [enrichedEvents]);

  const periodKey = getPeriodKey(view, cursorDate);
  const periodTitle = getPeriodTitle(view, cursorDate);

  const triggerTurn = (dir: 1 | -1) => {
    setDirection(dir);
    setTurnSeq((s) => s + 1);
  };

  const turnPage = (dir: 1 | -1) => {
    triggerTurn(dir);
    setSelectedKey(null);
    setCursorDate((prev) => {
      if (view === 'month') return addMonths(prev, dir);
      if (view === 'week') return addDays(prev, dir * 7);
      return addDays(prev, dir);
    });
  };

  const jumpToToday = () => {
    const target = fromDateKey(todayKey);
    triggerTurn(target.getTime() >= cursorDate.getTime() ? 1 : -1);
    setCursorDate(target);
    setSelectedKey(null);
  };

  const jumpToDateKey = (key: string, nextView?: CalendarView) => {
    const target = fromDateKey(key);
    triggerTurn(target.getTime() >= cursorDate.getTime() ? 1 : -1);
    setCursorDate(target);
    setSelectedKey(null);
    if (nextView) setView(nextView);
  };

  const handleSelectDate = (date: Date, key: string) => {
    if (view === 'month') {
      triggerTurn(key >= todayKey ? 1 : -1);
      setCursorDate(new Date(date.getFullYear(), date.getMonth(), date.getDate()));
      setSelectedKey(null);
      setView('day');
      return;
    }
    setSelectedKey((prev) => (prev === key ? null : key));
  };

  const handleViewChange = (nextView: CalendarView) => {
    if (nextView === view) return;
    triggerTurn(1);
    setSelectedKey(null);
    setView(nextView);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      turnPage(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      turnPage(1);
    } else if (e.key === 'Escape') {
      setSelectedKey(null);
    }
  };

  // DRAMATIC FULL-BLOCK 3D SPIRAL PAGE TURN (hinged at top edge + subtle side curl twist)
  const pageVariants: Variants = prefersReducedMotion
    ? {
        enter: { opacity: 0, y: 10 },
        center: { opacity: 1, y: 0, transition: { duration: 0.24 } },
        exit: { opacity: 0, y: -10, transition: { duration: 0.18 } },
      }
    : {
        enter: (dir: number) => ({
          rotateX: dir > 0 ? -32 : 114,
          rotateY: dir > 0 ? 10 : 12,
          scale: dir > 0 ? 0.96 : 0.93,
          opacity: dir > 0 ? 0.35 : 0.15,
          y: dir > 0 ? 14 : -12,
          zIndex: dir > 0 ? 10 : 30,
        }),
        center: (dir: number) => ({
          rotateX: 0,
          rotateY: 0,
          scale: 1,
          opacity: 1,
          y: 0,
          zIndex: 20,
          transition:
            dir > 0
              ? {
                  rotateX: { duration: 0.56, ease: [0.22, 1, 0.36, 1] },
                  rotateY: { duration: 0.54, ease: [0.22, 1, 0.36, 1] },
                  scale: { duration: 0.54, ease: [0.22, 1, 0.36, 1] },
                  y: { duration: 0.52, ease: [0.22, 1, 0.36, 1] },
                  opacity: { duration: 0.38, ease: 'easeOut' },
                }
              : {
                  // Back → Front: page drops smoothly down from over the top spiral
                  rotateX: { duration: 0.62, ease: [0.4, 0.02, 0.2, 1] },
                  rotateY: { duration: 0.6, ease: [0.4, 0.02, 0.2, 1] },
                  scale: { duration: 0.6, ease: [0.4, 0.02, 0.2, 1] },
                  y: { duration: 0.6, ease: [0.4, 0.02, 0.2, 1] },
                  opacity: { duration: 0.32, ease: 'easeOut' },
                  zIndex: { duration: 0 },
                },
        }),
        exit: (dir: number) => ({
          rotateX: dir > 0 ? 114 : -18,
          rotateY: dir > 0 ? -12 : -8,
          scale: dir > 0 ? 0.93 : 0.97,
          opacity: dir > 0 ? 0 : 0.2,
          y: dir > 0 ? -12 : 10,
          zIndex: dir > 0 ? 30 : 10,
          transition: {
            rotateX: { duration: 0.58, ease: [0.4, 0.02, 0.2, 1] },
            rotateY: { duration: 0.55, ease: [0.4, 0.02, 0.2, 1] },
            scale: { duration: 0.55, ease: [0.4, 0.02, 0.2, 1] },
            y: { duration: 0.55, ease: [0.4, 0.02, 0.2, 1] },
            opacity: { duration: dir > 0 ? 0.42 : 0.48, delay: dir > 0 ? 0.14 : 0.1, ease: 'easeIn' },
            zIndex: { duration: 0 },
          },
        }),
      };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="AWS Chapter Event Calendar"
      className="relative w-full pt-2 pb-12 px-0 outline-none focus-visible:ring-2 focus-visible:ring-[#ff9900]/40 rounded-3xl"
    >
      {/* Multi-color holographic ambient aura behind the book */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-4 top-6 bottom-6 rounded-[48px] bg-[radial-gradient(ellipse_at_20%_25%,rgba(255,153,0,0.18),transparent_55%),radial-gradient(ellipse_at_80%_20%,rgba(0,240,255,0.14),transparent_50%),radial-gradient(ellipse_at_50%_90%,rgba(168,85,247,0.18),transparent_55%)] blur-3xl"
      />

      {/* TOP FLOATING COMMAND RAIL (stays steady while the ENTIRE calendar block below flips!) */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-3 mb-5 px-3 sm:px-4 py-2.5 rounded-2xl bg-[#0c121e]/85 backdrop-blur-xl border border-white/[0.14] shadow-[0_10px_30px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden">
        {/* Subtle metallic shimmer gliding over top rail */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent bling-shimmer-bar"
        />

        {/* View Switcher Pill */}
        <div
          role="tablist"
          aria-label="Calendar view mode"
          className="relative z-10 inline-flex items-center p-1 rounded-full bg-[#06090f]/90 border border-white/[0.12] shadow-[inset_0_1px_4px_rgba(0,0,0,0.7)]"
        >
          {(
            [
              { id: 'month', label: 'MONTHLY' },
              { id: 'week', label: 'WEEKLY' },
              { id: 'day', label: 'DAILY' },
            ] as const
          ).map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleViewChange(tab.id)}
                className={`relative px-3.5 py-1.5 rounded-full text-[11px] font-mono font-bold tracking-wider transition-colors ${
                  active ? 'text-[#080b10]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="calendar-view-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#ffd266] via-[#ff9900] to-[#f97316] shadow-[0_0_18px_rgba(255,153,0,0.55)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Center Monospace Status Counter (matching `[0 upcoming sessions scheduled]` font style) */}
        <div className="relative z-10 hidden md:flex items-center gap-2 text-xs font-mono text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
          <span className="text-[#00f0ff] font-bold tabular-nums">{periodStats.upcoming}</span>
          <span>upcoming</span>
          <span className="text-slate-600">·</span>
          <span className="text-[#a855f7] font-bold tabular-nums">{periodStats.past}</span>
          <span>archived</span>
          <span className="text-slate-600">this month</span>
        </div>

        {/* Right Quick Today Jump */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.93 }}
          onClick={jumpToToday}
          className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-[#ff9900]/20 border border-white/[0.15] hover:border-[#ff9900]/65 text-[11px] font-mono font-bold tracking-wider uppercase text-slate-200 hover:text-[#ffd27a] transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
        >
          <Sparkles className="w-3 h-3 text-[#ff9900]" />
          <span>Today</span>
        </motion.button>
      </div>

      {/* Physical 3D Perspective Book Stage (NO overflow-hidden, NO backdrop-blur here!) */}
      <div className="relative mx-auto w-full" style={{ perspective: '1900px' }}>
        {/* PROTRUDING BACK PAGES AT TOP (physically animate/ripple on every page turn!) */}
        <div aria-hidden="true" className="relative z-10 flex flex-col items-center -mb-6 pointer-events-none select-none">
          {/* Deepest rear easel sheet peeking way above top spiral */}
          <motion.div
            key={`rear-far-${turnSeq}`}
            initial={
              prefersReducedMotion
                ? false
                : { y: 6, scaleX: 0.985, opacity: 0.6 }
            }
            animate={{ y: 0, scaleX: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 18 }}
            className="relative w-[88%] h-8 rounded-t-[20px] bg-gradient-to-b from-[#1e293b] via-[#121a2a] to-[#0a0f18] border-t-2 border-x border-white/[0.2] shadow-[0_-10px_28px_rgba(0,0,0,0.65)]"
          >
            {/* Subtle white edge highlight simulating stacked pages behind spiral */}
            <div className="absolute inset-x-4 top-0.5 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
            <div className="absolute top-1.5 right-6 flex items-center gap-1.5 text-[8px] font-mono tracking-[0.2em] text-slate-400/70 uppercase">
              <span className="w-1 h-1 rounded-full bg-[#ff9900]/70" />
              <span>BACK DECK · NEXT</span>
            </div>
          </motion.div>

          {/* Mid protruding flipped-back sheet with subtle curl shadow */}
          <motion.div
            key={`rear-mid-${turnSeq}`}
            initial={
              prefersReducedMotion
                ? false
                : { y: 10, scaleX: 1.01, opacity: 0.7 }
            }
            animate={{ y: 0, scaleX: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 240, damping: 20, delay: 0.04 }}
            className="relative w-[94%] h-6 -mt-4 rounded-t-[22px] bg-gradient-to-b from-[#2a364d]/90 via-[#151e30] to-[#0b1019] border-t border-x border-[#ff9900]/30 shadow-[0_-6px_18px_rgba(0,0,0,0.5)] overflow-hidden"
          >
            {/* Quick white edge flash on the protruding back page when turned */}
            {!prefersReducedMotion && turnSeq > 0 && (
              <motion.span
                key={`rear-sweep-${turnSeq}`}
                initial={{ x: direction > 0 ? '-100%' : '160%', opacity: 0.85 }}
                animate={{ x: direction > 0 ? '180%' : '-120%', opacity: 0 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
                className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            )}
          </motion.div>
        </div>

        {/* Metallic Wire-O Spiral Binding Coil Bar */}
        <SpiralBindingBar />

        {/* TOP-LEFT & TOP-RIGHT FLOATING METALLIC PAGE-TURN ARROWS */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.12, x: -3 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => turnPage(-1)}
          aria-label={`Previous ${view}`}
          title={`Previous ${view} (←)`}
          className="group absolute left-2 sm:-left-5 top-[72px] sm:top-[76px] z-50 flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#1b2436] to-[#0a0f18] hover:from-[#ffbb38] hover:to-[#d97706] border border-white/[0.22] hover:border-[#ffd27a] text-[#ffd27a] hover:text-[#080b10] transition-all shadow-[0_8px_24px_rgba(0,0,0,0.7),0_0_16px_rgba(255,153,0,0.2)]"
        >
          <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6 transition-transform group-hover:-translate-x-0.5" />
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.12, x: 3 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => turnPage(1)}
          aria-label={`Next ${view}`}
          title={`Next ${view} (→)`}
          className="group absolute right-2 sm:-right-5 top-[72px] sm:top-[76px] z-50 flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#1b2436] to-[#0a0f18] hover:from-[#ffbb38] hover:to-[#d97706] border border-white/[0.22] hover:border-[#ffd27a] text-[#ffd27a] hover:text-[#080b10] transition-all shadow-[0_8px_24px_rgba(0,0,0,0.7),0_0_16px_rgba(255,153,0,0.2)]"
        >
          <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 transition-transform group-hover:translate-x-0.5" />
        </motion.button>

        {/* FULL-BLOCK 3D FLIPPING PAGE STAGE (Header + Grid + Footer ALL turn together!) */}
        <div
          className="relative w-full"
          style={{ perspective: '1950px', transformStyle: 'preserve-3d' }}
        >
          <div className="relative min-h-[580px] sm:min-h-[680px] lg:min-h-[720px]">
            <AnimatePresence initial={false} mode="popLayout" custom={direction}>
              <motion.div
                key={`${view}-${periodKey}`}
                custom={direction}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
                style={{
                  transformOrigin: '50% 0%',
                  transformStyle: 'preserve-3d',
                }}
                className="relative w-full h-full will-change-transform"
              >
                {/* FRONT FACE — Entire Glassy Holographic Page Block */}
                <div
                  style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                  className="relative w-full min-h-[580px] sm:min-h-[680px] lg:min-h-[720px] rounded-[26px] bg-[#0b111c]/[0.86] backdrop-blur-xl border border-white/[0.18] shadow-[0_36px_72px_-18px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,153,0,0.08),inset_0_1px_0_rgba(255,255,255,0.22)] p-4 sm:p-8 flex flex-col justify-between bg-blueprint-grid overflow-hidden"
                >
                  {/* Bling corner hardware brackets */}
                  <CornerBracket pos="tl" />
                  <CornerBracket pos="tr" />
                  <CornerBracket pos="bl" />
                  <CornerBracket pos="br" />

                  {/* Glossy gradient sheen & neon rim glows */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(255,153,0,0.14),transparent_48%),radial-gradient(ellipse_at_top_right,rgba(0,240,255,0.11),transparent_46%),radial-gradient(ellipse_at_bottom_center,rgba(168,85,247,0.12),transparent_55%)]"
                  />

                  {/* Top spiral cast shadow crease */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-black/65 via-black/20 to-transparent"
                  />

                  {/* Bottom glowing bevel edge */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff9900]/65 to-transparent"
                  />

                  {/* WHITE GLOSSY GRADIENT BRUSH SWEEP ON PAGE TURN (Left→Right or Right→Left!) */}
                  {!prefersReducedMotion && turnSeq > 0 && (
                    <motion.div
                      key={`brush-${turnSeq}-${periodKey}`}
                      aria-hidden="true"
                      initial={{
                        x: direction > 0 ? '-130%' : '130%',
                        opacity: 0.95,
                      }}
                      animate={{
                        x: direction > 0 ? '145%' : '-145%',
                        opacity: 0,
                      }}
                      transition={{
                        duration: 0.68,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="pointer-events-none absolute inset-y-0 left-0 w-[68%] z-40"
                      style={{
                        background:
                          direction > 0
                            ? 'linear-gradient(108deg, transparent 0%, rgba(255,255,255,0.06) 24%, rgba(255,255,255,0.48) 48%, rgba(0,240,255,0.16) 58%, rgba(255,255,255,0.08) 76%, transparent 100%)'
                            : 'linear-gradient(252deg, transparent 0%, rgba(255,255,255,0.06) 24%, rgba(255,255,255,0.48) 48%, rgba(255,153,0,0.16) 58%, rgba(255,255,255,0.08) 76%, transparent 100%)',
                      }}
                    />
                  )}

                  {/* Subtle curling shadow wave across the page during turn */}
                  {!prefersReducedMotion && turnSeq > 0 && (
                    <motion.div
                      key={`shadow-wave-${turnSeq}-${periodKey}`}
                      aria-hidden="true"
                      initial={{ opacity: 0.45 }}
                      animate={{ opacity: 0 }}
                      transition={{ duration: 0.52, ease: 'easeOut' }}
                      className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-b from-black/55 via-transparent to-black/35"
                    />
                  )}

                  {/* INSIDE PAGE HEADER (turns WITH the entire block!) */}
                  <div className="relative z-10 flex flex-col items-center text-center pt-2 pb-4 mb-4 border-b border-white/[0.1]">
                    <h3 className="text-xl sm:text-3xl font-mono font-extrabold tracking-wider bg-gradient-to-r from-white via-[#ffe6b3] to-[#ff9900] bg-clip-text text-transparent drop-shadow-[0_2px_18px_rgba(255,153,0,0.28)]">
                      {periodTitle}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] font-mono text-slate-400">
                      <span className="text-[#00f0ff] font-bold tabular-nums">
                        {periodStats.upcoming}
                      </span>
                      <span>upcoming</span>
                      <span className="text-slate-600">//</span>
                      <span className="text-[#a855f7] font-bold tabular-nums">
                        {periodStats.past}
                      </span>
                      <span>concluded</span>
                    </div>
                  </div>

                  {/* ACTIVE VIEW BODY */}
                  <div className="relative z-10 flex-1 flex flex-col">
                    {view === 'month' && (
                      <div className="flex-1 flex flex-col justify-between gap-5">
                        <div>
                          {/* Weekday Header Strip */}
                          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-3.5">
                            {WEEKDAYS.map((day, idx) => (
                              <div
                                key={day}
                                className={`text-center text-[10px] sm:text-xs font-mono font-bold tracking-[0.18em] ${
                                  idx === 0 || idx === 6 ? 'text-[#ff9900]' : 'text-slate-400'
                                }`}
                              >
                                {day}
                              </div>
                            ))}
                          </div>

                          {/* Minecraft-Circle & Mario-Coin Date Grid */}
                          <div className="grid grid-cols-7 gap-y-3.5 gap-x-1 sm:gap-3.5 place-items-center py-1">
                            {monthCells.map((cell, idx) => {
                              const dayEvents = eventsByDate.get(cell.key) || [];
                              return (
                                <PixelDateTile
                                  key={cell.key}
                                  dayNum={cell.date.getDate()}
                                  isToday={cell.key === todayKey}
                                  isSelected={false}
                                  inMonth={cell.inMonth}
                                  dayEvents={dayEvents}
                                  size="md"
                                  index={idx}
                                  reducedMotion={prefersReducedMotion}
                                  onClick={() => handleSelectDate(cell.date, cell.key)}
                                  title={
                                    dayEvents.length > 0
                                      ? `${dayEvents.length} session${dayEvents.length > 1 ? 's' : ''}: ${dayEvents.map((e) => e.title).join(', ')} — click to open day`
                                      : `Open ${MONTHS[cell.date.getMonth()]} ${cell.date.getDate()}, ${cell.date.getFullYear()}`
                                  }
                                  ariaLabel={`${MONTHS[cell.date.getMonth()]} ${cell.date.getDate()}, ${cell.date.getFullYear()}${dayEvents.length > 0 ? `, ${dayEvents.length} event${dayEvents.length > 1 ? 's' : ''}` : ''}`}
                                />
                              );
                            })}
                          </div>
                        </div>

                        {/* Quick Dispatch Strip (no stale selection highlight in Monthly view) */}
                        <div className="rounded-2xl bg-[#070b12]/80 border border-white/[0.1] p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                              <CalendarIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              {selectedKey ? (
                                <>
                                  <span className="text-white font-bold">
                                    {(() => {
                                      const sd = fromDateKey(selectedKey);
                                      return `${FULL_WEEKDAYS[sd.getDay()]}, ${SHORT_MONTHS[sd.getMonth()]} ${sd.getDate()}, ${sd.getFullYear()}`;
                                    })()}
                                  </span>
                                  <span className="text-slate-600">//</span>
                                  <span>
                                    {selectedDateEvents.length === 0 ? (
                                      'no sessions scheduled'
                                    ) : (
                                      <>
                                        <span className="text-[#ffd27a] font-bold">
                                          {selectedDateEvents.length}
                                        </span>{' '}
                                        session{selectedDateEvents.length > 1 ? 's' : ''}
                                      </>
                                    )}
                                  </span>
                                </>
                              ) : (
                                <span>
                                  click any date or glowing coin to open its daily view
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => jumpToDateKey(todayKey, 'day')}
                            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-[11px] font-mono font-bold tracking-wider text-emerald-300 transition-colors shrink-0 uppercase"
                          >
                            <span>Open Today</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {view === 'week' && (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-7 gap-2.5">
                        {weekDays.map((day, idx) => {
                          const dayEvents = eventsByDate.get(day.key) || [];
                          const isSelected = day.key === selectedKey;
                          const isToday = day.key === todayKey;

                          return (
                            <motion.div
                              key={day.key}
                              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.28,
                                delay: prefersReducedMotion ? 0 : idx * 0.035,
                                ease: 'easeOut',
                              }}
                              className={`flex sm:flex-col items-start sm:items-stretch gap-3 sm:gap-3 p-3 sm:p-2.5 rounded-2xl border transition-colors ${
                                isToday
                                  ? 'bg-emerald-500/[0.08] border-emerald-400/40 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                                  : isSelected
                                    ? 'bg-white/[0.06] border-white/[0.22]'
                                    : 'bg-[#070b12]/65 border-white/[0.08]'
                              }`}
                            >
                              <div className="flex sm:flex-col items-center gap-2 sm:gap-2 shrink-0">
                                <span
                                  className={`text-[10px] font-mono uppercase tracking-[0.16em] font-bold ${
                                    idx === 0 || idx === 6 ? 'text-[#ff9900]' : 'text-slate-400'
                                  }`}
                                >
                                  {WEEKDAYS[idx]}
                                </span>
                                <PixelDateTile
                                  dayNum={day.date.getDate()}
                                  isToday={isToday}
                                  isSelected={isSelected}
                                  inMonth={true}
                                  dayEvents={dayEvents}
                                  size="lg"
                                  index={idx}
                                  reducedMotion={prefersReducedMotion}
                                  onClick={() => handleSelectDate(day.date, day.key)}
                                  title={`${FULL_WEEKDAYS[idx]}, ${SHORT_MONTHS[day.date.getMonth()]} ${day.date.getDate()}`}
                                  ariaLabel={`${FULL_WEEKDAYS[idx]}, ${SHORT_MONTHS[day.date.getMonth()]} ${day.date.getDate()}`}
                                />
                              </div>

                              <div className="flex-1 w-full flex flex-col gap-2 min-w-0 sm:pt-2 sm:border-t sm:border-white/[0.08]">
                                {dayEvents.length === 0 ? (
                                  <div className="flex items-center sm:justify-center h-full min-h-[38px] sm:min-h-[180px] text-[10px] font-mono text-slate-600">
                                    —
                                  </div>
                                ) : (
                                  dayEvents.map((ev) => (
                                    <Link
                                      key={ev.id}
                                      href={`/event/${ev.id}`}
                                      className={`block p-2 rounded-xl border transition-all hover:scale-[1.04] ${
                                        ev.computedPast
                                          ? 'bg-[#a855f7]/[0.14] border-[#a855f7]/45 hover:border-[#a855f7]'
                                          : 'bg-[#00f0ff]/[0.12] border-[#00f0ff]/45 hover:border-[#00f0ff]'
                                      }`}
                                    >
                                      <span
                                        className={`block text-[9px] font-mono uppercase font-bold tracking-wider mb-0.5 ${
                                          ev.computedPast ? 'text-[#d8b4fe]' : 'text-[#00f0ff]'
                                        }`}
                                      >
                                        {ev.computedPast ? 'PAST' : 'LIVE'}
                                      </span>
                                      <p className="text-[11px] font-mono font-bold text-white leading-snug line-clamp-3">
                                        {ev.title}
                                      </p>
                                      {ev.time && (
                                        <p className="text-[10px] font-mono text-slate-400 mt-1 truncate">
                                          {ev.time}
                                        </p>
                                      )}
                                    </Link>
                                  ))
                                )}
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}

                    {view === 'day' && (() => {
                      const currentDayKey = toDateKey(cursorDate);
                      const currentDayEvents = eventsByDate.get(currentDayKey) || [];
                      const isCurrentToday = currentDayKey === todayKey;
                      const currentHasUpcoming = currentDayEvents.some((e) => !e.computedPast);
                      const currentHasEvents = currentDayEvents.length > 0;

                      const dialBorder = isCurrentToday && currentHasUpcoming
                        ? 'aws-green-gold-flow'
                        : currentHasUpcoming
                          ? 'bg-gradient-to-br from-[#fff5b8] via-[#ff9900] to-[#b45309]'
                          : currentHasEvents
                            ? 'bg-gradient-to-br from-[#f5d0fe] via-[#a855f7] to-[#581c87]'
                            : isCurrentToday
                              ? 'bg-gradient-to-br from-[#6ee7b7] via-[#10b981] to-[#047857]'
                              : 'bg-gradient-to-br from-white/25 via-white/10 to-white/20';

                      const dialShadow = isCurrentToday && currentHasUpcoming
                        ? 'drop-shadow(0 0 22px rgba(16,185,129,0.5)) drop-shadow(0 0 14px rgba(255,153,0,0.45))'
                        : currentHasUpcoming
                          ? 'drop-shadow(0 0 24px rgba(255,153,0,0.45))'
                          : currentHasEvents
                            ? 'drop-shadow(0 0 22px rgba(168,85,247,0.45))'
                            : isCurrentToday
                              ? 'drop-shadow(0 0 22px rgba(16,185,129,0.45))'
                              : undefined;

                      return (
                      <div className="flex-1 flex flex-col md:flex-row gap-6 items-stretch">
                        {/* Left Hero Minecraft-Circle / Coin Date Dial */}
                        <div className="md:w-60 shrink-0 rounded-2xl bg-[#070b12]/75 border border-white/[0.1] p-6 flex flex-col items-center justify-center text-center gap-4">
                          <span className={`text-[11px] font-mono uppercase tracking-[0.25em] font-bold ${isCurrentToday ? 'text-emerald-400' : 'text-[#ff9900]'}`}>
                            {WEEKDAYS[cursorDate.getDay()]}
                          </span>
                          <motion.div
                            initial={prefersReducedMotion ? false : { scale: 0.78, rotateY: -40 }}
                            animate={{ scale: 1, rotateY: 0 }}
                            transition={{ type: 'spring', stiffness: 220, damping: 18 }}
                            style={{ filter: dialShadow }}
                            className={`w-32 h-32 mc-circle p-[4px] ${dialBorder}`}
                          >
                            <div className="w-full h-full mc-circle bg-[#0c121e] flex flex-col items-center justify-center">
                              <span className={`text-4xl font-black font-mono tabular-nums bg-clip-text text-transparent leading-none ${isCurrentToday && !currentHasUpcoming ? 'bg-gradient-to-b from-white to-emerald-400' : 'bg-gradient-to-b from-white to-[#ffd27a]'}`}>
                                {cursorDate.getDate()}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-slate-300 mt-1.5 uppercase tracking-wider">
                                {SHORT_MONTHS[cursorDate.getMonth()]} {cursorDate.getFullYear()}
                              </span>
                            </div>
                          </motion.div>
                          <div className="flex flex-col items-center gap-1.5">
                            {isCurrentToday && (
                              <span className="px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono font-bold tracking-widest text-emerald-300 uppercase">
                                TODAY
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleViewChange('month')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.1] text-[10px] font-mono text-slate-300 hover:text-white transition-colors uppercase tracking-wider"
                            >
                              <ChevronLeft className="w-3 h-3" />
                              <span>Back to Month</span>
                            </button>
                          </div>
                        </div>

                        {/* Right Agenda Panel */}
                        <div className="flex-1 flex flex-col gap-3 min-w-0 justify-center">
                          {(eventsByDate.get(toDateKey(cursorDate)) || []).length === 0 ? (
                            <div className="h-full min-h-[250px] rounded-2xl bg-[#070b12]/65 border border-dashed border-white/[0.14] p-6 flex flex-col items-center justify-center text-center gap-3">
                              <div className="w-12 h-12 mc-circle bg-white/[0.1] p-[2px] flex items-center justify-center">
                                <div className="w-full h-full mc-circle bg-[#0d1422] flex items-center justify-center text-[#00f0ff]">
                                  <CalendarIcon className="w-5 h-5" />
                                </div>
                              </div>
                              <div>
                                <p className="text-sm font-mono font-bold text-white uppercase tracking-wider">
                                  No sessions on this date
                                </p>
                                <p className="text-xs font-mono text-slate-400 mt-1.5 max-w-sm">
                                  Turn pages with the left/right arrows or jump directly to the nearest glowing coin event.
                                </p>
                              </div>
                              {nearestEvent?.dateKey && (
                                <button
                                  type="button"
                                  onClick={() => jumpToDateKey(nearestEvent.dateKey, 'day')}
                                  className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#ff9900]/20 to-[#a855f7]/20 hover:from-[#ff9900]/35 hover:to-[#a855f7]/35 border border-[#ff9900]/55 text-xs font-mono font-bold text-[#ffd27a] transition-all"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-[#00f0ff]" />
                                  <span>Jump to {nearestEvent.title}</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            (eventsByDate.get(toDateKey(cursorDate)) || []).map((ev, idx) => {
                              const online = isOnlineEvent(ev.location);
                              return (
                                <motion.div
                                  key={ev.id}
                                  initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  transition={{ delay: idx * 0.06, duration: 0.28 }}
                                >
                                  <Link
                                    href={`/event/${ev.id}`}
                                    className={`group block rounded-2xl p-4 sm:p-5 border transition-all hover:scale-[1.01] ${
                                      ev.computedPast
                                        ? 'bg-[#a855f7]/[0.1] border-[#a855f7]/40 hover:border-[#a855f7] shadow-[0_0_24px_rgba(168,85,247,0.12)]'
                                        : 'bg-[#00f0ff]/[0.08] border-[#00f0ff]/40 hover:border-[#00f0ff] shadow-[0_0_24px_rgba(0,240,255,0.12)]'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                      <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                                          ev.computedPast
                                            ? 'bg-[#a855f7]/20 border-[#a855f7]/45 text-purple-200'
                                            : 'bg-[#00f0ff]/20 border-[#00f0ff]/45 text-[#00f0ff]'
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            ev.computedPast
                                              ? 'bg-[#a855f7]'
                                              : 'bg-[#00f0ff] animate-pulse'
                                          }`}
                                        />
                                        {ev.computedPast ? `CONCLUDED · ${ev.type}` : ev.type}
                                      </span>
                                      {online && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#00f0ff]">
                                          <Video className="w-3 h-3" />
                                          ONLINE
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-start justify-between gap-3">
                                      <h4 className="text-base sm:text-lg font-mono font-extrabold text-white group-hover:text-[#ffd27a] transition-colors">
                                        {ev.title}
                                      </h4>
                                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#ffd27a] group-hover:translate-x-1 transition-all shrink-0 mt-1" />
                                    </div>
                                    {ev.description && (
                                      <p className="text-xs text-slate-400 line-clamp-2 mt-1.5 font-sans">
                                        {cleanEventDescription(ev.description)}
                                      </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-[11px] font-mono text-slate-300">
                                      {ev.time && (
                                        <span className="inline-flex items-center gap-1">
                                          <Clock className="w-3 h-3 text-[#ff9900]" />
                                          {ev.time}
                                        </span>
                                      )}
                                      {ev.location && (
                                        <span className="inline-flex items-center gap-1">
                                          <MapPin className="w-3 h-3 text-[#a855f7]" />
                                          {ev.location}
                                        </span>
                                      )}
                                      {ev.speakerName && (
                                        <span className="inline-flex items-center gap-1">
                                          <User className="w-3 h-3 text-[#00f0ff]" />
                                          {ev.speakerName}
                                        </span>
                                      )}
                                    </div>
                                  </Link>
                                </motion.div>
                              );
                            })
                          )}
                        </div>
                      </div>
                      );
                    })()}
                  </div>

                  {/* Page Footer Legend */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mt-5 pt-3 border-t border-white/[0.1] text-[10px] font-mono text-slate-400 tracking-wider uppercase">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 mc-circle bg-emerald-400 inline-block shadow-[0_0_8px_#10b981]" />
                        Today
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 mc-circle aws-green-gold-flow inline-block shadow-[0_0_8px_#10b981]" />
                        Today + Event
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 mc-circle bg-gradient-to-br from-[#fff5b8] to-[#ff9900] inline-block shadow-[0_0_8px_#ff9900]" />
                        Upcoming Coin
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-3 mc-circle bg-gradient-to-br from-[#f5d0fe] to-[#a855f7] inline-block shadow-[0_0_8px_#a855f7]" />
                        Past Coin
                      </span>
                    </div>
                    <span className="hidden sm:inline text-slate-500">
                      ← / → FLIP PAGE
                    </span>
                  </div>
                </div>

                {/* BACK FACE — Glossy Carbon Underside Shown During Over-the-Top Flip */}
                {!prefersReducedMotion && (
                  <div
                    aria-hidden="true"
                    style={{
                      transform: 'rotateX(180deg)',
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                    }}
                    className="pointer-events-none absolute inset-0 rounded-[26px] bg-gradient-to-b from-[#162033] via-[#0d1422] to-[#06090f] border border-white/[0.18] shadow-[inset_0_0_80px_rgba(0,0,0,0.9)] flex flex-col items-center justify-center gap-2 overflow-hidden"
                  >
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,153,0,0.12),transparent_65%)]" />
                    <span className="relative z-10 font-mono text-sm font-bold tracking-[0.4em] uppercase text-white/35">
                      AWS SBG @ SSPU
                    </span>
                    <span className="relative z-10 font-mono text-[10px] tracking-[0.3em] uppercase text-[#ff9900]/45">
                      ap-south-1 // spiral deck
                    </span>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Thick Stacked Paper Pad Edges Underneath the Book */}
        <div
          aria-hidden="true"
          className="pointer-events-none mx-auto w-[96.5%] h-3 -mt-1 rounded-b-[22px] bg-gradient-to-r from-[#0a0f18] via-[#131b2c] to-[#0a0f18] border-x border-b border-white/[0.12] shadow-lg"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none mx-auto w-[93%] h-2.5 -mt-0.5 rounded-b-[20px] bg-gradient-to-r from-[#070a10] via-[#0e1522] to-[#070a10] border-x border-b border-white/[0.08]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none mx-auto w-[89%] h-2 -mt-0.5 rounded-b-[18px] bg-[#06080d] border-x border-b border-white/[0.05]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none mx-auto w-[86%] h-6 mt-1 rounded-full bg-black/75 blur-xl"
        />
      </div>
    </div>
  );
};
