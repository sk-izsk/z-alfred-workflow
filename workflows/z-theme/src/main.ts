#!/usr/bin/env node
import { join } from "node:path";
import { osascript } from "../../../shared/proc.ts";
import { profileCommand } from "../../../shared/ui-profile.ts";
import { cacheDir, dataDir, readJson, writeJson } from "./env.ts";
import { forumSearch, scan, search, validateTarget, type Roots, type Theme } from "./catalog.ts";
import { sessions } from "./session.ts";
import { dependencies, locations, locked } from "./system.ts";
import { sample, script, type Json } from "../ui/window.ts";

await profileCommand(() => import("./env.ts"));
const requestedAt = performance.timeOrigin;
const [command = "load", id = "", value = ""] = process.argv.slice(2);
const catalogFile = () => join(cacheDir(), "catalog.json");
const quickCatalogFile = () => join(cacheDir(), "quick-catalog.json");
type Context = { roots: Roots; appearance: string };
const contextFile = () => join(dataDir(), "context.json");
const cached = () =>
  readJson<{ themes: Theme[]; skipped: number }>(catalogFile(), { themes: [], skipped: 0 });
const update = (text: string): Json => ({ update: { ids: { statusLabel: { text } } } });
const finish = (back: boolean): Json => ({ finish: { variables: { theme_out: back ? "back" : "applied" } } });
export const listAction = (themes: Theme[], skipped = 0): Json => ({
  update: {
    ids: {
      items: {
        placeholder: "No matching themes. Search the Theme Forum in Actions.",
        data: {
          type: "basic",
          src: themes.map((theme) => ({
            uid: theme.id,
            match: `${theme.name} ${theme.credit} ${theme.source}`,
            "rowTitle.text": theme.name,
            "rowTitle.tooltip": theme.name,
            "rowDescription.text": [theme.source, theme.credit].filter(Boolean).join(" · "),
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
        text: `${themes.length} themes${skipped ? ` · ${skipped} unreadable` : ""} · Arrows preview`,
      },
    },
  },
});
const main = async (): Promise<Json | undefined> => {
  if (command === "post") {
    if (process.env.theme_out === "back")
      await osascript('tell application id "com.runningwithcrayons.Alfred" to search ""');
    return;
  }
  if (command === "forum") return { open: { type: "url", src: forumSearch(value) } };
  if (command === "menu")
    return {
      popupmenu: {
        src: "actionsButton",
        menu: [
          { text: "Refresh Installed Themes  ⌘R", action: script("refresh", [value]) },
          { type: "separator" },
          { text: "Search Theme Forum…", action: script("forum", [value]) },
          {
            text: "Open z-alfred-theme Collection",
            action: {
              type: "json",
              src: {
                open: { type: "url", src: "https://github.com/sk-izsk/z-alfred-theme" },
              },
            },
          },
          {
            text: "Theme Sharing Help",
            action: {
              type: "json",
              src: {
                open: { type: "url", src: "https://www.alfredapp.com/help/appearance/sharing/" },
              },
            },
          },
        ],
      },
    };
  const context =
    command === "load" || command === "filter" || command === "quick-apply"
      ? await locations()
      : readJson<Context | null>(contextFile(), null);
  if (!context) return command === "quit" ? {} : update("Reopen Theme Browser.");
  if (command === "filter") {
    const result = scan(context.roots);
    writeJson(quickCatalogFile(), result);
    const items = search(result.themes, id).map((theme) => ({
      uid: theme.id,
      title: theme.name,
      subtitle: [theme.source, theme.credit, "Return applies theme"].filter(Boolean).join(" · "),
      arg: theme.id,
      icon: { path: "icon.png" },
    }));
    return {
      items: items.length
        ? items
        : [
            {
              title: "No matching installed themes",
              subtitle: "Use theme to browse or search the official Theme Forum.",
              valid: false,
            },
          ],
    };
  }
  return locked(async () => {
    const controller = sessions(dependencies(context.roots, context.appearance));
    if (command === "load") {
      writeJson(contextFile(), context);
      const s = await controller.begin();
      const result = scan(context.roots);
      const original = result.themes.find((t) => t.id === s.original.id);
      if (!original)
        throw new Error(
          "Cannot resolve the original theme. Choose a known theme in Alfred Appearance first.",
        );
      validateTarget(original, context.roots);
      writeJson(catalogFile(), result);
      const action = listAction(result.themes, result.skipped);
      action.variables = { theme_session: s.id };
      action.update.ids.items.select = result.themes.find((t) => t.id === s.original.id)?.id || "";
      return action;
    }
    if (command === "quit" || command === "back") {
      await controller.cancel(id);
      return command === "back" ? finish(true) : {};
    }
    if (command === "refresh") {
      const result = scan(context.roots);
      writeJson(catalogFile(), result);
      return listAction(result.themes, result.skipped);
    }
    if (command === "quick-apply") {
      const target = readJson<{ themes: Theme[] }>(quickCatalogFile(), { themes: [] }).themes.find(
        (t) => t.id === id,
      );
      if (!target) throw new Error("Theme no longer available. Search again.");
      const s = await controller.begin();
      await controller.commit(s.id, target, requestedAt);
      return {};
    }
    const target = cached().themes.find((t) => t.id === value);
    if (!target) return {};
    if (command === "apply") return (await controller.commit(id, target, requestedAt)) ? finish(false) : {};
    if (command === "select") {
      const s = await controller.select(id, target, requestedAt);
      return s
        ? {
            replace: { ids: { preview: sample(target) } },
            update: { ids: { statusLabel: { text: `Previewing ${target.name} · Return keeps it` } } },
          }
        : {};
    }
    throw new Error("Unknown theme command.");
  });
};
main()
  .then((result) => {
    if (result !== undefined) process.stdout.write(JSON.stringify(result));
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    const result =
      command === "filter"
        ? { items: [{ title: "Could not read themes", subtitle: message, valid: false }] }
        : update(message);
    process.stdout.write(JSON.stringify(result));
    process.exitCode = 1;
  });
