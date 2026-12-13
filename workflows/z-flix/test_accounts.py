"""Account sign-in, add-on management and account sources against a local fake of Stremio and Nuvio.

Nothing here touches the real Keychain or services: the test binary keeps secrets in a temp folder
and points every account URL at this fixture server.
"""
from collections import Counter
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import time
from threading import Thread
from urllib.parse import parse_qs, urlsplit

STREMIO_KEY = "stremio-auth-secret"
NUVIO_ACCESS = "nuvio-access-secret"
NUVIO_REFRESHED = "nuvio-access-refreshed"
DEBRID = "tbkey-0123456789"  # stands in for a TorBox key inside a configured add-on URL
MOVIE = {"id": "tt0056923", "name": "Charade", "type": "movie"}
SECRETS = (STREMIO_KEY, NUVIO_ACCESS, NUVIO_REFRESHED, DEBRID, "nuvio-refresh-secret")


def manifest(addon_id, name, resources=("stream",), configurable=True):
    return {"id": addon_id, "name": name, "version": "1.0.0", "resources": list(resources),
            "types": ["movie", "series"], "idPrefixes": ["tt"], "behaviorHints": {"configurable": configurable}}


@contextmanager
def account_server():
    requests = Counter()
    state = {"stremio": None, "nuvio": None, "link_reads": 0, "polls": 0, "pushes": [], "sets": [],
             "kids": [], "profile_sets": [], "nuvio_emails": ["nuvio@example.test"]}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, body, status=200):
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def base(self):
            return f"http://127.0.0.1:{self.server.server_port}"

        def manifests(self):
            return {
                f"/addon/{DEBRID}/alpha/manifest.json": manifest("org.alpha", "Alpha"),
                f"/addon/{DEBRID}/alpha2/manifest.json": manifest("org.alpha", "Alpha"),
                "/addon/beta/manifest.json": manifest("org.beta", "Beta", configurable=False),
                "/addon/gamma/manifest.json": manifest("org.gamma", "Gamma"),
                "/addon/catalog/manifest.json": manifest("org.catalog", "Catalog Only", resources=("catalog",)),
                "/addon/slow/manifest.json": manifest("org.slow", "Slow"),
            }

        def do_GET(self):
            path, query = self.path.split("?", 1) if "?" in self.path else (self.path, "")
            params = parse_qs(query)
            requests[path] += 1
            if path == "/link/api/v2/create":
                return self.reply({"result": {"success": True, "code": "ABCD", "link": "https://link.example/ABCD"}})
            if path == "/link/api/v2/read":
                state["link_reads"] += 1
                if state["link_reads"] == 1:
                    return self.reply({"error": {"code": 101, "message": "Invalid or expired token"}})
                return self.reply({"result": {"authKey": STREMIO_KEY}})
            if path == "/.well-known/nuvio":
                return self.reply({"version": 1, "service": "nuvio", "self_hosted": True,
                                   "backend_url": self.base() + "/nuvio", "publishable_key": "pk-fixture",
                                   "capabilities": {"tv_login": True}})
            if path == "/nuvio/rest/v1/addons":
                assert self.headers["apikey"] == "pk-fixture"
                assert self.headers["Authorization"] in (f"Bearer {NUVIO_ACCESS}", f"Bearer {NUVIO_REFRESHED}")
                assert params["profile_id"] == ["eq.2"] and params["order"] == ["sort_order.asc"]
                return self.reply(state["nuvio"])
            if path in self.manifests():
                return self.reply(self.manifests()[path])
            if path.endswith("/stream/movie/tt0056923.json"):
                name = path.split("/")[-4]
                if name == "beta":
                    return self.reply({"error": "broken"}, status=500)
                if name == "slow":
                    time.sleep(2.5)
                return self.reply({"streams": [{"name": f"{name.title()} 1080p",
                                                "url": f"https://media.example.invalid/{name}.mp4"}]})
            self.reply({"error": "not found"}, status=404)

        def do_POST(self):
            path = self.path.split("?", 1)[0]
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])) or b"{}")
            requests[path] += 1
            if path.startswith("/stremio/api/"):
                assert body["authKey"] == STREMIO_KEY
                if path.endswith("addonCollectionGet"):
                    return self.reply({"result": {"addons": state["stremio"]}})
                if path.endswith("getUser"):
                    return self.reply({"result": {"_id": "master", "email": "stremio@example.test", "premiumPrefs": {
                        "userProfiles": {"master": {"name": "Me"}, "kid1": {"name": "Kids"}}}}})
                if path.endswith("premiumPrefs/getProfilesAddons"):
                    return self.reply({"result": {"profiles": {"kid1": {"addons": state["kids"]}}}})
                if path.endswith("premiumPrefs/setProfileAddons"):
                    assert body["profileId"] == "kid1"
                    state["kids"] = body["addons"]
                    state["profile_sets"].append(body["addons"])
                    return self.reply({"result": {"success": True}})
                assert path.endswith("addonCollectionSet")
                state["stremio"] = body["addons"]
                state["sets"].append(body["addons"])
                return self.reply({"result": {"success": True}})
            if not path.startswith("/nuvio/"):
                return self.reply({}, status=404)
            assert self.headers["apikey"] == "pk-fixture"
            if path == "/nuvio/rest/v1/rpc/start_device_login_session":
                assert self.headers["Authorization"] == "Bearer pk-fixture" and body["p_device_nonce"]
                return self.reply([{"device_code": "device-code", "user_code": "ABC123",
                                    "verification_uri_complete": "https://nuvio.example/link?code=ABC123",
                                    "poll_interval_seconds": 2}])
            if path == "/nuvio/rest/v1/rpc/poll_tv_login_session":
                assert body["p_code"] == "device-code"
                state["polls"] += 1
                return self.reply([{"status": "pending" if state["polls"] % 2 == 1 else "approved"}])
            if path == "/nuvio/functions/v1/tv-logins-exchange":
                assert body["code"] == "device-code" and body["device_nonce"]
                email = state["nuvio_emails"][min(state["polls"] // 2, len(state["nuvio_emails"]) - 1)]
                return self.reply({"access_token": NUVIO_ACCESS, "refresh_token": "nuvio-refresh-secret",
                                   "expires_in": 3600, "user": {"email": email}})
            if path == "/nuvio/rest/v1/rpc/sync_pull_profiles":
                return self.reply([{"profile_index": 1, "name": "Main", "uses_primary_addons": False},
                                   {"profile_index": 2, "name": "Kids", "uses_primary_addons": False},
                                   {"profile_index": 3, "name": "Guest", "uses_primary_addons": True}])
            if path == "/nuvio/auth/v1/token":
                assert body == {"refresh_token": "nuvio-refresh-secret"}
                return self.reply({"access_token": NUVIO_REFRESHED, "refresh_token": "nuvio-refresh-secret",
                                   "expires_in": 3600})
            if path == "/nuvio/rest/v1/rpc/sync_push_addons":
                assert self.headers["Authorization"] in (f"Bearer {NUVIO_ACCESS}", f"Bearer {NUVIO_REFRESHED}")
                assert body["p_profile_id"] == 2
                state["nuvio"] = body["p_addons"]
                state["pushes"].append(body["p_addons"])
                return self.reply([])
            self.reply({}, status=404)

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}", requests, state
        finally:
            server.shutdown()
            thread.join()


class Runner:
    def __init__(self, harness, directory, base, **config):
        self.harness = harness
        self.directory = directory
        self.opened = directory / "opened.txt"
        self.env = os.environ | {
            "alfred_workflow_data": str(directory / "data"), "alfred_workflow_cache": str(directory / "cache"),
            "addon_manifest": "", "media_player": "IINA", "alternate_player": "VLC", "tmdb_read_token": "",
            "POPPED_TEST_ACCOUNTS": base, "POPPED_TEST_OPENED": str(self.opened),
            "POPPED_TEST_EVENT": str(directory / "event.json"),
        } | config

    def run(self, *args, stdin=""):
        result = subprocess.run([self.harness / "popped", *args], input=stdin, env=self.env, cwd=self.harness,
                                capture_output=True, text=True, check=True, timeout=30)
        assert not result.stderr, result.stderr
        for secret in SECRETS:
            assert secret not in result.stdout, f"{secret} leaked in output of {args[0]}"
        return result.stdout

    def filter(self, query=""):
        return json.loads(self.run("addons", stdin=query))

    def act(self, **action):
        return self.run("addons-action", json.dumps(action)).strip()

    def item(self, query, title):
        return next(item for item in self.filter(query)["items"] if item["title"] == title)

    def take_opened(self):
        lines = self.opened.read_text().splitlines() if self.opened.exists() else []
        self.opened.unlink(missing_ok=True)
        return lines

    def streams(self):
        return json.loads(self.run("test-streams", json.dumps(MOVIE)))

    def assert_no_secrets_on_disk(self):
        # Secrets may live only in the test stand-in for the Keychain.
        for folder in (self.directory / "data", self.directory / "cache"):
            for file in folder.rglob("*") if folder.exists() else []:
                if file.is_file() and "test-secrets" not in file.parts:
                    text = file.read_bytes().decode("utf8", "ignore")
                    for secret in SECRETS:
                        assert secret not in text, f"{secret} written to {file}"


def check_stremio(harness, directory, base, requests, state):
    cinemeta = {"transportUrl": "https://v3-cinemeta.strem.io/manifest.json", "transportName": "http",
                "manifest": manifest("com.linvo.cinemeta", "Cinemeta", resources=("catalog", "meta")),
                "flags": {"official": True, "protected": True}, "extra": "kept"}
    state["stremio"] = [cinemeta] + [
        {"transportUrl": f"{base}{path}", "transportName": "http", "manifest": body, "flags": {}}
        for path, body in ((f"/addon/{DEBRID}/alpha/manifest.json", manifest("org.alpha", "Alpha")),
                           ("/addon/beta/manifest.json", manifest("org.beta", "Beta", configurable=False)),
                           ("/addon/gamma/manifest.json", manifest("org.gamma", "Gamma")),
                           ("/addon/catalog/manifest.json", manifest("org.catalog", "Catalog Only", resources=("catalog",))))
    ]
    alfred = Runner(harness, directory, base, popped_account="stremio")

    # Signed out: no account calls, and sources fall back to Configure Workflow's manifest field.
    signin = alfred.item("", "Sign in to Stremio")
    assert requests["/stremio/api/addonCollectionGet"] == 0
    assert alfred.act(**json.loads(signin["arg"])) == ""
    assert alfred.take_opened() == ["open https://link.example/ABCD", "search addons "]
    waiting = alfred.filter()
    assert waiting["rerun"] == 2 and waiting["items"][0]["title"] == "Enter code ABCD to approve Flix"
    # Approval saves a login named by the account's email and makes it the one in use.
    assert alfred.filter()["items"][0]["title"] == "Signed in to Stremio as stremio@example.test"
    logins = json.loads((directory / "data" / "logins.json").read_text())
    assert logins == [{"id": logins[0]["id"], "kind": "stremio", "label": "stremio@example.test"}]
    assert alfred.take_opened() == [f"configure account_login={logins[0]['id']}", "configure account_profile=",
                                    "search addons "]
    listing = alfred.filter()["items"]
    titles = [item["title"] for item in listing]
    assert titles == ["Stremio · stremio@example.test · Main", "Add an Add-on", "Cinemeta", "Alpha", "Beta", "Gamma",
                      "Catalog Only", "Switch to Profile Kids", "Switch to Nuvio", "Add another Stremio login",
                      "Sign out of stremio@example.test"], titles
    listing = listing[1:]
    assert listing[1]["valid"] is False and "Built in" in listing[1]["subtitle"]
    assert "No settings page" in listing[3]["subtitle"] and "↩ Configure" in listing[2]["subtitle"]
    # "switch" narrows the list to the switch commands.
    assert [i["title"] for i in alfred.filter("switch")["items"][1:]] == [
        "Add an Add-on", "Switch to Profile Kids", "Switch to Nuvio", "Sign out of stremio@example.test"]
    print("PASS Stremio link sign-in, saved login, waiting code and add-on list")

    # Sources: every stream add-on at once, labeled; catalog-only add-ons skipped; a broken one isolated.
    rows = alfred.streams()
    assert [row["title"] for row in rows] == ["Alpha 1080p", "Gamma 1080p"]
    assert rows[0]["subtitle"].startswith("Alpha · Open in IINA")
    assert requests["/addon/catalog/stream/movie/tt0056923.json"] == 0
    assert requests["/addon/beta/stream/movie/tt0056923.json"] == 1
    # Playing Gamma remembers it for this title, so it comes first next time.
    alfred.run("action", rows[1]["arg"])
    assert json.loads((directory / "event.json").read_text()) == ["play", "IINA", "https://media.example.invalid/gamma.mp4"]
    assert [row["title"] for row in alfred.streams()] == ["Gamma 1080p", "Alpha 1080p"]
    print("PASS account sources in parallel, broken add-on isolation and remembered provider")

    ids = {item["title"]: json.loads(item["arg"])["id"] for item in listing if item.get("arg") and "id" in json.loads(item["arg"])}
    # Configure opens the add-on's own settings page.
    assert alfred.act(op="configure", id=ids["Alpha"]).startswith("When you're done, paste the new link")
    assert alfred.take_opened() == [f"open {base}/addon/{DEBRID}/alpha/configure"]
    assert alfred.act(op="configure", id=ids["Beta"]) == "Beta has no settings page."

    # Remove asks first, refuses built-in and unknown targets, and keeps everything else unchanged.
    beta = next(item for item in listing if item["title"] == "Beta")
    assert alfred.act(**json.loads(beta["mods"]["cmd"]["arg"])) == ""
    assert alfred.take_opened() == [f"search addons !remove {ids['Beta']}"]
    confirm = alfred.filter(f"!remove {ids['Beta']}")["items"]
    assert [item["title"] for item in confirm] == ["Remove Beta from Stremio?", "Cancel"]
    cinemeta_id = __import__("hashlib").sha256(cinemeta["transportUrl"].encode()).hexdigest()[:12]
    assert alfred.act(op="remove", id=cinemeta_id) == "Cinemeta is built in and can't be removed."
    assert alfred.act(op="remove", id="000000000000").startswith("Your Stremio add-ons changed")
    assert state["sets"] == []
    assert alfred.act(**json.loads(confirm[0]["arg"])) == "Removed Beta from Stremio."
    saved = state["sets"][-1]
    assert [d["manifest"]["name"] for d in saved] == ["Cinemeta", "Alpha", "Gamma", "Catalog Only"]
    assert saved[0] == cinemeta  # unknown descriptor fields survive the round trip
    print("PASS remove with confirmation, built-in and changed-target guards")

    # Update: a reconfigured link replaces the add-on in place; a bad token changes nothing.
    new_link = f"{base}/addon/{DEBRID}/alpha2/manifest.json"
    options = alfred.filter(new_link)["items"]
    update = next(item for item in options if item["title"] == "Update Alpha with this link")
    assert options[-1]["title"] == "Add Alpha to Stremio"
    for item in options:
        assert DEBRID not in json.dumps(item)
    bad = dict(json.loads(update["arg"]), token="000000000000")
    assert alfred.act(**bad) == "Paste the add-on link again."
    assert len(state["sets"]) == 1
    assert alfred.act(**json.loads(update["arg"])) == "Updated Alpha in Stremio."
    assert [d["transportUrl"] for d in state["sets"][-1]][1] == new_link
    assert alfred.item(new_link, "Alpha is already in Stremio")["valid"] is False
    assert alfred.item("https://example.invalid/not-an-addon", "Stremio")["valid"] is False
    print("PASS add-on update in place, add, duplicate and bad-link guards")

    # A Stremio premium profile has its own add-on list, read and saved through premiumPrefs.
    kids = dict(state["stremio"][2])
    state["kids"] = [kids]
    profile = alfred.item("", "Switch to Profile Kids")
    assert alfred.act(**json.loads(profile["arg"])) == "Switched Stremio profile."
    assert alfred.take_opened() == ["configure account_profile=kid1", "search addons "]
    child = Runner(harness, directory, base, popped_account="stremio", account_login=logins[0]["id"],
                   account_profile="kid1")
    kid_listing = child.filter()["items"]
    assert [i["title"] for i in kid_listing][:3] == ["Stremio · stremio@example.test · Kids", "Add an Add-on", "Gamma"]
    assert child.act(op="remove", id=json.loads(kid_listing[2]["arg"])["id"]) == "Removed Gamma from Stremio."
    assert state["profile_sets"] == [[]] and len(state["sets"]) == 2  # main list untouched
    print("PASS Stremio profile switch and per-profile add-ons")

    switch = alfred.item("", "Switch to Nuvio")
    assert alfred.act(**json.loads(switch["arg"])) == "Flix now uses your Nuvio add-ons."
    assert alfred.take_opened() == ["configure popped_account=nuvio", "configure account_login=",
                                    "configure account_profile=", "search addons "]
    assert alfred.act(op="signout") == "Signed out of stremio@example.test."
    assert json.loads((directory / "data" / "logins.json").read_text()) == []
    assert alfred.filter()["items"][0]["title"] == "Sign in to Stremio"
    alfred.assert_no_secrets_on_disk()

    # Sign-ins saved before several logins existed move into the login list.
    legacy = directory.parent / "legacy-account"
    (legacy / "data" / "test-secrets").mkdir(parents=True)
    (legacy / "data" / "test-secrets" / "stremio-auth").write_text(STREMIO_KEY)
    old = Runner(harness, legacy, base, popped_account="stremio")
    assert old.filter()["items"][0]["title"] == "Stremio · Stremio account · Main"
    assert not (legacy / "data" / "test-secrets" / "stremio-auth").exists()
    assert (legacy / "data" / "test-secrets" / "stremio-main").read_text() == STREMIO_KEY
    print("PASS Stremio sign-out, switch to Nuvio and legacy sign-in migration")


def check_nuvio(harness, directory, base, requests, state):
    state["nuvio"] = [
        {"url": f"{base}/addon/{DEBRID}/alpha/manifest.json", "name": "Alpha", "enabled": True, "sort_order": 0},
        {"url": f"{base}/addon/beta/manifest.json", "name": "Beta", "enabled": True, "sort_order": 1},
        {"url": f"{base}/addon/gamma/manifest.json", "name": "Gamma", "enabled": False, "sort_order": 2},
    ]
    alfred = Runner(harness, directory, base, popped_account="nuvio", account_profile="2")
    signin = alfred.item("", "Sign in to Nuvio")
    assert alfred.act(**json.loads(signin["arg"])) == ""
    assert alfred.take_opened() == ["open https://nuvio.example/link?code=ABC123", "search addons "]
    assert alfred.filter()["items"][0]["title"] == "Enter code ABC123 to approve Flix"
    assert alfred.filter()["items"][0]["title"] == "Signed in to Nuvio as nuvio@example.test"
    first = json.loads((directory / "data" / "logins.json").read_text())[0]
    alfred.take_opened()
    alfred = Runner(harness, directory, base, popped_account="nuvio", account_login=first["id"], account_profile="2")
    listing = alfred.filter()["items"]
    assert [item["title"] for item in listing] == [
        "Nuvio · nuvio@example.test · Kids", "Add an Add-on", "Alpha", "Beta", "Gamma (off)", "Switch to Profile Main",
        "Switch to Profile Guest", "Switch to Stremio", "Add another Nuvio login", "Sign out of nuvio@example.test"]
    guest = next(i for i in listing if i["title"] == "Switch to Profile Guest")
    assert guest["subtitle"] == "Shares the main profile's add-ons"
    listing = listing[1:]

    # A second Nuvio login sits beside the first; signing in again to the same account doesn't copy it.
    state["nuvio_emails"] = ["nuvio@example.test", "family@example.test"]
    assert alfred.act(**json.loads(alfred.item("", "Add another Nuvio login")["arg"])) == ""
    alfred.filter()
    assert alfred.filter()["items"][0]["title"] == "Signed in to Nuvio as family@example.test"
    logins = json.loads((directory / "data" / "logins.json").read_text())
    assert [login["label"] for login in logins] == ["nuvio@example.test", "family@example.test"]
    alfred.take_opened()
    other = alfred.item("", "Switch to family@example.test")
    assert alfred.act(**json.loads(other["arg"])) == "Flix now uses family@example.test."
    assert alfred.take_opened() == [f"configure account_login={logins[1]['id']}", "configure account_profile=",
                                    "search addons "]
    assert alfred.act(op="login", id="gone") .startswith("Your Nuvio add-ons changed")
    print("PASS Nuvio device sign-in, profiles, several logins and switching")

    # Disabled add-ons give no sources.
    assert [row["title"] for row in alfred.streams()] == ["Alpha 1080p"]

    # An expired access token is refreshed once and saved.
    session_file = directory / "data" / "test-secrets" / f"nuvio-{first['id']}"
    session = json.loads(session_file.read_text())
    session_file.write_text(json.dumps(session | {"expires": 0}))
    beta_id = json.loads(listing[2]["arg"])["id"]
    assert alfred.act(op="remove", id=beta_id) == "Removed Beta from Nuvio."
    assert requests["/nuvio/auth/v1/token"] == 1
    assert json.loads(session_file.read_text())["access"] == NUVIO_REFRESHED
    assert state["pushes"][-1] == [
        {"url": f"{base}/addon/{DEBRID}/alpha/manifest.json", "name": "Alpha", "enabled": True, "sort_order": 0},
        {"url": f"{base}/addon/gamma/manifest.json", "name": "Gamma", "enabled": False, "sort_order": 1},
    ]
    gamma = next(item for item in alfred.filter(f"{base}/addon/gamma/manifest.json")["items"])
    assert gamma["title"] == "Gamma is already in Nuvio"
    new_link = f"{base}/addon/{DEBRID}/alpha2/manifest.json"
    update = alfred.item(new_link, "Update Alpha with this link")
    assert alfred.act(**json.loads(update["arg"])) == "Updated Alpha in Nuvio."
    assert state["pushes"][-1][0] == {"url": new_link, "name": "Alpha", "enabled": True, "sort_order": 0}
    print("PASS Nuvio token refresh, remove and in-place update pushes")
    alfred.assert_no_secrets_on_disk()


def check_source_filter(harness, directory, base):
    """The sources page's add-on chips: All, then each add-on in list order; ⌘] / ⌘[ wrap around."""
    alfred = Runner(harness, directory, base)
    session = "6F9619FF-8B86-D011-B42D-00C04FC964FF"
    rows = [{"uid": f"u{i}", "sourceUID": f"u{i}", "sourceKey": f"k{i}", "play": f"p{i}", "copy": "", "alternate": "",
             "qualityName": "1080p", "streamFilename.text": f"{name} · file{i}", "languageCodes": "",
             "streamSize.text": "", "streamUsers.text": "", "provider": name}
            for i, name in enumerate(["Torrentio", "Comet", "Torrentio", "Meteor"])]
    cache = directory / "cache" / "popped"
    cache.mkdir(parents=True, exist_ok=True)
    (cache / f"browser-{session}-current-sources").write_text(json.dumps(rows))

    def step(pick, current):
        result = json.loads(alfred.run("ui", "source-filter", session, pick, current))
        ids = result["update"]["ids"]
        return result["variables"]["sourceFilter"], [row["uid"] for row in ids["streams"]["data"]["src"]], ids

    assert step("1", "")[:2] == ("Torrentio", ["u0", "u2"])
    assert step("1", "Torrentio")[:2] == ("Comet", ["u1"])
    assert step("1", "Meteor")[:2] == ("", ["u0", "u1", "u2", "u3"])
    current, shown, ids = step("-1", "")
    assert (current, shown) == ("Meteor", ["u3"])
    assert ids["streams"]["select"] == "u3"
    # A native dropdown lists every add-on with its count; long names are shortened to the add-on's name.
    picker = ids["sourcePicker"]
    assert picker["hidden"] is False and picker["selected"] == "Meteor"
    assert [item["text"] for item in picker["items"]] == ["All Sources  4", "Torrentio  2", "Comet  1", "Meteor  1"]
    assert [item["value"] for item in picker["items"]] == ["", "Torrentio", "Comet", "Meteor"]
    # Choosing in the dropdown shows that add-on; an add-on that's gone shows all.
    assert step("pick", "Comet")[:2] == ("Comet", ["u1"])
    assert step("pick", "")[:2] == ("", ["u0", "u1", "u2", "u3"])
    assert step("pick", "Gone")[:2] == ("", ["u0", "u1", "u2", "u3"])
    # A filter that no longer exists (sources refreshed) falls back to All before stepping.
    assert step("0", "Gone")[:2] == ("", ["u0", "u1", "u2", "u3"])
    # One add-on only: no dropdown.
    (cache / f"browser-{session}-current-sources").write_text(json.dumps(rows[:1]))
    assert step("0", "")[2]["sourcePicker"]["hidden"] is True
    print("PASS sources dropdown: pick, step, wraparound and stale filter")


def check_deadline(harness, directory, base, state):
    """A straggling add-on is dropped once others have answered, instead of holding up every source."""
    state["stremio"] = [{"transportUrl": f"{base}{path}", "transportName": "http", "manifest": body, "flags": {}}
                        for path, body in ((f"/addon/{DEBRID}/alpha/manifest.json", manifest("org.alpha", "Alpha")),
                                           ("/addon/slow/manifest.json", manifest("org.slow", "Slow")))]
    (directory / "data" / "test-secrets").mkdir(parents=True)
    (directory / "data" / "test-secrets" / "stremio-auth").write_text(STREMIO_KEY)
    alfred = Runner(harness, directory, base, popped_account="stremio", POPPED_TEST_DEADLINE="0.3")
    started = time.monotonic()
    assert [row["title"] for row in alfred.streams()] == ["Alpha 1080p"]
    assert time.monotonic() - started < 2
    print("PASS slow add-ons dropped after the source deadline")


def check_accounts(harness, temp):
    with account_server() as (base, requests, state):
        check_stremio(harness, temp / "stremio-account", base, requests, state)
        check_nuvio(harness, temp / "nuvio-account", base, requests, state)
        check_source_filter(harness, temp / "source-filter", base)
        check_deadline(harness, temp / "deadline", base, state)
