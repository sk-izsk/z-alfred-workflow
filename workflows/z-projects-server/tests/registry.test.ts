import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import {
  addProject,
  removeProject,
  registeredProjects,
  loadSavedProjects,
  setProjectBrowser,
  projectBrowser,
} from "../src/registry.ts";
import { saveTask } from "../src/tasks.ts";
import { customScript } from "../src/projects.ts";
const inspect = async (path: string) => path;
const isolated = async (body: (root: string) => Promise<void>) => {
  const root = realpathSync(mkdtempSync("/tmp/project-list-")),
    prior = process.env.alfred_workflow_data;
  process.env.alfred_workflow_data = join(root, "data");
  try {
    await body(root);
  } finally {
    if (prior === undefined) delete process.env.alfred_workflow_data;
    else process.env.alfred_workflow_data = prior;
    rmSync(root, { recursive: true, force: true });
  }
};
test("only manually added folders appear, including projects with no scripts; adding twice or through an alias stays unique", () =>
  isolated(async (root) => {
    mkdirSync(join(root, "first"));
    mkdirSync(join(root, "second"));
    writeFileSync(join(root, "second/package.json"), '{"scripts":{"dev":"vite"}}');
    const first = await addProject(join(root, "first"));
    await addProject(join(root, "first"));
    symlinkSync(join(root, "first"), join(root, "alias"));
    await addProject(join(root, "alias"));
    expect(registeredProjects()).toEqual([first]);
    expect((await loadSavedProjects({}, "python3")).projects[0]!.scripts).toEqual([]);
    await addProject(join(root, "second"));
    expect((await loadSavedProjects({}, "python3")).projects).toHaveLength(2);
  }));
test("remove rejects stale/wrong targets, preserves project files and refuses active tasks", () =>
  isolated(async (root) => {
    mkdirSync(join(root, "first"));
    mkdirSync(join(root, "second"));
    const first = await addProject(join(root, "first")),
      second = await addProject(join(root, "second"));
    writeFileSync(join(root, "first/keep.txt"), "fixture data");
    await expect(removeProject(first.id, second.path)).rejects.toThrow("changed");
    expect(registeredProjects()).toHaveLength(2);
    const script = customScript("custom:example", "Example", "printf example");
    saveTask({
      id: "12345678-1234-1234-1234-123456789abc",
      project: { ...second, name: "Second", root: second.path, scripts: [script] },
      script,
      created: Date.now(),
      status: "pending",
      urls: [],
    });
    await expect(removeProject(second.id, second.path)).rejects.toThrow("running");
    await removeProject(first.id, first.path);
    expect(registeredProjects()).toEqual([second]);
    expect(readFileSync(join(root, "first/keep.txt"), "utf8")).toBe("fixture data");
  }));
test("a corrupt saved list is never overwritten; unavailable folders stay removable", () =>
  isolated(async (root) => {
    mkdirSync(join(root, "example"));
    const saved = await addProject(join(root, "example"));
    rmSync(join(root, "example"), { recursive: true });
    const loaded = await loadSavedProjects({}, "python3");
    expect(loaded.projects[0]!.id).toBe(saved.id);
    expect(loaded.warnings).toHaveLength(1);
    await removeProject(saved.id, saved.path);
    expect(registeredProjects()).toEqual([]);
    writeFileSync(join(root, "data/projects.json"), "broken fixture");
    await expect(addProject(root)).rejects.toThrow("unreadable");
    expect(readFileSync(join(root, "data/projects.json"), "utf8")).toBe("broken fixture");
  }));

test("project browsers persist independently, inherit when cleared, and reject stale or missing targets", () =>
  isolated(async (root) => {
    mkdirSync(join(root, "first"));
    mkdirSync(join(root, "second"));
    const first = await addProject(join(root, "first")),
      second = await addProject(join(root, "second"));
    await setProjectBrowser(first.id, first.path, "/fixture/Safari.app", inspect);
    await setProjectBrowser(second.id, second.path, "default", inspect);
    expect(projectBrowser(first.path)).toBe("/fixture/Safari.app");
    expect(projectBrowser(second.path)).toBe("default");
    const before = readFileSync(join(root, "data/projects.json"), "utf8");
    await expect(setProjectBrowser(first.id, second.path, "default", inspect)).rejects.toThrow("changed");
    await expect(setProjectBrowser("missing", first.path, "default", inspect)).rejects.toThrow("changed");
    await expect(
      setProjectBrowser(first.id, first.path, "/fixture/Gone.app", async () => {
        throw new Error("unavailable");
      }),
    ).rejects.toThrow();
    expect(readFileSync(join(root, "data/projects.json"), "utf8")).toBe(before);
    await setProjectBrowser(first.id, first.path, "", inspect);
    expect(projectBrowser(first.path)).toBeUndefined();
    expect(projectBrowser(second.path)).toBe("default");
    await removeProject(first.id, first.path);
    await expect(setProjectBrowser(first.id, first.path, "default", inspect)).rejects.toThrow();
    expect(registeredProjects()).toHaveLength(1);
  }));
