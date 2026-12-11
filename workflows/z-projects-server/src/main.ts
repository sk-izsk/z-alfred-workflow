import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { openTerminal } from "../../../shared/terminal.ts";
import { osascript } from "../../../shared/proc.ts";
import { freshSelection } from "../../../shared/dashboard.ts";
import { profileCommand, profileAction } from "../../../shared/ui-profile.ts";
import { str, bool, workflowDir, cacheDir, dataDir } from "./env.ts";
import {
  create,
  read,
  save,
  customScripts,
  saveCustom,
  enterProject,
  backLevel,
  type State,
} from "./state.ts";
import { validateScript, customScript, assertScope, quote, type Project, type Script } from "./projects.ts";
import { addProject, removeProject, registeredProjects, registryKey, loadSavedProjects } from "./registry.ts";
import { openEditor } from "./editor.ts";
import {
  active,
  tasks,
  reserve,
  readTask,
  saveTask,
  refreshTasks,
  taskFor,
  stopTask,
  liveBrowserURLs,
  taskLabel,
  executeTask,
  startProcess,
  locked,
  type Task,
} from "./tasks.ts";
import { components } from "../ui/window.ts";
import { searchProjects, searchScripts } from "./search.ts";
import { launchInput, backVariables, performBack } from "./navigation.ts";
import {
  merge,
  vars,
  update,
  finish,
  popup,
  menuItem,
  copy,
  open,
  errorStatus,
  sheet,
  script,
  type Action,
} from "./ui.ts";
await profileCommand(() => import("./env.ts"));
const python = () => str("python_command", "python3");
const roots = (): string[] => registeredProjects().map((p) => p.path);
const projectFor = (s: State): Project => {
  const project = s.projects.find((p) => p.id === s.view.project);
  if (!project) throw new Error("Select a project or Refresh.");
  return project;
};
const scriptFor = (s: State, value: string): Script => {
  const selected = projectFor(s).scripts.find((e) => e.id === (value || s.view.selected));
  if (!selected) throw new Error("Select a script.");
  return selected;
};
const validate = async (project: Project, selected: Script): Promise<void> => {
  await validateScript(project, selected, roots(), customScripts(), python());
};
const urlsFor = (s: State, task?: Task): string[] => (task ? s.browser[task.id] || [] : []);
const filtered = (s: State) => {
  return s.view.project
    ? searchScripts(projectFor(s).scripts, s.view.query).map((e) => {
        const task = taskFor(s.tasks, projectFor(s).path, e.id),
          urls = urlsFor(s, task);
        return {
          uid: e.id,
          "rowTitle.text": `${e.name}  ·  ${taskLabel(task)}`,
          "rowDescription.text": `${e.server ? "Server" : e.kind} · ${urls.join(" · ") || e.command}`,
          "rowDescription.tooltip": e.command,
          "rowIcon.image.type": "symbol",
          "rowIcon.image.src": task && active(task) ? "play.circle.fill" : "terminal",
        };
      })
    : searchProjects(
        s.projects,
        s.view.query,
        new Set(s.tasks.filter(active).map((t) => t.project.path)),
      ).map((p) => {
        const running = s.tasks.filter((t) => t.project.path === p.path && active(t)).length;
        return {
          uid: p.id,
          "rowTitle.text": `${p.name}${running ? `  ·  ${running} running` : ""}`,
          "rowDescription.text": `${p.scripts.length} scripts · ${p.path}`,
          "rowDescription.tooltip": p.path,
          "rowIcon.image.type": "symbol",
          "rowIcon.image.src": "folder",
        };
      });
};
const render = (s: State, rebuild = false): Action => {
  if (!s.view.project) {
    const saved = new Set(registeredProjects().map((p) => p.id));
    s.projects = s.projects.filter((p) => saved.has(p.id));
  }
  const rows = filtered(s);
  if (!rows.some((row) => row.uid === s.view.selected)) s.view.selected = rows[0]?.uid || "";
  const task = s.view.project ? taskFor(s.tasks, projectFor(s).path, s.view.selected) : undefined;
  save(s);
  return merge(
    rebuild && update({ root: { components: components(s.view.query) } }, true),
    update(
      {
        items: {
          data: { src: rows },
          select: s.view.selected,
          placeholder: s.view.project
            ? "No scripts. Actions → Add Command…"
            : "Add a project folder to get started.",
        },
        primary: {
          enabled: !s.view.project || !!s.view.selected,
          text: !s.view.project
            ? s.projects.length
              ? "View Scripts  ↩"
              : "Add Project  ↩"
            : urlsFor(s, task).length
              ? "Open in Browser  ↩"
              : task && active(task)
                ? "Task Actions  ↩"
                : "Run Script  ↩",
        },
        location: {
          text: s.view.project ? projectFor(s).name : "Projects",
          tooltip: s.view.project ? projectFor(s).path : "Your saved projects",
        },
        query: { placeholder: s.view.project ? "Search scripts…" : "Search projects…" },
        statusLabel: {
          text: s.warnings[0] || `${s.projects.length} projects`,
          tooltip: s.warnings.join("\n"),
          colour: s.warnings.length ? "systemOrangeColor" : "secondaryLabelColor",
        },
      },
      true,
    ),
  );
};
const refresh = async (s: State, rescan: boolean): Promise<Action> => {
  const ticket = performance.timeOrigin;
  if ((s.requestAt || 0) > ticket) return {};
  s.requestAt = ticket;
  save(s);
  const result = rescan ? await loadSavedProjects(customScripts(), python()) : undefined;
  const all = await refreshTasks(),
    browser = await liveBrowserURLs(all);
  const latest = read(s.id);
  if (latest.requestAt !== ticket) return {};
  latest.tasks = all;
  latest.browser = browser;
  if (result) {
    latest.projects = result.projects;
    latest.warnings = result.warnings;
    latest.scannedAt = Date.now();
    latest.registryKey = registryKey();
    // Keep the navigation level if a saved project disappears; Back still restores its parent.
    if (latest.view.project && !latest.projects.some((p) => p.id === latest.view.project)) {
      const previous = s.projects.find((p) => p.id === latest.view.project);
      if (previous) latest.projects.push({ ...previous, scripts: [] });
    }
  }
  return render(latest);
};
const button = (text: string, action: Action): Action => ({
  type: "button",
  text,
  shortcut: "↩",
  constraints: { region: "bottom" },
  events: [{ triggers: "actioned", action }],
});
export const review = (s: State, selected: Script, mode: "run" | "restart" | "remove"): Action =>
  sheet("review", {
    type: "view",
    layout: "inline",
    direction: "vertical",
    padding: 18,
    spacing: 12,
    components: [
      {
        type: "label",
        text: `${mode === "remove" ? "Remove custom command" : mode === "restart" ? "Restart" : "Run"} ${selected.name}`,
        font: { size: 17, weight: "semibold" },
      },
      { type: "label", text: projectFor(s).path, linebreak: "truncatemiddle" },
      {
        type: "textarea",
        text: selected.command,
        editable: false,
        selectable: true,
        font: { name: "Menlo", size: 12 },
        disableallsubstitutions: true,
        background: null,
        constraints: { size: { width: 620, height: 110 } },
      },
      {
        type: "label",
        text:
          mode === "remove"
            ? "Removes this saved command from the workflow. Project files stay in place."
            : mode === "restart"
              ? "Stops this task's process group, then runs this command in your configured terminal."
              : "Runs project code in your configured terminal. Dependencies must already be installed.",
        linebreak: "wordwrap",
      },
      { id: "reviewError", type: "label", text: "", colour: "systemRedColor", linebreak: "wordwrap" },
      button(
        mode === "remove" ? "Remove Command  ↩" : mode === "restart" ? "Restart  ↩" : "Run Script  ↩",
        script(
          [
            mode === "remove" ? "remove-custom" : mode === "restart" ? "restart" : "run",
            s.id,
            selected.id,
            selected.revision,
            mode === "restart" ? taskFor(s.tasks, projectFor(s).path, selected.id)?.id || "" : "",
          ],
          true,
        ),
      ),
    ],
  });
export const editor = (s: State, selected?: Script): Action => {
  const saveAction = {
    ...script(["save-custom", s.id, selected?.id || "", selected?.revision || ""], true),
    variables: {
      command_name: "{value:commandName.text}",
      command_text: "{value:commandText.text}",
      command_url: "{value:commandURL.text}",
    },
  };
  return sheet("commandEditor", {
    type: "view",
    layout: "inline",
    direction: "vertical",
    padding: 18,
    spacing: 10,
    components: [
      {
        type: "label",
        text: selected ? "Edit Command" : "Add Command",
        font: { size: 17, weight: "semibold" },
      },
      {
        type: "label",
        text: projectFor(s).path,
        linebreak: "truncatemiddle",
      },
      { type: "label", text: "Name" },
      { id: "commandName", type: "textfield", text: selected?.name || "", focus: true },
      { type: "label", text: "Command (runs in the project folder)" },
      {
        id: "commandText",
        type: "textarea",
        bordertype: "bezel",
        textinsets: { horizontal: 6, vertical: 6 },
        text: selected?.command || "",
        editable: true,
        disableallsubstitutions: true,
        font: { name: "Menlo", size: 12 },
        constraints: { size: { width: 620, height: 100 } },
      },
      { type: "label", text: "Optional localhost URL" },
      {
        id: "commandURL",
        type: "textfield",
        text: selected?.url || "",
        placeholder: "http://localhost:8000",
      },
      {
        type: "label",
        text: "Use environment variables for secrets. This saves a command; it does not run it.",
        linebreak: "wordwrap",
      },
      { id: "commandError", type: "label", text: "", colour: "systemRedColor", linebreak: "wordwrap" },
      button("Save Command  ↩", saveAction),
    ],
  });
};
const start = async (project: Project, selected: Script): Promise<void> => {
  await validate(project, selected);
  const task = await reserve(project, selected);
  const launcher = join(workflowDir(), "bin/projectsserver");
  try {
    await openTerminal(
      { str },
      {
        cwd: project.path,
        command: `env alfred_workflow_data=${quote(dataDir())} alfred_workflow_cache=${quote(cacheDir())} ${quote(launcher)} worker ${quote(task.id)}`,
      },
    );
  } catch (error) {
    await locked(async () => {
      const current = readTask(task.id);
      if (current.status === "pending") {
        current.status = "failed";
        current.error = error instanceof Error ? error.message : "Could not open the terminal.";
        saveTask(current);
      }
    });
    throw error;
  }
};
const menu = (s: State, value: string): Action => {
  const project = s.view.project
    ? projectFor(s)
    : s.projects.find((p) => p.id === (value || s.view.selected));
  const selected = s.view.project
    ? project!.scripts.find((e) => e.id === (value || s.view.selected))
    : undefined;
  const task = selected ? taskFor(s.tasks, project!.path, selected.id) : undefined;
  const items: Action[] = [];
  if (selected) {
    if (task && active(task)) {
      if (urlsFor(s, task).length) items.push(menuItem("Open in Browser", ["browser", s.id, selected.id]));
      items.push(
        menuItem(task.status === "pending" ? "Cancel Pending Launch" : "Stop Script", [
          "stop",
          s.id,
          task.id,
        ]),
      );
      if (task.status !== "pending")
        items.push(menuItem("Restart Script…", ["review-restart", s.id, selected.id]));
    } else items.push(menuItem("Run Script…", ["review-run", s.id, selected.id]));
    items.push(menuItem("Copy Command", ["copy", s.id, selected.id]));
    if (selected.id.startsWith("custom:"))
      items.push(
        menuItem("Edit Command…", ["edit-custom", s.id, selected.id]),
        menuItem("Remove Command…", ["review-remove", s.id, selected.id]),
      );
  }
  if (s.view.project) items.push(menuItem("Add Command…", ["add-custom", s.id]));
  if (!s.view.project) items.push(menuItem("Add Project…", ["add-project", s.id]));
  if (project)
    items.push(
      menuItem(`Open in ${str("terminal_app", "Ghostty")}`, ["terminal", s.id, project.id]),
      menuItem(
        str("editor_app", "Visual Studio Code") === "custom"
          ? "Open in Editor"
          : `Open in ${str("editor_app", "Visual Studio Code") === "Visual Studio Code" ? "VS Code" : str("editor_app")}`,
        ["editor", s.id, project.id],
      ),
      menuItem("Show in Finder", ["finder", s.id, project.id]),
      menuItem("Remove Project from List", ["remove-project", s.id, project.id]),
    );
  items.push(
    menuItem("Refresh Scripts", ["refresh", s.id], "⌘R"),
    menuItem("Workflow Settings…", ["configure", s.id]),
  );
  return popup("actionsButton", items);
};
const worker = async (id: string): Promise<void> => {
  const close = (): void => {
    void stopTask(id, roots()).catch((error) => process.stderr.write(`\n${error.message}\n`));
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, close);
  try {
    await executeTask(id, { validate, start: startProcess });
    process.stdout.write(`\nProject: ${taskLabel(readTask(id))}\n`);
  } catch (error) {
    await locked(async () => {
      const task = readTask(id);
      if (task.status === "pending") {
        task.status = "failed";
        task.error = error instanceof Error ? error.message : String(error);
        saveTask(task);
      }
    });
    throw error;
  } finally {
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.removeListener(signal, close);
  }
};
const main = async (): Promise<Action | void> => {
  const [cmd = "", id = "", value = "", revision = "", expectedTask = ""] = process.argv.slice(2);
  if (cmd === "worker") {
    await worker(id);
    return;
  }
  if (cmd === "prepare-origin")
    return merge(
      vars(backVariables("projectsserver_out", process.env.projectsserver_query)),
      profileAction({ str, bool }),
    );
  if (cmd === "post") {
    if (process.env.projectsserver_out === "back") performBack(process.env.dev_return);
    return;
  }
  if (cmd === "launch") {
    const origin = launchInput(process.env.projectsserver_query),
      s = create(origin.query, origin.returnTo);
    const initial = await loadSavedProjects(customScripts(), python());
    s.projects = initial.projects;
    s.warnings = initial.warnings;
    s.registryKey = registryKey();
    s.tasks = tasks();
    return merge(vars({ projectsserver_session: s.id }), render(s, true), {
      pulse: {
        src: "../bin/projectsserver",
        args: ["tick", s.id],
        interval: Math.min(60, Math.max(2, Number(str("refresh_seconds", "5")) || 5)),
        now: true,
      },
    });
  }
  const s = read(id);
  if (cmd === "tick") return refresh(s, s.registryKey !== registryKey());
  if (cmd === "refresh") return refresh(s, true);
  if (cmd === "query") {
    if (!freshSelection(s)) return {};
    s.view.query = value;
    return render(s);
  }
  if (cmd === "select") {
    if (!freshSelection(s)) return {};
    s.view.selected = value;
    save(s);
    return {};
  }
  if (cmd === "back") {
    if (backLevel(s)) return render(s, true);
    return finish({ projectsserver_out: "back", dev_return: s.returnTo });
  }
  if (cmd === "configure") {
    await osascript(
      'tell application id "com.runningwithcrayons.Alfred" to reveal workflow "com.izsk.projects-server" configuration true',
    );
    return {};
  }
  if (cmd === "menu") return menu(s, value);
  if (cmd === "terminal" || cmd === "finder" || cmd === "editor") {
    const project = s.projects.find((p) => p.id === value);
    if (!project) throw new Error("Select a project.");
    assertScope(project.path, roots());
    if (cmd === "finder") return { open: { type: "file", src: project.path } };
    if (cmd === "editor") {
      await openEditor({ str }, project.path);
      return {};
    }
    await openTerminal({ str }, { cwd: project.path });
    return {};
  }
  if (cmd === "add-project" || (cmd === "open" && !s.view.project && !(value || s.view.selected)))
    return {
      opendialog: {
        canchoosefiles: false,
        canchoosefolders: true,
        prompt: "Add Project",
        setvariable: "project_folder",
        action: script(["add-project-folder", s.id], true),
      },
    };
  if (cmd === "add-project-folder") {
    const entry = await addProject(process.env.project_folder || "");
    s.view.selected = entry.id;
    save(s);
    return refresh(s, true);
  }
  if (cmd === "remove-project") {
    const project = s.projects.find((p) => p.id === value);
    if (!project) throw new Error("Select a project.");
    await removeProject(project.id, project.path);
    if (s.view.project === project.id) backLevel(s);
    save(s);
    return refresh(s, true);
  }
  if (cmd === "open" && !s.view.project) {
    enterProject(s, value || s.view.selected);
    save(s);
    return merge(update({ root: { components: components("") } }, true), await refresh(s, true));
  }
  if (cmd === "stop") {
    const task = readTask(value);
    if (task.project.path !== projectFor(s).path) throw new Error("Task does not belong to this project.");
    await stopTask(task.id, roots());
    return refresh(read(id), false);
  }
  if (cmd === "add-custom") {
    projectFor(s);
    return editor(s);
  }
  if (cmd === "save-custom") {
    const project = projectFor(s);
    if (!project) throw new Error("Choose a project folder first.");
    assertScope(project.path, roots());
    await locked(async () => {
      const all = customScripts(),
        entries = all[project.path] || [];
      if (value && !entries.some((e) => e.id === value && e.revision === revision))
        throw new Error("Custom command changed. Reopen its editor.");
      const entry = customScript(
        value || `custom:${randomUUID()}`,
        process.env.command_name || "",
        process.env.command_text || "",
        process.env.command_url || "",
      );
      if (value && tasks().some((t) => t.project.path === project.path && t.script.id === value && active(t)))
        throw new Error("Stop this command before editing it.");
      all[project.path] = [...entries.filter((e) => e.id !== entry.id), entry];
      saveCustom(all);
    });
    const latest = read(id);
    if (!latest.view.project) latest.view.selected = project.id;
    save(latest);
    return merge({ sheet: { close: "commandEditor" } }, await refresh(latest, true));
  }
  const project = projectFor(s),
    selected = scriptFor(s, value),
    task = taskFor(s.tasks, project.path, selected.id);
  if (cmd === "copy") return copy(selected.command);
  if (cmd === "edit-custom") {
    if (!selected.id.startsWith("custom:")) throw new Error("Only saved custom commands can be edited.");
    return editor(s, selected);
  }
  if (cmd.startsWith("review-"))
    return review(
      s,
      selected,
      cmd === "review-remove" ? "remove" : cmd === "review-restart" ? "restart" : "run",
    );
  if (cmd === "browser" || (cmd === "open" && urlsFor(s, task).length)) {
    const current = task ? readTask(task.id) : undefined;
    const available = current ? await liveBrowserURLs([current]) : {};
    const urls = current ? available[current.id] || [] : [];
    if (!urls.length)
      throw new Error("No live web URL for this script. Check its terminal or set a custom localhost URL.");
    return urls.length === 1
      ? open(urls[0]!)
      : popup(
          "actionsButton",
          urls.map((url) => menuItem(url, ["browser-url", id, selected.id, url])),
        );
  }
  if (cmd === "browser-url") {
    const current = task ? readTask(task.id) : undefined;
    const available = current ? (await liveBrowserURLs([current]))[current.id] || [] : [];
    if (!available.includes(revision)) throw new Error("Web server URL changed. Refresh first.");
    return open(revision);
  }
  if (cmd === "open") return task && active(task) ? menu(s, selected.id) : review(s, selected, "run");
  if (cmd === "remove-custom") {
    if (!selected.id.startsWith("custom:") || selected.revision !== revision)
      throw new Error("Custom command changed. Review it again.");
    assertScope(project.path, roots());
    await locked(async () => {
      const all = customScripts(),
        entries = all[project.path] || [];
      if (!entries.some((e) => e.id === selected.id && e.revision === revision))
        throw new Error("Custom command changed. Refresh first.");
      if (tasks().some((t) => t.project.path === project.path && t.script.id === selected.id && active(t)))
        throw new Error("Stop this command before removing it.");
      all[project.path] = entries.filter((e) => e.id !== selected.id);
      saveCustom(all);
    });
    return merge({ sheet: { close: "review" } }, await refresh(read(id), true));
  }
  if (cmd === "run" || cmd === "restart") {
    if (selected.revision !== revision) throw new Error("Script changed. Review it again.");
    await validate(project, selected);
    if (cmd === "restart") {
      const reviewedTask = readTask(expectedTask);
      if (
        reviewedTask.project.path !== project.path ||
        reviewedTask.script.id !== selected.id ||
        reviewedTask.script.revision !== revision
      )
        throw new Error("Reviewed task changed. Open its actions again.");
      await stopTask(reviewedTask.id, roots());
    }
    await start(project, selected);
    return merge({ sheet: { close: "review" } }, await refresh(read(id), false));
  }
  throw new Error("Unknown Project command.");
};
{
  try {
    const action = await main();
    if (process.argv[2] !== "worker") process.stdout.write(JSON.stringify(action || {}));
  } catch (error) {
    if (process.argv[2] === "worker") {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    } else {
      const command = process.argv[2],
        message = error instanceof Error ? error.message : String(error);
      const field =
        command === "save-custom"
          ? "commandError"
          : ["run", "restart", "remove-custom"].includes(command || "")
            ? "reviewError"
            : "";
      process.stdout.write(
        JSON.stringify(
          field
            ? merge(errorStatus(error), update({ [field]: { text: message } }, true))
            : errorStatus(error),
        ),
      );
    }
  }
}
