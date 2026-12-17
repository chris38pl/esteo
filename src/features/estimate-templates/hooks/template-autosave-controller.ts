export type TemplateAutoSaveStatus = "idle" | "saving" | "saved" | "error";

export const TEMPLATE_AUTOSAVE_DEBOUNCE_MS = 1500;

type TimerId = ReturnType<typeof setTimeout>;

export type TemplateAutosaveController = {
  scheduleSave: () => void;
  saveNow: () => Promise<boolean>;
  /** Sends a debounced edit immediately. Does not start an extra save over one already in flight. */
  flushPending: () => Promise<boolean>;
};

export function createTemplateAutosaveController(options: {
  debounceMs?: number;
  isEnabled: () => boolean;
  isSavable: () => boolean;
  save: () => Promise<boolean>;
  onStatus?: (status: TemplateAutoSaveStatus) => void;
  scheduleTimer?: (callback: () => void, ms: number) => TimerId;
  cancelTimer?: (id: TimerId) => void;
}): TemplateAutosaveController {
  const debounceMs = options.debounceMs ?? TEMPLATE_AUTOSAVE_DEBOUNCE_MS;
  const scheduleTimer = options.scheduleTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const cancelTimer = options.cancelTimer ?? ((id) => clearTimeout(id));
  const onStatus = options.onStatus ?? (() => undefined);

  let timer: TimerId | null = null;
  let inFlight = false;
  let queued = false;
  let current: Promise<boolean> | null = null;

  function clearTimer() {
    if (timer !== null) {
      cancelTimer(timer);
      timer = null;
    }
  }

  function drain(): Promise<boolean> {
    if (!options.isEnabled()) {
      return Promise.resolve(false);
    }

    if (inFlight) {
      queued = true;
      return current ?? Promise.resolve(false);
    }

    inFlight = true;
    let failed = false;

    const run = (async () => {
      let lastOk = false;
      try {
        while (options.isEnabled()) {
          queued = false;
          clearTimer();
          if (!options.isSavable()) {
            onStatus(lastOk ? "saved" : "idle");
            return lastOk;
          }

          onStatus("saving");
          const ok = await options.save().catch(() => false);
          if (!ok) {
            failed = true;
            onStatus("error");
            return false;
          }

          lastOk = true;
          if (!queued) {
            onStatus("saved");
            return true;
          }
        }
        return lastOk;
      } finally {
        inFlight = false;
        current = null;
        if (queued && !failed && options.isEnabled()) {
          void drain();
        }
      }
    })();

    current = run;
    return run;
  }

  function saveNow(): Promise<boolean> {
    clearTimer();
    return drain();
  }

  return {
    scheduleSave() {
      if (!options.isEnabled()) return;
      if (inFlight) {
        queued = true;
        clearTimer();
        return;
      }
      clearTimer();
      timer = scheduleTimer(() => {
        timer = null;
        void drain();
      }, debounceMs);
    },
    saveNow,
    flushPending() {
      if (timer !== null) {
        return saveNow();
      }
      if (queued && !inFlight) {
        return saveNow();
      }
      if (inFlight) {
        return current ?? Promise.resolve(false);
      }
      return Promise.resolve(false);
    },
  };
}
