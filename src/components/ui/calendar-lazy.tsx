"use client";

import dynamic from "next/dynamic";

const loadCalendar = () => import("./calendar").then((mod) => mod.Calendar);

/** Starts downloading the calendar early, e.g. when the pointer reaches the button that opens it. */
export function preloadCalendar() {
  void loadCalendar();
}

/**
 * `Calendar` (react-day-picker and date-fns) loaded the first time it renders. Use it where the
 * calendar only shows inside a popover, so its code is not part of the page's first load.
 */
export const LazyCalendar = dynamic(loadCalendar, {
  loading: () => <div aria-hidden className="min-h-[17rem] min-w-[15.5rem]" />,
});
