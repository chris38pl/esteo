import assert from "node:assert/strict";

import { createTemplateAutosaveController } from "@/features/estimate-templates/hooks/template-autosave-controller";

type TimerId = ReturnType<typeof setTimeout>;

function createHarness(options?: {
  savable?: () => boolean;
  enabled?: () => boolean;
}) {
  const calls: string[] = [];
  const statuses: string[] = [];
  let current = "a";
  let release: ((value: boolean) => void) | null = null;
  const timers = new Map<number, () => void>();
  let nextTimerId = 1;

  const controller = createTemplateAutosaveController({
    debounceMs: 1500,
    isEnabled: options?.enabled ?? (() => true),
    isSavable: options?.savable ?? (() => true),
    onStatus: (status) => {
      statuses.push(status);
    },
    save: () => {
      calls.push(current);
      return new Promise<boolean>((resolve) => {
        release = resolve;
      });
    },
    scheduleTimer: (callback) => {
      const id = nextTimerId;
      nextTimerId += 1;
      timers.set(id, callback);
      return id as unknown as TimerId;
    },
    cancelTimer: (id) => {
      timers.delete(id as unknown as number);
    },
  });

  return {
    controller,
    calls,
    statuses,
    timers,
    setCurrent: (value: string) => {
      current = value;
    },
    resolveSave: (value = true) => {
      const resolve = release;
      release = null;
      if (!resolve) {
        throw new Error("No save is waiting.");
      }
      resolve(value);
    },
  };
}

async function settle() {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

async function run() {
  const inFlight = createHarness();
  const firstSave = inFlight.controller.saveNow();
  await settle();
  assert.deepEqual(inFlight.calls, ["a"]);
  inFlight.setCurrent("b");
  void inFlight.controller.saveNow();
  inFlight.resolveSave(true);
  await settle();
  assert.deepEqual(inFlight.calls, ["a", "b"]);
  inFlight.resolveSave(true);
  await firstSave;
  assert.equal(inFlight.statuses.at(-1), "saved");

  const blur = createHarness();
  blur.setCurrent("50");
  blur.controller.scheduleSave();
  assert.equal(blur.timers.size, 1);
  blur.setCurrent("75");
  const blurSave = blur.controller.saveNow();
  assert.equal(blur.timers.size, 0);
  await settle();
  assert.deepEqual(blur.calls, ["75"]);
  blur.resolveSave(true);
  await blurSave;

  const flushed = createHarness();
  flushed.setCurrent("50");
  flushed.controller.scheduleSave();
  const flushSave = flushed.controller.flushPending();
  await settle();
  assert.deepEqual(flushed.calls, ["50"]);
  flushed.resolveSave(true);
  await flushSave;
  assert.equal(flushed.timers.size, 0);

  const unsavable = createHarness({ savable: () => false });
  const skipped = await unsavable.controller.saveNow();
  assert.equal(skipped, false);
  assert.deepEqual(unsavable.calls, []);
  assert.equal(unsavable.statuses.at(-1), "idle");

  const failed = createHarness();
  const failedSave = failed.controller.saveNow();
  await settle();
  failed.controller.scheduleSave();
  failed.resolveSave(false);
  await failedSave;
  assert.deepEqual(failed.calls, ["a"]);
  assert.equal(failed.statuses.at(-1), "error");

  const noDuplicate = createHarness();
  const original = noDuplicate.controller.saveNow();
  await settle();
  const duringFlight = noDuplicate.controller.flushPending();
  noDuplicate.resolveSave(true);
  await settle();
  if (noDuplicate.calls.length > 1) {
    noDuplicate.resolveSave(true);
  }
  assert.deepEqual(noDuplicate.calls, ["a"]);
  await original;
  await duringFlight;
}

run().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
