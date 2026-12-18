"use client";

import { useLocale } from "next-intl";
import { lazy, Suspense, useState, type ComponentProps } from "react";

import type { Calendar } from "./calendar";

const loadCalendar = () => import("./calendar").then((mod) => ({ default: mod.Calendar }));

const CalendarOnDemand = lazy(loadCalendar);

/** Starts downloading the calendar early, e.g. when the pointer reaches the button that opens it. */
export function preloadCalendar() {
  void loadCalendar();
}

/** Week rows the calendar draws for a month. `weekStartsOn`: 0 is Sunday, 1 is Monday. */
function countWeekRows(year: number, monthIndex: number, weekStartsOn: 0 | 1): number {
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() - weekStartsOn + 7) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  return Math.ceil((firstWeekday + days) / 7);
}

/** Empty box the size of the calendar that is loading, so the popover does not resize. */
function CalendarPlaceholder({ month, numberOfMonths }: { month?: Date; numberOfMonths: number }) {
  const [today] = useState(() => new Date());
  // As in `Calendar`: weeks start on Monday in Polish and on Sunday in English.
  const weekStartsOn = useLocale() === "pl" ? 1 : 0;
  const start = month ?? today;
  const weekRows = Math.max(
    ...Array.from({ length: numberOfMonths }, (_, index) =>
      countWeekRows(start.getFullYear(), start.getMonth() + index, weekStartsOn),
    ),
  );

  return (
    <div
      aria-hidden
      style={{
        // Padding, month name, gap and weekday names, then 2.5rem per week row.
        minHeight: `${5.7 + weekRows * 2.5}rem`,
        // Seven 2rem days per month, 1rem between months, padding.
        minWidth: `${numberOfMonths * 15 + 0.5}rem`,
      }}
    />
  );
}

/**
 * `Calendar` (react-day-picker and date-fns) loaded the first time it renders. Use it where the
 * calendar only shows inside a popover, so its code is not part of the page's first load.
 */
export function LazyCalendar(props: ComponentProps<typeof Calendar>) {
  return (
    <Suspense
      fallback={
        <CalendarPlaceholder
          month={props.month ?? props.defaultMonth}
          numberOfMonths={props.numberOfMonths ?? 1}
        />
      }
    >
      <CalendarOnDemand {...props} />
    </Suspense>
  );
}
