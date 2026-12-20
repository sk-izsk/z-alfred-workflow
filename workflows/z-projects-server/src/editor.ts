import { isAbsolute } from "node:path";
import { statSync } from "node:fs";
import { exec } from "../../../shared/proc.ts";
type Settings = { str: (key: string, fallback?: string) => string };
const editors = [
  "Visual Studio Code",
  "Visual Studio Code - Insiders",
  "RSCode",
  "Cursor",
  "Windsurf",
  "Zed",
  "VSCodium",
  "Sublime Text",
  "Nova",
  "BBEdit",
];
export const editorConfiguration = () => [
  {
    type: "popupbutton",
    variable: "editor_app",
    label: "Code editor",
    description: "Used by Open in Editor. Install the selected app separately.",
    config: {
      default: "Visual Studio Code",
      pairs: [
        ...editors.map((app) => [app === "Visual Studio Code" ? "VS Code" : app, app]),
        ["Custom app…", "custom"],
      ],
    },
  },
  {
    type: "textfield",
    variable: "editor_custom",
    label: "Custom code editor",
    description: "App name or absolute .app path, used when Custom app is selected.",
    config: { default: "", required: false },
  },
];
export const editorPlan = (settings: Settings, folder: string): { file: string; args: string[] } => {
  if (!isAbsolute(folder) || !statSync(folder).isDirectory())
    throw new Error("Project folder is unavailable.");
  const chosen = settings.str("editor_app", "Visual Studio Code");
  const app = chosen === "custom" ? settings.str("editor_custom") : chosen;
  if (!app || app.length > 500 || app.includes("\0") || (chosen !== "custom" && !editors.includes(chosen)))
    throw new Error("Choose a code editor in Workflow Settings.");
  return { file: "/usr/bin/open", args: ["-a", app, folder] };
};
export const openEditor = async (settings: Settings, folder: string, execute = exec): Promise<void> => {
  const plan = editorPlan(settings, folder);
  await execute(plan.file, plan.args);
};
