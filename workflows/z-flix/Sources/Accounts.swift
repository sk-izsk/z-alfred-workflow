import Foundation

// Nuvio and Stremio account sign-in and add-on lists. Configured add-on URLs often carry a debrid
// key, so sessions, pending sign-ins and add-on URLs stay in the Keychain or in memory: never in
// argv, caches, logs or Alfred preferences.

enum AccountKind: String {
    case nuvio, stremio

    var label: String { self == .nuvio ? "Nuvio" : "Stremio" }
}

/// One secret per Keychain item: service = the workflow's bundle ID, account = the secret's name.
struct SecretStore {
    let read: (String) -> Data?
    let write: (String, Data) throws -> Void
    let remove: (String) -> Void

    static func keychain(service: String) -> SecretStore {
        let security = URL(fileURLWithPath: "/usr/bin/security")
        func run(_ arguments: [String], input: String? = nil) -> Data? {
            let process = Process()
            let output = Pipe()
            process.executableURL = security
            process.arguments = arguments
            process.standardOutput = output
            process.standardError = FileHandle.nullDevice
            let stdin = Pipe()
            if input != nil { process.standardInput = stdin }
            guard (try? process.run()) != nil else { return nil }
            if let input {
                stdin.fileHandleForWriting.write(Data(input.utf8))
                try? stdin.fileHandleForWriting.close()
            }
            let data = output.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            return process.terminationStatus == 0 ? data : nil
        }
        return SecretStore(
            read: { name in
                guard let raw = run(["find-generic-password", "-s", service, "-a", name, "-w"]),
                      let text = String(data: raw, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines),
                      text.hasPrefix("b64:") else { return nil }
                return Data(base64Encoded: String(text.dropFirst(4)))
            },
            write: { name, value in
                // Written through `security -i` on stdin so the secret never appears in `ps`.
                let command = "add-generic-password -U -s \"\(service)\" -a \"\(name)\" -w \"b64:\(value.base64EncodedString())\"\n"
                guard run(["-i"], input: command) != nil else {
                    throw PoppedError("Flix could not save to the Keychain.")
                }
            },
            remove: { name in
                // A missing item is already the wanted state.
                _ = run(["delete-generic-password", "-s", service, "-a", name])
            }
        )
    }

    /// Tests only: keeps secrets in a private folder instead of the user's Keychain.
    static func directory(_ folder: URL) -> SecretStore {
        SecretStore(
            read: { try? Data(contentsOf: folder.appendingPathComponent($0)) },
            write: { name, value in
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true,
                                                        attributes: [.posixPermissions: 0o700])
                try value.write(to: folder.appendingPathComponent(name), options: .atomic)
            },
            remove: { try? FileManager.default.removeItem(at: folder.appendingPathComponent($0)) }
        )
    }
}

/// What Flix needs from an add-on's manifest. Holds no links, so it may be cached.
struct ManifestSummary: Codable {
    /// Types the add-on serves streams for; nil when it serves none.
    let streamTypes: [String]?
    let prefixes: [String]?
    let configurable: Bool

    init(_ manifest: [String: Any]) {
        let types = manifest["types"] as? [String] ?? []
        let prefixes = manifest["idPrefixes"] as? [String]
        var streamTypes: [String]?
        var streamPrefixes = prefixes
        for resource in manifest["resources"] as? [Any] ?? [] {
            if resource as? String == "stream" { streamTypes = types }
            if let object = resource as? [String: Any], object["name"] as? String == "stream" {
                streamTypes = object["types"] as? [String] ?? types
                streamPrefixes = object["idPrefixes"] as? [String] ?? prefixes
            }
        }
        let hints = manifest["behaviorHints"] as? [String: Any]
        self.streamTypes = streamTypes
        self.prefixes = streamPrefixes
        configurable = hints?["configurable"] as? Bool == true || hints?["configurationRequired"] as? Bool == true
    }
}

struct AccountAddon {
    let url: String
    var name: String
    var enabled: Bool
    /// Stremio's full descriptor, written back unchanged so unknown fields survive a save.
    var descriptor: [String: Any]?
    /// From the descriptor (Stremio) or the add-on's own manifest (Nuvio keeps only links).
    var summary: ManifestSummary?

    var id: String { String(digest(url).prefix(12)) }
    var host: String { URL(string: url.lowercased().hasPrefix("stremio://") ? "https://" + url.dropFirst(10) : url)?.host ?? "" }
    var isProtected: Bool { ((descriptor?["flags"] as? [String: Any])?["protected"] as? Bool) == true }

    /// nil when the add-on's manifest is unknown.
    var configurable: Bool? { summary?.configurable }

    /// An add-on whose manifest couldn't be read is still asked.
    func servesStreams(_ type: MediaType, id: String) -> Bool {
        guard enabled else { return false }
        guard let summary else { return true }
        guard let types = summary.streamTypes, types.contains(type.rawValue) else { return false }
        return summary.prefixes.map { $0.isEmpty || $0.contains { id.hasPrefix($0) } } ?? true
    }

    var configureURL: URL? {
        guard let manifest = addonURLs(url, type: .movie, id: "x")?.manifest else { return nil }
        return URL(string: manifest.absoluteString.replacingOccurrences(of: "/manifest.json", with: "/configure"))
    }
}

struct PendingSignIn: Codable {
    let kind: String
    let code: String
    let userCode: String
    let link: String
    let nonce: String
    let started: Date
}

/// A saved sign-in. Only its label (the account's email) and kind live in a file; the session is
/// in the Keychain under "<kind>-<id>".
struct Login: Codable, Equatable {
    let id: String
    let kind: String
    var label: String
}

/// A profile inside a login: a Nuvio profile number, or a Stremio premium profile ("" is the main one).
struct AccountProfile {
    let id: String
    let name: String
    let note: String?
}

enum Logins {
    private static func file(_ settings: Settings) -> URL { settings.dataDirectory.appendingPathComponent("logins.json") }

    static func all(_ settings: Settings) -> [Login] {
        var list = (try? JSONDecoder().decode([Login].self, from: Data(contentsOf: file(settings)))) ?? []
        // Sign-ins saved before several logins were possible.
        for (kind, legacy) in [(AccountKind.nuvio, "nuvio-session"), (.stremio, "stremio-auth")] {
            guard let data = settings.secrets.read(legacy) else { continue }
            let login = Login(id: "main", kind: kind.rawValue, label: "\(kind.label) account")
            if !list.contains(login), (try? settings.secrets.write("\(kind.rawValue)-main", data)) != nil {
                list.append(login)
                try? save(settings, list)
            }
            settings.secrets.remove(legacy)
        }
        return list
    }

    static func save(_ settings: Settings, _ list: [Login]) throws {
        try FileManager.default.createDirectory(at: settings.dataDirectory, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        try JSONEncoder().encode(list).write(to: file(settings), options: .atomic)
    }
}

struct Account {
    let settings: Settings
    let kind: AccountKind
    /// The login in use: the one chosen with Switch, else the first saved one of this kind.
    let login: Login?
    /// Nuvio profile number or Stremio profile ID; empty is the login's main profile.
    let profile: String
    private var secrets: SecretStore { settings.secrets }
    private var sessionName: String { "\(kind.rawValue)-\(login?.id ?? "")" }

    init(settings: Settings, kind: AccountKind, login: Login? = nil) {
        self.settings = settings
        self.kind = kind
        let saved = Logins.all(settings).filter { $0.kind == kind.rawValue }
        if let login {
            self.login = login
            profile = ""
        } else {
            let chosen = saved.first { $0.id == settings.accountLogin }
            self.login = chosen ?? saved.first
            profile = chosen == nil && !settings.accountLogin.isEmpty ? "" : settings.accountProfile
        }
    }

    var logins: [Login] { Logins.all(settings).filter { $0.kind == kind.rawValue } }

    var isSignedIn: Bool { login != nil && secrets.read(sessionName) != nil }

    func signOut() {
        secrets.remove(sessionName)
        secrets.remove("signin-pending")
        if let login { try? Logins.save(settings, Logins.all(settings).filter { $0 != login }) }
    }

    // MARK: Sign-in (device code: the user approves in a browser, Flix polls)

    var pending: PendingSignIn? {
        guard let data = secrets.read("signin-pending"),
              let value = try? JSONDecoder().decode(PendingSignIn.self, from: data),
              value.kind == kind.rawValue, Date().timeIntervalSince(value.started) < 600 else { return nil }
        return value
    }

    func cancelSignIn() { secrets.remove("signin-pending") }

    func startSignIn() async throws -> PendingSignIn {
        let value: PendingSignIn
        switch kind {
        case .stremio:
            let url = settings.stremioLink.appendingPathComponent("api/v2/create")
            let result = try await object(json(get(url, query: ["type": "Create"])), "result")
            guard let code = result["code"] as? String, let link = result["link"] as? String else {
                throw PoppedError("Stremio did not return a sign-in code.")
            }
            value = PendingSignIn(kind: kind.rawValue, code: code, userCode: code, link: link, nonce: "", started: Date())
        case .nuvio:
            let nonce = UUID().uuidString
            let rows = try await nuvioRPC("start_device_login_session", [
                "p_device_nonce": nonce, "p_redirect_base_url": "https://nuvio.tv/link",
                "p_device_name": "Flix for Alfred", "p_device_type": "mobile",
            ], signedIn: false)
            guard let row = rows, let code = row["device_code"] as? String,
                  let user = row["user_code"] as? String, let link = row["verification_uri_complete"] as? String else {
                throw PoppedError("Nuvio did not return a sign-in code.")
            }
            value = PendingSignIn(kind: kind.rawValue, code: code, userCode: user, link: link, nonce: nonce, started: Date())
        }
        try secrets.write("signin-pending", JSONEncoder().encode(value))
        return value
    }

    /// The new login once approved and saved; nil while still waiting.
    func pollSignIn(_ value: PendingSignIn) async throws -> Login? {
        let secret: Data
        var label: String?
        switch kind {
        case .stremio:
            let url = settings.stremioLink.appendingPathComponent("api/v2/read")
            // Stremio answers "invalid or expired" until the code is approved.
            guard let result = try? await object(json(get(url, query: ["type": "Read", "code": value.code])), "result"),
                  let key = result["authKey"] as? String, !key.isEmpty else { return nil }
            secret = Data(key.utf8)
            label = (try? await stremioUser(key))?["email"] as? String
        case .nuvio:
            let row = try await nuvioRPC("poll_tv_login_session", ["p_code": value.code, "p_device_nonce": value.nonce],
                                         signedIn: false)
            switch (row?["status"] as? String)?.lowercased() {
            case "pending"?: return nil
            case "approved"?: break
            default:
                cancelSignIn()
                throw PoppedError("The Nuvio sign-in code expired. Start again.")
            }
            let server = try await nuvioServer()
            let tokens = try await json(send(server.base.appendingPathComponent("functions/v1/tv-logins-exchange"),
                                             body: ["code": value.code, "device_nonce": value.nonce],
                                             headers: nuvioHeaders(server, token: nil)))
            secret = try nuvioSession(tokens)
            label = ((tokens as? [String: Any])?["user"] as? [String: Any])?["email"] as? String
        }
        // Signing in again to a saved account refreshes it instead of adding a copy.
        var list = Logins.all(settings)
        let name = label?.nonEmpty ?? "\(kind.label) account \(list.filter { $0.kind == kind.rawValue }.count + 1)"
        let login = list.first { $0.kind == kind.rawValue && $0.label == name }
            ?? Login(id: String(UUID().uuidString.prefix(8)).lowercased(), kind: kind.rawValue, label: name)
        try secrets.write("\(kind.rawValue)-\(login.id)", secret)
        if !list.contains(login) { list.append(login) }
        try Logins.save(settings, list)
        cancelSignIn()
        return login
    }

    // MARK: Profiles

    func profiles() async throws -> [AccountProfile] {
        switch kind {
        case .nuvio:
            let list = try await nuvioProfiles().map {
                AccountProfile(id: String($0.index), name: $0.name,
                               note: $0.usesPrimaryAddons ? "Shares the main profile's add-ons" : nil)
            }
            return list.isEmpty ? [AccountProfile(id: "1", name: "Main", note: nil)] : list
        case .stremio:
            let user = try await stremioUser(stremioKey())
            let prefs = (user["premiumPrefs"] ?? user["premium_prefs"]) as? [String: Any]
            let profiles = (prefs?["userProfiles"] ?? prefs?["user_profiles"]) as? [String: Any] ?? [:]
            let master = user["_id"] as? String
            return [AccountProfile(id: "", name: "Main", note: nil)] + profiles.compactMap { id, value in
                guard id != master else { return nil }
                let name = ((value as? [String: Any])?["name"] as? String)?.nonEmpty ?? "Profile"
                return AccountProfile(id: id, name: name, note: "Stremio profile")
            }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        }
    }

    /// The profile in use, matching how each app stores it.
    var currentProfile: String { profile.isEmpty ? (kind == .nuvio ? "1" : "") : profile }

    // MARK: Add-on list

    func addons() async throws -> [AccountAddon] {
        switch kind {
        case .stremio:
            let descriptors: [[String: Any]]
            if currentProfile.isEmpty {
                let result = try await object(json(send(settings.stremioAPI.appendingPathComponent("addonCollectionGet"),
                                                        body: ["type": "AddonCollectionGet", "authKey": stremioKey(), "update": true])),
                                              "result")
                descriptors = result["addons"] as? [[String: Any]] ?? []
            } else {
                let result = try await object(json(send(settings.stremioAPI.appendingPathComponent("premiumPrefs/getProfilesAddons"),
                                                        body: ["type": "GetProfilesAddons", "authKey": stremioKey()])), "result")
                guard let entry = (result["profiles"] as? [String: Any])?[currentProfile] as? [String: Any] else {
                    throw PoppedError("That Stremio profile no longer exists. Switch profile in addons.")
                }
                descriptors = entry["addons"] as? [[String: Any]] ?? []
            }
            return descriptors.compactMap { descriptor in
                guard let url = descriptor["transportUrl"] as? String else { return nil }
                let manifest = descriptor["manifest"] as? [String: Any]
                return AccountAddon(url: url, name: manifest?["name"] as? String ?? url, enabled: true, descriptor: descriptor,
                                    summary: manifest.map(ManifestSummary.init))
            }
        case .nuvio:
            let server = try await nuvioServer()
            var parts = URLComponents(url: server.base.appendingPathComponent("rest/v1/addons"), resolvingAgainstBaseURL: false)!
            parts.queryItems = [URLQueryItem(name: "select", value: "url,name,enabled,sort_order"),
                                URLQueryItem(name: "profile_id", value: "eq.\(try await addonProfile())"),
                                URLQueryItem(name: "order", value: "sort_order.asc")]
            let rows = try await json(load(request(parts.url!, headers: nuvioHeaders(server, token: nuvioToken(server)))))
            guard let list = rows as? [[String: Any]] else { throw PoppedError("Nuvio returned an unexpected add-on list.") }
            return list.compactMap { row in
                guard let url = row["url"] as? String else { return nil }
                let name = (row["name"] as? String)?.nonEmpty ?? URL(string: url)?.host ?? url
                return AccountAddon(url: url, name: name, enabled: row["enabled"] as? Bool ?? true, descriptor: nil)
            }
        }
    }

    /// Replaces the account's whole list. Callers read the list fresh just before, so a change
    /// made in the app a moment ago is kept.
    func save(_ list: [AccountAddon]) async throws {
        switch kind {
        case .stremio:
            let descriptors: [[String: Any]] = list.map { $0.descriptor ?? ["transportUrl": $0.url] }
            let result: [String: Any]
            if currentProfile.isEmpty {
                result = try await object(json(send(settings.stremioAPI.appendingPathComponent("addonCollectionSet"),
                                                    body: ["type": "AddonCollectionSet", "authKey": stremioKey(),
                                                           "addons": descriptors])), "result")
            } else {
                result = try await object(json(send(settings.stremioAPI.appendingPathComponent("premiumPrefs/setProfileAddons"),
                                                    body: ["type": "SetProfileAddons", "authKey": stremioKey(),
                                                           "profileId": currentProfile, "addons": descriptors])), "result")
            }
            guard result["success"] as? Bool != false else { throw PoppedError("Stremio did not save the add-on list.") }
        case .nuvio:
            let items: [[String: Any]] = list.enumerated().map {
                ["url": $1.url, "name": $1.name, "enabled": $1.enabled, "sort_order": $0]
            }
            _ = try await nuvioRPC("sync_push_addons", ["p_profile_id": try await addonProfile(), "p_addons": items,
                                                        "p_origin_client_id": UUID().uuidString.lowercased()],
                                   signedIn: true)
        }
    }

    /// Checks a pasted URL is a Stremio-style add-on and returns it ready to save.
    func prepare(_ input: String) async throws -> AccountAddon {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let urls = addonURLs(text, type: .movie, id: "x") else {
            throw PoppedError("Paste an add-on link ending in manifest.json.")
        }
        let manifest = try await json(load(request(urls.manifest, headers: [:]), source: "The add-on"))
        guard let object = manifest as? [String: Any], let id = object["id"] as? String, !id.isEmpty else {
            throw PoppedError("That link is not an add-on manifest.")
        }
        let url = urls.manifest.absoluteString
        let name = object["name"] as? String ?? id
        let descriptor: [String: Any]? = kind == .stremio
            ? ["transportUrl": url, "transportName": "http", "manifest": object, "flags": [String: Any]()] : nil
        return AccountAddon(url: url, name: name, enabled: true, descriptor: descriptor, summary: ManifestSummary(object))
    }

    /// Reads missing manifests at once, each cached for a day by a hash of its link, so catalog and
    /// subtitle add-ons aren't asked for streams. One that can't be read stays unknown.
    func withManifests(_ list: [AccountAddon]) async -> [AccountAddon] {
        let store = Store(settings: settings)
        let found = await withTaskGroup(of: (Int, ManifestSummary?).self) { group in
            for (index, addon) in list.enumerated() where addon.summary == nil {
                group.addTask {
                    let key = "addon-manifest-\(digest(addon.url))"
                    if let cached = try? store.cached(ManifestSummary.self, key, lifetime: 86_400) { return (index, cached) }
                    guard let url = addonURLs(addon.url, type: .movie, id: "x")?.manifest,
                          let data = try? await load(request(url, headers: [:]), source: addon.name, timeout: 5),
                          let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return (index, nil) }
                    let summary = ManifestSummary(object)
                    try? store.cache(JSONEncoder().encode(summary), key)
                    return (index, summary)
                }
            }
            var all: [Int: ManifestSummary] = [:]
            for await (index, summary) in group { if let summary { all[index] = summary } }
            return all
        }
        return list.enumerated().map { index, addon in
            var addon = addon
            addon.summary = addon.summary ?? found[index]
            return addon
        }
    }

    // MARK: Nuvio profiles

    struct Profile { let index: Int; let name: String; let usesPrimaryAddons: Bool }

    func nuvioProfiles() async throws -> [Profile] {
        let server = try await nuvioServer()
        let data = try await send(server.base.appendingPathComponent("rest/v1/rpc/sync_pull_profiles"), body: [:],
                                  headers: nuvioHeaders(server, token: nuvioToken(server)))
        return ((try? json(data)) as? [[String: Any]] ?? []).compactMap { row in
            guard let index = row["profile_index"] as? Int else { return nil }
            return Profile(index: index, name: (row["name"] as? String)?.nonEmpty ?? "Profile \(index)",
                           usesPrimaryAddons: row["uses_primary_addons"] as? Bool ?? false)
        }.sorted { $0.index < $1.index }
    }

    /// Profiles set to share the main profile's add-ons read and save profile 1's list, as in Nuvio.
    private func addonProfile() async throws -> Int {
        let number = Int(currentProfile) ?? 1
        guard number != 1 else { return 1 }
        let profile = try await nuvioProfiles().first { $0.index == number }
        return profile?.usesPrimaryAddons == true ? 1 : number
    }

    // MARK: Stremio

    private func stremioKey() throws -> String {
        guard let data = secrets.read(sessionName), let key = String(data: data, encoding: .utf8), !key.isEmpty else {
            throw PoppedError("Sign in to Stremio first: type \(settings.addonsKeyword) in Alfred.")
        }
        return key
    }

    private func stremioUser(_ key: String) async throws -> [String: Any] {
        try await object(json(send(settings.stremioAPI.appendingPathComponent("getUser"),
                                   body: ["type": "GetUser", "authKey": key])), "result")
    }

    // MARK: Nuvio (Supabase backend)

    private struct NuvioServer { let base: URL; let key: String }

    private func nuvioServer() async throws -> NuvioServer {
        let document = try await json(load(request(settings.nuvioDiscovery, headers: [:]), source: "Nuvio"))
        guard let object = document as? [String: Any], let base = (object["backend_url"] as? String).flatMap(webURL),
              let key = object["publishable_key"] as? String, !key.isEmpty else {
            throw PoppedError("Nuvio's server details were unexpected.")
        }
        return NuvioServer(base: base, key: key)
    }

    private func nuvioHeaders(_ server: NuvioServer, token: String?) -> [String: String] {
        ["apikey": server.key, "Authorization": "Bearer \(token ?? server.key)"]
    }

    private func nuvioSession(_ tokens: Any) throws -> Data {
        guard let object = tokens as? [String: Any], let access = object["access_token"] as? String,
              let refresh = object["refresh_token"] as? String else {
            throw PoppedError("Nuvio did not finish signing in. Try again.")
        }
        let expires = Date().addingTimeInterval((object["expires_in"] as? Double ?? 3600) - 60)
        let session: [String: Any] = ["access": access, "refresh": refresh, "expires": expires.timeIntervalSince1970]
        return try JSONSerialization.data(withJSONObject: session)
    }

    private func nuvioToken(_ server: NuvioServer) async throws -> String {
        guard let data = secrets.read(sessionName),
              let session = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let access = session["access"] as? String, let refresh = session["refresh"] as? String else {
            throw PoppedError("Sign in to Nuvio first: type \(settings.addonsKeyword) in Alfred.")
        }
        if let expires = session["expires"] as? Double, Date().timeIntervalSince1970 < expires { return access }
        var parts = URLComponents(url: server.base.appendingPathComponent("auth/v1/token"), resolvingAgainstBaseURL: false)!
        parts.queryItems = [URLQueryItem(name: "grant_type", value: "refresh_token")]
        let tokens: Any
        do {
            tokens = try await json(send(parts.url!, body: ["refresh_token": refresh], headers: nuvioHeaders(server, token: nil)))
        } catch {
            throw PoppedError("Your Nuvio sign-in expired. Type \(settings.addonsKeyword) in Alfred to sign in again.")
        }
        try secrets.write(sessionName, nuvioSession(tokens))
        return (tokens as? [String: Any])?["access_token"] as? String ?? access
    }

    /// Supabase RPCs answer with a row list or one object; returns the first row.
    private func nuvioRPC(_ name: String, _ body: [String: Any], signedIn: Bool) async throws -> [String: Any]? {
        let server = try await nuvioServer()
        var token: String?
        if signedIn { token = try await nuvioToken(server) }
        let data = try await send(server.base.appendingPathComponent("rest/v1/rpc/\(name)"), body: body,
                                  headers: nuvioHeaders(server, token: token))
        if data.isEmpty { return nil }
        let value = try json(data)
        return (value as? [[String: Any]])?.first ?? value as? [String: Any]
    }

    // MARK: HTTP

    private var source: String { kind.label }

    private func request(_ url: URL, headers: [String: String]) -> URLRequest {
        var request = URLRequest(url: url)
        headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }
        return request
    }

    private func get(_ url: URL, query: [String: String]) async throws -> Data {
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        parts.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        return try await load(request(parts.url!, headers: [:]))
    }

    private func send(_ url: URL, body: [String: Any], headers: [String: String] = [:]) async throws -> Data {
        var request = request(url, headers: headers)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try await load(request)
    }

    private func load(_ request: URLRequest, source: String? = nil, timeout: TimeInterval = 8) async throws -> Data {
        let name = source ?? self.source
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeout
        config.timeoutIntervalForResource = timeout + 4
        let session = URLSession(configuration: config)
        defer { session.finishTasksAndInvalidate() }
        let response: (Data, URLResponse)
        do {
            response = try await session.data(for: request)
        } catch {
            throw PoppedError("\(name) could not be reached. Check the connection and try again.")
        }
        guard let http = response.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let status = (response.1 as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 || status == 403 {
                throw PoppedError("\(name) refused the request. Type \(settings.addonsKeyword) in Alfred to sign in again.")
            }
            throw PoppedError("\(name) returned an error (HTTP \(status)).")
        }
        return response.0
    }

    private func json(_ data: Data) throws -> Any {
        guard let value = try? JSONSerialization.jsonObject(with: data) else {
            throw PoppedError("\(source) returned an unexpected response.")
        }
        return value
    }

    /// Stremio wraps answers as {"result": …} or {"error": {"message": …}}.
    private func object(_ value: Any, _ key: String) throws -> [String: Any] {
        let object = value as? [String: Any]
        if let result = object?[key] as? [String: Any] { return result }
        if let error = object?["error"] as? [String: Any], (error["code"] as? Int) == 1 {
            throw PoppedError("Your Stremio sign-in expired. Type \(settings.addonsKeyword) in Alfred to sign in again.")
        }
        throw PoppedError("\(source) returned an unexpected response.")
    }
}
