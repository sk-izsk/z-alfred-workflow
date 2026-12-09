import { join } from "node:path";
import { osascript } from "../../../shared/proc.ts";
import { profileCommand } from "../../../shared/ui-profile.ts";
import { cacheDir, readJson, writeJson } from "./env.ts";
import { scan, search, item, preferencesRoot, searchText, type Catalog } from "./catalog.ts";

const catalog = async () => {
  const file = join(cacheDir(), "keywords-v1.json");
  const previous = readJson<Catalog | undefined>(file, undefined);
  const next = await scan(await preferencesRoot(), previous);
  if (next !== previous) writeJson(file, next);
  return next;
};
const main = async (): Promise<unknown> => {
  await profileCommand(() => import("./env.ts"));
  const [command = "filter", value = ""] = process.argv.slice(2);
  if (command === "post") {
    // Only fill Alfred's search; Return here never executes the target workflow's action.
    await osascript('tell application id "com.runningwithcrayons.Alfred" to search (item 1 of argv)', value);
    return;
  }
  const data = await catalog();
  if (command === "filter") {
    const items = search(data.entries, value).map(item);
    if (data.skipped)
      items.push({
        title: `${data.skipped} workflow(s) could not be read`,
        subtitle: "Other installed keywords are listed above",
        valid: false,
      } as any);
    return {
      items: items.length
        ? items
        : [
            {
              title: "No matching workflow keywords",
              subtitle: "Search by keyword, workflow name or description",
              valid: false,
            },
          ],
    };
  }
  if (command === "load")
    return {
      update: {
        ids: {
          items: {
            data: {
              type: "basic",
              src: data.entries.map((e) => ({
                uid: e.uid,
                query: searchText(e),
                match: `${e.keyword} ${e.name} ${e.action} ${e.description}`,
                "rowKeyword.text": e.keyword,
                "rowTitle.text": e.name,
                "rowDescription.text": [e.action, e.description].filter(Boolean).join(" · "),
                "rowIcon.image.type": "file",
                "rowIcon.image.src": e.icon === "icon.png" ? "../icon.png" : e.icon,
              })),
              filter: {
                type: "basic",
                args: "match",
                match: "{value:query.text}",
                matchmode: "wordmatchanyorder",
              },
            },
          },
          statusLabel: {
            text: `${data.entries.length} keywords · ${new Set(data.entries.map((e) => e.uid.split(":")[0])).size} workflows${data.skipped ? ` · ${data.skipped} unreadable` : ""}`,
          },
        },
      },
    };
  throw new Error("Unknown command");
};
main().then(
  (result) => {
    if (result !== undefined) process.stdout.write(JSON.stringify(result));
  },
  (error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stdout.write(
      JSON.stringify(
        process.argv[2] === "load"
          ? { update: { ids: { statusLabel: { text: `Could not read installed workflows: ${message}` } } } }
          : {
              items: [{ title: "Could not read installed workflows", subtitle: message, valid: false }],
            },
      ),
    );
    process.exitCode = 1;
  },
);
