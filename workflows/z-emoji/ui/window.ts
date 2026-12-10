import { dashboard, type Json } from "../../../shared/dashboard.ts";
export const categories = [
  ["All", "All"],
  ["Smileys", "Smileys & Emotion"],
  ["People", "People & Body"],
  ["Animals", "Animals & Nature"],
  ["Food", "Food & Drink"],
  ["Travel", "Travel & Places"],
  ["Activities", "Activities"],
  ["Objects", "Objects"],
  ["Symbols", "Symbols"],
  ["Flags", "Flags"],
] as const;
export const tones = [
  { name: "Default", colour: "#F6CB59" },
  { name: "Light", colour: "#F5DFCF" },
  { name: "Medium-light", colour: "#EED2A5" },
  { name: "Medium", colour: "#CDA987" },
  { name: "Medium-dark", colour: "#A77E59" },
  { name: "Dark", colour: "#70503E" },
];
const purple = "#652883";
const ui = dashboard({
  bundle: "com.izsk.emoji",
  cli: "emoji",
  title: "Emoji Picker",
  placeholder: "Search emoji",
  primary: "Copy & Close  ↩",
});
for (const [index, direction] of [
  [0, "selectup"],
  [1, "selectdown"],
] as const)
  ui.window.window.root.shortcuts[index]!.action.args = direction;
ui.window.window.root.shortcuts.push(
  ...["←", "→"].map((shortcut, i) => ({
    shortcut,
    action: { type: "function", src: "items", args: i ? "selectright" : "selectleft" },
  })),
);
export const toolWindow = ui.window;
export const selectionFooter = (emoji = "", name = "No matching emoji"): Json => ({
  selectionGlyph: { text: emoji },
  statusLabel: { text: name },
});
export const controlUpdates = (category: string, tone: number): Json =>
  Object.fromEntries([
    ...categories.map(([, value], i) => ["tab" + i, { bordered: value === category }]),
    ...tones.map((_, i) => ["toneRing" + i, { border: { width: i === tone ? 2 : 0, colour: purple } }]),
  ]);
export const components = (
  query = "",
  layout: "list" | "grid" = "grid",
  category = "All",
  tone = 0,
): Json[] => {
  const [oldHeader, body, footer] = structuredClone(ui.components(query)) as [Json, Json, Json];
  const field = oldHeader.components[0];
  field.textinsets = { horizontal: 2, vertical: 0 };
  const header: Json = {
    type: "view",
    layout: "border",
    padding: 8,
    spacing: 4,
    constraints: { region: "top" },
    components: [
      {
        type: "view",
        layout: "border",
        spacing: 12,
        constraints: { region: "top", insets: { left: 4, right: 4 } },
        components: [
          {
            type: "imageview",
            image: { type: "symbol", src: "magnifyingglass" },
            constraints: { region: "left", position: "centre", size: { width: 20, height: 20 } },
          },
          field,
          {
            type: "view",
            layout: "inline",
            spacing: 5,
            constraints: { region: "right" },
            components: [
              ...tones.map((t, i) => ({
                id: "toneRing" + i,
                type: "view",
                layout: "border",
                cornerradius: 14,
                border: { width: i === tone ? 2 : 0, colour: purple },
                constraints: { position: "centre", size: { width: 28, height: 28 } },
                components: [
                  {
                    type: "button",
                    text: "●",
                    font: { size: 16 },
                    bordered: false,
                    contenttintcolour: t.colour,
                    tooltip: t.name + " skin tone",
                    accessibility: { label: t.name + " skin tone" },
                    constraints: { region: "centre" },
                    events: [{ triggers: "actioned", action: ui.run("tone", [String(i)]) }],
                  },
                ],
              })),
              {
                type: "view",
                layout: "border",
                background: "#E7B249",
                cornerradius: 7,
                constraints: { size: { width: 30, height: 30 } },
                components: [
                  {
                    id: "viewMenu",
                    type: "button",
                    text: "🎉",
                    font: { size: 20 },
                    bordered: false,
                    tooltip: "View, favorites and recents",
                    constraints: { region: "centre" },
                    events: [{ triggers: "actioned", action: ui.run("view-menu") }],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        type: "view",
        layout: "grid",
        cols: 10,
        rows: 1,
        spacing: 3,
        constraints: { region: "bottom", insets: { left: 4, right: 4 } },
        components: categories.map(([text, value], i) => ({
          id: "tab" + i,
          type: "button",
          text,
          bordered: category === value,
          bordershape: "capsule",
          font: { size: 12 },
          constraints: { size: { height: 26 } },
          events: [{ triggers: "actioned", action: ui.run("category", [value]) }],
        })),
      },
    ],
  };
  const list = body.components[0];
  if (layout === "grid") {
    list.cols = 12;
    list.padding = 6;
    list.spacing = 4;
    list.cell = {
      height: 48,
      init: { "emojiTile.border": { width: 0, colour: purple }, "emojiTile.background": null },
      selected: { "emojiTile.border": { width: 2, colour: purple } },
      root: {
        id: "emojiTile",
        type: "view",
        layout: "border",
        cornerradius: 7,
        padding: 2,
        components: [
          {
            id: "emojiGlyph",
            type: "label",
            text: "",
            font: { size: 28 },
            textalign: "centre",
            constraints: { region: "centre", position: "centre", size: { height: 36 } },
          },
        ],
      },
    };
  } else {
    const icon = list.cell.root.components[0];
    delete icon.image;
    icon.type = "label";
    icon.id = "emojiGlyph";
    icon.text = "";
    icon.font = { size: 30 };
    icon.textalign = "centre";
    icon.constraints = { region: "left", position: "centre", size: { width: 42 } };
  }
  footer.padding = 10;
  footer.spacing = 8;
  footer.components.unshift({
    id: "selectionGlyph",
    type: "label",
    text: "",
    font: { size: 18 },
    constraints: { region: "left", position: "centre", size: { width: 23 } },
  });
  const status = footer.components.find((c: Json) => c.id === "statusLabel");
  status.font = { size: 12, weight: "medium" };
  status.colour = "labelColor";
  return [header, body, footer];
};
