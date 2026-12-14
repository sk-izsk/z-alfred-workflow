import { expect, test } from "bun:test";
import { waitForBrowser, type BrowserAPI } from "../src/browser.ts";
import { browserURLs, type Task, type Identity } from "../src/tasks.ts";
const identity: Identity = {
  pid: 4321,
  group: 4321,
  started: "Wed Nov 25 11:22:33 2026",
  command: "/bin/zsh -f",
};
const target = (): Task => ({
  id: "12345678-1234-1234-1234-123456789abc",
  created: 100,
  project: { id: "web", name: "Example", path: "/fixture/web", root: "/fixture/web", scripts: [] },
  script: {
    id: "package:dev",
    name: "dev",
    kind: "bun",
    command: "bun run 'dev'",
    revision: "original",
    server: true,
  },
  status: "running",
  process: identity,
  urls: [],
});
const fixture = () => {
  let clock = 0;
  let task = target();
  const opened: string[] = [];
  const api: BrowserAPI = {
    read: () => structuredClone(task),
    urls: async () => ["http://localhost:3000/"],
    scope: (path) => {
      if (path !== "/fixture/web") throw new Error("outside scope");
    },
    open: async (url) => {
      opened.push(url);
    },
    wait: async () => {
      clock += 500;
    },
    now: () => clock,
  };
  return {
    api,
    opened,
    change: (value: Partial<Task>) => {
      task = { ...task, ...value };
    },
  };
};
test("package dev servers expose owned listeners even when the framework is hidden behind bun run", () => {
  expect(browserURLs(target(), [identity], [{ pid: 4321, port: 3000 }])).toEqual(["http://localhost:3000/"]);
  expect(
    browserURLs(
      { ...target(), script: { ...target().script, server: false } },
      [identity],
      [{ pid: 4321, port: 3000 }],
    ),
  ).toEqual([]);
  expect(browserURLs(target(), [identity], [{ pid: 9999, port: 3000 }])).toEqual([]);
});
test("Run & Open waits for startup, rechecks the listener and opens exactly once", async () => {
  const f = fixture();
  let checks = 0;
  f.api.urls = async () => (++checks < 3 ? [] : ["http://localhost:3000/"]);
  expect(await waitForBrowser(target(), f.api)).toBe("http://localhost:3000/");
  expect(checks).toBe(4);
  expect(f.opened).toEqual(["http://localhost:3000/"]);
});
test("no browser opens for a changed target, removed project, exited server, remote URL or timeout", async () => {
  for (const mode of ["project", "revision", "command", "id", "scope", "exited", "remote", "timeout"]) {
    const f = fixture();
    if (mode === "project") f.change({ project: { ...target().project, path: "/fixture/other" } });
    if (mode === "revision") f.change({ script: { ...target().script, revision: "changed" } });
    if (mode === "command") f.change({ script: { ...target().script, command: "unrelated" } });
    if (mode === "id") f.change({ id: "another-task" });
    if (mode === "scope")
      f.api.scope = () => {
        throw new Error("removed project");
      };
    if (mode === "exited") f.change({ status: "failed" });
    if (mode === "remote") f.api.urls = async () => ["https://example.com/"];
    if (mode === "timeout") f.api.urls = async () => [];
    await expect(waitForBrowser(target(), f.api, 1000)).rejects.toThrow();
    expect(f.opened).toEqual([]);
  }
});
test("process replacement or disappearing listener immediately before opening cancels the browser", async () => {
  for (const mode of ["process", "listener"]) {
    const f = fixture();
    let checks = 0;
    f.api.urls = async () => {
      checks++;
      if (mode === "process") f.change({ process: { ...identity, started: "reused" } });
      return mode === "listener" && checks > 1 ? [] : ["http://localhost:3000/"];
    };
    await expect(waitForBrowser(target(), f.api)).rejects.toThrow("changed");
    expect(f.opened).toEqual([]);
  }
});
