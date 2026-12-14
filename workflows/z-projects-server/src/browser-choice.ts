import { basename, isAbsolute, join, normalize } from "node:path";
import { homedir } from "node:os";
import { statSync } from "node:fs";
import { exec } from "../../../shared/proc.ts";
import { localURL } from "./projects.ts";

export type BrowserInfo = {
  CFBundlePackageType?: string;
  CFBundleURLTypes?: { CFBundleURLSchemes?: string[] }[];
};
export type Settings = { str: (key: string, fallback?: string) => string };
export const browserConfiguration = () => [
  {
    type: "filepicker",
    variable: "browser_app",
    label: "Browser application",
    description:
      "Choose any installed browser .app for server URLs. Leave empty for the macOS default. Override individual projects with Actions → Browser for This Project.",
    config: { default: "", filtermode: 2, required: false, placeholder: "System default browser" },
  },
];
export const browserPath = (input: string): string => {
  const path = input.startsWith("~/") ? join(homedir(), input.slice(2)) : input;
  if (!isAbsolute(path) || path.includes("\0") || !normalize(path).endsWith(".app"))
    throw new Error("Choose an installed browser application (.app).");
  return normalize(path);
};
export const browserInfo = async (path: string): Promise<BrowserInfo> => {
  if (!statSync(path).isDirectory()) throw new Error("Browser application is unavailable.");
  return JSON.parse(
    await exec("/usr/bin/plutil", ["-convert", "json", "-o", "-", join(path, "Contents/Info.plist")], {
      timeoutMs: 3000,
    }),
  );
};
export const validateBrowser = async (input: string, inspect = browserInfo): Promise<string> => {
  const path = browserPath(input);
  let info: BrowserInfo;
  try {
    info = await inspect(path);
  } catch {
    throw new Error("Selected browser is unavailable. Choose it again in browser settings.");
  }
  if (
    info.CFBundlePackageType !== "APPL" ||
    !info.CFBundleURLTypes?.some((entry) =>
      entry.CFBundleURLSchemes?.some((scheme) => /^(http|https)$/i.test(scheme)),
    )
  )
    throw new Error("This application does not register as a web browser. Choose another .app.");
  return path;
};
/** Undefined means inherit, while 'default' explicitly overrides a configured browser. */
export const chosenBrowser = (settings: Settings, override?: string): string =>
  override === "default" ? "" : override || settings.str("browser_app");
export const browserLabel = (app: string): string =>
  app ? basename(app).replace(/\.app$/, "") : "Default Browser";
export const openBrowser = async (
  url: string,
  app: string,
  execute = exec,
  inspect = browserInfo,
): Promise<void> => {
  const safe = localURL(url);
  const args = app ? ["-a", await validateBrowser(app, inspect), safe] : [safe];
  await execute("/usr/bin/open", args, { timeoutMs: 5000 });
};
const discover = `ObjC.import('AppKit');
function run(){try {
var apps=$.NSWorkspace.sharedWorkspace.URLsForApplicationsToOpenURL($.NSURL.URLWithString('https://example.invalid'));
var rows=[];
for(var i=0;i<Number(apps.count);i++) {
 var u=apps.objectAtIndex(i),b=$.NSBundle.bundleWithURL(u);
 if(!b)continue;
 var info=ObjC.deepUnwrap(b.infoDictionary),types=info.CFBundleURLTypes||[];
 if(!types.some(function(t){return (t.CFBundleURLSchemes||[]).some(function(s){return /^(http|https)$/i.test(s);});}))continue;
 var docs=info.CFBundleDocumentTypes||[];
 if(!docs.some(function(d){return (d.CFBundleTypeExtensions||[]).some(function(e){return /^(html|htm|xhtml)$/i.test(e);})||(d.LSItemContentTypes||[]).some(function(t){return /^(public.html|public.xhtml)$/i.test(t);});}))continue;
 rows.push({name:info.CFBundleDisplayName||info.CFBundleName||ObjC.unwrap(u.lastPathComponent).replace(/\\.app$/,''),path:ObjC.unwrap(u.path)});
}
return JSON.stringify(rows);
}catch(e){return JSON.stringify({error:String(e)});}}`;
export const installedBrowsers = async (execute = exec): Promise<{ name: string; path: string }[]> => {
  const result = JSON.parse(
    await execute("/usr/bin/osascript", ["-l", "JavaScript", "-e", discover], { timeoutMs: 4000 }),
  );
  if (!Array.isArray(result))
    throw new Error("Could not list installed browsers. Use Choose Another Browser… instead.");
  const seen = new Set<string>();
  return result
    .filter((row: { name?: string; path?: string }) => {
      if (
        typeof row?.name !== "string" ||
        typeof row.path !== "string" ||
        !isAbsolute(row.path) ||
        seen.has(row.path)
      )
        return false;
      seen.add(row.path);
      return true;
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
};
