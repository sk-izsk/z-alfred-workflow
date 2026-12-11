import { terminalConfiguration } from "../../../shared/terminal.ts";
import { hyperConfiguration } from "../../../shared/ui-profile.ts";
import pkg from "../package.json" with { type: "json" };
const text = (variable: string, label: string, value: string, description: string) => ({
  type: "textfield",
  variable,
  label,
  description,
  config: { default: value, placeholder: value, required: false },
});
export const infoPlist = {
  bundleid: "com.izsk.projects-server",
  name: "Projects Server",
  createdby: "izsk",
  category: "Tools",
  disabled: false,
  version: pkg.version,
  description: pkg.description,
  webaddress: "https://github.com/sk-izsk/z-alfred-workflow/tree/dev/workflows/z-projects-server",
  objects: [
    {
      uid: "KEYWORD",
      type: "alfred.workflow.input.keyword",
      version: 1,
      config: {
        keyword: "{var:kw_main}",
        text: "Projects Server",
        subtext: pkg.description,
        argumenttype: 1,
        withspace: true,
      },
    },
    {
      uid: "TRIGGER",
      type: "alfred.workflow.trigger.external",
      version: 1,
      config: { triggerid: "open", availableviaurlscheme: true },
    },
    {
      uid: "MODE",
      type: "alfred.workflow.utility.json",
      version: 1,
      config: {
        json: JSON.stringify({
          alfredworkflow: { arg: "{query}", config: { launchmode: "{var:launch_external}" } },
        }),
      },
    },
    {
      uid: "UI",
      type: "alfred.workflow.userinterface.alfredui",
      version: 1,
      config: { path: "projectsserver.alfredui", stackview: true, launchmode: 0 },
    },
    {
      uid: "POST",
      type: "alfred.workflow.action.script",
      version: 2,
      config: {
        script: "./bin/projectsserver post",
        type: 11,
        scriptargtype: 1,
        escaping: 0,
        scriptfile: "",
        concurrently: false,
      },
    },
  ],
  connections: Object.fromEntries(
    [
      ["KEYWORD", "MODE"],
      ["TRIGGER", "MODE"],
      ["MODE", "UI"],
      ["UI", "POST"],
    ].map(([a, b]) => [a, [{ destinationuid: b, modifiers: 0, modifiersubtext: "", vitoclose: false }]]),
  ),
  uidata: Object.fromEntries(
    ["KEYWORD", "TRIGGER", "MODE", "UI", "POST"].map((id, i) => [
      id,
      { xpos: i * 190, ypos: id === "TRIGGER" ? 180 : 40 },
    ]),
  ),
  userconfigurationconfig: [
    text("kw_main", "Keyword", "projects-server", "Open Projects Server."),
    {
      type: "textarea",
      variable: "watch_folders",
      label: "Watched parent folders",
      description:
        "One absolute folder path per line (~ is supported). Projects are discovered recursively on open and Refresh. Nothing runs automatically.",
      config: { default: "~/Projects", required: false },
    },
    text(
      "scan_depth",
      "Discovery depth",
      "6",
      "Nested folder levels to inspect (0–12). Dependencies, hidden folders and build output are skipped.",
    ),
    text(
      "python_command",
      "Python executable",
      "python3",
      "Use the project's .venv/bin/python first, otherwise this executable. No environments or dependencies are installed.",
    ),
    ...hyperConfiguration(),
    ...terminalConfiguration(),
    text(
      "refresh_seconds",
      "Refresh interval (seconds)",
      "5",
      "Refresh task status only while this window is open; range 2–60 seconds. Project discovery runs on open and Refresh.",
    ),
    text("actions_shortcut", "Actions shortcut", "⌘K", "Open actions."),
    text("node_path", "Node.js executable", "", "Optional absolute executable path."),
    {
      type: "popupbutton",
      variable: "launch_external",
      label: "Open window",
      config: {
        default: "0",
        pairs: [
          ["Inside Alfred", "0"],
          ["Separate window", "1"],
        ],
      },
    },
  ],
  variablesdontexport: [],
  readme:
    "Show only projects with a runnable server. Start, stop, restart and open project servers in your selected terminal. Configure Watched parent folders (one per line). Nothing runs until you review and launch it. Command-K offers start, stop, restart, browser and Add Server actions. Back (Hyper+B) returns one level or to Dev. Built with help from AI tools.",
};
