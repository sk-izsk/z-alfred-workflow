import { addProject } from "../src/registry.ts";
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { create, save, read, enterProject, backLevel, saveCustom, customScripts } from "../src/state.ts";
import { customScript, loadProject } from "../src/projects.ts";
import { launchInput } from "../src/navigation.ts";
import { components, toolWindow } from "../ui/window.ts";
const collectIDs = (value: any, out: string[] = []): string[] => {
  if (value && typeof value === "object") {
    if (value.id) out.push(value.id);
    for (const child of Object.values(value)) collectIDs(child, out);
  }
  return out;
};
const isolated = async (
  body: (root: string, cli: (args: string[], extra?: Record<string, string>) => any) => Promise<void>,
) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "projects-ui-")));
  const prior = { data: process.env.alfred_workflow_data, cache: process.env.alfred_workflow_cache };
  process.env.alfred_workflow_data = join(root, "data");
  process.env.alfred_workflow_cache = join(root, "cache");
  const cli = (args: string[], extra = {}) =>
    JSON.parse(
      execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), ...args], {
        encoding: "utf8",
        env: {
          ...process.env,
          alfred_workflow_data: join(root, "data"),
          alfred_workflow_cache: join(root, "cache"),
          ...extra,
        },
      }),
    );
  try {
    await addProject(root);
    await body(root, cli);
  } finally {
    if (prior.data === undefined) delete process.env.alfred_workflow_data;
    else process.env.alfred_workflow_data = prior.data;
    if (prior.cache === undefined) delete process.env.alfred_workflow_cache;
    else process.env.alfred_workflow_cache = prior.cache;
    rmSync(root, { recursive: true, force: true });
  }
};
test("Dev launch and Back preserve every navigation level, query and selected project", async () =>
  isolated(async (root, cli) => {
    writeFileSync(
      join(root, "package.json"),
      '{"name":"Example","scripts":{"dev":"vite","test":"bun test"}}',
    );
    const token = "12345678-1234-1234-1234-123456789abc";
    const envelope =
      "dev:v1:" + Buffer.from(JSON.stringify({ returnTo: token, query: "Example" })).toString("base64url");
    expect(launchInput(envelope)).toEqual({ returnTo: token, query: "Example" });
    const s = create("Example", token);
    s.projects = [(await loadProject(root, root))!];
    s.view.selected = s.projects[0]!.id;
    save(s);
    const opened = cli(["open", s.id, s.projects[0]!.id]);
    expect(opened.update.ids.items.data.src).toHaveLength(2);
    expect(read(s.id).view.query).toBe("");
    const menu = cli(["menu", s.id, "package:dev"]);
    const run = menu.popupmenu.menu.find((c: { text?: string }) => c.text === "Run Script");
    expect(run.action.args[0]).toBe("run");
    expect(run.action.async).toBe(true);
    expect(
      menu.popupmenu.menu.some((c: { text?: string }) => c.text === "Run Server & Open in Default Browser"),
    ).toBe(true);
    // Enter goes straight to guarded execution: a changed source fails without a review sheet.
    writeFileSync(join(root, "package.json"), '{"scripts":{"dev":"changed"}}');
    const direct = cli(["open", s.id, "package:dev"]);
    expect(direct.sheet).toBeUndefined();
    expect(direct.update.ids.statusLabel.text).toContain("changed");
    writeFileSync(
      join(root, "package.json"),
      '{"name":"Example","scripts":{"dev":"vite","test":"bun test"}}',
    );
    const restored = cli(["back", s.id]);
    expect(restored.update.ids.items.data.src).toHaveLength(1);
    expect(read(s.id).view).toEqual({ project: "", query: "Example", selected: s.projects[0]!.id });
    expect(cli(["back", s.id]).finish.variables).toEqual({ projectsserver_out: "back", dev_return: token });
    const empty = create("", "");
    expect(backLevel(empty)).toBe(false);
    expect(() => enterProject(empty, "unknown")).toThrow();
  }));
test("custom command edits/removals reject stale revisions, do not change project files, and never execute", async () =>
  isolated(async (root, cli) => {
    writeFileSync(join(root, "package.json"), "{}");
    const s = create("", "");
    const project = (await loadProject(root, root))!;
    s.projects = [project];
    enterProject(s, project.id);
    save(s);
    const edit = cli(["add-custom", s.id]);
    expect(collectIDs(edit)).toContain("commandEditorBack");
    expect(edit.sheet.root.components[0].layout).toBe("inline");
    expect(edit.sheet.root.components[0].direction).toBe("vertical");
    const command = 'printf "fixture only"';
    const result = cli(["save-custom", s.id], {
      command_name: "Example",
      command_text: command,
      command_url: "http://localhost:8000",
    });
    expect(result.sheet.close).toBe("commandEditor");
    const added = customScripts()[root]![0]!;
    expect(added.command).toBe(command);
    const rejected = cli(["save-custom", s.id, added.id, "stale"], {
      command_name: "Changed",
      command_text: "exit 99",
    });
    expect(rejected.update.ids.commandError.text).toContain("changed");
    expect(customScripts()[root]![0]!.name).toBe("Example");
    const refused = cli(["remove-custom", s.id, added.id, "stale"]);
    expect(refused.update.ids.reviewError.text).toContain("changed");
    const removed = cli(["remove-custom", s.id, added.id, added.revision]);
    expect(removed.sheet.close).toBe("review");
    expect(customScripts()[root]).toEqual([]);
    expect((await loadProject(root, root))!.scripts).toEqual([]);
    // A different project's command is never overwritten through an ID from this project.
    const foreign = customScript("custom:foreign", "Foreign", "exit 2");
    saveCustom({ [join(root, "other")]: [foreign] });
    const changed = cli(["save-custom", s.id, foreign.id, foreign.revision], {
      command_name: "Forged",
      command_text: "exit 3",
    });
    expect(changed.update.ids.commandError.text).toContain("changed");
    expect(customScripts()[join(root, "other")]).toEqual([foreign]);
  }));
test("direct scripts that changed on disk fail before a terminal can open", async () =>
  isolated(async (root, cli) => {
    const path = join(root, "package.json");
    writeFileSync(path, '{"scripts":{"dev":"vite"}}');
    const s = create("", ""),
      project = (await loadProject(root, root))!,
      selected = project.scripts[0]!;
    s.projects = [project];
    enterProject(s, project.id);
    save(s);
    writeFileSync(path, '{"scripts":{"dev":"changed"}}');
    const refused = cli(["run", s.id, selected.id, selected.revision]);
    expect(refused.update.ids.statusLabel.text).toContain("changed");
    expect(refused.sheet).toBeUndefined();
  }));
test("native row bindings exist, IDs are unique, every sheet field has an environment source", async () =>
  isolated(async (root, cli) => {
    mkdirSync(join(root, "web"));
    writeFileSync(join(root, "web/package.json"), '{"scripts":{"dev":"vite"}}');
    const s = create("", ""),
      action = cli(["refresh", s.id]);
    const ids = collectIDs(components());
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of action.update.ids.items.data.src)
      for (const key of Object.keys(row)) if (key.includes(".")) expect(ids).toContain(key.split(".")[0]!);
    expect(toolWindow.variablesconfig.command_text.scriptenv).toBe(true);
    expect(toolWindow.variablesconfig.projectsserver_session.scriptenv).toBe(true);
    expect(JSON.stringify(toolWindow)).not.toContain("swiss_return");
  }));

test("Add Project chooses a folder and only explicitly added projects appear", async () =>
  isolated(async (root, cli) => {
    const s = create("", "");
    const actions = cli(["menu", s.id]);
    expect(actions.popupmenu.menu.some((item: { text: string }) => item.text === "Add Project…")).toBe(true);
    const dialog = cli(["add-project", s.id]);
    expect(dialog.opendialog.canchoosefolders).toBe(true);
    mkdirSync(join(root, "nested"));
    writeFileSync(join(root, "nested/package.json"), '{"scripts":{"dev":"vite"}}');
    const initial = cli(["refresh", s.id]);
    expect(initial.update.ids.items.data.src).toHaveLength(1);
    const added = cli(["add-project-folder", s.id], { project_folder: join(root, "nested") });
    expect(added.update.ids.items.data.src).toHaveLength(2);
    const entry = read(s.id).projects.find((p) => p.path === join(root, "nested"))!;
    cli(["remove-project", s.id, entry.id]);
    expect(read(s.id).projects).toHaveLength(1);
    expect((await loadProject(join(root, "nested"), join(root, "nested")))!.scripts).toHaveLength(1);
  }));

test("project-level quick server actions bind the project, server and revision without entering its scripts", async () =>
  isolated(async (root, cli) => {
    writeFileSync(join(root, "package.json"), '{"scripts":{"dev":"next dev","build":"next build"}}');
    const s = create("", "");
    s.projects = [(await loadProject(root, root))!];
    s.view.selected = s.projects[0]!.id;
    save(s);
    const menu = cli(["menu", s.id, s.view.selected]).popupmenu.menu;
    const combined = menu.find((v: { text: string }) => v.text === "Run Server & Open in Default Browser");
    const selected = s.projects[0]!.scripts.find((v) => v.id === "package:dev")!;
    expect(combined.action.args).toEqual([
      "server-run-browser",
      s.id,
      s.view.selected,
      selected.id,
      selected.revision,
    ]);
    expect(menu.some((v: { text: string }) => v.text === "Run Server")).toBe(true);
    expect(read(s.id).view.project).toBe("");
    writeFileSync(join(root, "package.json"), '{"scripts":{"dev":"changed"}}');
    const refused = cli(combined.action.args);
    expect(refused.update.ids.statusLabel.text).toContain("changed");
    expect(refused.sheet).toBeUndefined();
  }));

test("project browser commands preserve the current navigation and bind writes to the selected project", async () =>
  isolated(async (root, cli) => {
    writeFileSync(join(root, "package.json"), '{"name":"Example","scripts":{"dev":"vite"}}');
    const s = create("Example", "");
    s.projects = [(await loadProject(root, root))!];
    s.view.selected = s.projects[0]!.id;
    save(s);
    const menu = cli(["menu", s.id, s.view.selected]).popupmenu.menu;
    expect(menu.some((v: { text: string }) => v.text.startsWith("Browser for This Project"))).toBe(true);
    const chooser = cli(["choose-project-browser", s.id, s.view.selected]);
    expect(chooser.opendialog.filetypes).toEqual(["com.apple.application-bundle"]);
    expect(chooser.opendialog.setvariable).toBe("browser_file");
    expect(toolWindow.variablesconfig.browser_file.scriptenv).toBe(true);
    const refused = cli(["set-project-browser", s.id, s.view.selected, "default", root + "/other"]);
    expect(refused.update.ids.statusLabel.text).toContain("changed");
    cli(["set-project-browser", s.id, s.view.selected, "default", root]);
    expect(read(s.id).view).toEqual(s.view);
  }));
