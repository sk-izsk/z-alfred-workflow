import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { editorPlan, openEditor, editorConfiguration } from "../src/editor.ts";
test("editor selection defaults to VS Code and passes paths literally to the stubbed opener", async () => {
  const root = mkdtempSync("/tmp/project editor $()-");
  try {
    const settings = { str: (_key: string, fallback = "") => fallback };
    expect(editorPlan(settings, root)).toEqual({
      file: "/usr/bin/open",
      args: ["-a", "Visual Studio Code", root],
    });
    const calls: unknown[] = [];
    await openEditor(
      { str: (key, fallback = "") => (key === "editor_app" ? "Zed" : fallback) },
      root,
      async (file, args) => {
        calls.push({ file, args });
        return "";
      },
    );
    expect(calls).toEqual([{ file: "/usr/bin/open", args: ["-a", "Zed", root] }]);
    const custom = {
      str: (key: string, fallback = "") =>
        key === "editor_app"
          ? "custom"
          : key === "editor_custom"
            ? "/Applications/Example Editor.app"
            : fallback,
    };
    expect(editorPlan(custom, root).args).toEqual(["-a", "/Applications/Example Editor.app", root]);
    expect(() => editorPlan({ str: () => "" }, root)).toThrow();
    expect(editorConfiguration()[0]!.config.default).toBe("Visual Studio Code");
    expect(editorConfiguration()[0]!.config.pairs).toContainEqual(["RSCode", "RSCode"]);
    expect(editorPlan({ str: () => "RSCode" }, root).args).toEqual(["-a", "RSCode", root]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
