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
  bundleid: "com.izsk.dictionary",
  name: "Dictionary",
  createdby: "izsk",
  category: "Tools",
  disabled: false,
  version: pkg.version,
  description: pkg.description,
  webaddress: "https://github.com/sk-izsk/z-alfred-workflow/tree/dev/workflows/z-dictionary",
  objects: [
    {
      uid: "KEYWORD",
      type: "alfred.workflow.input.keyword",
      version: 1,
      config: {
        keyword: "{var:kw_main}",
        text: "Dictionary",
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
      config: { path: "dict.alfredui", stackview: true, launchmode: 0 },
    },
    {
      uid: "POST",
      type: "alfred.workflow.action.script",
      version: 2,
      config: {
        script: "./bin/dict post",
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
    text("kw_main", "Keyword", "dict", "Open Dictionary."),
    ...hyperConfiguration(),
    {
      type: "checkbox",
      variable: "use_clipboard",
      label: "Use clipboard on empty invocation",
      config: { default: true, text: "Look up clipboard text when no word is supplied" },
    },
    {
      type: "checkbox",
      variable: "online_fallback",
      label: "Online definition fallback",
      config: { default: true, text: "Use Free Dictionary API when Apple has no entry" },
    },
    {
      type: "checkbox",
      variable: "related_words",
      label: "Word suggestions",
      config: {
        default: true,
        text: "Use Datamuse when thesaurus results are unavailable locally",
      },
    },
    {
      type: "checkbox",
      variable: "extra_examples",
      label: "Additional usage examples",
      config: { default: true, text: "Fetch additional Tatoeba sentences when Examples or Tenses is opened" },
    },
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
    "Look up a word with dict or clipboard input. Apple Dictionary is tried first, locally. Free Dictionary API provides English fallback definitions when Apple has no entry. Datamuse provides missing thesaurus sections when requested. Examples/Tenses can request additional sentences and inflections from Tatoeba when enabled. Verb forms use local grammar rules. Online fallbacks send the queried word to these services. Disable them in Configuration for local-only use. Back (Hyper+B) returns to Swiss. Built with help from AI tools.",
};
