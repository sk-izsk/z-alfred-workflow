import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { topicHashes } from "./search.ts";
import { packageServer, pythonServer, serverCommand, serverProjects } from "./server-detection.ts";

export type Script = {
  id: string;
  name: string;
  command: string;
  kind: string;
  revision: string;
  url?: string;
  server?: boolean;
};
export type Project = {
  id: string;
  name: string;
  path: string;
  root: string;
  scripts: Script[];
  description?: string;
  keywords?: string[];
  topics?: string[];
};
export type CustomScripts = Record<string, Script[]>;
export type Discovery = { projects: Project[]; warnings: string[] };
export const digest = (value: string): string => createHash("sha256").update(value).digest("hex");
export const quote = (value: string): string => "'" + value.replace(/'/g, "'\\''") + "'";
export const within = (folder: string, root: string): boolean => {
  const rel = relative(root, folder);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};
export const folders = (text: string): string[] => [
  ...new Set(
    text
      .split(/\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const expanded = p.replace(/^~(?=\/|$)/, homedir());
        if (!isAbsolute(expanded) || expanded.includes("\0"))
          throw new Error("Use absolute watched folder paths, one per line.");
        return resolve(expanded);
      }),
  ),
];
export const canonicalRoots = (paths: string[]): { roots: string[]; warnings: string[] } => {
  const roots: string[] = [],
    warnings: string[] = [];
  for (const path of paths) {
    try {
      if (!statSync(path).isDirectory()) throw new Error("not a folder");
      const actual = realpathSync(path);
      if (!roots.includes(actual)) roots.push(actual);
    } catch {
      warnings.push(`Unavailable watched folder: ${path}`);
    }
  }
  return { roots, warnings };
};
export const assertScope = (path: string, roots: string[]): void => {
  const current = realpathSync(path);
  if (current !== path || !roots.some((r) => within(current, r)))
    throw new Error("Project moved or is outside the watched folders. Refresh or update Configuration.");
};
const fileText = (path: string, project: string): string => {
  const actual = realpathSync(path),
    stat = statSync(actual);
  if (!within(actual, project) || !stat.isFile() || stat.size > 1024 * 1024)
    throw new Error(`Unsafe or oversized project file: ${basename(path)}`);
  return readFileSync(actual, "utf8");
};
const readmeTopics = (path: string, project: string): string[] => {
  let fd: number | undefined;
  try {
    if (!within(realpathSync(path), project) || !statSync(path).isFile()) return [];
    fd = openSync(path, "r");
    const buffer = Buffer.alloc(32768),
      length = readSync(fd, buffer, 0, buffer.length, 0);
    return topicHashes(buffer.subarray(0, length).toString("utf8"));
  } catch {
    return [];
  } // Optional/unreadable documentation never blocks command discovery.
  finally {
    if (fd !== undefined) closeSync(fd);
  }
};
export const localURL = (value: string): string => {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !["localhost", "127.0.0.1", "[::1]", "0.0.0.0", "[::]"].includes(url.hostname.toLowerCase())
  )
    throw new Error("Use an http(s) localhost URL without credentials.");
  if (url.search || url.hash)
    throw new Error(
      "Use a localhost URL without query parameters or fragments. Keep access tokens in your environment.",
    );
  if (url.hostname === "0.0.0.0" || url.hostname === "[::]") url.hostname = "localhost";
  return url.href;
};
export const customScript = (id: string, name: string, command: string, url = "", server = false): Script => {
  name = name.trim();
  command = command.trim();
  if (!name || name.length > 100 || !command || command.length > 8000 || /[\0]/.test(name + command))
    throw new Error(
      "Provide a command name (up to 100 characters) and a command (up to 8000). Do not put secrets in commands.",
    );
  const checkedURL = url.trim() ? localURL(url.trim()) : undefined;
  return {
    id,
    name,
    command,
    kind: "Custom",
    revision: digest(JSON.stringify([name, command, checkedURL, server])),
    server: server || !!checkedURL || serverCommand(command),
    ...(checkedURL && { url: checkedURL }),
  };
};
const script = (id: string, name: string, command: string, kind: string, source: string): Script => ({
  id,
  name,
  command,
  kind,
  revision: digest(source + command),
  server: serverCommand(command),
});

/** Only literal console-entry strings are recognised. Complex TOML remains untouched and can use a custom command. */
export const consoleEntries = (toml: string): [string, string][] => {
  let section = "";
  const out: [string, string][] = [];
  for (const line of toml.split(/\r?\n/)) {
    const heading = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (heading) {
      section = heading[1]!;
      continue;
    }
    if (!["project.scripts", "tool.poetry.scripts"].includes(section)) continue;
    const entry = line.match(
      /^\s*(?:([\w.-]+)|"([\w.-]+)"|'([\w.-]+)')\s*=\s*(?:"([\w.]+:[\w.]+)"|'([\w.]+:[\w.]+)')\s*(?:#.*)?$/,
    );
    if (entry) out.push([entry[1] || entry[2] || entry[3]!, entry[4] || entry[5]!]);
  }
  return out;
};
export const loadProject = async (
  path: string,
  root: string,
  custom: CustomScripts = {},
  python = "python3",
  loosePython = true,
): Promise<Project | null> => {
  const entries = (await readdir(path, { withFileTypes: true })).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
  const scripts: Script[] = [];
  let name = basename(path);
  let description = "";
  const keywords: string[] = [];
  const pythonFiles = [...files].filter(
    (n) => n.endsWith(".py") && !/^(__|test_|conftest\.|setup\.)/.test(n),
  );
  const hasPython =
    ["pyproject.toml", "requirements.txt", "Pipfile", "manage.py", "main.py", "app.py", "server.py"].some(
      (n) => files.has(n),
    ) ||
    (loosePython && pythonFiles.length > 0);
  const hasProject =
    files.has("package.json") ||
    hasPython ||
    entries.some((e) => e.name === ".git") ||
    (loosePython && [...files].some((filename) => filename.endsWith(".sh"))) ||
    files.has(".projects-server.json") ||
    !!custom[path]?.length;
  if (!hasProject) return null;
  if (files.has("package.json")) {
    const source = fileText(join(path, "package.json"), path),
      pkg = JSON.parse(source);
    if (typeof pkg.name === "string" && pkg.name.trim()) name = pkg.name;
    if (typeof pkg.description === "string") description = pkg.description.slice(0, 500);
    if (Array.isArray(pkg.keywords))
      keywords.push(...pkg.keywords.filter((k: unknown) => typeof k === "string").slice(0, 50));
    const dependencies = [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})];
    keywords.push("JavaScript", ...dependencies);
    if (files.has("tsconfig.json") || dependencies.includes("typescript")) keywords.push("TypeScript");
    if (
      /vite|next|astro|nuxt|svelte|remix|react|express|fastify|webpack|http.server|angular|vue/i.test(
        dependencies.join(" ") + JSON.stringify(pkg.scripts),
      )
    )
      keywords.push("web", "server");
    const manager = files.has("pnpm-lock.yaml")
      ? "pnpm"
      : files.has("yarn.lock")
        ? "yarn"
        : files.has("bun.lock") || files.has("bun.lockb")
          ? "bun"
          : "npm";
    for (const [key, value] of Object.entries(pkg.scripts || {})) {
      if (typeof value === "string" && value.trim())
        scripts.push({
          ...script(`package:${key}`, key, `${manager} run ${quote(key)}`, manager, source),
          server: packageServer(key, pkg.scripts, (file) => {
            try {
              return fileText(join(path, file), path);
            } catch {
              return "";
            } // Missing/out-of-scope entry points cannot establish a runnable server.
          }),
        });
    }
  }
  if (hasPython) {
    keywords.push("Python");
    if (files.has("manage.py")) keywords.push("Django", "web", "server");
    const venv = join(path, ".venv/bin/python");
    const interpreter = quote(existsSync(venv) ? venv : python);
    for (const filename of pythonFiles) {
      const source = fileText(join(path, filename), path);
      const launch = pythonServer(filename, source, interpreter, quote);
      scripts.push({
        ...script(
          `python:${filename}`,
          filename,
          launch || `${interpreter} -u ${quote(filename)}`,
          "Python",
          source,
        ),
        server: !!launch,
      });
    }
    if (files.has("manage.py"))
      scripts.unshift(
        script(
          "python:django-server",
          "Django server",
          `${interpreter} -u 'manage.py' runserver`,
          "Python",
          fileText(join(path, "manage.py"), path),
        ),
      );
    if (files.has("pyproject.toml")) {
      const source = fileText(join(path, "pyproject.toml"), path);
      description ||= source.match(/^\s*description\s*=\s*["']([^"'\n]+)["']/m)?.[1]?.slice(0, 500) || "";
      if (/fastapi|flask|django|uvicorn|streamlit|gradio/i.test(source)) keywords.push("web", "server");
      for (const [label, entry] of consoleEntries(source)) {
        const [module, target] = entry.split(":");
        const code = `import importlib,sys; f=importlib.import_module(${JSON.stringify(module)}); ${target!
          .split(".")
          .map((part) => `f=getattr(f,${JSON.stringify(part)})`)
          .join("; ")}; sys.exit(f())`;
        scripts.push(
          script(`entry:${label}`, label, `${interpreter} -u -c ${quote(code)}`, "Python entry", source),
        );
      }
    }
  }
  for (const sub of ["", "scripts", "bin"]) {
    const folder = sub ? entries.find((e) => e.name === sub && e.isDirectory()) : true;
    if (!folder) continue;
    const children = sub
      ? (await readdir(join(path, sub), { withFileTypes: true })).toSorted((a, b) =>
          a.name.localeCompare(b.name),
        )
      : entries;
    for (const child of children) {
      if (!child.isFile()) continue;
      const rel = sub ? `${sub}/${child.name}` : child.name;
      if (child.name.endsWith(".sh"))
        scripts.push({
          ...script(`file:${rel}`, rel, `/bin/bash ${quote(rel)}`, "Shell", fileText(join(path, rel), path)),
          server: serverCommand(fileText(join(path, rel), path)),
        });
      if (sub && hasPython && child.name.endsWith(".py") && !child.name.startsWith("__")) {
        const interpreter = existsSync(join(path, ".venv/bin/python"))
          ? join(path, ".venv/bin/python")
          : python;
        const source = fileText(join(path, rel), path);
        const launch = pythonServer(rel, source, quote(interpreter), quote);
        scripts.push({
          ...script(`file:${rel}`, rel, launch || `${quote(interpreter)} -u ${quote(rel)}`, "Python", source),
          server: !!launch,
        });
      }
    }
  }
  if (files.has(".projects-server.json")) {
    const config = JSON.parse(fileText(join(path, ".projects-server.json"), path));
    if (typeof config.name === "string" && config.name.trim()) name = config.name;
    if (typeof config.description === "string") description = config.description.slice(0, 500);
    if (Array.isArray(config.keywords))
      keywords.push(...config.keywords.filter((k: unknown) => typeof k === "string").slice(0, 50));
    for (const [key, value] of Object.entries(config.scripts || {})) {
      const spec =
        typeof value === "string"
          ? { command: value }
          : (value as { command?: unknown; url?: unknown; server?: unknown } | null);
      if (
        !spec ||
        typeof spec.command !== "string" ||
        (spec.url !== undefined && typeof spec.url !== "string") ||
        (spec.server !== undefined && typeof spec.server !== "boolean")
      )
        throw new Error("Invalid .projects-server.json script.");
      scripts.push({
        ...customScript(
          `config:${key}`,
          key,
          spec.command,
          spec.url as string | undefined,
          spec.server === true,
        ),
        ...(spec.server === false && { server: false }),
        kind: "Project command",
      });
    }
  }
  scripts.push(...(custom[path] || []));
  if (scripts.some((s) => s.kind === "Shell")) keywords.push("Shell", "Bash");
  const readme = [...files].find((filename) => /^readme(?:\.md|\.markdown|\.rst|\.txt)?$/i.test(filename));
  return {
    id: digest(path).slice(0, 24),
    name,
    path,
    root,
    scripts,
    description,
    keywords: [...new Set(keywords)],
    topics: readme ? readmeTopics(join(path, readme), path) : [],
  };
};
const skip = new Set([
  "node_modules",
  "vendor",
  "dist",
  "build",
  "coverage",
  "target",
  "__pycache__",
  "venv",
  "env",
  "site-packages",
  "Pods",
]);
export const discover = async (
  paths: string[],
  depth: number,
  custom: CustomScripts = {},
  python = "python3",
): Promise<Discovery> => {
  const { roots, warnings } = canonicalRoots(paths),
    projects: Project[] = [],
    visited = new Set<string>();
  let count = 0,
    limited = false;
  const visit = async (path: string, root: string, level: number, ancestor: boolean): Promise<void> => {
    if (visited.has(path)) return;
    if (++count > 10000) {
      limited = true;
      return;
    }
    visited.add(path);
    let project: Project | null = null;
    try {
      project = await loadProject(path, root, custom, python, !ancestor);
      if (project) projects.push(project);
    } catch (error) {
      warnings.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (level >= depth) return;
    try {
      const children = await readdir(path, { withFileTypes: true });
      for (const child of children) {
        if (child.isDirectory() && !child.name.startsWith(".") && !skip.has(child.name))
          await visit(join(path, child.name), root, level + 1, ancestor || !!project);
      }
    } catch {
      warnings.push(`Cannot read folder: ${path}`);
    }
  };
  // Narrow roots first so an overlapping root does not lose its own configured discovery depth.
  for (const root of roots.toSorted((a, b) => b.length - a.length)) await visit(root, root, 0, false);
  if (limited)
    warnings.push(
      "Discovery stopped at 10,000 folders. Narrow the watched folders or reduce Discovery depth.",
    );
  return {
    projects: serverProjects(projects).toSorted(
      (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
    ),
    warnings,
  };
};
export const validateScript = async (
  before: Project,
  selected: Script,
  roots: string[],
  custom: CustomScripts,
  python: string,
): Promise<Script> => {
  assertScope(before.path, roots);
  const current = await loadProject(before.path, before.root, custom, python);
  const found = current?.scripts.find((s) => s.id === selected.id);
  if (!found || found.revision !== selected.revision || found.command !== selected.command)
    throw new Error("Script changed or was removed. Refresh and review it again.");
  if (!serverProjects([{ ...before, scripts: [found] }]).length)
    throw new Error("This command does not start a server. Refresh the project list.");
  return found;
};
