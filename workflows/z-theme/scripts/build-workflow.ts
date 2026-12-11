import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { profileInfo, profileWindow } from "../../../shared/ui-profile.ts";
import { toolWindow } from "../ui/window.ts";
import { infoPlist } from "./plist.ts";
const root = join(import.meta.dir, "../workflow");
mkdirSync(join(root, "theme.alfredui"), { recursive: true });
chmodSync(join(root, "theme.alfredui/theme.mjs"), 0o755);
writeFileSync(join(root, "info.plist"), JSON.stringify(profileInfo(infoPlist)));
execFileSync("/usr/bin/plutil", ["-convert", "xml1", join(root, "info.plist")]);
writeFileSync(
  join(root, "theme.alfredui/ui.json"),
  JSON.stringify(profileWindow(toolWindow, "theme"), null, 2) + "\n",
);
for (const name of ["icon", "KEYWORD", "UI", "QUICK", "TRIGGER"])
  copyFileSync(join(root, "../assets/icon.png"), join(root, `${name}.png`));
