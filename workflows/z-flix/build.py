#!/usr/bin/env python3
"""Compile and package Flix for Alfred on macOS."""
import argparse
import json
import plistlib
from pathlib import Path
import re
import subprocess
import tempfile
from uuid import NAMESPACE_DNS, uuid5
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from poster_ui import MOVIE_FEEDS, RUN_SCRIPT, UI_PACKAGE, keyboard_actions, ui_definition

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / "Sources"
BUNDLE = "local.alfred.popped"
LUCIDE_ASSETS = ("search.svg", "film.svg", "tv.svg", "history.svg", "save.svg", "user.svg", "clock.svg",
                 "film-selected.svg", "tv-selected.svg", "history-selected.svg", "film-season.svg",
                 *(f"{icon}.svg" for _, _, icon in MOVIE_FEEDS))
FORMAT_ASSETS = ("source-play.svg", "source-download.svg", "source-cancel.svg", *(f"Formats/{name}.png" for name in (
    "4k", "atmos", "blu-ray", "dvd", "dolby-vision", "dts", "dts-x",
    "hdr", "hdr10", "hdr10-plus", "imax-enhanced", "thx", "truehd",
    "1440p", "1080p", "720p", "480p", "360p", "web-dl", "sdr", "web-rip", "cam", "telesync", "unknown",
    "hdtv", "576p", "hlg", "bd-rip", "remux",
)))
PROGRAM = ("Models.swift", "StreamPresentation.swift", "StreamQualityArtwork.swift", "StreamMetadataArtwork.swift", "EpisodeStillArtwork.swift", "Services.swift", "Accounts.swift", "AddonManager.swift", "Nuvio.swift", "Workflow.swift", "MovieHero.swift", "PosterArtwork.swift",
           "BrowserKeyboard.swift", "BrowseMenuArtwork.swift", "SourceDownload.swift", "PosterBrowser.swift", "main.swift")


# Same fields, labels and defaults as shared/ui-profile.ts hyperConfiguration().
DEFAULT_BACK = "⌃⌥⇧⌘B"
HYPER_CONFIGURATION = [
    {"type": "checkbox", "variable": "hyper_enabled", "label": "Hyper shortcuts",
     "description": "Use the modifier checkboxes and Back key below. Disable to use the custom Back shortcut.",
     "config": {"default": True, "text": "Enable Hyper key configuration"}},
    *({"type": "checkbox", "variable": f"hyper_{key}", "label": f"Hyper: {title}",
       "config": {"default": True, "text": f"Include {title}"}}
      for key, title in (("control", "Control"), ("option", "Option"), ("shift", "Shift"), ("command", "Command"))),
    {"type": "textfield", "variable": "back_key", "label": "Back key",
     "description": "One letter, number or punctuation key, combined with the enabled Hyper modifiers.",
     "config": {"default": "B", "placeholder": "B", "required": False}},
    {"type": "textfield", "variable": "back_shortcut", "label": "Custom Back shortcut",
     "description": "Used when Hyper shortcuts are disabled. For example ⌘[.",
     "config": {"default": DEFAULT_BACK, "placeholder": DEFAULT_BACK, "required": False}},
]


def uid(key):
    return str(uuid5(NAMESPACE_DNS, f"{BUNDLE}/{key}")).upper()


def field(name, label, description, default, placeholder, *, required=False):
    return {
        "variable": name,
        "label": label,
        "type": "textfield",
        "description": description,
        "config": {"default": default, "placeholder": placeholder, "required": required, "trim": True},
    }


def workflow():
    readme = re.sub(r"(?m)^.* <!-- GitHub preview -->\n\n", "", (ROOT / "README.md").read_text())
    specs = [
        # A new object ID keeps Alfred's customization migration from restoring the old keyword.
        ("flix-keyword", "input.keyword", 1, {
            "keyword": "{var:flix_keyword}", "text": "Flix", "subtext": "Browse and search movie and series posters",
            "argumenttype": 1, "withspace": True,
        }, 55, 62),
        # `movie dune` and `series office` open the browser already searching that category.
        ("movie-keyword", "input.keyword", 1, {
            "keyword": "{var:movie_keyword}", "text": "Search Movies", "subtext": "Flix · type a title",
            "argumenttype": 1, "withspace": True,
        }, 55, -78),
        ("movie-query", "utility.argument", 1, {
            "argument": "movie:{query}", "passthroughargument": False, "variables": {},
        }, 205, -48),
        ("series-keyword", "input.keyword", 1, {
            "keyword": "{var:series_keyword}", "text": "Search Series", "subtext": "Flix · type a title",
            "argumenttype": 1, "withspace": True,
        }, 55, -218),
        ("series-query", "utility.argument", 1, {
            "argument": "series:{query}", "passthroughargument": False, "variables": {},
        }, 205, -188),
        ("browser", "userinterface.alfredui", 1, {
            "path": UI_PACKAGE, "launchmode": 0, "stackview": False,
        }, 255, 62),
        # Back on the poster grid closes the window with flix_out=back; reopen Alfred's search then.
        ("back-to-alfred", "action.script", 2, {
            "script": "[ \"$flix_out\" = back ] || exit 0\n"
                      "/usr/bin/osascript -e 'tell application id \"com.runningwithcrayons.Alfred\" to search \"\"'",
            "scriptargtype": 1, "type": 11, "escaping": 0, "scriptfile": "", "concurrently": False,
        }, 455, 62),
        # The add-on manager lists results in Alfred itself, so it has no window.
        ("addons-filter", "input.scriptfilter", 3, {
            "keyword": "{var:addons_keyword}", "title": "Flix Add-ons",
            "subtext": "Sign in to Nuvio or Stremio and manage add-ons", "runningsubtext": "Loading add-ons…",
            # The query can hold a pasted add-on link with a debrid key: pass it on stdin.
            "script": "printf '%s' \"$1\" | ./popped addons", "scriptargtype": 1, "type": 11, "escaping": 102,
            "scriptfile": "", "withspace": True, "argumenttype": 1, "argumenttreatemptyqueryasnil": False,
            "alfredfiltersresults": False, "alfredfiltersresultsmatchmode": 0, "queuemode": 1,
            "queuedelaymode": 0, "queuedelaycustom": 3, "queuedelayimmediatelyinitially": True,
            "skipuniversalaction": True,
        }, 55, 200),
        ("addons-action", "action.script", 2, {
            "script": "./popped addons-action \"$1\"", "scriptargtype": 1, "type": 11, "escaping": 0,
            "scriptfile": "", "concurrently": False,
        }, 255, 200),
        ("addons-notice", "output.notification", 1, {
            "title": "Flix", "text": "{query}", "onlyshowifquerypopulated": True,
            "lastpathcomponent": False, "removeextension": False,
        }, 455, 200),
    ]
    return {
        "name": "Flix", "bundleid": BUNDLE, "version": json.loads((ROOT / "package.json").read_text())["version"], "category": "Entertainment",
        "description": "Browse movie and series posters, choose episodes, and play streams inside a native Alfred UI.",
        "createdby": "Emilio Ayala", "disabled": False, "readme": readme,
        "userconfigurationconfig": [
            {
                "variable": "default_media_type", "label": "Start In", "type": "popupbutton",
                "config": {"default": "movie", "pairs": [["Movies", "movie"], ["Series", "series"]]},
            },
            {
                "variable": "popped_account", "label": "Account", "type": "popupbutton",
                "description": "Add-ons come from this account. Sign in and manage them with the Add-ons Keyword.",
                "config": {"default": "nuvio", "pairs": [["Nuvio", "nuvio"], ["Stremio", "stremio"]]},
            },
            field("account_login", "Account Login",
                  "Set by Switch in the Add-ons Keyword. Blank uses the first saved login.", "", "Automatic"),
            field("account_profile", "Account Profile",
                  "Set by Switch in the Add-ons Keyword. Blank uses the main profile.", "", "Main"),
            field("flix_keyword", "Keyword", "Opens the poster browser.", "flix", "flix"),
            field("movie_keyword", "Movie Keyword", "Searches movies directly, e.g. movie dune.", "movie", "movie"),
            field("series_keyword", "Series Keyword", "Searches series directly, e.g. series office.",
                  "series", "series"),
            field("addons_keyword", "Add-ons Keyword", "Opens the add-on manager.", "addons", "addons"),
            field("addon_manifest", "Stremio Add-on Manifest",
                  "Manifest URL for direct streams.",
                  "", "https://your-addon.example/manifest.json"),
            field("nuvio_repository", "Nuvio Repository",
                  "HTTPS manifest URL or “sample”.",
                  "", "https://example.com/manifest.json"),
            field("nuvio_provider_ids", "Nuvio Provider IDs",
                  "Blank uses the first enabled provider.",
                  "", "Comma-separated IDs"),
            field("nuvio_hosts", "Nuvio Provider Hosts",
                  "Extra HTTPS hosts.",
                  "", "Comma-separated hostnames"),
            field("nuvio_real_debrid_key", "Real-Debrid API Key",
                  "", "", "Optional · All-in-One Torrentio"),
            field("media_player", "Default Media Player", "App name or path.",
                  "IINA", "IINA"),
            field("alternate_player", "Alternate Media Player", "⌘↩ opens here. Blank disables.",
                  "VLC", "VLC"),
            field("tmdb_read_token", "TMDB API Key",
                  "Required for Details artwork and additional browse lists.",
                  "", "Paste your TMDB key or token", required=True),
            {
                "variable": "search_icon", "label": "Search field icon", "type": "popupbutton",
                "config": {"default": "magnifying_glass", "pairs": [
                    ["Magnifying Glass", "magnifying_glass"], ["Kernel", "kernel"],
                ]},
            },
            {
                "variable": "selection_sound", "label": "Selection Sound", "type": "popupbutton",
                "config": {"default": "off", "pairs": [["Off", "off"], ["On", "on"]]},
            },
            *HYPER_CONFIGURATION,
        ],
        "objects": [{"uid": uid(key), "type": f"alfred.workflow.{kind}", "version": version, "config": config}
                    for key, kind, version, config, _, _ in specs],
        "uidata": {uid(key): {"xpos": x, "ypos": y} for key, _, _, _, x, y in specs},
        "connections": {
            uid("flix-keyword"): [
                {"destinationuid": uid("browser"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("movie-keyword"): [
                {"destinationuid": uid("movie-query"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("movie-query"): [
                {"destinationuid": uid("browser"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("series-keyword"): [
                {"destinationuid": uid("series-query"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("series-query"): [
                {"destinationuid": uid("browser"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("browser"): [
                {"destinationuid": uid("back-to-alfred"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("addons-filter"): [
                {"destinationuid": uid("addons-action"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
            uid("addons-action"): [
                {"destinationuid": uid("addons-notice"), "modifiers": 0, "modifiersubtext": "", "vitoclose": False},
            ],
        },
    }


def compile_program(output, arch, main=None):
    sources = [SOURCES / name for name in PROGRAM[:-1]] + [main or SOURCES / PROGRAM[-1]]
    subprocess.run(["swiftc", "-O", "-target", f"{arch}-apple-macos13.0",
                    *sources, "-o", output], check=True)


def build(output):
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".flix-build-", dir=output.parent) as directory:
        temp = Path(directory)
        architectures = ("arm64", "x86_64")
        slices = [temp / arch for arch in architectures]
        for arch, binary in zip(architectures, slices):
            compile_program(binary, arch)
        executable = temp / "popped"
        subprocess.run(["/usr/bin/lipo", "-create", *slices, "-output", executable], check=True)
        subprocess.run(["/usr/bin/codesign", "--force", "--identifier", "local.alfred.popped",
                        "--sign", "-", executable], check=True)
        icon = ROOT / "Assets" / "icon.png"
        placeholder = temp / "poster-placeholder.png"
        search_kernel = temp / "search-kernel.png"
        subprocess.run(["swift", SOURCES / "Icon.swift", placeholder], check=True)
        subprocess.run(["/usr/bin/sips", "-Z", "128", icon, "--out", search_kernel],
                       check=True, stdout=subprocess.DEVNULL)

        staged = temp / output.name
        with ZipFile(staged, "w", ZIP_DEFLATED) as package:
            package.writestr("info.plist", plistlib.dumps(workflow(), sort_keys=False))
            package.write(executable, executable.name)
            package.write(icon, icon.name)
            package.writestr(f"{UI_PACKAGE}/ui.json", json.dumps(ui_definition(BUNDLE), ensure_ascii=False, indent=2))
            package.writestr(f"{UI_PACKAGE}/keyboard.json", json.dumps(keyboard_actions(), ensure_ascii=False))
            launcher = ZipInfo(f"{UI_PACKAGE}/run")
            launcher.create_system = 3
            launcher.external_attr = 0o100755 << 16
            package.writestr(launcher, RUN_SCRIPT, compress_type=ZIP_DEFLATED)
            for asset in (*LUCIDE_ASSETS, *FORMAT_ASSETS):
                package.write(ROOT / "Assets" / asset, f"{UI_PACKAGE}/{asset}")
            package.write(ROOT / "Assets" / "lucide-license.txt", f"{UI_PACKAGE}/lucide-license.txt")
            for asset in ("selection-tick.wav", "episode-selection-tick.wav"):
                package.write(ROOT / "Assets" / asset, f"{UI_PACKAGE}/{asset}")
            for asset in ("NuvioDemo/manifest.json", "NuvioDemo/providers/sample.js"):
                package.write(ROOT / "Assets" / asset, f"{UI_PACKAGE}/{asset}")
            package.write(ROOT / "episode-rail.html", f"{UI_PACKAGE}/episode-rail.html")
            package.write(ROOT / "Assets" / "back-chevron.svg", f"{UI_PACKAGE}/back-chevron.svg")
            package.write(ROOT / "Assets" / "episode-watched.svg", f"{UI_PACKAGE}/episode-watched.svg")
            package.write(placeholder, f"{UI_PACKAGE}/{placeholder.name}")
            package.write(search_kernel, f"{UI_PACKAGE}/{search_kernel.name}")
        staged.replace(output)
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "Flix.alfredworkflow")
    build(parser.parse_args().output.resolve())
