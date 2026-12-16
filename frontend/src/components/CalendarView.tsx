import { useEffect, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { api } from "../api/client";
import {
  formatLKR,
  type AnalyticsSummary,
  type Bill,
  type CalendarDayInfo,
  type CategoryItem,
  type SheetStatus,
} from "../types/bill";
import { WebSheet } from "./WebSheet";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface CalendarViewProps {
  bills: Bill[];
  categories: CategoryItem[];
  analytics: AnalyticsSummary | null;
  sheetStatus: SheetStatus | null;
  loading: boolean;
  selectedYear: number;
  selectedMonth: number;
  selectedDay: string | null;
  categoryFilter: string;
  statusFilter: string;
  searchQuery: string;
  onYearMonthChange: (year: number, month: number) => void;
  onDaySelect: (dayIso: string | null) => void;
  onCategoryChange: (cat: string) => void;
  onStatusChange: (status: string) => void;
  onSearchChange: (q: string) => void;
  onInlineUpdate: (id: number, patch: Record<string, unknown>) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onGoToUpdate: () => void;
  onOpenCategories: () => void;
}

export function CalendarView({
  bills,
  categories,
  analytics,
  sheetStatus,
  loading,
  selectedYear,
  selectedMonth,
  selectedDay,
  categoryFilter,
  statusFilter,
  searchQuery,
  onYearMonthChange,
  onDaySelect,
  onCategoryChange,
  onStatusChange,
  onSearchChange,
  onInlineUpdate,
  onDelete,
  onGoToUpdate,
  onOpenCategories,
}: CalendarViewProps) {
  const [daySummary, setDaySummary] = useState<Record<string, CalendarDayInfo>>({});

  useEffect(() => {
    api
      .getCalendarMonth(selectedYear, selectedMonth, categoryFilter, statusFilter)
      .then((res) => setDaySummary(res.days || {}))
      .catch(() => setDaySummary({}));
  }, [selectedYear, selectedMonth, categoryFilter, statusFilter, bills.length]);

  const firstWeekday = new Date(selectedYear, selectedMonth - 1, 1).getDay();
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();

  const handlePrevMonth = () => {
    onDaySelect(null);
    if (selectedMonth === 1) onYearMonthChange(selectedYear - 1, 12);
    else onYearMonthChange(selectedYear, selectedMonth - 1);
  };

  const handleNextMonth = () => {
    onDaySelect(null);
    if (selectedMonth === 12) onYearMonthChange(selectedYear + 1, 1);
    else onYearMonthChange(selectedYear, selectedMonth + 1);
  };

  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="space-y-5">
      {/* Interactive Month Calendar Card */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-bold text-primary-theme">
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear} — Select a Day to Filter Bills
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {selectedDay && (
              <button
                type="button"
                onClick={() => onDaySelect(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-peach text-xs cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Showing {selectedDay} · Show All Month
              </button>
            )}
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg surface-panel hover:opacity-80 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg surface-panel hover:opacity-80 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] font-bold text-muted-theme">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">
              <span className="sm:hidden">{w[0]}</span>
              <span className="hidden sm:inline">{w}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((dayNum, idx) => {
            if (dayNum === null) {
              return <div key={`empty-${idx}`} className="h-12 sm:h-16 rounded-xl opacity-30" />;
            }
            const iso = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
            const info = daySummary[iso];
            const isSelected = selectedDay === iso;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => onDaySelect(isSelected ? null : iso)}
                className={`h-12 sm:h-16 rounded-lg sm:rounded-xl p-1.5 sm:p-2 text-left flex flex-col justify-between transition cursor-pointer border ${
                  isSelected
                    ? "bg-[#84f936] text-[#111827] border-[#4ade80] shadow-sm font-bold"
                    : info
                    ? "surface-panel border-emerald-400/60 hover:border-emerald-500"
                    : "surface-card hover:opacity-80"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[11px] sm:text-xs font-bold">{dayNum}</span>
                  {info && (
                    <span
                      className={`text-[9px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.5 rounded-full ${
                        isSelected
                          ? "bg-black/15 text-[#111827]"
                          : "badge-emerald"
                      }`}
                    >
                      {info.count}
                    </span>
                  )}
                </div>
                {info && (
                  <div className="hidden sm:block text-[10px] font-mono truncate opacity-90">
                    {formatLKR(info.total_lkr)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filtered Web Sheet for Selected Day / Month */}
      <WebSheet
        bills={bills}
        categories={categories}
        analytics={analytics}
        sheetStatus={sheetStatus}
        loading={loading}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        selectedDay={selectedDay}
        categoryFilter={categoryFilter}
        statusFilter={statusFilter}
        searchQuery={searchQuery}
        onYearChange={(y) => {
          onDaySelect(null);
          onYearMonthChange(y, selectedMonth);
        }}
        onMonthChange={(m) => {
          onDaySelect(null);
          if (m !== null) onYearMonthChange(selectedYear, m);
        }}
        onCategoryChange={onCategoryChange}
        onStatusChange={onStatusChange}
        onSearchChange={onSearchChange}
        onInlineUpdate={onInlineUpdate}
        onDelete={onDelete}
        onOpenUpload={onGoToUpdate}
        onOpenCategories={onOpenCategories}
      />
    </div>
  );
}
