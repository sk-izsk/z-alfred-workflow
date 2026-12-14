![Flix showing a movie poster next to its source list](Previews/movie-sources.webp) <!-- GitHub preview -->

# Flix for Alfred 6

Flix is a **keyboard-first movie and TV browser for Alfred 6**. Browse posters, pick an episode, and open a stream in your preferred player. Flix supports [Stremio-compatible add-ons](https://stremio.zendesk.com/hc/en-us/articles/115003378251-What-is-Stremio) and [native Nuvio plugins](https://nuvio.wiki/integrations/plugins).

## Install and configure

1. Download [**Flix.alfredworkflow**](https://github.com/sk-izsk/z-alfred-workflow/releases?q=z-flix) and open it to install Flix in Alfred. It requires Alfred 6 with Powerpack on macOS 13 or later and runs on Apple silicon and Intel Macs.
2. In **Alfred → Workflows → Flix → Configure Workflow**, enter your key or read access token in the required **TMDB API Key** field. TMDB supplies textless portraits for Details and browse lists like Now Playing, Popular, and Top Rated. [TMDB API settings](https://www.themoviedb.org/settings/api)
3. For playback, enter your configured add-on URL in **Stremio Add-on Manifest**. The same link works if you got it from Nuvio’s Add-ons section. Use an add-on that provides direct HTTP(S) links to titles you have access to. Alfred saves configured values in its workflow preferences, so keep those settings private.
4. Type **flix** in Alfred and press **Return**, or search one category directly: **movie dune** or **series office**. All three keywords can be changed in Configure Workflow. The default player is IINA and the alternate is VLC. Configure either with its app name or an absolute path to its `.app`.
5. **Start In** in Alfred’s workflow configuration selects Movies or Series at launch. Movies is the default. A `movie:` or `series:` search prefix overrides it for that launch.
6. To use the kernel icon in the search field, set **Search field icon** to **Kernel**.

Flix 2.0 was called Popped. It keeps the same workflow identifier, so updating keeps your settings, sign-ins and watch history; the keyword is now **flix**.

### Nuvio and Stremio accounts

Instead of one manifest link, Flix can use every add-on in your Nuvio or Stremio account, including add-ons you configured with a debrid service such as TorBox.

1. In **Configure Workflow**, set **Account** to Nuvio (the default) or Stremio. Every account action uses the one chosen here. You can also switch from **addons** (below).
2. Type **addons** in Alfred and choose **Sign in**. Flix opens Nuvio or Stremio in your browser with a code to approve. No password is typed into Alfred, and Alfred shows the add-on list as soon as you approve.
3. Sources now come from all enabled add-ons that offer streams, asked at the same time and labeled with each add-on's name and debrid service (**TorBox ⚡** means cached). An add-on that doesn't answer within 8 seconds is skipped, so a slow one never holds up the list. When you're signed out, Flix uses **Stremio Add-on Manifest** as before.

In **addons**:

- The first line shows what's in use: service · login · profile. Type **addons switch** to see only the switch commands:
  - **Switch to Stremio / Nuvio** changes service.
  - **Switch to Profile …** picks a profile inside the login: Nuvio profiles, or Stremio premium profiles. Each profile has its own add-on list; a Nuvio profile set to share the main profile's add-ons uses those.
  - **Add another … login** signs in to a second account, and **Switch to …** moves between saved logins. Each is named by its email.

- <kbd>↩</kbd> on an add-on opens its settings page in your browser. When you're done, paste the new link after **addons** and choose **Update … with this link**: the add-on keeps its place in your list.
- Paste any manifest link after **addons** to add it.
- <kbd>⌘ ↩</kbd> removes an add-on after you confirm. Built-in add-ons such as Cinemeta can't be removed.
- Changes are saved to your account, so the Nuvio or Stremio apps see them too. Flix reads the list again just before each change, so edits made in the apps aren't lost.

The source you play is remembered for that title and listed first next time.

Your sign-in and any pasted add-on link stay in the macOS Keychain, never in Alfred's preferences, caches or logs. Nuvio's account API isn't public, so a Nuvio update can break account features until Flix is updated; the Stremio manifest field keeps working either way.

### Optional native Nuvio plugins

If you use native plugins, enter the plugin repository URL in **Nuvio Repository**. **Nuvio Provider IDs** lets you pick providers, and **Nuvio Provider Hosts** is for any additional HTTPS hosts they need. The All-in-One Torrentio plugin can use the **Real-Debrid API Key** field.

You can configure an add-on and a native plugin together. Their playable links appear in the same Sources list with provider labels.

## Use

- In Alfred, type **flix** and press **Return**. Search within Movies, Series, or Recently Watched using the category picker. Clear the search to browse the current category. You can also launch a search with **flix Charade**, **movie Charade** or **series Severance**.
- Hover over a poster or move to it with the arrow keys to read its title and year beside the browse heading.
- Select a poster and press **Return** or click it. Movie sources appear alongside the artwork. In a series, open an episode to see its sources.
- Select a source to reveal its Play and Download buttons. Downloads go to the Downloads folder. The row shows progress and the Download button becomes Cancel while it runs.
- Recently Watched tracks the last 30 titles handed off to a player and remembers the most recently opened episode per series. Right-click a poster or press **Command–Delete** while it’s focused to remove it. Use **Manage History** to clear the list or reset episode marks. Right-click an episode to toggle its watched mark or mark the whole season watched.

![Flix browsing Popular Movies in the poster grid](Previews/popular-movies.webp) <!-- GitHub preview -->

### Keyboard controls

#### Browse

<kbd>⌘ L</kbd> Focus search from anywhere<br>
<kbd>⌘ F</kbd> Focus search from the poster grid<br>
<kbd>⌘ ↑</kbd> <kbd>⌘ ↓</kbd> Switch between Movies, Series, and Recently Watched<br>
<kbd>⌘ K</kbd> Open the Movies or Series list picker when a TMDB key is configured<br>
<kbd>⌘ ←</kbd> <kbd>⌘ →</kbd> Go to the previous or next page<br>
<kbd>⌘ Del</kbd> Remove the focused title from history in Recently Watched

The Movies list picker offers Trending Movies, Now Playing, Popular, Top Rated, and Upcoming. The Series picker offers Trending Series, Airing Today, On the Air, Popular, and Top Rated. Series lists exclude titles tagged News, Talk, or Game Show.

#### Details

<kbd>⌘ T</kbd> Open the YouTube trailer in Movie Details<br>
<kbd>⌘ ↑</kbd> <kbd>⌘ ↓</kbd> Change seasons in Series Details<br>
<kbd>⌘ M</kbd> Toggle the current episode’s watched mark

#### Sources

The dropdown above the sources shows one add-on's sources (All Sources, Torrentio, Comet …).<br>
<kbd>⌘ ]</kbd> <kbd>⌘ [</kbd> Show the next or previous add-on's sources<br>
<kbd>⌥ Return</kbd> Copy the source URL<br>
<kbd>⌘ Return</kbd> Open in the alternate player<br>
<kbd>⌘ R</kbd> Reload sources<br>
<kbd>⌘ ⇧ ↓</kbd> Download the selected source.

#### Back

<kbd>Hyper B</kbd> (<kbd>⌃⌥⇧⌘ B</kbd>) goes back one screen: from sources to the poster grid, and from the poster grid to Alfred's search. The **Back** button in the poster grid's footer and above the sources does the same. Change the modifiers or key under **Hyper shortcuts** in Configure Workflow.

#### Window

Flix starts at the largest zoom step that fits your screen and remembers your last size.

<kbd>⌘ +</kbd> or <kbd>⌘ =</kbd> Zoom in<br>
<kbd>⌘ −</kbd> Zoom out<br>
<kbd>⌘ 0</kbd> Restore the largest zoom step

## Artwork and playback

Flix uses Cinemeta for its default browse lists, title search, and episode details. When configured, TMDB supplies additional browse lists and looks up poster artwork using the title’s IMDb ID and media type. Flix uses Cinemeta’s poster when TMDB is unavailable or has no usable match, and caches portrait artwork locally. Artwork credentials are used only for the matching API request and are excluded from results, cached images, and the package.

Movie details use a 2:3 TMDB poster tagged with no language and load the title logo separately. The lower poster gradually blurs and darkens behind the metadata while detected faces stay sharp and fades into a translucent tint sampled from the artwork. When TMDB has no eligible portrait, the title and metadata remain visible over Alfred’s glass. Movie detail artwork requires a TMDB API key or read token. The selected movie source row uses a color sampled from the poster. TMDB and IMDb scores appear beneath the runtime when available. When Cinemeta supplies a TMDB ID in search or full title metadata, Flix fetches the TMDB score and artwork in one request and checks that the result matches the IMDb title. Sources load independently of the artwork.

Series previews use Cinemeta’s episode still when available. If it cannot be loaded, Flix can use the matching TMDB still with your configured read token. Episodes without an available image show a placeholder.

This product uses the TMDB API but is not endorsed or certified by [TMDB](https://developer.themoviedb.org/docs/faq)

## Development

This copy lives in [z-alfred-workflow](https://github.com/sk-izsk/z-alfred-workflow). It keeps Flix's own Swift sources and Python build instead of the repository's Bun setup. You need Xcode's command line tools.

```bash
bun run check    # builds dist/Flix.alfredworkflow, then runs test_workflow.py offline
bun run package  # builds dist/Flix.alfredworkflow
```

Account tests in `test_accounts.py` run against a local fake of the Nuvio and Stremio services and keep secrets in a temporary folder, so they never touch your Keychain or accounts.

## Credits and AI disclosure

Flix is based on [Popped](https://github.com/ayala/popped) by Emilio Ayala, who announced an MIT license for it on r/Alfred. Replace this note with the upstream LICENSE file once it is published. The design, artwork handling, player hand-off and native Nuvio plugin support are his. Icons are from [Lucide](https://lucide.dev) (see `Assets/lucide-license.txt`).

The Nuvio and Stremio account sign-in with several logins and profiles, add-on management, remembered sources, the sources filter, Hyper+B Back, the movie/series keywords and the Flix icon were added by izsk with help from AI tools. They follow the public [stremio-core](https://github.com/Stremio/stremio-core) API and the requests made by [NuvioMobile](https://github.com/NuvioMedia/NuvioMobile); no code from either project is included.

