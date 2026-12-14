import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { searchProjects, searchScripts, topicHashes } from "../src/search.ts";
import { loadProject, type Project } from "../src/projects.ts";
const project = (name: string, extra: Partial<Project> = {}): Project => ({
  id: name,
  name,
  path: `/fixture/${name}`,
  root: "/fixture",
  scripts: [],
  ...extra,
});
test("YouTube matches names, descriptions, keywords, YT aliases, README topics and script names, ranked by relevance", () => {
  const projects = [
    project("Unrelated"),
    project("Notes", { topics: topicHashes("A tool for transcribing YouTube videos") }),
    project("Media API", { description: "Downloads and organises YouTube playlists", keywords: ["Python"] }),
    project("YouTube Studio"),
    project("Video Queue", { keywords: ["youtube"] }),
    project("Utilities", {
      scripts: [
        { id: "yt", name: "youtube-sync", kind: "Python", command: "python3 sync.py", revision: "fixture" },
      ],
    }),
    project("YT Downloader"),
  ];
  const matched = searchProjects(projects, "youtube");
  expect(matched.map((p) => p.name)).not.toContain("Unrelated");
  expect(matched).toHaveLength(6);
  expect(matched[0]!.name).toBe("YouTube Studio");
  expect(searchProjects(projects, "show me my Python projects based on YouTube").map((p) => p.name)).toEqual([
    "Media API",
    "Utilities",
  ]);
  expect(searchProjects(projects, "youtube related projects")).toEqual(matched);
  expect(searchProjects(projects, "please find projects about yt")).toEqual(matched);
});
test("search accepts separated words, prefixes, accents and small typos without matching unrelated topics", () => {
  const projects = [project("YouTube Downloader"), project("Café API"), project("Expense Tracker")];
  for (const query of [
    "youtube download",
    "youtbe",
    "youtueb",
    "youTube-down",
    "show my projects for youtube",
  ])
    expect(searchProjects(projects, query).map((p) => p.name)).toEqual(["YouTube Downloader"]);
  expect(searchProjects(projects, "cafe")).toEqual([projects[1]!]);
  expect(searchProjects(projects, "youtube expenses")).toEqual([]);
  expect(searchProjects(projects, "show all my projects")).toEqual(projects);
});
test("natural language combines type, topic and running status; project search never executes an action", () => {
  const python = project("Clip Worker", { description: "YouTube transcripts", keywords: ["Python"] });
  const web = project("Clip Site", {
    description: "YouTube playlists",
    keywords: ["JavaScript", "web", "server"],
  });
  expect(searchProjects([python, web], "show my running YouTube projects", new Set([web.path]))).toEqual([
    web,
  ]);
  expect(searchProjects([python, web], "open my youtube web projects")).toEqual([web]);
  expect(searchProjects([python, web], "find python projects about youtube")).toEqual([python]);
  expect(
    searchScripts(
      [
        { name: "build-site", command: "bun run build", kind: "Bun" },
        { name: "test", command: "bun test", kind: "Bun" },
      ],
      "run build",
    ),
  ).toHaveLength(1);
});
test("saved project metadata indexes bounded local documentation and descriptions without retaining README contents", async () => {
  const root = realpathSync(mkdtempSync("/tmp/projects-topic-search-"));
  try {
    mkdirSync(`${root}/Media`);
    writeFileSync(
      `${root}/Media/package.json`,
      JSON.stringify({
        name: "Media",
        description: "YouTube playlist manager",
        keywords: ["video"],
        scripts: { dev: "vite" },
        devDependencies: { vite: "*" },
      }),
    );
    mkdirSync(`${root}/Notes`);
    writeFileSync(`${root}/Notes/main.py`, "from fastapi import FastAPI\napp = FastAPI()\n");
    writeFileSync(`${root}/Notes/pyproject.toml`, '[project]\ndescription = "Clip processing worker"\n');
    writeFileSync(
      `${root}/Notes/README.md`,
      "# Notes\nThis tool generates transcripts from YouTube clips.\nFICTIONAL_SECRET_VALUE\n",
    );
    const found = {
      projects: [
        (await loadProject(`${root}/Media`, `${root}/Media`))!,
        (await loadProject(`${root}/Notes`, `${root}/Notes`))!,
      ],
    };
    expect(searchProjects(found.projects, "youtube")).toHaveLength(2);
    expect(searchProjects(found.projects, "show python projects based on youtube")[0]!.name).toBe("Notes");
    expect(searchProjects(found.projects, "youtube web")[0]!.name).toBe("Media");
    const notes = found.projects.find((p) => p.name === "Notes")!;
    expect(JSON.stringify(notes)).not.toContain("FICTIONAL_SECRET_VALUE");
    expect(JSON.stringify(notes)).not.toContain("generates transcripts");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
