import { profileWindow, profileInfo } from "../../../shared/ui-profile.ts";
/** Writes every `<name>.alfredui/ui.json`, info.plist and the icons into workflow/. */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { packages } from "../ui/index.ts";
import { infoPlist, rscodeInfo } from "./plist.ts";

const root = join(import.meta.dir, "..", "workflow");
const assets = join(import.meta.dir, "..", "assets", "icons");

/** Object icons: Alfred shows `<object uid>.png` for each keyword in its results. */
const objectIcons: Record<string, string> = {
  ROOT: "icon",
  PROJECTSKW: "projects",
  PROJECTSHK: "projects",
  EXTENSIONSKW: "extensions",
  INSTALLKW: "install",
  CLONEFILTER: "clone",
  THEMESKW: "themes",
  FIND: "find",
  FILEACTION: "icon",
  NEWWINKW: "window",
  UACLOSE: "window",
  UAEDITOR: "finder",
  UAPROFILE: "profiles",
  UATERM: "palette",
  UAGITHUB: "github",
  UARSCODE: "icon",
};
const generate = (target: string, info: typeof infoPlist) => {
  for (const [name, ui] of Object.entries(packages)) {
    mkdirSync(join(target, name), { recursive: true });
    const window = profileWindow({ ...ui, bundleid: info.bundleid }, "vsc");
    writeFileSync(join(target, name, "ui.json"), `${JSON.stringify(window, null, 2)}\n`);
  }

  const plist = join(target, "info.plist");
  writeFileSync(plist, JSON.stringify(profileInfo(info)));
  execFileSync("/usr/bin/plutil", ["-convert", "xml1", plist]);

  mkdirSync(join(target, "icons"), { recursive: true });
  for (const png of readdirSync(assets)) copyFileSync(join(assets, png), join(target, "icons", png));
  copyFileSync(join(assets, "icon.png"), join(target, "icon.png"));

  for (const [uid, icon] of Object.entries(objectIcons)) {
    if (info.uidata[uid]) copyFileSync(join(assets, `${icon}.png`), join(target, `${uid}.png`));
  }
  console.log(`${info.name}: ${Object.keys(packages).length} windows, info.plist, icons`);
};

generate(root, infoPlist);
const rscodeRoot = join(import.meta.dir, "..", "dist", "rscode-workflow");
mkdirSync(join(rscodeRoot, "bin"), { recursive: true });
for (const file of ["vsc", "vsc.mjs"]) copyFileSync(join(root, "bin", file), join(rscodeRoot, "bin", file));
generate(rscodeRoot, rscodeInfo);
