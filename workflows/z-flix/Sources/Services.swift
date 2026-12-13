import AppKit
import CryptoKit
import Foundation

struct Settings {
    static let defaultBack = "⌃⌥⇧⌘B"

    static func backBinding(_ env: [String: String]) -> String {
        func flag(_ key: String) -> Bool { (env[key] ?? "").isEmpty || env[key] == "1" || env[key] == "true" }
        guard flag("hyper_enabled") else { return env["back_shortcut"]?.nonEmpty ?? defaultBack }
        let modifiers = [("control", "⌃"), ("option", "⌥"), ("shift", "⇧"), ("command", "⌘")]
            .filter { flag("hyper_\($0.0)") }.map(\.1).joined()
        let key = (env["back_key"]?.trimmingCharacters(in: .whitespaces).nonEmpty ?? "B").uppercased()
        // A bare letter would swallow typing; keep a working Back on bad input.
        guard !modifiers.isEmpty, key.count == 1, !"⌃⌥⇧⌘".contains(key) else { return defaultBack }
        return modifiers + key
    }

    static func backLabel(_ shortcut: String) -> String {
        "⌃⌥⇧⌘".allSatisfy(shortcut.contains) ? "Hyper+" + shortcut.filter { !"⌃⌥⇧⌘".contains($0) } : shortcut
    }

    let manifest: String
    let nuvioRepository: String
    let nuvioProviderIDs: Set<String>
    let nuvioHosts: [String]
    let nuvioRealDebridKey: String
    let player: String
    let alternatePlayer: String
    let tmdbToken: String
    let searchIcon: String
    let selectionSoundEnabled: Bool
    let defaultMediaType: MediaType
    let dataDirectory: URL
    let cacheDirectory: URL
    let catalogBase: URL
    let tmdbAPI: URL
    let tmdbImages: URL
    let downloadsDirectory: URL
    let account: AccountKind
    let accountLogin: String
    /// The Back shortcut from Workflow Configuration, as the shared ui-profile helper builds it.
    let backShortcut: String
    /// Seconds to wait for slow add-ons once others have answered (POPPED_TEST_DEADLINE in tests).
    let sourceDeadline: Double
    let accountProfile: String
    let secrets: SecretStore
    let stremioAPI: URL
    let stremioLink: URL
    let nuvioDiscovery: URL
    let addonsKeyword: String

    init(_ env: [String: String], catalogBase: URL = URL(string: "https://v3-cinemeta.strem.io")!,
         tmdbAPI: URL = URL(string: "https://api.themoviedb.org/3")!,
         tmdbImages: URL = URL(string: "https://image.tmdb.org/t/p/w500")!,
         downloadsDirectory: URL? = nil, secrets: SecretStore? = nil,
         stremioAPI: URL = URL(string: "https://api.strem.io/api")!,
         stremioLink: URL = URL(string: "https://link.stremio.com")!,
         nuvioDiscovery: URL = URL(string: "https://api.nuvio.tv/.well-known/nuvio")!) {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let bundle = "local.alfred.popped"
        account = AccountKind(rawValue: env["popped_account"] ?? "") ?? .nuvio
        accountLogin = env["account_login"]?.trimmingCharacters(in: .whitespaces) ?? ""
        accountProfile = env["account_profile"]?.trimmingCharacters(in: .whitespaces) ?? ""
        backShortcut = Settings.backBinding(env)
        sourceDeadline = Double(env["POPPED_TEST_DEADLINE"] ?? "") ?? 2.5
        self.secrets = secrets ?? .keychain(service: bundle)
        self.stremioAPI = stremioAPI
        self.stremioLink = stremioLink
        self.nuvioDiscovery = nuvioDiscovery
        addonsKeyword = env["addons_keyword"]?.trimmingCharacters(in: .whitespaces).nonEmpty ?? "addons"
        func path(_ key: String, fallback: String) -> URL {
            if let value = env[key], !value.isEmpty { return URL(fileURLWithPath: value) }
            return home.appendingPathComponent(fallback).appendingPathComponent(bundle)
        }
        manifest = env["addon_manifest"]?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        nuvioRepository = env["nuvio_repository"]?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        func list(_ key: String) -> [String] {
            (env[key] ?? "").split(separator: ",").compactMap {
                $0.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
        }
        nuvioProviderIDs = Set(list("nuvio_provider_ids"))
        nuvioHosts = list("nuvio_hosts").map { $0.lowercased() }
        nuvioRealDebridKey = env["nuvio_real_debrid_key"]?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        player = env["media_player"]?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty ?? "IINA"
        alternatePlayer = (env["alternate_player"] ?? "VLC").trimmingCharacters(in: .whitespacesAndNewlines)
        tmdbToken = env["tmdb_read_token"]?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        searchIcon = env["search_icon"] == "kernel" ? "search-kernel.png" : "search.svg"
        selectionSoundEnabled = env["selection_sound"] == "on"
        defaultMediaType = MediaType(rawValue: env["default_media_type"] ?? "") ?? .movie
        dataDirectory = path("alfred_workflow_data", fallback: "Library/Application Support/Alfred/Workflow Data")
        cacheDirectory = path("alfred_workflow_cache", fallback: "Library/Caches/com.runningwithcrayons.Alfred/Workflow Data")
            .appendingPathComponent("popped")
        self.catalogBase = catalogBase
        self.tmdbAPI = tmdbAPI
        self.tmdbImages = tmdbImages
        self.downloadsDirectory = downloadsDirectory
            ?? FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? home.appendingPathComponent("Downloads", isDirectory: true)
    }
}

extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
    var isYouTubeVideoID: Bool {
        utf8.count == 11 && range(of: #"^[A-Za-z0-9_-]{11}$"#, options: .regularExpression) != nil
    }
}

struct Client {
    let settings: Settings
    let store: Store

    private func trendingRoute(_ type: MediaType) -> String {
        "catalog/\(type.rawValue)/top.json"
    }

    func trending(_ type: MediaType) async throws -> [Media] {
        let response: Catalog = try await catalog(trendingRoute(type), lifetime: 900)
        return trendingTitles(response, type: type)
    }

    func cachedTrending(_ type: MediaType, lifetime: TimeInterval) -> [Media]? {
        let url = "\(settings.catalogBase.absoluteString)/\(trendingRoute(type))"
        return (try? store.cached(Catalog.self, "metadata-\(digest(url))", lifetime: lifetime))
            .map { trendingTitles($0, type: type) }
    }

    private func trendingTitles(_ response: Catalog, type: MediaType) -> [Media] {
        guard type == .series else { return response.metas }
        let excludedGenres: Set<String> = ["news", "talk", "talk show", "talk-show", "game show", "game-show", "gameshow", "quiz show", "quiz-show"]
        return response.metas.filter { title in
            title.genres?.contains {
                excludedGenres.contains($0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
            } != true
        }
    }

    func search(_ type: MediaType, query: String) async throws -> [Media] {
        let safe = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        guard let encoded = query.addingPercentEncoding(withAllowedCharacters: safe) else { return [] }
        let response: Catalog = try await catalog("catalog/\(type.rawValue)/all/search=\(encoded).json",
                                                  lifetime: 300, prefix: "catalog-search-")
        return response.metas
    }

    func searchCatalogs(_ query: String) async -> (Result<[Media], Error>, Result<[Media], Error>) {
        async let movies = searchResult(.movie, query: query)
        async let series = searchResult(.series, query: query)
        return await (movies, series)
    }

    private func searchResult(_ type: MediaType, query: String) async -> Result<[Media], Error> {
        do { return .success(try await search(type, query: query)) }
        catch { return .failure(error) }
    }

    func movieMetadata(_ media: Media, needsTMDBID: Bool = false) async -> CinemetaMovieMetadata {
        let available = CinemetaMovieMetadata(tmdbID: media.tmdbID, imdbRating: media.imdbRating)
        guard media.type == .movie, media.hasTitleID,
              media.imdbRating == nil || (media.tmdbID == nil && (needsTMDBID || !settings.tmdbToken.isEmpty))
        else { return available }
        struct Response: Decodable { let meta: CinemetaMovieMetadata }
        let result: Response? = try? await catalog("meta/movie/\(media.id).json", lifetime: 3600, timeout: 2.5)
        return CinemetaMovieMetadata(tmdbID: available.tmdbID ?? result?.meta.tmdbID,
                                    imdbRating: available.imdbRating ?? result?.meta.imdbRating)
    }

    func movieTrailerKey(_ media: Media) async -> String? {
        struct Response: Decodable {
            struct Metadata: Decodable {
                struct Trailer: Decodable { let source: String?; let type: String? }
                struct Stream: Decodable { let ytId: String? }
                let trailers: [Trailer]?
                let trailerStreams: [Stream]?
            }
            let meta: Metadata
        }
        let result: Response? = try? await catalog("meta/movie/\(media.id).json", lifetime: 3600, timeout: 2.5)
        let trailers = result?.meta.trailers ?? []
        return trailers.filter { $0.type?.lowercased() == "trailer" }.compactMap(\.source).first(where: \.isYouTubeVideoID)
            ?? result?.meta.trailerStreams?.compactMap(\.ytId).first(where: \.isYouTubeVideoID)
    }

    func series(_ media: Media) async throws -> SeriesDetails.Metadata {
        let response: SeriesDetails = try await catalog("meta/series/\(media.id).json", lifetime: 3600)
        return response.meta
    }

    func streams(_ media: Media, episode: Episode?) async throws -> [Stream] {
        let account = Account(settings: settings, kind: settings.account)
        let signedIn = account.isSignedIn
        // Account add-ons are already labeled with their own names.
        func label(_ streams: [Stream]) -> [Stream] { streams.map { $0.providerLabel == nil ? $0.from("Stremio") : $0 } }
        guard !settings.nuvioRepository.isEmpty else { return try await addonStreams(account, signedIn, media, episode) }
        guard !settings.manifest.isEmpty || signedIn else { return try await nuvioStreams(media, episode: episode) }
        async let stremio = sourceResult { try await addonStreams(account, signedIn, media, episode) }
        async let nuvio = sourceResult { try await nuvioStreams(media, episode: episode) }
        let (stremioResult, nuvioResult) = await (stremio, nuvio)
        switch (stremioResult, nuvioResult) {
        case (.success(let first), .success(let second)): return label(first) + second
        case (.success(let streams), .failure): return label(streams)
        case (.failure, .success(let streams)): return streams
        case (.failure(let error), .failure): throw error
        }
    }

    private func nuvioStreams(_ media: Media, episode: Episode?) async throws -> [Stream] {
        let tmdbID: Int?
        if let known = media.tmdbID {
            tmdbID = known
        } else if settings.nuvioRepository == "sample" {
            tmdbID = nil
        } else if media.type == .movie {
            tmdbID = await movieMetadata(media, needsTMDBID: true).tmdbID
        } else if let catalogID = (try? await series(media))?.tmdbID {
            tmdbID = catalogID
        } else {
            tmdbID = await PosterArtwork(store: store).nuvioSeriesID(media)
        }
        return try await NuvioRepository.streams(settings: settings, media: media, episode: episode, tmdbID: tmdbID)
    }

    private func sourceResult(_ load: () async throws -> [Stream]) async -> Result<[Stream], Error> {
        do { return .success(try await load()) }
        catch { return .failure(error) }
    }

    private func addonStreams(_ account: Account, _ signedIn: Bool, _ media: Media, _ episode: Episode?) async throws -> [Stream] {
        signedIn ? try await accountStreams(account, media: media, episode: episode)
            : try await stremioStreams(media, episode: episode)
    }

    /// Asks every enabled add-on of the signed-in account at once; one slow or broken add-on
    /// only drops its own sources.
    private func accountStreams(_ account: Account, media: Media, episode: Episode?) async throws -> [Stream] {
        let id = episode?.id ?? media.id
        let addons = try await account.withManifests(account.addons().filter(\.enabled))
            .filter { $0.servesStreams(media.type, id: id) }
        guard !addons.isEmpty else {
            throw PoppedError("Your \(account.kind.label) account has no add-ons that provide streams.")
        }
        let results = await withTaskGroup(of: (Int, Result<[Stream], Error>).self) { group in
            for (index, addon) in addons.enumerated() {
                group.addTask {
                    await (index, sourceResult {
                        guard let urls = addonURLs(addon.url, type: media.type, id: id) else {
                            throw PoppedError("\(addon.name) has an invalid link.")
                        }
                        let response: StreamResponse = try await fetch(urls.stream, from: addon.name, timeout: 8)
                        return response.streams.map { $0.from(addon.name) }
                    })
                }
            }
            // Most add-ons answer within a second or two; a few take 5–25 s. Once the deadline passes,
            // show what has arrived rather than wait for stragglers (until 8 s if nothing has).
            // shortcut: late add-ons are dropped; stream them in as they arrive if users miss them.
            let deadline = settings.sourceDeadline
            group.addTask {
                try? await Task.sleep(nanoseconds: UInt64(deadline * 1_000_000_000))
                return (-1, .success([]))
            }
            var all: [(Int, Result<[Stream], Error>)] = []
            var deadlinePassed = false
            for await result in group {
                if result.0 == -1 {
                    deadlinePassed = true
                } else {
                    all.append(result)
                }
                let found = all.contains { if case .success(let streams) = $0.1 { !streams.isEmpty } else { false } }
                if all.count == addons.count || (deadlinePassed && found) {
                    group.cancelAll()
                    break
                }
            }
            return all.sorted { $0.0 < $1.0 }.map(\.1)
        }
        if case .failure(let error) = results.first, results.allSatisfy({ if case .failure = $0 { true } else { false } }) {
            throw error
        }
        return results.flatMap { (try? $0.get()) ?? [] }
    }

    private func stremioStreams(_ media: Media, episode: Episode?) async throws -> [Stream] {
        guard let urls = addonURLs(settings.manifest, type: media.type, id: episode?.id ?? media.id) else {
            throw PoppedError("Enter a Stremio add-on or Nuvio repository in Alfred’s Configure Workflow panel.")
        }
        if !store.hasValidManifest(settings.manifest) {
            let _: AddonManifest = try await fetch(urls.manifest, from: "Stremio add-on manifest")
            try? store.recordValidManifest(settings.manifest)
        }
        let result: StreamResponse = try await fetch(urls.stream, from: "Stremio add-on streams")
        return result.streams
    }

    private func catalog<T: Decodable>(_ path: String, lifetime: TimeInterval = 0,
                                       prefix: String = "metadata-", timeout: TimeInterval = 7) async throws -> T {
        let url = URL(string: "\(settings.catalogBase.absoluteString)/\(path)")!
        let key = "\(prefix)\(digest(url.absoluteString))"
        if lifetime > 0, let cached = try? store.cached(T.self, key, lifetime: lifetime) {
            return cached
        }
        let data = try await download(url, from: "Cinemeta", timeout: timeout)
        let value: T = try decode(data, from: "Cinemeta")
        if lifetime > 0 { try? store.cache(data, key) }
        return value
    }

    private func fetch<T: Decodable>(_ url: URL, from source: String, timeout: TimeInterval = 7) async throws -> T {
        try await decode(download(url, from: source, timeout: timeout), from: source)
    }

    private func download(_ url: URL, from source: String, timeout: TimeInterval = 7) async throws -> Data {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeout
        config.timeoutIntervalForResource = timeout + 3
        let session = URLSession(configuration: config)
        defer { session.finishTasksAndInvalidate() }
        let response: (Data, URLResponse)
        do {
            response = try await session.data(from: url)
        } catch {
            throw PoppedError("\(source) could not be reached. Check the connection and try again.")
        }
        guard let http = response.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let status = (response.1 as? HTTPURLResponse).map { " (HTTP \($0.statusCode))" } ?? ""
            throw PoppedError("\(source) returned an error\(status).")
        }
        return response.0
    }

    private func decode<T: Decodable>(_ data: Data, from source: String) throws -> T {
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw PoppedError("\(source) returned an unexpected response.")
        }
    }
}

func addonURLs(_ input: String, type: MediaType, id: String) -> (manifest: URL, stream: URL)? {
    let value = input.lowercased().hasPrefix("stremio://") ? "https://" + input.dropFirst(10) : input
    guard let url = webURL(value), var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
        return nil
    }
    let suffix = "/manifest.json"
    let path = components.percentEncodedPath
    let base = path.hasSuffix(suffix) ? String(path.dropLast(suffix.count)) :
        (path.hasSuffix("/") ? String(path.dropLast()) : path)
    components.fragment = nil
    components.percentEncodedPath = base + suffix
    guard let manifest = components.url else { return nil }
    let safe = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:")
    guard let encodedID = id.addingPercentEncoding(withAllowedCharacters: safe) else { return nil }
    components.percentEncodedPath = base + "/stream/\(type.rawValue)/\(encodedID).json"
    guard let stream = components.url else { return nil }
    return (manifest, stream)
}

func digest(_ text: String) -> String {
    SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
}

struct Recent: Codable {
    let media: Media
    let episode: Episode?
    let playedAt: Date
}

struct History: Codable {
    var recent: [Recent] = []
    var watched: [String: Date] = [:]
    /// The add-on last played per title, listed first next time. Optional so older files still load.
    var providers: [String: String]?

    var visibleRecent: [Recent] { recent.filter { $0.episode?.isRegular ?? true } }
}

struct StreamTicket: Codable {
    let media: Media
    let episode: Episode?
    let urls: [URL]
    var providers: [String?]? = nil
}

struct Store {
    let settings: Settings
    let files = FileManager.default

    func history() throws -> History {
        let file = settings.dataDirectory.appendingPathComponent("history.json")
        do {
            return try JSONDecoder().decode(History.self, from: Data(contentsOf: file))
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return History()
        } catch {
            throw PoppedError("Flix could not read local watch history.")
        }
    }

    func changeHistory(_ change: (inout History) -> Void) throws {
        let directory = settings.dataDirectory
        try makePrivate(directory)
        let descriptor = Darwin.open(directory.appendingPathComponent("history.lock").path,
                                     O_WRONLY | O_CREAT, 0o600)
        guard descriptor >= 0 else { throw PoppedError("Flix could not lock local watch history.") }
        defer { Darwin.close(descriptor) }
        guard flock(descriptor, LOCK_EX) == 0 else {
            throw PoppedError("Flix could not lock local watch history.")
        }
        var value = try history()
        change(&value)
        try JSONEncoder().encode(value).write(to: directory.appendingPathComponent("history.json"), options: .atomic)
    }

    func recordPlayback(_ ticket: StreamTicket) throws {
        try changeHistory {
            $0.recent.removeAll { $0.media.id == ticket.media.id }
            $0.recent.insert(Recent(media: ticket.media, episode: ticket.episode, playedAt: Date()), at: 0)
            $0.recent = Array($0.recent.prefix(30))
        }
    }

    func savePage(_ page: Page) throws -> String {
        let label = page.label.replacingOccurrences(of: "|", with: "·")
            .split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let data = try encoder.encode(page)
        // Use the readable label in Alfred and keep navigation details in the local cache.
        let base = "> \(String(label.prefix(110)))"
        try prune(prefix: "page-", lifetime: 86_400)
        let prior = try? Data(contentsOf: settings.cacheDirectory.appendingPathComponent("page-\(digest(base))"))
        let query = prior == nil || prior == data ? base : "\(base) [\(digest(String(decoding: data, as: UTF8.self)).prefix(8))]"
        try cache(data, "page-\(digest(query))")
        return query
    }

    func page(named query: String) throws -> Page {
        do {
            return try cached(Page.self, "page-\(digest(query))", lifetime: 86_400)
        } catch {
            throw PoppedError("This page has expired. Start a new Flix search.")
        }
    }

    func saveTicket(_ ticket: StreamTicket) throws -> UUID {
        let id = UUID()
        try prune(prefix: "streams-", lifetime: 600)
        try cache(JSONEncoder().encode(ticket), "streams-\(id.uuidString)")
        return id
    }

    func ticket(_ id: UUID) throws -> StreamTicket {
        do {
            return try cached(StreamTicket.self, "streams-\(id.uuidString)", lifetime: 600)
        } catch {
            throw PoppedError("These stream links expired. Reopen the stream list.")
        }
    }

    func hasValidManifest(_ value: String) -> Bool {
        (try? cached(Bool.self, "manifest-\(digest(value))", lifetime: 300)) == true
    }

    func recordValidManifest(_ value: String) throws {
        try prune(prefix: "manifest-", lifetime: 300)
        try cache(Data("true".utf8), "manifest-\(digest(value))")
    }

    func cached<T: Decodable>(_ type: T.Type, _ key: String, lifetime: TimeInterval) throws -> T {
        let file = settings.cacheDirectory.appendingPathComponent(key)
        guard try fresh(file, lifetime: lifetime) else { throw CocoaError(.fileReadNoSuchFile) }
        return try JSONDecoder().decode(type, from: Data(contentsOf: file))
    }

    func cache(_ data: Data, _ key: String) throws {
        let directory = settings.cacheDirectory
        try makePrivate(directory)
        try data.write(to: directory.appendingPathComponent(key), options: .atomic)
    }

    private func makePrivate(_ directory: URL) throws {
        try files.createDirectory(at: directory, withIntermediateDirectories: true,
                                  attributes: [.posixPermissions: 0o700])
    }

    private func fresh(_ file: URL, lifetime: TimeInterval) throws -> Bool {
        let date = try file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
        return date.map { Date().timeIntervalSince($0) < lifetime } ?? false
    }

    func prune(prefix: String, lifetime: TimeInterval) throws {
        try prune([(prefix, lifetime)])
    }

    func prune(_ rules: [(prefix: String, lifetime: TimeInterval)]) throws {
        let directory = settings.cacheDirectory
        try makePrivate(directory)
        for entry in try files.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.contentModificationDateKey]) {
            let name = entry.lastPathComponent
            guard let rule = rules.first(where: { name.hasPrefix($0.prefix) }),
                  (try? fresh(entry, lifetime: rule.lifetime)) == false else { continue }
            try? files.removeItem(at: entry)
        }
    }
}

struct SystemActions {
    let play: (URL, String) throws -> Void
    let copy: (URL) throws -> Void
    /// Opens a web page in the default browser.
    var open: (URL) throws -> Void = { url in
        guard NSWorkspace.shared.open(url) else { throw PoppedError("macOS could not open the browser.") }
    }
    /// Changes one of this workflow's Configure Workflow values, as if the user had.
    var configure: (String, String) -> Void = { name, value in
        runAppleScript(["on run argv",
                        "tell application id \"com.runningwithcrayons.Alfred\" to set configuration (item 1 of argv) to value (item 2 of argv) in workflow (item 3 of argv) without exportable",
                        "end run"], [name, value, "local.alfred.popped"])
    }
    /// Shows Alfred with a query, to step back into the add-on list.
    var search: (String) -> Void = { query in
        runAppleScript(["on run argv", "tell application id \"com.runningwithcrayons.Alfred\" to search (item 1 of argv)",
                        "end run"], [query])
    }

    static let macOS = SystemActions(
        play: { url, player in
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/usr/bin/open")
            process.arguments = ["-a", player, url.absoluteString]
            process.standardOutput = FileHandle.nullDevice
            process.standardError = FileHandle.nullDevice
            do {
                try process.run()
                process.waitUntilExit()
            } catch {
                throw PoppedError("macOS could not start the configured media player.")
            }
            guard process.terminationStatus == 0 else {
                throw PoppedError("Could not open \(player). Check that the app is installed and the player name is correct.")
            }
        },
        copy: { url in
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            guard pasteboard.setString(url.absoluteString, forType: .string) else {
                throw PoppedError("macOS could not copy the stream URL.")
            }
        }
    )
}

/// Runs AppleScript lines with arguments passed as `argv`, never spliced into the script.
/// Alfred hand-offs are conveniences; if one fails the user can still do it by hand.
func runAppleScript(_ lines: [String], _ arguments: [String]) {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
    process.arguments = lines.flatMap { ["-e", $0] } + arguments
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    if (try? process.run()) != nil { process.waitUntilExit() }
}
