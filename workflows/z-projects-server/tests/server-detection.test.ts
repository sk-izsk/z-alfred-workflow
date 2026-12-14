import { expect, test } from "bun:test";
import { serverCommand, packageServer, pythonServer } from "../src/server-detection.ts";
import { quote } from "../src/projects.ts";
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
