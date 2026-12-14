import type { Project, Script } from "./projects.ts";
import { active, taskFor, type Task } from "./tasks.ts";

/** Prefer the running server, then common development commands, without executing project code. */
export const preferredServer = (project: Project, all: Task[]): Script | undefined => {
  const names = ["dev", "server", "serve", "start", "preview"];
  const rank = (script: Script): number => {
    const task = taskFor(all, project.path, script.id);
    if (task && active(task)) return -1;
    const index = names.indexOf(script.name.toLowerCase());
    return index < 0 ? names.length : index;
  };
  return project.scripts.filter((s) => s.server).toSorted((a, b) => rank(a) - rank(b))[0];
};

export type RunAPI = {
  validate: (project: Project, script: Script) => Promise<void>;
  tasks: () => Task[];
  start: (project: Project, script: Script, browser: boolean) => Promise<Task>;
};
/** Direct actions retain the same source/scope checks as the former confirmation sheet. */
export const runSelected = async (
  project: Project,
  selected: Script,
  revision: string,
  browser: boolean,
  api: RunAPI,
): Promise<{ task: Task; started: boolean }> => {
  if (selected.revision !== revision) throw new Error("Script changed. Refresh before running it.");
  await api.validate(project, selected);
  const existing = taskFor(api.tasks(), project.path, selected.id);
  if (existing && active(existing)) {
    if (existing.script.revision !== selected.revision || existing.script.command !== selected.command)
      throw new Error(
        "A different version of this script is running. Stop it before running the new command.",
      );
    if (existing.status === "stopping") throw new Error("Server is stopping. Wait before running it again.");
    return { task: existing, started: false };
  }
  return { task: await api.start(project, selected, browser), started: true };
};
