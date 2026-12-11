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
