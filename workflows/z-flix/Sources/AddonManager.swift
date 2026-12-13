import Foundation

// The `addons` keyword: a Script Filter that signs in to the account chosen in Configure Workflow
// and adds, removes or reconfigures its add-ons. Arguments carry only short IDs; add-on URLs are
// read fresh from the account (or from the Keychain for a pasted link) when an action runs, so a
// list changed in the app since the filter ran can't send an action to the wrong add-on.

struct AddonManager {
    let settings: Settings
    let system: SystemActions
    var account: Account { Account(settings: settings, kind: settings.account) }
    private var name: String { settings.account.label }

    // MARK: Script Filter

    func filter(_ input: String) async -> [String: Any] {
        let query = input.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            if let pending = account.pending {
                if let login = try await account.pollSignIn(pending) {
                    system.configure("account_login", login.id)
                    system.configure("account_profile", "")
                    system.search("\(settings.addonsKeyword) ")
                    return ["items": [item("Signed in to \(name) as \(login.label)", nil, nil)]]
                } else {
                    return ["rerun": 2, "items": [
                        item("Enter code \(pending.userCode) to approve Flix",
                             "Approve in your browser. ↩ Reopen the \(name) page", ["op": "open-signin"]),
                        item("Cancel Sign-in", nil, ["op": "cancel-signin"]),
                    ]]
                }
            }
            guard account.isSignedIn else {
                return ["items": [
                    item("Sign in to \(name)", "Opens \(name) in your browser to approve Flix", ["op": "signin"]),
                    switchAccount,
                ]]
            }
            if query.hasPrefix("!remove ") { return ["items": try await confirmRemove(String(query.dropFirst(8)))] }
            if query.contains("://") { return ["items": try await adding(query)] }
            return ["items": try await listing(query)]
        } catch let error as PoppedError {
            return ["items": [item(name, error.message, nil)]]
        } catch {
            return ["items": [item(name, "Flix could not reach your \(name) account.", nil)]]
        }
    }

    private func listing(_ term: String) async throws -> [[String: Any]] {
        let rows = try await account.withManifests(account.addons())
            .filter { term.isEmpty || $0.name.localizedStandardContains(term) }
            .map { addon -> [String: Any] in
                let state = addon.enabled ? "" : " (off)"
                if addon.isProtected {
                    return item(addon.name + state, "\(addon.host) · Built in, can't be removed", nil)
                }
                let configure = addon.configurable == false ? "No settings page" : "↩ Configure"
                return item(addon.name + state, "\(addon.host) · \(configure) · ⌘↩ Remove",
                            ["op": "configure", "id": addon.id],
                            cmd: ("Remove \(addon.name) from \(name)…", ["op": "confirm-remove", "id": addon.id]))
            }
        let profiles = (try? await account.profiles()) ?? []
        let profile = profiles.first { $0.id == account.currentProfile }?.name ?? "Main"
        let login = account.login?.label ?? name
        let switches = (loginSwitches + profileSwitches(profiles) + [switchAccount]
            + [item("Add another \(name) login", "Sign in to a second \(name) account", ["op": "signin"])]).filter {
            term.isEmpty || ($0["title"] as? String ?? "").localizedStandardContains(term)
        }
        let header = item("\(name) · \(login) · \(profile)", "In use for sources and add-ons · type switch to change", nil)
        return [header, item("Add an Add-on", "Paste its manifest link after the keyword", nil)]
            + (rows.isEmpty && switches.isEmpty ? [item("No add-ons match", nil, nil)] : rows)
            + switches
            + [item("Sign out of \(login)", "Flix forgets this \(name) sign-in", ["op": "signout"])]
    }

    private var loginSwitches: [[String: Any]] {
        account.logins.filter { $0 != account.login }.map {
            item("Switch to \($0.label)", "\(name) login", ["op": "login", "id": $0.id])
        }
    }

    private var switchAccount: [String: Any] {
        let other: AccountKind = settings.account == .nuvio ? .stremio : .nuvio
        let state = Account(settings: settings, kind: other).isSignedIn ? "signed in" : "not signed in yet"
        return item("Switch to \(other.label)", "Use your \(other.label) add-ons (\(state))",
                    ["op": "switch", "account": other.rawValue])
    }

    private func profileSwitches(_ profiles: [AccountProfile]) -> [[String: Any]] {
        guard profiles.count > 1 else { return [] }
        return profiles.filter { $0.id != account.currentProfile }.map {
            item("Switch to Profile \($0.name)", $0.note ?? "\(name) profile", ["op": "profile", "index": $0.id])
        }
    }

    private func adding(_ text: String) async throws -> [[String: Any]] {
        let addon = try await account.prepare(text)
        // Keep the link (it may hold a debrid key) in the Keychain, not in Alfred's arguments.
        try settings.secrets.write("pending-add", Data(addon.url.utf8))
        let token = String(digest(addon.url).prefix(12))
        let current = try await account.addons()
        if current.contains(where: { $0.url == addon.url }) {
            return [item("\(addon.name) is already in \(name)", "Nothing to change", nil)]
        }
        let updates = current.filter { $0.host == addon.host && !$0.isProtected }.map {
            item("Update \($0.name) with this link", "Keeps its place in your \(name) list",
                 ["op": "add", "token": token, "replace": $0.id])
        }
        return updates + [item("Add \(addon.name) to \(name)", addon.host, ["op": "add", "token": token])]
    }

    private func confirmRemove(_ id: String) async throws -> [[String: Any]] {
        guard let addon = try await account.addons().first(where: { $0.id == id }) else {
            return [item("That add-on is no longer in \(name)", "Open addons again", nil)]
        }
        return [
            item("Remove \(addon.name) from \(name)?", "↩ Remove from your account on every device",
                 ["op": "remove", "id": id]),
            item("Cancel", "Keep \(addon.name)", ["op": "list"]),
        ]
    }

    private func item(_ title: String, _ subtitle: String?, _ action: [String: String]?,
                      cmd: (String, [String: String])? = nil) -> [String: Any] {
        var value: [String: Any] = ["title": title, "valid": action != nil]
        if let subtitle { value["subtitle"] = subtitle }
        if let action { value["arg"] = encode(action) }
        if let cmd { value["mods"] = ["cmd": ["subtitle": cmd.0, "arg": encode(cmd.1), "valid": true]] }
        return value
    }

    private func encode(_ action: [String: String]) -> String {
        String(decoding: (try? JSONSerialization.data(withJSONObject: action, options: .sortedKeys)) ?? Data(), as: UTF8.self)
    }

    // MARK: Actions (Run Script); returns a notification text, empty for none

    func action(_ argument: String) async -> String {
        guard let data = argument.data(using: .utf8),
              let action = try? JSONSerialization.jsonObject(with: data) as? [String: String],
              let op = action["op"] else { return "Flix did not understand that action." }
        do {
            return try await perform(op, action)
        } catch let error as PoppedError {
            return error.message
        } catch {
            return "Flix could not update your \(name) account."
        }
    }

    private func perform(_ op: String, _ action: [String: String]) async throws -> String {
        let keyword = settings.addonsKeyword
        switch op {
        case "list":
            system.search("\(keyword) ")
            return ""
        case "signin":
            let pending = try await account.startSignIn()
            try system.open(URL(string: pending.link) ?? settings.stremioLink)
            system.search("\(keyword) ")
            return ""
        case "open-signin":
            guard let pending = account.pending, let url = URL(string: pending.link) else {
                throw PoppedError("The sign-in code expired. Start again.")
            }
            try system.open(url)
            system.search("\(keyword) ")
            return ""
        case "cancel-signin":
            account.cancelSignIn()
            system.search("\(keyword) ")
            return ""
        case "switch":
            guard let other = AccountKind(rawValue: action["account"] ?? "") else { return "Choose Nuvio or Stremio." }
            system.configure("popped_account", other.rawValue)
            system.configure("account_login", "")
            system.configure("account_profile", "")
            system.search("\(keyword) ")
            return "Flix now uses your \(other.label) add-ons."
        case "login":
            guard let login = account.logins.first(where: { $0.id == action["id"] }) else { throw changed }
            system.configure("account_login", login.id)
            system.configure("account_profile", "")
            system.search("\(keyword) ")
            return "Flix now uses \(login.label)."
        case "profile":
            guard let profile = action["index"] else { return "Choose a profile." }
            system.configure("account_profile", profile)
            system.search("\(keyword) ")
            return "Switched \(name) profile."
        case "signout":
            let label = account.login?.label ?? name
            account.signOut()
            system.configure("account_login", "")
            system.configure("account_profile", "")
            return "Signed out of \(label)."
        case "configure":
            let addon = try await find(action["id"])
            guard addon.configurable != false, let url = addon.configureURL else {
                return "\(addon.name) has no settings page."
            }
            try system.open(url)
            return "When you're done, paste the new link after \(keyword) to update \(addon.name)."
        case "confirm-remove":
            let addon = try await find(action["id"])
            system.search("\(keyword) !remove \(addon.id)")
            return ""
        case "remove":
            var list = try await account.addons()
            guard let index = list.firstIndex(where: { $0.id == action["id"] }) else { throw changed }
            let addon = list[index]
            guard !addon.isProtected else { return "\(addon.name) is built in and can't be removed." }
            list.remove(at: index)
            try await account.save(list)
            return "Removed \(addon.name) from \(name)."
        case "add":
            guard let data = settings.secrets.read("pending-add"), let link = String(data: data, encoding: .utf8),
                  String(digest(link).prefix(12)) == action["token"] else {
                throw PoppedError("Paste the add-on link again.")
            }
            var addon = try await account.prepare(link)
            var list = try await account.addons()
            guard !list.contains(where: { $0.url == addon.url }) else { return "\(addon.name) is already in \(name)." }
            let message: String
            if let replace = action["replace"] {
                guard let index = list.firstIndex(where: { $0.id == replace }),
                      list[index].host == addon.host, !list[index].isProtected else { throw changed }
                addon.enabled = list[index].enabled
                message = "Updated \(list[index].name) in \(name)."
                list[index] = addon
            } else {
                list.append(addon)
                message = "Added \(addon.name) to \(name)."
            }
            try await account.save(list)
            settings.secrets.remove("pending-add")
            return message
        default:
            return "Flix did not understand that action."
        }
    }

    private var changed: PoppedError { PoppedError("Your \(name) add-ons changed. Open \(settings.addonsKeyword) again.") }

    private func find(_ id: String?) async throws -> AccountAddon {
        guard let addon = try await account.addons().first(where: { $0.id == id }) else { throw changed }
        return addon
    }
}
