import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  discover,
  folders,
  loadProject,
  validateScript,
  canonicalRoots,
  within,
  customScript,
  consoleEntries,
  localURL,
} from "../src/projects.ts";
const fixture = () => realpathSync(mkdtempSync(join(tmpdir(), "projects-discovery-")));
const put = (path: string, content: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};
test("discovers overlapping roots, nested JS projects, Python scripts and shell commands without executing any", async () => {
  const root = fixture();
  try {
    put(
      join(root, "web/package.json"),
      JSON.stringify({ name: "Sample Web", scripts: { dev: "vite", test: "bun test", build: "vite build" } }),
    );
    put(join(root, "web/pnpm-lock.yaml"), "");
    put(join(root, "web/packages/docs/package.json"), JSON.stringify({ scripts: { dev: "astro dev" } }));
    put(join(root, "api/pyproject.toml"), '[project.scripts]\nworker = "sample.worker:main"\n');
    put(join(root, "api/main.py"), 'raise Exception("must never execute")');
    put(join(root, "api/scripts/seed.py"), 'raise Exception("must never execute")');
    put(join(root, "api/scripts/check.sh"), "exit 1");
    put(join(root, "api/pkg/module.py"), 'raise Exception("must never execute")');
    for (const skip of ["node_modules", "dist", ".git", ".venv", "venv", "coverage"])
      put(join(root, `web/${skip}/bad/package.json`), '{"scripts":{"dev":"exit 1"}}');
    symlinkSync(join(root, "web"), join(root, "web/loop"));
    const found = await discover([root, join(root, "web"), root], 6);
    expect(found.warnings).toEqual([]);
    expect(found.projects).toHaveLength(3);
    const web = found.projects.find((p) => p.name === "Sample Web")!;
    expect(web.scripts.map((s) => s.command)).toEqual([
      "pnpm run 'dev'",
      "pnpm run 'test'",
      "pnpm run 'build'",
    ]);
    const api = found.projects.find((p) => p.name === "api")!;
    expect(api.scripts.map((s) => s.id)).toEqual([
      "python:main.py",
      "entry:worker",
      "file:scripts/check.sh",
      "file:scripts/seed.py",
    ]);
    expect(api.scripts.find((s) => s.id === "entry:worker")!.command).toContain(
      'importlib.import_module("sample.worker")',
    );
    put(join(root, "later/package.json"), '{"scripts":{"dev":"next dev"}}');
    expect((await discover([root], 6)).projects).toHaveLength(4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("one malformed or unavailable project does not stop a scan; depth and root boundaries apply", async () => {
  const root = fixture(),
    outside = fixture();
  try {
    put(join(root, "broken/package.json"), "bad JSON");
    put(join(root, "good/package.json"), '{"scripts":{"dev":"vite"}}');
    put(join(root, "deep/one/two/package.json"), '{"scripts":{"start":"node ."}}');
    put(join(outside, "package.json"), '{"scripts":{"dev":"exit 1"}}');
    symlinkSync(outside, join(root, "outside"));
    const found = await discover([root, join(root, "missing")], 1);
    expect(found.projects.map((p) => p.name)).toEqual(["good"]);
    expect(found.warnings).toHaveLength(2);
    expect(within(join(root, "child"), root)).toBe(true);
    expect(within(root + "-other", root)).toBe(false);
    expect(canonicalRoots([root, root]).roots).toEqual([root]);
    expect(folders(`${root}\n${root}\n`)).toEqual([root]);
    expect(() => folders("relative/folder")).toThrow("absolute");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});
test("launch validation rejects changed commands, removed scripts, changed package managers and scope escapes", async () => {
  const root = fixture();
  try {
    const pkg = join(root, "package.json");
    put(pkg, '{"scripts":{"dev":"vite"}}');
    const original = (await loadProject(root, root))!,
      selected = original.scripts[0]!;
    await validateScript(original, selected, [root], {}, "python3");
    put(pkg, '{"scripts":{"dev":"other command"}}');
    await expect(validateScript(original, selected, [root], {}, "python3")).rejects.toThrow("changed");
    put(pkg, '{"scripts":{"build":"vite build"}}');
    await expect(validateScript(original, selected, [root], {}, "python3")).rejects.toThrow("changed");
    put(pkg, '{"scripts":{"dev":"vite"}}');
    put(join(root, "bun.lock"), "");
    await expect(validateScript(original, selected, [root], {}, "python3")).rejects.toThrow("changed");
    await expect(validateScript(original, selected, [root + "-other"], {}, "python3")).rejects.toThrow(
      "outside",
    );
    const alternate = join(root, "alias");
    symlinkSync(root, alternate);
    await expect(
      validateScript({ ...original, path: alternate }, selected, [root], {}, "python3"),
    ).rejects.toThrow("moved");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("Python uses an existing virtualenv, simple TOML console entries and Django runserver", async () => {
  const root = fixture();
  try {
    put(join(root, "manage.py"), "print('example')");
    put(join(root, ".venv/bin/python"), "fixture executable path only");
    const project = (await loadProject(root, root))!;
    expect(project.scripts[0]!.command).toContain(".venv/bin/python'");
    expect(project.scripts[0]!.command).toContain("runserver");
    expect(
      consoleEntries(
        '[project.scripts]\n"web-app" = "sample.web:app.run" # comment\n[tool.poetry.scripts]\nworker = \'sample:main\'\nbad = {callable = "ignored:main"}\n[project]\nname = "ignored:name"',
      ),
    ).toEqual([
      ["web-app", "sample.web:app.run"],
      ["worker", "sample:main"],
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("custom scripts and checked-in commands need minimal setup and safe browser URLs", async () => {
  const root = fixture();
  try {
    put(
      join(root, ".projects-server.json"),
      JSON.stringify({
        name: "Example API",
        scripts: {
          api: { command: "python3 -m http.server 8000", url: "http://localhost:8000/docs" },
          test: "python3 -m unittest",
        },
      }),
    );
    const custom = customScript("custom:example", "Worker", "python3 worker.py");
    const project = (await loadProject(root, root, { [root]: [custom] }))!;
    expect(project.name).toBe("Example API");
    expect(project.scripts).toHaveLength(3);
    expect(project.scripts[0]!.url).toBe("http://localhost:8000/docs");
    for (const url of [
      "javascript:alert(1)",
      "https://example.com",
      "http://localhost.evil:8000",
      "http://secret@localhost:8000",
      "http://localhost:8000/?token=secret",
    ])
      expect(() => localURL(url)).toThrow();
    expect(localURL("http://0.0.0.0:8000")).toBe("http://localhost:8000/");
    expect(() => customScript("id", "", "command")).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
