import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { cacheDir, dataDir, readJson, writeJson } from "./env.ts";
import type { Project, CustomScripts } from "./projects.ts";
import type { Task } from "./tasks.ts";
export type View = { project: string; query: string; selected: string };
export type State = {
  id: string;
  at: number;
  returnTo: string;
  view: View;
  parent?: View;
  editProject?: Project;
  projects: Project[];
  tasks: Task[];
  warnings: string[];
  browser: Record<string, string[]>;
  scannedAt: number;
  serverOnly?: boolean;
  requestAt?: number;
  selectedAt?: number;
};
const file = (id: string): string => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Reopen Projects Server.");
  return join(cacheDir(), `window-${id}.json`);
};
export const save = (s: State): void => writeJson(file(s.id), s);
export const read = (id: string): State => {
  const s = readJson<State | null>(file(id), null);
  if (!s || Date.now() - s.at > 86400000) throw new Error("Reopen Projects Server.");
  return s;
};
export const create = (query: string, returnTo: string): State => {
  const s: State = {
    id: randomUUID(),
    at: Date.now(),
    returnTo,
    view: { project: "", query, selected: "" },
    projects: [],
    tasks: [],
    warnings: [],
    browser: {},
    scannedAt: 0,
  };
  save(s);
  return s;
};
export const customScripts = (): CustomScripts => readJson(join(dataDir(), "commands.json"), {});
export const saveCustom = (value: CustomScripts): void => writeJson(join(dataDir(), "commands.json"), value);
export const enterProject = (s: State, project: string): void => {
  if (!s.projects.some((p) => p.id === project))
    throw new Error("Project is no longer listed. Refresh first.");
  s.parent = { ...s.view, selected: project };
  s.view = { project, query: "", selected: "" };
};
export const backLevel = (s: State): boolean => {
  if (!s.parent) return false;
  s.view = s.parent;
  delete s.parent;
  return true;
};
