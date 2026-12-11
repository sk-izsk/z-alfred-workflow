import pkg from "../package.json" with { type: "json" };
const object = (uid: string, type: string, config: object, version = 1) => ({
  uid,
  type: `alfred.workflow.${type}`,
  config,
  version,
});
const link = (destinationuid: string) => ({
  destinationuid,
  modifiers: 0,
  modifiersubtext: "",
  vitoclose: false,
});
const field = (variable: string, label: string, value: string, description: string) => ({
  type: "textfield",
  variable,
  label,
  description,
  config: { default: value, placeholder: value, required: false, trim: true },
});
export const infoPlist = {
  bundleid: "com.izsk.theme",
  name: "Theme Browser",
  createdby: "izsk",
  category: "Tools",
  disabled: false,
  version: pkg.version,
  description: pkg.description,
  webaddress: "https://github.com/sk-izsk/z-alfred-workflow/tree/dev/workflows/z-theme",
  objects: [
    object("KEYWORD", "input.keyword", {
      keyword: "{var:kw_main}",
      text: "Theme Browser",
      subtext: "Arrow keys preview installed themes; Return applies",
      withspace: true,
      argumenttype: 1,
    }),
    object("TRIGGER", "trigger.external", { triggerid: "open", availableviaurlscheme: true }),
    object("UI", "userinterface.alfredui", { path: "theme.alfredui", stackview: true, launchmode: 0 }),
    object(
      "POST",
      "action.script",
      {
        script: "./bin/theme post",
        scriptargtype: 1,
        type: 11,
        escaping: 0,
        scriptfile: "",
        concurrently: false,
      },
      2,
    ),
    object(
      "QUICK",
      "input.scriptfilter",
      {
        keyword: "{var:kw_quick}",
        title: "Apply an Alfred Theme",
        subtext: "Search installed themes in Alfred's standard list",
        script: './bin/theme filter "$1"',
        scriptargtype: 1,
        type: 11,
        escaping: 102,
        scriptfile: "",
        withspace: true,
        argumenttype: 1,
        argumenttreatemptyqueryasnil: false,
        alfredfiltersresults: false,
        queuemode: 2,
        queuedelaymode: 0,
        queuedelayimmediatelyinitially: true,
      },
      3,
    ),
    object(
      "QUICKAPPLY",
      "action.script",
      {
        script: './bin/theme quick-apply "$1"',
        scriptargtype: 1,
        type: 11,
        escaping: 0,
        scriptfile: "",
        concurrently: false,
      },
      2,
    ),
  ],
  connections: {
    KEYWORD: [link("UI")],
    TRIGGER: [link("UI")],
    UI: [link("POST")],
    QUICK: [link("QUICKAPPLY")],
  },
  uidata: Object.fromEntries(
    ["KEYWORD", "TRIGGER", "UI", "POST", "QUICK", "QUICKAPPLY"].map((uid, i) => [
      uid,
      { xpos: (i % 4) * 200, ypos: i < 4 ? 40 : 220 },
    ]),
  ),
  userconfigurationconfig: [
    field("kw_main", "Keyword", "theme", "Browse themes with temporary arrow-key previews."),
    field(
      "kw_quick",
      "Classic list keyword",
      "themequick",
      "Search in Alfred's standard list. Return applies; arrows only navigate.",
    ),
    field("actions_shortcut", "Actions shortcut", "⌘K", "Refresh and search the official Themes forum."),
    field("node_path", "Node.js executable", "", "Optional absolute executable path."),
  ],
  variablesdontexport: [],
  readme:
    "Browse installed and built-in themes with theme. Arrow selection temporarily switches Alfred's real theme. Return/Apply keeps it. Back and normal dismissal restore the original unless the theme was changed externally. Interrupted previews are recovered on next opening. themequick uses Alfred's standard results and switches on Return. Actions searches the official Theme Forum in the browser. No theme-store API, remote installs, preference-file writes, Accessibility access or keystroke simulation. Requires Alfred 6 Powerpack and Node.js 22+ or Bun. Built with AI assistance.",
};
