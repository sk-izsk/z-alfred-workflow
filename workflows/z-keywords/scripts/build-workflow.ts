import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { profileInfo, profileWindow } from "../../../shared/ui-profile.ts";
import { toolWindow } from "../ui/window.ts";
import { infoPlist } from "./plist.ts";
const root = join(import.meta.dir, "../workflow");
mkdirSync(join(root, "keywords.alfredui"), { recursive: true });
writeFileSync(join(root, "info.plist"), JSON.stringify(profileInfo(infoPlist)));
execFileSync("/usr/bin/plutil", ["-convert", "xml1", join(root, "info.plist")]);
writeFileSync(
  join(root, "keywords.alfredui/ui.json"),
  JSON.stringify(profileWindow(toolWindow, "keywords"), null, 2) + "\n",
);
for (const name of ["icon", "KEYWORD", "UIKEYWORD", "UI"])
  copyFileSync(join(root, "../assets/icon.png"), join(root, `${name}.png`));
