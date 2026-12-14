import { existsSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { dataDir, readJson, writeJson } from "./env.ts";
import { digest, loadProject, type CustomScripts, type Discovery } from "./projects.ts";
import { assertScope } from "./projects.ts";
import { validateBrowser } from "./browser-choice.ts";
import { active, locked, tasks } from "./tasks.ts";
export type SavedProject = { id: string; path: string; browser?: string };
const file = (): string => join(dataDir(), "projects.json");
export const registeredProjects = (): SavedProject[] => {
  if (!existsSync(file())) return [];
  const value = readJson<unknown>(file(), null);
  if (
    !Array.isArray(value) ||
    value.some(
      (p) =>
        !p ||
        typeof p.path !== "string" ||
        !isAbsolute(p.path) ||
        p.id !== digest(p.path).slice(0, 24) ||
        (p.browser !== undefined && typeof p.browser !== "string"),
    )
  )
    throw new Error("The saved project list is unreadable. Its contents were left untouched.");
  return value;
};
export const registryKey = (): string => digest(JSON.stringify(registeredProjects()));
export const addProject = async (input: string): Promise<SavedProject> => {
  if (!input || !isAbsolute(input) || input.includes("\0")) throw new Error("Choose a project folder.");
  const path = realpathSync(input);
  if (!statSync(path).isDirectory()) throw new Error("Choose a folder, not a file.");
  const entry = { id: digest(path).slice(0, 24), path };
  return locked(async () => {
    const all = registeredProjects();
    if (!all.some((p) => p.path === path)) writeJson(file(), [...all, entry]);
    return entry;
  });
};
export const removeProject = async (id: string, expectedPath: string): Promise<void> =>
  locked(async () => {
    const all = registeredProjects(),
      selected = all.find((p) => p.id === id);
    if (!selected || selected.path !== expectedPath)
      throw new Error("Project changed. Refresh before removing it.");
    if (tasks().some((t) => t.project.path === selected.path && active(t)))
      throw new Error("Stop this project's running scripts before removing it.");
    writeJson(
      file(),
      all.filter((p) => p.id !== id),
    );
  });
export const loadSavedProjects = async (custom: CustomScripts, python: string): Promise<Discovery> => {
  const projects: Discovery["projects"] = [],
    warnings: string[] = [];
  for (const saved of registeredProjects()) {
    try {
      if (realpathSync(saved.path) !== saved.path) throw new Error("Folder moved");
      projects.push(
        (await loadProject(saved.path, saved.path, custom, python)) || {
          ...saved,
          name: basename(saved.path),
          root: saved.path,
          scripts: [],
        },
      );
    } catch {
      projects.push({ ...saved, name: basename(saved.path), root: saved.path, scripts: [] });
      warnings.push(
        `Unavailable project: ${basename(saved.path)}. Check its folder or remove it from the list.`,
      );
    }
  }
  return { projects, warnings };
};

export const projectBrowser = (path: string): string | undefined =>
  registeredProjects().find((p) => p.path === path)?.browser;

export const setProjectBrowser = async (
  id: string,
  expectedPath: string,
  choice: string,
  inspect = validateBrowser,
): Promise<void> => {
  const checked = !choice || choice === "default" ? choice : await inspect(choice);
  await locked(async () => {
    const all = registeredProjects(),
      selected = all.find((p) => p.id === id);
    if (!selected || selected.path !== expectedPath)
      throw new Error("Project changed. Reopen its browser settings.");
    assertScope(
      selected.path,
      all.map((p) => p.path),
    );
    if (checked) selected.browser = checked;
    else delete selected.browser;
    writeJson(file(), all);
  });
};
