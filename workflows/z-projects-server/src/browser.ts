import { setTimeout as delay } from "node:timers/promises";
import { chosenBrowser, openBrowser } from "./browser-choice.ts";
import { projectBrowser } from "./registry.ts";
import { str } from "./env.ts";
import { assertScope, localURL } from "./projects.ts";
import { readTask, liveBrowserURLs, sameProcess, type Task } from "./tasks.ts";

export type BrowserAPI = {
  read: (id: string) => Task;
  urls: (task: Task) => Promise<string[]>;
  scope: (path: string) => void;
  open: (url: string) => Promise<void>;
  wait: () => Promise<void>;
  now: () => number;
};
const sameTarget = (expected: Task, current: Task): boolean =>
  expected.id === current.id &&
  expected.created === current.created &&
  expected.project.path === current.project.path &&
  expected.script.id === current.script.id &&
  expected.script.revision === current.script.revision &&
  expected.script.command === current.script.command;

/** Wait only after an explicit Run & Open, and recheck ownership immediately before opening. */
export const waitForBrowser = async (target: Task, api: BrowserAPI, timeoutMs = 60_000): Promise<string> => {
  const deadline = api.now() + timeoutMs;
  while (api.now() < deadline) {
    const task = api.read(target.id);
    if (!sameTarget(target, task)) throw new Error("Server task changed. Open canceled; refresh first.");
    api.scope(task.project.path);
    if (!["pending", "running"].includes(task.status))
      throw new Error("Server stopped before its web URL was ready. Check its terminal.");
    const url = (await api.urls(task))[0];
    if (url) {
      const checked = api.read(target.id);
      if (
        !sameTarget(target, checked) ||
        checked.status !== "running" ||
        !task.process ||
        !checked.process ||
        !sameProcess(task.process, checked.process)
      )
        throw new Error("Server changed before opening. Refresh first.");
      api.scope(checked.project.path);
      const available = await api.urls(checked);
      if (!available.includes(url)) throw new Error("Server URL changed before opening. Refresh first.");
      const safe = localURL(url);
      await api.open(safe);
      return safe;
    }
    await api.wait();
  }
  throw new Error(
    "Server has no live web URL after 60 seconds. Check its terminal, then use Open in Browser.",
  );
};
export const openWhenReady = (target: Task, roots: () => string[]): Promise<string> =>
  waitForBrowser(target, {
    read: readTask,
    urls: async (task) => (await liveBrowserURLs([task]))[task.id] || [],
    scope: (path) => assertScope(path, roots()),
    open: async (url) => {
      await openBrowser(url, chosenBrowser({ str }, projectBrowser(target.project.path)));
    },
    wait: () => delay(500),
    now: Date.now,
  });
