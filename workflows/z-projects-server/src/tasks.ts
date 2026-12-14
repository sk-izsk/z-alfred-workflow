import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type { Writable } from "node:stream";
import { bridgeInput, taskSpawnOptions, taskShellArgs } from "./task-input.ts";
import { closeSync, mkdirSync, openSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { exec } from "../../../shared/proc.ts";
import { dataDir, readJson, writeJson } from "./env.ts";
import { assertScope, localURL, quote, type Project, type Script } from "./projects.ts";

export type Identity = { pid: number; group: number; started: string; command: string };
export type Task = {
  id: string;
  project: Project;
  script: Script;
  created: number;
  status: "pending" | "running" | "stopping" | "stopped" | "completed" | "failed";
  process?: Identity;
  urls: string[];
  code?: number;
  error?: string;
  openBrowser?: boolean;
  browserError?: string;
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const directory = (): string => {
  const path = join(dataDir(), "tasks");
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return path;
};
const file = (id: string): string => {
  if (!uuid.test(id)) throw new Error("Invalid task.");
  return join(directory(), `${id}.json`);
};
export const readTask = (id: string): Task => {
  const task = readJson<Task | null>(file(id), null);
  if (!task || task.id !== id) throw new Error("Task is no longer available.");
  return task;
};
export const saveTask = (task: Task): void => writeJson(file(task.id), task);
export const tasks = (): Task[] =>
  readdirSync(directory())
    .filter((n) => /^[a-f0-9-]{36}\.json$/.test(n))
    .flatMap((n) => {
      try {
        return [readTask(n.slice(0, -5))];
      } catch {
        return [];
      } // A damaged task cannot authorise a stop; other tasks remain usable.
    });
export const active = (t: Task): boolean => ["pending", "running", "stopping"].includes(t.status);
/** Serialises short launch/stop transitions across separate Alfred action processes. */
export const locked = async <T>(action: () => Promise<T>): Promise<T> => {
  const path = join(directory(), ".lock");
  let fd: number | undefined;
  for (let retry = 0; retry < 240; retry++) {
    try {
      fd = openSync(path, "wx", 0o600);
      break;
    } catch (error: any) {
      if (error.code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(path).mtimeMs > 60000) unlinkSync(path);
      } catch (cleanup: any) {
        if (cleanup.code !== "ENOENT") throw cleanup;
      }
      await delay(50);
    }
  }
  if (fd === undefined) throw new Error("Another task action is in progress. Try again.");
  try {
    return await action();
  } finally {
    closeSync(fd);
    unlinkSync(path);
  }
};
export const reserve = async (project: Project, script: Script, openBrowser = false): Promise<Task> =>
  locked(async () => {
    if (
      tasks().some(
        (t) =>
          t.project.path === project.path &&
          t.script.id === script.id &&
          active(t) &&
          !(t.status === "pending" && Date.now() - t.created > 60000),
      )
    )
      throw new Error("This script is already running or waiting for its terminal.");
    const task: Task = {
      id: randomUUID(),
      project,
      script,
      created: Date.now(),
      status: "pending",
      urls: [],
      ...(openBrowser && { openBrowser: true }),
    };
    saveTask(task);
    return task;
  });
export const parseTable = (text: string): Identity[] =>
  text.split("\n").flatMap((line) => {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.{24})\s+(.+)$/);
    return match
      ? [{ pid: Number(match[1]), group: Number(match[2]), started: match[3]!, command: match[4]! }]
      : [];
  });
export const table = async (): Promise<Identity[]> =>
  parseTable(await exec("/bin/ps", ["-A", "-ww", "-o", "pid=,pgid=,lstart=,command="], { timeoutMs: 5000 }));
export const sameProcess = (a: Identity, b: Identity): boolean =>
  a.pid === b.pid && a.group === b.group && a.started === b.started && a.command === b.command;
export const processFolder = async (pid: number): Promise<string> => {
  const text = await exec("/usr/sbin/lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], {
    timeoutMs: 5000,
  });
  return (
    text
      .split("\n")
      .find((line) => line.startsWith("n"))
      ?.slice(1) || ""
  );
};
export const outputURLs = (text: string): string[] => {
  // eslint-disable-next-line no-control-regex -- Strip terminal ANSI colour sequences from output.
  const clean = text.replace(/\x1b\[[0-9;]*m/g, "");
  const found =
    clean.match(
      // eslint-disable-next-line no-control-regex -- ESC terminates a URL before the next ANSI sequence.
      /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|\[::\])(?::\d{1,5})?(?=[/\s),;]|$)(?:\/[^\s<>"'\x1b]*)?/gi,
    ) || [];
  return [
    ...new Set(
      found.flatMap((value) => {
        try {
          return [localURL(new URL(value.replace(/[),.;]+$/, "")).origin)];
        } catch {
          return [];
        } // Output can contain incomplete URLs while the next chunk is still arriving.
      }),
    ),
  ];
};
export type StopAPI = {
  table: () => Promise<Identity[]>;
  cwd: (pid: number) => Promise<string>;
  signal: (group: number) => void;
  scope: (path: string, roots: string[]) => void;
  wait: () => Promise<void>;
};
const system: StopAPI = {
  table,
  cwd: processFolder,
  signal: (group) => process.kill(-group, "SIGTERM"),
  scope: assertScope,
  wait: () => delay(150),
};
/** One snapshot, then a second identity check immediately before signalling a private process group. */
export const guardedStop = async (task: Task, roots: string[], api: StopAPI = system): Promise<void> => {
  if (!active(task) || !task.process || task.process.pid <= 1 || task.process.group !== task.process.pid)
    throw new Error("Only a running task started by Project can be stopped.");
  api.scope(task.project.path, roots);
  const identity = task.process;
  const current = (await api.table()).find((p) => p.pid === identity.pid);
  if (!current || !sameProcess(identity, current) || (await api.cwd(identity.pid)) !== task.project.path)
    throw new Error("Task identity or folder changed. Stop canceled; refresh first.");
  const checked = (await api.table()).find((p) => p.pid === identity.pid);
  if (!checked || !sameProcess(identity, checked))
    throw new Error("Process changed before stop. No signal was sent.");
  api.signal(identity.group);
  for (let n = 0; n < 25; n++) {
    if (!(await api.table()).some((p) => p.group === identity.group)) return;
    await api.wait();
  }
  throw new Error("Task is still stopping. Check its terminal before restarting; no force kill was sent.");
};
export const stopTask = async (id: string, roots: string[], api: StopAPI = system): Promise<void> =>
  locked(async () => {
    const task = readTask(id);
    if (task.status === "pending") {
      task.status = "stopped";
      saveTask(task);
      return;
    }
    await guardedStop(task, roots, api);
    task.status = "stopped";
    saveTask(task);
  });
export const refreshTasks = async (api: Pick<StopAPI, "table"> = system): Promise<Task[]> => {
  const all = tasks();
  if (!all.some(active)) return all;
  const current = await api.table();
  for (const task of all) {
    if (task.status === "pending" && Date.now() - task.created > 60000) {
      task.status = "failed";
      task.error = "Terminal did not start the task. Run it again.";
    } else if (task.process && active(task)) {
      const live = current.find((p) => p.pid === task.process!.pid);
      if (!live || !sameProcess(task.process, live)) {
        // Do not infer successful completion from a missing or reused PID. Worker owns exit codes.
        task.error = "Process no longer matches. Check its terminal.";
        if (!current.some((p) => p.group === task.process!.group)) task.status = "failed";
      }
    }
  }
  await locked(async () => {
    for (const task of all) {
      const latest = readTask(task.id);
      // A worker may have completed since the ps snapshot. Never overwrite its newer exit result.
      if (active(latest) && latest.status === "pending" && task.status === "failed" && !latest.process)
        saveTask(task);
      else if (
        active(latest) &&
        latest.process &&
        task.process &&
        sameProcess(latest.process, task.process) &&
        task.status === "failed"
      )
        saveTask(task);
    }
  });
  return all;
};
export const taskFor = (all: Task[], path: string, scriptID: string): Task | undefined =>
  all
    .filter((t) => t.project.path === path && t.script.id === scriptID)
    .toSorted((a, b) => b.created - a.created)[0];

export type WorkerAPI = {
  validate: (project: Project, script: Script) => Promise<void>;
  start: (task: Task) => Promise<{
    identity: Identity;
    finished: Promise<number | null>;
    begin?: () => void;
    cancel?: () => void;
  }>;
};
/** An expired, canceled or already claimed launch token can never execute a command. */
export const executeTask = async (id: string, api: WorkerAPI): Promise<void> => {
  const child = await locked(async () => {
    const task = readTask(id);
    if (task.status !== "pending" || Date.now() - task.created > 60000)
      throw new Error("Task launch expired, canceled or already started.");
    await api.validate(task.project, task.script);
    const started = await api.start(task);
    task.process = started.identity;
    task.status = "running";
    try {
      saveTask(task);
    } catch (error) {
      started.cancel?.();
      throw error;
    }
    started.begin?.();
    return started;
  });
  const code = await child.finished;
  await locked(async () => {
    const task = readTask(id);
    task.code = code ?? undefined;
    task.status = task.status === "stopped" ? "stopped" : code === 0 ? "completed" : "failed";
    saveTask(task);
  });
};
export const startProcess = async (
  task: Task,
): Promise<{
  identity: Identity;
  finished: Promise<number | null>;
  begin: () => void;
  cancel: () => void;
}> => {
  // fd 0 carries the shell program; fd 3 is a separate pipe for the command's input.
  // Never attach /dev/tty to a detached child: it belongs to the parent's session.
  const child = spawn("/bin/zsh", taskShellArgs(), taskSpawnOptions(task.project.path));
  const input = child.stdio[3] as Writable;
  let disconnectInput: (() => void) | undefined;
  child.once("exit", () => disconnectInput?.());
  const finished = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  // Attach a rejection handler now, before process inspection awaits, to avoid an unhandled spawn error.
  void finished.catch(() => undefined);
  let tail = "",
    lastURLWrite = 0;
  const output = (chunk: Buffer, stderr: boolean): void => {
    (stderr ? process.stderr : process.stdout).write(chunk);
    tail = (tail + chunk.toString("utf8")).slice(-8192);
    const urls = outputURLs(tail);
    if (urls.length && Date.now() - lastURLWrite > 500) {
      lastURLWrite = Date.now();
      // Persist URLs only: never persist project output, which may contain private data.
      void locked(async () => {
        const latest = readTask(task.id);
        latest.urls = [...new Set([...latest.urls, ...urls])].slice(0, 10);
        saveTask(latest);
      }).catch((error) => process.stderr.write(`\nURL status: ${error.message}\n`));
    }
  };
  child.stdout!.on("data", (chunk: Buffer) => output(chunk, false));
  child.stderr!.on("data", (chunk: Buffer) => output(chunk, true));
  await new Promise<void>((resolve, reject) => child.once("spawn", resolve).once("error", reject));
  let identity: Identity | undefined;
  try {
    identity = (await table()).find((p) => p.pid === child.pid);
    if (!identity || identity.group !== identity.pid)
      throw new Error("Could not establish a private task process group.");
  } catch (error) {
    // No project command has been sent. EOF closes this empty shell without signalling anything.
    child.stdin!.end();
    await finished.catch(() => undefined); // The original inspection/spawn error is reported below.
    throw error;
  }
  // Parse the entire block before switching fd 0 to the input pipe; retain the group leader.
  const body = `{\nset +m\nexec 0<&3\nexec 3<&-\neval ${quote(task.script.command)}\nprojects_server_exit=$?\nexit $projects_server_exit\n}\n`;
  return {
    identity,
    finished,
    begin: () => {
      disconnectInput = bridgeInput(process.stdin, input);
      child.stdin!.end(body);
    },
    cancel: () => {
      child.stdin!.end();
    },
  };
};
export const taskLabel = (task?: Task): string =>
  !task
    ? "Ready"
    : task.status === "failed" && task.code === 127
      ? "Command not found (127)"
      : task.error
        ? task.error
        : task.status === "completed"
          ? "Completed"
          : task.status === "failed"
            ? `Failed${task.code === undefined ? "" : ` (${task.code})`}`
            : task.status.charAt(0).toUpperCase() + task.status.slice(1);

export const parseListeners = (text: string): { pid: number; port: number }[] => {
  let pid = 0;
  const out: { pid: number; port: number }[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    const port = line.startsWith("n") ? Number(line.match(/:(\d+)$/)?.[1]) : 0;
    if (pid > 1 && port > 0 && port < 65536 && !out.some((p) => p.pid === pid && p.port === port))
      out.push({ pid, port });
  }
  return out;
};
export const browserURLs = (
  task: Task,
  live: Identity[],
  listeners: { pid: number; port: number }[],
): string[] => {
  if (!active(task) || !task.process || !live.some((p) => sameProcess(task.process!, p))) return [];
  const pids = live.filter((p) => p.group === task.process!.group).map((p) => p.pid);
  const ports = [...new Set(listeners.filter((p) => pids.includes(p.pid)).map((p) => p.port))];
  const printed = [task.script.url || "", ...task.urls].filter(Boolean).flatMap((value) => {
    try {
      const url = localURL(value);
      return ports.includes(Number(new URL(url).port || (url.startsWith("https:") ? 443 : 80))) ? [url] : [];
    } catch {
      return [];
    } // Only validated loopback URLs with a live listener can be opened.
  });
  if (printed.length) return [...new Set(printed)];
  const web =
    task.script.server === true ||
    /\b(vite|next|astro|nuxt|uvicorn|gunicorn|flask|runserver|http\.server|streamlit|gradio|wrangler|webpack|serve)\b/i.test(
      task.script.command,
    );
  return web ? ports.map((port) => `http://localhost:${port}/`) : [];
};
export const liveBrowserURLs = async (all: Task[]): Promise<Record<string, string[]>> => {
  const running = all.filter((t) => active(t) && t.process);
  if (!running.length) return {};
  const live = await table(),
    groups = running.filter((t) => live.some((p) => sameProcess(t.process!, p))).map((t) => t.process!.group);
  const pids = live.filter((p) => groups.includes(p.group)).map((p) => p.pid);
  if (!pids.length || pids.length > 300) return {};
  // lsof returns 1 when no selected process is listening. Treat that result as an empty list.
  const { run } = await import("../../../shared/proc.ts");
  const result = await run(
    "/usr/sbin/lsof",
    ["-nP", "-a", "-p", pids.join(","), "-iTCP", "-sTCP:LISTEN", "-Fpn"],
    { timeoutMs: 5000 },
  );
  if (result.code !== 0 && result.code !== 1) throw new Error("Could not inspect task ports.");
  const listeners = parseListeners(result.stdout);
  return Object.fromEntries(running.map((task) => [task.id, browserURLs(task, live, listeners)]));
};
