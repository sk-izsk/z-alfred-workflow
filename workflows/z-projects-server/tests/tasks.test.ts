import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { customScript, assertScope } from "../src/projects.ts";
import {
  guardedStop,
  reserve,
  executeTask,
  stopTask,
  saveTask,
  readTask,
  refreshTasks,
  active,
  taskLabel,
  outputURLs,
  browserURLs,
  parseListeners,
  parseTable,
  type Task,
  type StopAPI,
  type Identity,
} from "../src/tasks.ts";
const identity: Identity = {
  pid: 4321,
  group: 4321,
  started: "Wed Nov 25 11:22:33 2026",
  command: "/bin/zsh -l",
};
const task = (): Task => ({
  id: "12345678-1234-1234-1234-123456789abc",
  project: {
    id: "example",
    path: "/fixture/projects/web",
    root: "/fixture/projects",
    name: "Example",
    scripts: [],
  },
  script: customScript("custom:fixture", "Web", "python3 -m http.server 8000"),
  created: Date.now(),
  status: "running",
  process: { ...identity },
  urls: ["http://localhost:8000/"],
});
const stopAPI = () => {
  const signals: number[] = [];
  let calls = 0;
  const api: StopAPI = {
    table: async () => (++calls <= 2 ? [{ ...identity }] : []),
    cwd: async () => "/fixture/projects/web",
    signal: (pid) => {
      signals.push(pid);
    },
    scope: (path, roots) => {
      if (!roots.includes("/fixture/projects") || path !== "/fixture/projects/web")
        throw new Error("outside scope");
    },
    wait: async () => undefined,
  };
  return { api, signals };
};
test("stop signals only the verified private group, including non-listening workers", async () => {
  const { api, signals } = stopAPI();
  await guardedStop(task(), ["/fixture/projects"], api);
  expect(signals).toEqual([4321]);
});
test("stop rejects wrong PID, start time, command, group, changed folder, removed roots and completed tasks", async () => {
  const changes = [{ pid: 999 }, { started: "different" }, { command: "unrelated" }, { group: 999 }];
  for (const change of changes) {
    const { api, signals } = stopAPI();
    api.table = async () => [{ ...identity, ...change }];
    await expect(guardedStop(task(), ["/fixture/projects"], api)).rejects.toThrow("changed");
    expect(signals).toEqual([]);
  }
  for (const mode of ["cwd", "roots", "completed", "unsafe-group"]) {
    const { api, signals } = stopAPI(),
      target = task();
    if (mode === "cwd") api.cwd = async () => "/fixture/unrelated";
    if (mode === "completed") target.status = "completed";
    if (mode === "unsafe-group") target.process!.group = 1;
    await expect(guardedStop(target, mode === "roots" ? [] : ["/fixture/projects"], api)).rejects.toThrow();
    expect(signals).toEqual([]);
  }
});
test("identity changing immediately before kill cancels; a persistent group prevents restart without force-killing", async () => {
  const { api, signals } = stopAPI();
  let count = 0;
  api.table = async () => [{ ...identity, started: ++count === 1 ? identity.started : "reused" }];
  await expect(guardedStop(task(), ["/fixture/projects"], api)).rejects.toThrow("before stop");
  expect(signals).toEqual([]);
  api.table = async () => [{ ...identity }];
  await expect(guardedStop(task(), ["/fixture/projects"], api)).rejects.toThrow("still stopping");
  expect(signals).toEqual([4321]);
});
const isolated = async (body: (root: string) => Promise<void>): Promise<void> => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "projects-task-"))),
    prior = process.env.alfred_workflow_data;
  process.env.alfred_workflow_data = root;
  try {
    await body(root);
  } finally {
    if (prior === undefined) delete process.env.alfred_workflow_data;
    else process.env.alfred_workflow_data = prior;
    rmSync(root, { recursive: true, force: true });
  }
};
test("only one concurrent launch per script; canceled, expired and replayed tokens never spawn", async () =>
  isolated(async () => {
    const original = task();
    let spawns = 0;
    const api = {
      validate: async () => undefined,
      start: async () => {
        spawns++;
        return { identity, finished: Promise.resolve(0) };
      },
    };
    const results = await Promise.allSettled([
      reserve(original.project, original.script),
      reserve(original.project, original.script),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const pending = (results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<Task>).value;
    await stopTask(pending.id, [], stopAPI().api);
    await expect(executeTask(pending.id, api)).rejects.toThrow("canceled");
    expect(spawns).toBe(0);
    const next = await reserve(original.project, original.script);
    next.created -= 61000;
    saveTask(next);
    await expect(executeTask(next.id, api)).rejects.toThrow("expired");
    expect(spawns).toBe(0);
    const final = await reserve(original.project, original.script);
    await executeTask(final.id, api);
    expect(readTask(final.id).status).toBe("completed");
    await expect(executeTask(final.id, api)).rejects.toThrow("already started");
    expect(spawns).toBe(1);
  }));
test("launch checks changed source and folder scope before the stubbed start", async () =>
  isolated(async (root) => {
    const original = task();
    let spawns = 0;
    for (const validate of [
      async () => {
        throw new Error("script changed");
      },
      async () => assertScope(root, [root + "-outside"]),
    ]) {
      const pending = await reserve(original.project, original.script);
      await expect(
        executeTask(pending.id, {
          validate,
          start: async () => {
            spawns++;
            return { identity, finished: Promise.resolve(0) };
          },
        }),
      ).rejects.toThrow();
      await stopTask(pending.id, [], stopAPI().api);
    }
    expect(spawns).toBe(0);
  }));
test("stubbed worker records failure codes and missing identities never claim successful completion", async () =>
  isolated(async () => {
    const original = task();
    const failed = await reserve(original.project, original.script);
    await executeTask(failed.id, {
      validate: async () => undefined,
      start: async () => ({ identity, finished: Promise.resolve(7) }),
    });
    expect(readTask(failed.id).status).toBe("failed");
    expect(readTask(failed.id).code).toBe(7);
    const missing = await reserve(original.project, original.script);
    missing.status = "running";
    missing.process = identity;
    saveTask(missing);
    const refreshed = await refreshTasks({ table: async () => [] });
    expect(refreshed.find((t) => t.id === missing.id)!.status).toBe("failed");
    expect(active(readTask(missing.id))).toBe(false);
  }));
test("browser actions need a live listener from this task; unrelated ports and exited tasks are excluded", () => {
  const target = task(),
    live = [identity, { ...identity, pid: 4322 }];
  expect(
    browserURLs(target, live, [
      { pid: 4322, port: 8000 },
      { pid: 9999, port: 9000 },
    ]),
  ).toEqual(["http://localhost:8000/"]);
  expect(browserURLs(target, live, [{ pid: 9999, port: 8000 }])).toEqual([]);
  expect(browserURLs({ ...target, status: "completed" }, live, [{ pid: 4322, port: 8000 }])).toEqual([]);
  expect(browserURLs(target, [{ ...identity, started: "changed" }], [{ pid: 4321, port: 8000 }])).toEqual([]);
  expect(
    outputURLs(
      "\x1b[32mLocal: http://0.0.0.0:8000/docs?token=private\x1b[0m\nhttp://[::1]:9000/\nhttps://example.com\nhttp://localhost.evil:9000/",
    ),
  ).toEqual(["http://localhost:8000/", "http://[::1]:9000/"]);
  expect(parseListeners("p4322\nn*:8000\nn[::1]:8000\nn*:99999")).toEqual([{ pid: 4322, port: 8000 }]);
  expect(parseTable(" 4321 4321 Wed Nov 25 11:22:33 2026 /bin/zsh -l")).toEqual([identity]);
});

test("exit 127 has an explicit command-not-found label", () => {
  expect(taskLabel({ ...task(), status: "failed", code: 127 })).toBe("Command not found (127)");
});
