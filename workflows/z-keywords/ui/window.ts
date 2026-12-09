const finish = { type: "json", src: { finish: { args: "{value:items.selected.query}" } } };
const load = { type: "script", src: "../bin/keywords", args: ["load"], async: true };
const fn = (args: string) => ({ type: "function", src: "items", args });
export const toolWindow = {
  bundleid: "com.izsk.keywords",
  variablesconfig: {
    initial_query: { src: "args[0]", default: "" },
    back_shortcut: { src: "variable", default: "⌃⌥⇧⌘B" },
  },
  window: {
    title: "Workflow Keywords",
    size: { width: 780, height: 540 },
    root: {
      id: "root",
      type: "view",
      layout: "border",
      events: [{ triggers: "launched", action: load }],
      shortcuts: [
        { shortcut: "↑", action: fn("selectprevious") },
        { shortcut: "↓", action: fn("selectnext") },
      ],
      components: [
        {
          type: "view",
          layout: "stack",
          padding: 18,
          constraints: { region: "top" },
          components: [
            {
              id: "query",
              type: "textfield",
              text: "{var:initial_query}",
              placeholder: "Search keywords, workflows or descriptions…",
              bordered: false,
              background: null,
              focusring: false,
              focus: true,
              font: { size: 23 },
              events: [
                { triggers: "changed", action: fn("filterdata") },
                { triggers: "actioned", action: finish },
              ],
            },
          ],
        },
        {
          id: "items",
          type: "dataview",
          padding: 8,
          spacing: 4,
          constraints: { region: "centre" },
          placeholder: "No matching keywords",
          data: { type: "basic", src: [] },
          events: [{ triggers: "actioned", action: finish }],
          cell: {
            height: 74,
            init: {
              "row.background": null,
              "rowTitle.colour": "labelColor",
              "rowKeyword.colour": "secondaryLabelColor",
              "rowDescription.colour": "secondaryLabelColor",
            },
            selected: {
              "row.background": "alfredSelectedResultBackgroundColor",
              "rowTitle.colour": "alfredSelectedResultTextColor",
              "rowKeyword.colour": "alfredSelectedResultTextColor",
              "rowDescription.colour": "alfredSelectedResultTextColor",
            },
            root: {
              id: "row",
              type: "view",
              layout: "border",
              padding: 12,
              spacing: 12,
              cornerradius: 8,
              components: [
                {
                  id: "rowIcon",
                  type: "imageview",
                  image: { type: "file", src: "../icon.png" },
                  constraints: { region: "left", position: "centre", size: { width: 36, height: 36 } },
                },
                {
                  id: "rowKeyword",
                  type: "label",
                  font: { size: 17, weight: "semibold" },
                  constraints: { region: "right", position: "centre", size: { width: 105 } },
                  linebreak: "truncatetail",
                },
                {
                  type: "view",
                  layout: "inline",
                  direction: "vertical",
                  spacing: 5,
                  constraints: { region: "centre", position: "left", stretch: "horizontal" },
                  components: [
                    {
                      id: "rowTitle",
                      type: "label",
                      font: { size: 17, weight: "medium" },
                      linebreak: "truncatetail",
                    },
                    { id: "rowDescription", type: "label", font: { size: 12 }, linebreak: "truncatetail" },
                  ],
                },
              ],
            },
          },
        },
        {
          type: "view",
          layout: "border",
          padding: 14,
          spacing: 12,
          constraints: { region: "bottom" },
          components: [
            {
              id: "statusLabel",
              type: "label",
              text: "Loading installed keywords…",
              font: { size: 11 },
              colour: "secondaryLabelColor",
              constraints: { region: "centre" },
            },
            {
              type: "view",
              layout: "inline",
              spacing: 12,
              constraints: { region: "right" },
              components: [
                {
                  id: "back",
                  type: "button",
                  text: "Back  {var:back_label}",
                  shortcut: "{var:back_shortcut}",
                  bordered: false,
                  events: [{ triggers: "actioned", action: { type: "json", src: { finish: { args: "" } } } }],
                },
                {
                  type: "button",
                  text: "Use keyword  ↩",
                  bordered: false,
                  events: [{ triggers: "actioned", action: finish }],
                },
              ],
            },
          ],
        },
      ],
    },
  },
};
