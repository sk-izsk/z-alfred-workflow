import { expect, test } from "bun:test";
import { preferredServer, runSelected, type RunAPI } from "../src/server-actions.ts";
import type { Project, Script } from "../src/projects.ts";
import type { Task } from "../src/tasks.ts";
const script = (name: string, server = true): Script => ({
  id: `package:${name}`,
  name,
  server,
  revision: name,
  kind: "bun",
  command: `bun run '${name}'`,
});
const project: Project = {
  id: "web",
  name: "Example",
  root: "/fixture/web",
  path: "/fixture/web",
  scripts: [script("build", false), script("start"), script("preview"), script("dev")],
};
const task = (selected = project.scripts[3]!): Task => ({
  id: "12345678-1234-1234-1234-123456789abc",
  project,
  script: selected,
  created: 100,
  status: "pending",
  urls: [],
});
const fixture = () => {
  const launches: { script: string; browser: boolean }[] = [];
  const api: RunAPI = {
    validate: async () => undefined,
    tasks: () => [],
    start: async (_project, selected, browser) => {
      launches.push({ script: selected.id, browser });
      return task(selected);
    },
  };
  return { api, launches };
};
test("project quick actions prefer a running server, otherwise dev, and exclude maintenance scripts", () => {
  expect(preferredServer(project, [])?.name).toBe("dev");
  expect(preferredServer(project, [task(script("start"))])?.name).toBe("start");
  expect(preferredServer({ ...project, scripts: [script("build", false)] }, [])).toBeUndefined();
});
test("direct Run and Run & Open launch once through the stub without a confirmation phase", async () => {
  for (const browser of [false, true]) {
    const f = fixture(),
      selected = project.scripts[3]!;
    const result = await runSelected(project, selected, selected.revision, browser, f.api);
    expect(result.started).toBe(true);
    expect(f.launches).toEqual([{ script: selected.id, browser }]);
  }
});
test("direct actions reject changed or out-of-scope scripts before any terminal opens", async () => {
  for (const mode of ["revision", "source", "scope"]) {
    const f = fixture(),
      selected = project.scripts[3]!;
    if (mode !== "revision")
      f.api.validate = async () => {
        throw new Error(mode);
      };
    await expect(
      runSelected(project, selected, mode === "revision" ? "stale" : selected.revision, true, f.api),
    ).rejects.toThrow();
    expect(f.launches).toEqual([]);
  }
});
test("Run & Open reuses an existing task, but never a changed command or a stopping task", async () => {
  const selected = project.scripts[3]!;
  for (const status of ["pending", "running"] as const) {
    const f = fixture();
    f.api.tasks = () => [{ ...task(selected), status }];
    expect((await runSelected(project, selected, selected.revision, true, f.api)).started).toBe(false);
    expect(f.launches).toEqual([]);
  }
  for (const existing of [
    { ...task(selected), script: { ...selected, revision: "changed" } },
    { ...task(selected), status: "stopping" as const },
  ]) {
    const f = fixture();
    f.api.tasks = () => [existing];
    await expect(runSelected(project, selected, selected.revision, true, f.api)).rejects.toThrow();
    expect(f.launches).toEqual([]);
  }
});
