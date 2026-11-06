'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  AlarmClock,
  ChevronLeft,
  ChevronRight,
  Check,
  ArrowRight,
} from 'lucide-react';

// ─── Native Date Helpers (Zero-dependency & High Performance) ────────────────

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** Pad number with leading zero */
const pad = (n: number) => String(n).padStart(2, '0');

/** Formats Date into YYYY-MM-DDTHH:mm string for inputs/API */
export function toIsoLocal(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parses YYYY-MM-DDTHH:mm or ISO string into a Date, defaulting to now if invalid */
export function parseLocalInput(str?: string | null): Date {
  if (!str) return new Date();
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/** Human friendly display: "Nov 6, 2026, 07:30 PM" */
export function formatFriendlyDateTime(str?: string | null): string {
  if (!str) return 'Select date & time';
  const d = parseLocalInput(str);
  const month = MONTH_NAMES[d.getMonth()]?.slice(0, 3);
  const day = d.getDate();
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = pad(d.getMinutes());
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${month} ${day}, ${year}, ${pad(hours)}:${minutes} ${ampm}`;
}

/** Format time only: "07:30 PM" */
export function formatFriendlyTime(hours24: number, minutes: number): string {
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const h = hours24 % 12 || 12;
  return `${pad(h)}:${pad(minutes)} ${ampm}`;
}

// ─── Small Calendar Component ────────────────────────────────────────────────

interface SmallCalendarProps {
  selectedDate: Date;
  onSelectDate: (newDate: Date) => void;
  minDate?: Date;
  title?: string;
}

function SmallCalendar({ selectedDate, onSelectDate, minDate, title }: SmallCalendarProps) {
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  useEffect(() => {
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [selectedDate]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const setToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    const next = new Date(selectedDate);
    next.setFullYear(now.getFullYear(), now.getMonth(), now.getDate());
    onSelectDate(next);
  };

  // Build grid
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const days = useMemo(() => {
    const result: Array<{
      day: number;
      isCurrentMonth: boolean;
      date: Date;
      isToday: boolean;
      isSelected: boolean;
      isDisabled: boolean;
    }> = [];

    const today = new Date();
    const isSameDay = (d1: Date, d2: Date) =>
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate();

    // Previous month padding
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const date = new Date(viewYear, viewMonth - 1, d);
      result.push({
        day: d,
        isCurrentMonth: false,
        date,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        isDisabled: Boolean(minDate && date < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())),
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(viewYear, viewMonth, d);
      result.push({
        day: d,
        isCurrentMonth: true,
        date,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        isDisabled: Boolean(minDate && date < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())),
      });
    }

    // Next month padding to fill 35 or 42 cells
    const remaining = 42 - result.length;
    for (let d = 1; d <= remaining; d++) {
      const date = new Date(viewYear, viewMonth + 1, d);
      result.push({
        day: d,
        isCurrentMonth: false,
        date,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        isDisabled: Boolean(minDate && date < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())),
      });
    }

    return result;
  }, [viewYear, viewMonth, daysInMonth, firstDayIndex, daysInPrevMonth, selectedDate, minDate]);

  const handleDayClick = (cellDate: Date, disabled: boolean) => {
    if (disabled) return;
    const next = new Date(selectedDate);
    next.setFullYear(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate());
    onSelectDate(next);
  };

  const applyPreset = (daysFromNow: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    const next = new Date(selectedDate);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    onSelectDate(next);
  };

  return (
    <div className="space-y-3 p-3 select-none">
      {/* Title & Today Pill */}
      <div className="flex items-center justify-between text-xs font-mono">
        <span className="text-slate-300 font-semibold flex items-center gap-1.5">
          <CalendarIcon className="size-3.5 text-emerald-400" />
          {title || 'Pick Date'}
        </span>
        <button
          type="button"
          onClick={setToday}
          className="px-2 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] transition-colors"
        >
          Today
        </button>
      </div>

      {/* Month & Year Navigation */}
      <div className="flex items-center justify-between bg-slate-900/80 px-2 py-1.5 rounded-lg border border-slate-800">
        <button
          type="button"
          onClick={prevMonth}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          aria-label="Previous month"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-xs font-mono font-bold text-white">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          aria-label="Next month"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1 text-[10px] font-mono">
        <button
          type="button"
          onClick={() => applyPreset(0)}
          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => applyPreset(1)}
          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => applyPreset(2)}
          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
        >
          +2 Days
        </button>
        <button
          type="button"
          onClick={() => applyPreset(7)}
          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
        >
          +1 Week
        </button>
      </div>

      {/* Day Headers */}
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono text-slate-500 font-semibold">
        {DAY_NAMES.map((d) => (
          <div key={d} className="py-0.5">
            {d}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 text-xs font-mono">
        {days.map((item, idx) => {
          return (
            <button
              key={`${item.day}-${idx}`}
              type="button"
              disabled={item.isDisabled}
              onClick={() => handleDayClick(item.date, item.isDisabled)}
              className={`h-8 w-full rounded flex items-center justify-center font-medium transition-all ${
                item.isSelected
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20 scale-105'
                  : item.isToday
                  ? 'border border-emerald-400 text-emerald-400 hover:bg-emerald-500/10'
                  : item.isCurrentMonth
                  ? 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  : 'text-slate-600 hover:bg-slate-900'
              } ${item.isDisabled ? 'opacity-30 cursor-not-allowed hover:bg-transparent' : 'cursor-pointer'}`}
            >
              {item.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Clock-like Alarm Time Setter ────────────────────────────────────────────

interface ClockTimeSetterProps {
  selectedDate: Date;
  onChangeTime: (newDate: Date) => void;
  title?: string;
  onConfirmStep?: () => void;
}

function ClockTimeSetter({ selectedDate, onChangeTime, title, onConfirmStep }: ClockTimeSetterProps) {
  const currentHours = selectedDate.getHours();
  const currentMinutes = selectedDate.getMinutes();

  const isPm = currentHours >= 12;
  const displayHours = currentHours % 12 || 12;

  const setHours = (h12: number, pm: boolean) => {
    const next = new Date(selectedDate);
    let h24 = h12 % 12;
    if (pm) h24 += 12;
    next.setHours(h24);
    onChangeTime(next);
  };

  const setMinutes = (m: number) => {
    const next = new Date(selectedDate);
    next.setMinutes(m);
    onChangeTime(next);
  };

  const toggleAmpm = (targetPm: boolean) => {
    const next = new Date(selectedDate);
    let h = next.getHours();
    if (targetPm && h < 12) h += 12;
    if (!targetPm && h >= 12) h -= 12;
    next.setHours(h);
    onChangeTime(next);
  };

  const setPresetTime = (h24: number, m: number) => {
    const next = new Date(selectedDate);
    next.setHours(h24, m, 0, 0);
    onChangeTime(next);
  };

  const setToCurrentTime = () => {
    const now = new Date();
    const next = new Date(selectedDate);
    next.setHours(now.getHours(), now.getMinutes(), 0, 0);
    onChangeTime(next);
  };

  const hoursList = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const minutesList = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  return (
    <div className="space-y-4 p-3 select-none">
      {/* Alarm Header */}
      <div className="flex items-center justify-between text-xs font-mono">
        <span className="text-slate-300 font-semibold flex items-center gap-1.5">
          <AlarmClock className="size-4 text-emerald-400" />
          {title || 'Set Alarm / Time'}
        </span>
        <button
          type="button"
          onClick={setToCurrentTime}
          className="px-2 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] transition-colors"
        >
          Current Time
        </button>
      </div>

      {/* Alarm Digital LED Display */}
      <div className="flex items-center justify-center gap-2 bg-slate-950 p-4 rounded-xl border border-slate-800 shadow-inner">
        <div className="text-3xl font-mono font-extrabold text-white tracking-wider bg-slate-900/80 px-3 py-1.5 rounded-lg border border-slate-700/60 shadow">
          {pad(displayHours)}
        </div>
        <span className="text-2xl font-mono font-bold text-emerald-400 animate-pulse">:</span>
        <div className="text-3xl font-mono font-extrabold text-white tracking-wider bg-slate-900/80 px-3 py-1.5 rounded-lg border border-slate-700/60 shadow">
          {pad(currentMinutes)}
        </div>
        <div className="flex flex-col gap-1 ml-2">
          <button
            type="button"
            onClick={() => toggleAmpm(false)}
            className={`px-2 py-1 text-xs font-mono font-bold rounded transition-colors ${
              !isPm
                ? 'bg-emerald-500 text-slate-950 shadow-md'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            AM
          </button>
          <button
            type="button"
            onClick={() => toggleAmpm(true)}
            className={`px-2 py-1 text-xs font-mono font-bold rounded transition-colors ${
              isPm
                ? 'bg-emerald-500 text-slate-950 shadow-md'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            PM
          </button>
        </div>
      </div>

      {/* Quick Time Presets */}
      <div className="space-y-1">
        <span className="text-[10px] uppercase font-mono text-slate-500 block">Quick Alarm Presets:</span>
        <div className="flex flex-wrap gap-1 text-[11px] font-mono">
          <button
            type="button"
            onClick={() => setPresetTime(9, 0)}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
          >
            09:00 AM
          </button>
          <button
            type="button"
            onClick={() => setPresetTime(12, 0)}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
          >
            12:00 PM
          </button>
          <button
            type="button"
            onClick={() => setPresetTime(18, 0)}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
          >
            06:00 PM
          </button>
          <button
            type="button"
            onClick={() => setPresetTime(23, 59)}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
          >
            11:59 PM (Midnight)
          </button>
        </div>
      </div>

      {/* Hour Clock Buttons */}
      <div className="space-y-1">
        <span className="text-[10px] uppercase font-mono text-slate-500 block">Select Hour:</span>
        <div className="grid grid-cols-6 gap-1 text-xs font-mono">
          {hoursList.map((h) => {
            const isSelected = displayHours === h;
            return (
              <button
                key={h}
                type="button"
                onClick={() => setHours(h, isPm)}
                className={`py-1.5 rounded transition-all font-medium ${
                  isSelected
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800/80'
                }`}
              >
                {h}
              </button>
            );
          })}
        </div>
      </div>

      {/* Minute Buttons */}
      <div className="space-y-1">
        <span className="text-[10px] uppercase font-mono text-slate-500 block">Select Minute:</span>
        <div className="grid grid-cols-6 gap-1 text-xs font-mono">
          {minutesList.map((m) => {
            const isSelected = Math.abs(currentMinutes - m) <= 2;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMinutes(m);
                  if (onConfirmStep) onConfirmStep();
                }}
                className={`py-1.5 rounded transition-all font-medium ${
                  isSelected
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800/80'
                }`}
              >
                :{pad(m)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Paired Range Date & Time Picker (Starts At → Ends At) ───────────────────
// Automatically opens first for Start, and upon finishing Start, automatically opens for End!

export interface DateTimeRangePickerProps {
  startValue?: string | null;
  endValue?: string | null;
  onStartChange: (isoLocal: string) => void;
  onEndChange: (isoLocal: string) => void;
  startLabel?: string;
  endLabel?: string;
  required?: boolean;
  className?: string;
}

export function DateTimeRangePicker({
  startValue,
  endValue,
  onStartChange,
  onEndChange,
  startLabel = 'Starts at',
  endLabel = 'Ends at',
  required = false,
  className = '',
}: DateTimeRangePickerProps) {
  // By default, date and time must be current
  const [startDate, setStartDate] = useState<Date>(() => {
    return startValue ? parseLocalInput(startValue) : new Date();
  });

  const [endDate, setEndDate] = useState<Date>(() => {
    if (endValue) return parseLocalInput(endValue);
    // default end date is 2 hours after start
    const end = new Date(startDate);
    end.setHours(end.getHours() + 2);
    return end;
  });

  // Step 1: Start Date, Step 2: Start Time, Step 3: End Date, Step 4: End Time
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync state if props change externally
  useEffect(() => {
    if (startValue) setStartDate(parseLocalInput(startValue));
  }, [startValue]);

  useEffect(() => {
    if (endValue) setEndDate(parseLocalInput(endValue));
  }, [endValue]);

  // Click outside to close
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  // Auto-flow transitions
  const handleStartDateSelected = (newDate: Date) => {
    setStartDate(newDate);
    onStartChange(toIsoLocal(newDate));

    // If endDate is before newDate, advance endDate to newDate + 2 hours
    if (endDate <= newDate) {
      const advancedEnd = new Date(newDate);
      advancedEnd.setHours(advancedEnd.getHours() + 2);
      setEndDate(advancedEnd);
      onEndChange(toIsoLocal(advancedEnd));
    }

    // Auto advance to Step 2: Start Time
    setStep(2);
  };

  const handleStartTimeSelected = (newDate: Date) => {
    setStartDate(newDate);
    onStartChange(toIsoLocal(newDate));

    if (endDate <= newDate) {
      const advancedEnd = new Date(newDate);
      advancedEnd.setHours(advancedEnd.getHours() + 2);
      setEndDate(advancedEnd);
      onEndChange(toIsoLocal(advancedEnd));
    }
  };

  const handleAdvanceToEndDate = () => {
    // Finished Start at! Automatically opens for End at (Step 3: End Date)
    setStep(3);
  };

  const handleEndDateSelected = (newDate: Date) => {
    setEndDate(newDate);
    onEndChange(toIsoLocal(newDate));

    // Auto advance to Step 4: End Time
    setStep(4);
  };

  const handleEndTimeSelected = (newDate: Date) => {
    setEndDate(newDate);
    onEndChange(toIsoLocal(newDate));
  };

  const handleComplete = () => {
    onStartChange(toIsoLocal(startDate));
    onEndChange(toIsoLocal(endDate));
    setIsOpen(false);
  };

  const openAtStep = (targetStep: 1 | 2 | 3 | 4) => {
    setStep(targetStep);
    setIsOpen(true);
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* Dual Trigger Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Start Button */}
        <div>
          <label className="text-xs font-mono text-slate-300 block mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CalendarIcon className="size-3.5 text-emerald-400" />
              {startLabel} {required && <span className="text-red-400">*</span>}
            </span>
            <span className="text-[10px] text-emerald-400/80 font-mono">1. Opens First</span>
          </label>
          <button
            type="button"
            onClick={() => openAtStep(1)}
            className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-emerald-500/50 text-left text-xs font-mono text-white flex items-center justify-between group transition-colors shadow-sm"
          >
            <span className="truncate">{formatFriendlyDateTime(startValue || toIsoLocal(startDate))}</span>
            <span className="flex items-center gap-1 text-slate-500 group-hover:text-emerald-400">
              <Clock className="size-3.5" />
            </span>
          </button>
        </div>

        {/* End Button */}
        <div>
          <label className="text-xs font-mono text-slate-300 block mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <AlarmClock className="size-3.5 text-sky-400" />
              {endLabel} {required && <span className="text-red-400">*</span>}
            </span>
            <span className="text-[10px] text-sky-400/80 font-mono">2. Opens After Start</span>
          </label>
          <button
            type="button"
            onClick={() => openAtStep(3)}
            className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-sky-500/50 text-left text-xs font-mono text-white flex items-center justify-between group transition-colors shadow-sm"
          >
            <span className="truncate">{formatFriendlyDateTime(endValue || toIsoLocal(endDate))}</span>
            <span className="flex items-center gap-1 text-slate-500 group-hover:text-sky-400">
              <AlarmClock className="size-3.5" />
            </span>
          </button>
        </div>
      </div>

      {/* Popover Card */}
      {isOpen && (
        <div className="absolute z-50 mt-2 left-0 sm:left-auto right-0 sm:right-auto w-full sm:w-[380px] bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150">
          {/* Stepper Navigation Header */}
          <div className="bg-slate-900 border-b border-slate-800 p-2.5">
            <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`py-1 rounded font-semibold transition-all ${
                  step === 1
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                1. Start Date
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`py-1 rounded font-semibold transition-all ${
                  step === 2
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                2. Start Time
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className={`py-1 rounded font-semibold transition-all ${
                  step === 3
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                3. End Date
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className={`py-1 rounded font-semibold transition-all ${
                  step === 4
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                4. End Time
              </button>
            </div>
          </div>

          {/* Step 1: Start Date (Small Calendar) */}
          {step === 1 && (
            <div>
              <SmallCalendar
                selectedDate={startDate}
                onSelectDate={handleStartDateSelected}
                title="Step 1: Pick Start Date"
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-400">
                  Selecting a day auto-opens Start Time.
                </span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1 transition-colors"
                >
                  Next: Time <ArrowRight className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Start Time (Alarm Clock) */}
          {step === 2 && (
            <div>
              <ClockTimeSetter
                selectedDate={startDate}
                onChangeTime={handleStartTimeSelected}
                title="Step 2: Set Start Time (Alarm)"
                onConfirmStep={handleAdvanceToEndDate}
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-mono text-slate-400 hover:text-white"
                >
                  ← Back to Start Date
                </button>
                <button
                  type="button"
                  onClick={handleAdvanceToEndDate}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 transition-colors"
                >
                  Auto-Open End Date <ArrowRight className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: End Date (Small Calendar) */}
          {step === 3 && (
            <div>
              <SmallCalendar
                selectedDate={endDate}
                onSelectDate={handleEndDateSelected}
                minDate={startDate}
                title="Step 3: Pick End Date"
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-mono text-slate-400 hover:text-white"
                >
                  ← Back to Start Time
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1 transition-colors"
                >
                  Next: End Time <ArrowRight className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Step 4: End Time (Alarm Clock) */}
          {step === 4 && (
            <div>
              <ClockTimeSetter
                selectedDate={endDate}
                onChangeTime={handleEndTimeSelected}
                title="Step 4: Set End Time (Alarm)"
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-mono text-slate-400 hover:text-white"
                >
                  ← Back to End Date
                </button>
                <button
                  type="button"
                  onClick={handleComplete}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 transition-colors shadow-lg"
                >
                  <Check className="size-4" /> Save Schedule
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Standalone Single DateTimePicker Component ──────────────────────────────

export interface DateTimePickerProps {
  value?: string | null;
  onChange: (isoLocal: string) => void;
  label?: string;
  minDate?: Date;
  required?: boolean;
  className?: string;
}

export function DateTimePicker({
  value,
  onChange,
  label = 'Date & Time',
  minDate,
  required = false,
  className = '',
}: DateTimePickerProps) {
  // By default, date and time must be current
  const [currentDate, setCurrentDate] = useState<Date>(() => {
    return value ? parseLocalInput(value) : new Date();
  });

  const [tab, setTab] = useState<'calendar' | 'clock'>('calendar');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) setCurrentDate(parseLocalInput(value));
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleDateSelected = (newDate: Date) => {
    setCurrentDate(newDate);
    onChange(toIsoLocal(newDate));
    // Auto switch to clock like alarm
    setTab('clock');
  };

  const handleTimeSelected = (newDate: Date) => {
    setCurrentDate(newDate);
    onChange(toIsoLocal(newDate));
  };

  const handleDone = () => {
    onChange(toIsoLocal(currentDate));
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label className="text-xs font-mono text-slate-300 block mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <CalendarIcon className="size-3.5 text-emerald-400" />
            {label} {required && <span className="text-red-400">*</span>}
          </span>
          <span className="text-[10px] text-slate-500 font-mono">Calendar &amp; Alarm</span>
        </label>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-emerald-500/50 text-left text-xs font-mono text-white flex items-center justify-between group transition-colors shadow-sm"
      >
        <span className="truncate">{formatFriendlyDateTime(value || toIsoLocal(currentDate))}</span>
        <span className="flex items-center gap-1.5 text-slate-500 group-hover:text-emerald-400">
          <Clock className="size-3.5" />
        </span>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-2 left-0 w-full sm:w-[350px] bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150">
          {/* Tabs: Calendar Date | Clock Time */}
          <div className="bg-slate-900 border-b border-slate-800 p-2">
            <div className="grid grid-cols-2 gap-1 text-center font-mono text-xs">
              <button
                type="button"
                onClick={() => setTab('calendar')}
                className={`py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'calendar'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <CalendarIcon className="size-3.5" /> Calendar Date
              </button>
              <button
                type="button"
                onClick={() => setTab('clock')}
                className={`py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'clock'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <AlarmClock className="size-3.5" /> Clock Alarm
              </button>
            </div>
          </div>

          {tab === 'calendar' ? (
            <div>
              <SmallCalendar
                selectedDate={currentDate}
                onSelectDate={handleDateSelected}
                minDate={minDate}
                title="Select Calendar Date"
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-400">Auto-advances to clock</span>
                <button
                  type="button"
                  onClick={() => setTab('clock')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1"
                >
                  Next: Clock <ArrowRight className="size-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div>
              <ClockTimeSetter
                selectedDate={currentDate}
                onChangeTime={handleTimeSelected}
                title="Set Alarm / Time"
              />
              <div className="p-3 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setTab('calendar')}
                  className="text-xs font-mono text-slate-400 hover:text-white"
                >
                  ← Calendar
                </button>
                <button
                  type="button"
                  onClick={handleDone}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1 shadow"
                >
                  <Check className="size-3.5" /> Apply
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

