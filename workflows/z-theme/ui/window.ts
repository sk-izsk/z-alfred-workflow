import type { Theme } from "../src/catalog.ts";
export type Json = Record<string, any>;
export const script = (command: string, args: string[] = []): Json => ({
  type: "script",
  src: "../bin/theme",
  args: [command, "{var:theme_session}", ...args],
  async: true,
});
const fn = (args: string) => ({ type: "function", src: "items", args });
const button = (id: string, text: string, action: Json, shortcut?: string): Json => ({
  id,
  type: "button",
  text,
  bordered: false,
  ...(shortcut && { shortcut }),
  events: [{ triggers: "actioned", action }],
});
const line = (text: string, colour: string, size = 14): Json => ({
  type: "label",
  text,
  colour,
  font: { size },
  linebreak: "truncatetail",
});
export const sample = (theme?: Theme): Json => {
  const p = theme?.palette || {
    background: "#252830",
    text: "#FFFFFF",
    secondary: "#CCCCCC",
    selection: "#4263AA",
    selected: "#FFFFFF",
  };
  return {
    id: "preview",
    type: "view",
    layout: "inline",
    direction: "vertical",
    spacing: 16,
    padding: 18,
    background: p.background,
    cornerradius: 16,
    constraints: { region: "centre" },
    components: [
      line(theme?.name || "Select a theme", p.text, 23),
      line("Find something", p.text, 20),
      {
        type: "view",
        layout: "inline",
        direction: "vertical",
        spacing: 5,
        padding: 12,
        background: p.selection,
        cornerradius: 8,
        components: [
          line("Workflow Keywords", p.selected),
          line("Find your installed commands", p.selected, 11),
        ],
      },
      line("World Clock", p.text),
      line("Compare your favourite time zones", p.secondary, 11),
      line("Sound", p.text),
      line("Choose an output device", p.secondary, 11),
      line("Native colour sample · theme fonts appear in Alfred search", p.secondary, 10),
    ],
  };
};
export const toolWindow: Json = {
  bundleid: "com.izsk.theme",
  variablesconfig: {
    initial_query: { src: "args[0]", default: "", scriptenv: true },
    theme_session: { default: "", scriptenv: true },
    back_shortcut: { src: "variable", default: "⌃⌥⇧⌘B" },
    actions_shortcut: { src: "variable", default: "⌘K", scriptenv: true },
    alfred_preferences: { src: "variable", scriptenv: true },
    alfred_preferences_localhash: { src: "variable", scriptenv: true },
    alfred_theme: { src: "variable", scriptenv: true },
  },
  window: {
    title: "Theme Browser",
    size: { width: 780, height: 540 },
    minsize: { width: 560, height: 400 },
    root: {
      id: "root",
      type: "view",
      layout: "border",
      spacing: 8,
      events: [
        { triggers: "launched", action: script("load", ["{var:initial_query}"]) },
        { triggers: "quit", action: script("quit") },
      ],
      shortcuts: [
        { shortcut: "↑", action: fn("selectprevious") },
        { shortcut: "↓", action: fn("selectnext") },
        { shortcut: "{var:actions_shortcut}", action: script("menu", ["{value:query.text}"]) },
        { shortcut: "⌘R", action: script("refresh", ["{value:query.text}"]) },
        { shortcut: "⎋", action: script("back") },
      ],
      components: [
        {
          type: "view",
          layout: "border",
          padding: 16,
          constraints: { region: "top" },
          components: [
            {
              id: "query",
              type: "textfield",
              text: "{var:initial_query}",
              placeholder: "Search installed themes…",
              font: { size: 23 },
              background: null,
              bordered: false,
              focus: true,
              constraints: { region: "centre" },
              events: [
                { triggers: "changed", action: fn("filterdata") },
                { triggers: "actioned", action: script("apply", ["{value:items.selected.uid}"]) },
              ],
            },
          ],
        },
        {
          type: "view",
          layout: "border",
          spacing: 12,
          padding: 8,
          constraints: { region: "centre" },
          components: [
            {
              id: "items",
              type: "dataview",
              padding: 4,
              spacing: 3,
              constraints: { region: "left", size: { width: 235 } },
              placeholder: "Loading installed themes…",
              data: { type: "basic", src: [] },
              events: [
                { triggers: "changed", action: script("select", ["{value:self.selected.uid}"]) },
                { triggers: "actioned", action: script("apply", ["{value:self.selected.uid}"]) },
              ],
              cell: {
                height: 58,
                init: {
                  "row.background": null,
                  "rowTitle.colour": "labelColor",
                  "rowDescription.colour": "secondaryLabelColor",
                },
                selected: {
                  "row.background": "alfredSelectedResultBackgroundColor",
                  "rowTitle.colour": "alfredSelectedResultTextColor",
                  "rowDescription.colour": "alfredSelectedResultTextColor",
                },
                root: {
                  id: "row",
                  type: "view",
                  layout: "border",
                  spacing: 6,
                  padding: 9,
                  cornerradius: 8,
                  components: [
                    {
                      id: "rowTitle",
                      type: "label",
                      text: "",
                      font: { size: 14, weight: "medium" },
                      linebreak: "truncatetail",
                      constraints: { region: "top" },
                    },
                    {
                      id: "rowDescription",
                      type: "label",
                      text: "",
                      font: { size: 11 },
                      linebreak: "truncatetail",
                      constraints: { region: "bottom" },
                    },
                  ],
                },
              },
            },
            sample(),
          ],
        },
        {
          type: "view",
          layout: "border",
          padding: 12,
          spacing: 8,
          constraints: { region: "bottom" },
          components: [
            {
              id: "statusLabel",
              type: "label",
              text: "Arrow keys preview · Return keeps the theme",
              font: { size: 11 },
              linebreak: "truncatetail",
              constraints: { region: "centre" },
            },
            {
              type: "view",
              layout: "inline",
              spacing: 10,
              constraints: { region: "right" },
              components: [
                button("back", "Back  {var:back_label}", script("back"), "{var:back_shortcut}"),
                button("applyButton", "Apply  ↩", script("apply", ["{value:items.selected.uid}"])),
                button(
                  "actionsButton",
                  "Actions  {var:actions_label}",
                  script("menu", ["{value:query.text}"]),
                ),
              ],
            },
          ],
        },
      ],
    },
  },
};
