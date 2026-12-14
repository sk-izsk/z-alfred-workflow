import { expect, test } from "bun:test";
import {
  browserConfiguration,
  chosenBrowser,
  browserLabel,
  openBrowser,
  validateBrowser,
  installedBrowsers,
} from "../src/browser-choice.ts";
const info = { CFBundlePackageType: "APPL", CFBundleURLTypes: [{ CFBundleURLSchemes: ["http", "https"] }] };
const settings = { str: () => "/fixture/Global Browser.app" };
test("browser precedence is project override, then global setting, then macOS default", () => {
  expect(chosenBrowser(settings)).toBe("/fixture/Global Browser.app");
  expect(chosenBrowser(settings, "/fixture/Project Browser.app")).toBe("/fixture/Project Browser.app");
  expect(chosenBrowser(settings, "default")).toBe("");
  expect(chosenBrowser({ str: () => "" })).toBe("");
  expect(browserLabel(chosenBrowser(settings))).toBe("Global Browser");
  expect(browserLabel("")).toBe("Default Browser");
  expect(browserConfiguration()[0]!.variable).toBe("browser_app");
});
test("any installed browser app is passed literally to the stubbed system opener", async () => {
  const calls: [string, string[]][] = [];
  const execute = async (file: string, args: string[]) => {
    calls.push([file, args]);
    return "";
  };
  const path = "/fixture/Unlisted Browser ' $().app";
  await openBrowser("http://localhost:3000/", path, execute, async () => info);
  await openBrowser("http://localhost:4000/", "", execute);
  expect(calls).toEqual([
    ["/usr/bin/open", ["-a", path, "http://localhost:3000/"]],
    ["/usr/bin/open", ["http://localhost:4000/"]],
  ]);
});
test("missing, non-browser and malformed app choices fail instead of silently using another browser", async () => {
  for (const path of ["Safari", "../Browser.app", "/fixture/browser.txt", "/fixture/Bad\0.app"])
    await expect(validateBrowser(path, async () => info)).rejects.toThrow();
  await expect(
    validateBrowser("/fixture/Gone.app", async () => {
      throw new Error("missing");
    }),
  ).rejects.toThrow("unavailable");
  await expect(
    validateBrowser("/fixture/Editor.app", async () => ({ CFBundlePackageType: "APPL" })),
  ).rejects.toThrow("web browser");
  let opened = 0;
  const execute = async () => {
    opened++;
    return "";
  };
  await expect(
    openBrowser("https://example.com", "/fixture/Browser.app", execute, async () => info),
  ).rejects.toThrow();
  await expect(
    openBrowser("http://localhost:3000", "/fixture/Gone.app", execute, async () => {
      throw new Error("missing");
    }),
  ).rejects.toThrow();
  expect(opened).toBe(0);
});
const discovered = async () =>
  JSON.stringify([
    { name: "Zen", path: "/fixture/Zen.app" },
    { name: "Safari", path: "/fixture/Safari.app" },
    { name: "Zen", path: "/fixture/Zen.app" },
    { name: "Bad", path: "relative" },
  ]);

test("installed browser discovery deduplicates and sorts the returned app paths", async () => {
  expect((await installedBrowsers(discovered)).map((b) => b.name)).toEqual(["Safari", "Zen"]);
});
