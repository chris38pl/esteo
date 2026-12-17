"use client";

import { useEffect } from "react";

import { startVirtualKeyboardObserver } from "@/lib/virtual-keyboard";

/** Publishes the on-screen keyboard state for the whole app. Mounted once in `Providers`. */
export function VirtualKeyboardObserver() {
  useEffect(() => startVirtualKeyboardObserver(), []);
  return null;
}
