import { dashboard, type Json } from "../../../shared/dashboard.ts";
const ui = dashboard({
  bundle: "com.izsk.projects-server",
  cli: "projectsserver",
  title: "Project",
  placeholder: "Search projects…",
  primary: "View Scripts  ↩",
});
const initial = JSON.stringify(ui.window).replaceAll("swiss_return", "dev_return");
export const toolWindow = JSON.parse(initial);
// Sheet fields reach scripts as environment variables; command text never travels through argv.
for (const key of ["command_name", "command_text", "command_url", "project_folder", "browser_file"])
  toolWindow.variablesconfig[key] = { default: "", scriptenv: true };
export const components = (query = ""): Json[] => {
  const values = structuredClone(ui.components(query));
  values[0]!.spacing = 10;
  values[0]!.components.push({
    id: "location",
    type: "label",
    text: "Projects",
    font: { size: 11 },
    colour: "secondaryLabelColor",
    linebreak: "truncatetail",
    constraints: { region: "right", size: { width: 160 } },
  });
  values[1]!.components[0].cell.root.components[0].image.src = "folder";
  return values;
};
