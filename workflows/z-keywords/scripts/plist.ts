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
  config: { default: value, placeholder: value, required: !!value, trim: true },
});
export const infoPlist = {
  bundleid: "com.izsk.keywords",
  name: "Workflow Keywords",
  createdby: "izsk",
  category: "Productivity",
  disabled: false,
  version: pkg.version,
  description: pkg.description,
  webaddress: "https://github.com/sk-izsk/z-alfred-workflow/tree/dev/workflows/z-keywords",
  objects: [
    object(
      "KEYWORD",
      "input.scriptfilter",
      {
        keyword: "{var:kw_main}",
        title: "Workflow Keywords",
        subtext: "Find keywords from all installed workflows",
        runningsubtext: "Reading installed workflow keywords…",
        script: './bin/keywords filter "$1"',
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
    object("UIKEYWORD", "input.keyword", {
      keyword: "{var:kw_ui}",
      text: "Workflow Keywords — UI comparison",
      subtext: "Compare the native window with the classic key list",
      withspace: true,
      argumenttype: 1,
    }),
    object("UI", "userinterface.alfredui", { path: "keywords.alfredui", stackview: true, launchmode: 0 }),
    object(
      "POST",
      "action.script",
      {
        script: './bin/keywords post "$1"',
        scriptargtype: 1,
        type: 11,
        escaping: 0,
        scriptfile: "",
        concurrently: false,
      },
      2,
    ),
  ],
  connections: { KEYWORD: [link("POST")], UIKEYWORD: [link("UI")], UI: [link("POST")] },
  uidata: {
    KEYWORD: { xpos: 0, ypos: 0 },
    UIKEYWORD: { xpos: 0, ypos: 140 },
    UI: { xpos: 230, ypos: 140 },
    POST: { xpos: 460, ypos: 0 },
  },
  userconfigurationconfig: [
    field(
      "kw_main",
      "Classic keyword",
      "key",
      "Show installed keywords directly in Alfred results; type more to filter.",
    ),
    field(
      "kw_ui",
      "UI comparison keyword",
      "keyui",
      "Open the alternative native window; keep both until you choose.",
    ),
    field("node_path", "Node.js executable", "", "Optional absolute executable path."),
  ],
  variablesdontexport: [],
  readme:
    "Find installed workflow keywords via key. Search names, descriptions and keywords as you type. Return puts the selected keyword into Alfred search; it does not execute the destination action. Use keyui to compare a native window. UI Back returns to Alfred search; the classic list uses Escape. Reads local installed metadata only; no network, Keychain access or preference edits. Built with help from AI tools. Review before use and report issues on the project page.",
};
