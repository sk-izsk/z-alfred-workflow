import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { loadProject, validateScript, customScript, consoleEntries, localURL } from "../src/projects.ts";
const fixture = () => realpathSync(mkdtempSync("/tmp/project-metadata-"));
test("an added JavaScript project exposes server, build, test and worker commands without executing them", async () => {
  const root = fixture();
  try {
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        name: "Example",
        scripts: { dev: "vite", build: "vite build", test: "bun test", worker: "node worker.js" },
      }),
    );
    writeFileSync(join(root, "pnpm-lock.yaml"), "");
    const p = (await loadProject(root, root))!;
    expect(p.scripts.map((s) => s.name)).toEqual(["dev", "build", "test", "worker"]);
    expect(p.scripts.map((s) => s.server)).toEqual([true, false, false, false]);
    expect(p.scripts[0]!.command).toBe("pnpm run 'dev'");
    await validateScript(p, p.scripts[1]!, [root], {}, "python3");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("Python files, console entries and shell scripts remain available alongside servers", async () => {
  const root = fixture();
  try {
    mkdirSync(join(root, ".venv/bin"), { recursive: true });
    writeFileSync(join(root, ".venv/bin/python"), "fixture");
    writeFileSync(join(root, "app.py"), "from fastapi import FastAPI\napp = FastAPI()");
    writeFileSync(join(root, "worker.py"), 'print("worker")');
    writeFileSync(join(root, "pyproject.toml"), '[project.scripts]\nworker = "sample.worker:main"\n');
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts/check.sh"), "exit 1");
    const p = (await loadProject(root, root))!;
    expect(p.scripts.map((s) => s.id)).toEqual([
      "python:app.py",
      "python:worker.py",
      "entry:worker",
      "file:scripts/check.sh",
    ]);
    expect(p.scripts[0]!.command).toContain("-m uvicorn");
    expect(p.scripts[0]!.command).toContain(".venv/bin/python");
    expect(p.scripts[1]!.server).toBe(false);
    expect(
      consoleEntries('[project.scripts]\nweb = "sample:main"\n[project]\nname = "ignored:value"'),
    ).toEqual([["web", "sample:main"]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("execution rejects a changed script, changed manager, symlink replacement or unregistered folder", async () => {
  const root = fixture();
  try {
    const path = join(root, "package.json");
    writeFileSync(path, '{"scripts":{"dev":"vite"}}');
    const p = (await loadProject(root, root))!,
      selected = p.scripts[0]!;
    await validateScript(p, selected, [root], {}, "python3");
    writeFileSync(path, '{"scripts":{"dev":"other"}}');
    await expect(validateScript(p, selected, [root], {}, "python3")).rejects.toThrow("changed");
    writeFileSync(path, '{"scripts":{"dev":"vite"}}');
    writeFileSync(join(root, "bun.lock"), "");
    await expect(validateScript(p, selected, [root], {}, "python3")).rejects.toThrow("changed");
    await expect(validateScript(p, selected, [], {}, "python3")).rejects.toThrow("outside");
    const alias = join(root, "alias");
    symlinkSync(root, alias);
    await expect(validateScript({ ...p, path: alias }, selected, [root], {}, "python3")).rejects.toThrow(
      "moved",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("custom commands and localhost URLs retain their validation", async () => {
  const root = fixture();
  try {
    writeFileSync(
      join(root, ".projects-server.json"),
      JSON.stringify({
        scripts: {
          api: { command: "python3 -m http.server 8000", url: "http://localhost:8000/docs" },
          worker: "python worker.py",
        },
      }),
    );
    const extra = customScript("custom:test", "Check", "python3 check.py");
    const p = (await loadProject(root, root, { [root]: [extra] }))!;
    expect(p.scripts).toHaveLength(3);
    for (const url of [
      "javascript:alert(1)",
      "https://example.com",
      "http://secret@localhost:8000",
      "http://localhost:8000/?token=secret",
    ])
      expect(() => localURL(url)).toThrow();
    expect(localURL("http://0.0.0.0:8000")).toBe("http://localhost:8000/");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
