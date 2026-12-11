import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { serverCommand, packageServer, pythonServer } from "../src/server-detection.ts";
import { discover, quote, validateScript, loadProject, customScript } from "../src/projects.ts";
const readEntry = (file: string) => (file === "server.js" ? "app.listen(3000)" : 'console.log("worker")');

test("server command detection rejects build/test tools, background workers and mere web dependencies", () => {
  for (const command of [
    "vite",
    "vite --host",
    "next dev",
    "astro preview",
    "npx serve dist",
    ".venv/bin/uvicorn app:app",
    "python3 -m http.server",
    "flask --app app run",
    "python manage.py runserver",
    "webpack serve",
  ])
    expect(serverCommand(command)).toBe(true);
  for (const command of [
    "vite build",
    "next build",
    "astro build",
    "tsc --watch",
    "bun test",
    "node worker.js",
    "python3 main.py",
    'echo "vite"',
    "git status",
    "uvicorn --help",
  ])
    expect(serverCommand(command)).toBe(false);
  const scripts = {
    dev: "vite",
    build: "vite build",
    test: "vite",
    watch: "tsc -w",
    serve: "npm run dev",
    cycle: "npm run cycle",
    api: "node server.js",
    worker: "node worker.js",
    verify: "eslint server.js",
    syntax: "node --check server.js",
  };
  expect(packageServer("dev", scripts, readEntry)).toBe(true);
  expect(packageServer("serve", scripts, readEntry)).toBe(true);
  expect(packageServer("api", scripts, readEntry)).toBe(true);
  for (const name of ["build", "test", "watch", "cycle", "worker", "verify", "syntax"])
    expect(packageServer(name, scripts, readEntry)).toBe(false);
});
test("Python entry points get commands that actually launch their framework server", () => {
  expect(pythonServer("app.py", "from fastapi import FastAPI\napp = FastAPI()", "'python3'", quote)).toBe(
    "'python3' -m uvicorn 'app:app' --reload",
  );
  expect(pythonServer("web.py", "from flask import Flask\nweb = Flask(__name__)", "'python3'", quote)).toBe(
    "'python3' -m flask --app 'web:web' run",
  );
  expect(
    pythonServer("dashboard.py", 'import streamlit as st\nst.title("Example")', "'python3'", quote),
  ).toContain("-m streamlit run");
  expect(pythonServer("main.py", "app.run()", "'python3'", quote)).toBe("'python3' -u 'main.py'");
  expect(pythonServer("worker.py", 'print("worker")', "'python3'", quote)).toBeUndefined();
});
test("discovery excludes repositories with no server even if README mentions a web framework", async () => {
  const root = realpathSync(mkdtempSync("/tmp/server-only-projects-"));
  const put = (folder: string, name: string, content: string) => {
    mkdirSync(`${root}/${folder}`, { recursive: true });
    writeFileSync(`${root}/${folder}/${name}`, content);
  };
  try {
    put(
      "library",
      "package.json",
      JSON.stringify({
        dependencies: { express: "*" },
        scripts: { build: "tsc", test: "bun test", worker: "node worker.js" },
      }),
    );
    put("library", "README.md", "A YouTube project using Express and Vite");
    put("worker", "main.py", 'print("YouTube worker")');
    put("api", "app.py", "from fastapi import FastAPI\napp = FastAPI()");
    put(
      "web",
      "package.json",
      JSON.stringify({ scripts: { dev: "vite", test: "bun test", build: "vite build" } }),
    );
    put(
      "custom",
      ".projects-server.json",
      JSON.stringify({
        scripts: {
          serve: { command: "./start-local", server: true },
          worker: "python worker.py",
          disabled: { command: "vite", server: false },
        },
      }),
    );
    const result = await discover([root], 3);
    expect(result.projects.map((p) => p.name)).toEqual(["api", "custom", "web"]);
    expect(result.projects.every((p) => p.scripts.length === 1 && p.scripts[0]!.server)).toBe(true);
    const legacy = customScript("custom:legacy", "API", "uvicorn app:app");
    delete legacy.server;
    const custom = { [`${root}/web`]: [legacy] };
    const web = (await loadProject(`${root}/web`, root, custom))!;
    expect((await validateScript(web, legacy, [root], custom, "python3")).command).toBe("uvicorn app:app");
    const library = (await loadProject(`${root}/library`, root))!;
    await expect(validateScript(library, library.scripts[0]!, [root], {}, "python3")).rejects.toThrow(
      "does not start a server",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
