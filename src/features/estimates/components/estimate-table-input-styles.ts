/** Borderless table cell inputs (line items + section titles). */
export const estimateFlatInputClassName =
  "h-8 min-w-0 rounded-none border-0! bg-transparent! px-1 text-sm shadow-none! hover:bg-transparent focus-visible:border-0! focus-visible:ring-1! focus-visible:ring-inset focus-visible:ring-primary/45! dark:border-0! dark:bg-transparent! dark:shadow-none! dark:hover:bg-transparent dark:focus-visible:border-0! dark:focus-visible:ring-primary/55!";

/**
 * Column widths of the estimate items table. The table follows its own width
 * (container `items`), not the window, because the sidebar and the AI panel take
 * part of the window. Below the full width it hides the net value column (the
 * section rows and the summary still show net totals) and tightens the others,
 * so every column and the row menu stay on screen.
 */
export const estimateItemsColumnClassNames = {
  basic: {
    table: "min-w-[42rem] @min-[56rem]/items:min-w-[55rem]",
    position: "w-11 @min-[56rem]/items:w-14",
    name: "min-w-[10rem] @min-[56rem]/items:min-w-[12rem]",
    unit: "w-14 @min-[56rem]/items:w-20",
    unitShortLabel: "no-underline @min-[56rem]/items:hidden",
    unitFullLabel: "hidden @min-[56rem]/items:inline",
    quantity: "w-16 @min-[56rem]/items:w-20",
    price: "w-[5.5rem] @min-[56rem]/items:w-28",
    net: "hidden w-28 @min-[56rem]/items:table-cell",
    vat: "w-12 @min-[56rem]/items:w-16",
    gross: "w-[6.5rem] @min-[56rem]/items:w-28",
  },
  advanced: {
    table: "min-w-[48rem] @min-[64rem]/items:min-w-[62.5rem]",
    position: "w-11 @min-[64rem]/items:w-14",
    name: "min-w-[10rem] @min-[64rem]/items:min-w-[12rem]",
    unit: "w-14 @min-[64rem]/items:w-20",
    unitShortLabel: "no-underline @min-[64rem]/items:hidden",
    unitFullLabel: "hidden @min-[64rem]/items:inline",
    quantity: "w-16 @min-[64rem]/items:w-20",
    price: "w-[5.5rem] @min-[64rem]/items:w-28",
    net: "hidden w-28 @min-[64rem]/items:table-cell",
    vat: "w-12 @min-[64rem]/items:w-16",
    gross: "w-[6.5rem] @min-[64rem]/items:w-28",
  },
} as const;

export type EstimateItemsColumnClassNames =
  (typeof estimateItemsColumnClassNames)[keyof typeof estimateItemsColumnClassNames];

/**
 * Row menu button: shown on hover with a mouse, but always visible on touch
 * screens and whenever the row has keyboard focus, so it can be found at all.
 */
export const estimateRowMenuButtonClassName =
  "size-8 rounded-md opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100!";

/**
 * Section header row - slightly lighter than line items.
 * Dark: card (#0a1224), not muted - closer to line-item background (#060b16).
 */
export const estimateSectionRowClassName =
  "bg-secondary/45 text-sm dark:bg-card";

/**
 * Line item row - darkest table rows.
 * Light: secondary (#f1f5f9); dark: background (#060b16).
 */
export const estimateLineItemRowClassName =
  "group border-b border-border/40 bg-secondary transition-colors dark:bg-background dark:text-muted-foreground hover:bg-secondary/80 dark:hover:bg-background";

/** Line-item cells only - softer text in dark mode (sections keep default). */
/**
 * Same look as the flat inputs, for the wrapping item name field (no fixed height).
 * The `!` beats the global textarea style (border, background, shadow).
 */
export const estimateLineItemFlatTextareaClassName =
  "rounded-none border-0! bg-transparent! shadow-none! focus-visible:ring-1! focus-visible:ring-inset focus-visible:ring-primary/45! dark:border-0! dark:bg-transparent! dark:shadow-none! dark:text-muted-foreground dark:caret-muted-foreground dark:placeholder:text-muted-foreground/70 dark:focus-visible:ring-primary/55!";

export const estimateLineItemFlatInputClassName =
  `${estimateFlatInputClassName} dark:text-muted-foreground dark:caret-muted-foreground dark:placeholder:text-muted-foreground/70`;
