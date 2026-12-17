"use client";

import type { ReactNode } from "react";

import { NavigationProgress } from "@/components/navigation-progress";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { VirtualKeyboardObserver } from "@/components/virtual-keyboard-observer";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
    >
      <NavigationProgress />
      <VirtualKeyboardObserver />
      {children}
      <Toaster position="top-center" />
    </ThemeProvider>
  );
}
