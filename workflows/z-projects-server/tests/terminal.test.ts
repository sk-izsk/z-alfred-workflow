import { expect, test } from "bun:test";
import { terminalPlan, terminalFailure } from "../../../shared/terminal.ts";
test("Ghostty creates its native configuration before setting properties and preserves command arguments", () => {
  const command = "printf '%s' 'literal $HOME `value`'";
  const plan = terminalPlan(
    { str: (key, fallback = "") => (key === "terminal_app" ? "Ghostty" : fallback) },
    { cwd: "/private/tmp", command },
  );
  const source = plan.args[1]!;
  expect(source).toContain("set config to new surface configuration");
  expect(source.indexOf("new surface configuration")).toBeLessThan(source.indexOf("set command of config"));
  expect(source).not.toContain("set config to {command:");
  expect(source).not.toContain(command);
  expect(plan.args.at(-2)).toContain(command);
  expect(plan.args.at(-1)).toBe("/private/tmp");
});
test("terminal failures retain actionable permission/error codes without exposing commands", () => {
  const denied = terminalFailure("Ghostty", { stderr: "Not authorized to send Apple events. (-1743)" });
  expect(denied.message).toContain("Allow Alfred to control Ghostty");
  const failure = terminalFailure("Ghostty", { stderr: "Cannot set SECRET_COMMAND_TEXT (-10006)" });
  expect(failure.message).toContain("AppleScript error -10006");
  expect(failure.message).not.toContain("SECRET_COMMAND_TEXT");
});

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { taskShellArgs } from "../src/task-input.ts";
test("terminal startup loads interactive tools and the task shell preserves that PATH", () => {
  const root = mkdtempSync("/tmp/project-shell-path-"),
    bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(root, ".zprofile"), "export PATH=/usr/bin:/bin\n");
  writeFileSync(join(root, ".zshrc"), 'export PATH="$ZDOTDIR/bin:$PATH"\n');
  writeFileSync(join(bin, "bun"), '#!/bin/sh\nprintf "fixture-bun-ran"\n', { mode: 0o700 });
  const plan = terminalPlan(
    { str: (key, fallback = "") => (key === "terminal_app" ? "Ghostty" : fallback) },
    { cwd: root, command: "bun run dev" },
  );
  const flags = plan.args[1]!.match(/\/bin\/zsh (-[a-z]+)/)![1]!;
  const env = { HOME: root, ZDOTDIR: root, HISTFILE: "/dev/null", PATH: "/usr/bin:/bin", TERM: "dumb" };
  try {
    const command = "exec /bin/zsh " + taskShellArgs().join(" ");
    const working = spawnSync("/bin/zsh", [flags, command], {
      env,
      input: "bun run dev\n",
      encoding: "utf8",
    });
    expect(working.status).toBe(0);
    expect(working.stdout).toContain("fixture-bun-ran");
    // A second login overwrites the PATH from the terminal, reproducing exit 127.
    const reset = spawnSync("/bin/zsh", [flags, "exec /bin/zsh -l"], {
      env,
      input: "bun run dev\n",
      encoding: "utf8",
    });
    expect(reset.status).toBe(127);
    const noninteractive = spawnSync("/bin/zsh", ["-lc", command], {
      env,
      input: "bun run dev\n",
      encoding: "utf8",
    });
    expect(noninteractive.status).toBe(127);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
