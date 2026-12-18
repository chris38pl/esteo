"use client";

import { UserButton } from "@clerk/nextjs";

import { cn } from "@/lib/utils";

/** Fixed size (avatar + padding + border) so Clerk mounting the button moves nothing next to it. */
export function MarketingUserAvatarButton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex size-[38px] shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/50 p-0.5 sm:size-[42px]",
        className,
      )}
    >
      <UserButton
        appearance={{
          elements: {
            avatarBox: "size-8 sm:size-9",
          },
        }}
      />
    </div>
  );
}
