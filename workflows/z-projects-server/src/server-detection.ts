import type { Project } from "./projects.ts";

/** Recognise foreground server commands, not merely the presence of a web dependency. */
export const serverCommand = (value: string): boolean => {
  const command = value
    .split("\n")
    .filter((line) => !/^\s*(?:#|\/\/|echo\s|printf\s)/.test(line))
    .join("\n");
  if (/\s--(?:help|version)\b/.test(command)) return false;
  return (
    (/(?:^|[\s/;&|"'])vite(?=$|\s|["'])/.test(command) && !/\bvite\s+(?:build|optimize)\b/.test(command)) ||
    /\b(?:next|astro|nuxt|nuxi|svelte-kit)\s+(?:dev|start|preview)\b/.test(command) ||
    /\b(?:react-scripts|react-router|remix)\s+(?:start|dev|serve)\b/.test(command) ||
    /\b(?:webpack\s+serve|webpack-dev-server|vue-cli-service\s+serve|ng\s+serve|wrangler\s+dev)\b/.test(
      command,
    ) ||
    /(?:^|[\s/;&|"'])(?:uvicorn|gunicorn|flask\b[^\n;&|]*\brun|streamlit\s+run|http-server|serve|http\.server)(?=$|[\s"'])/.test(
      command,
    ) ||
    /\bmanage\.py['"]?\s+runserver\b/.test(command) ||
    /\b(?:rails\s+(?:server|s)|php\s+-S|hugo\s+server|jekyll\s+serve)\b/.test(command)
  );
};
const maintenance =
  /^(?:pre|post)?(?:build|test|lint|check|typecheck|format|install|clean|migrate|seed|generate)(?:$|[:._-])/i;
export const packageServer = (
  name: string,
  scripts: Record<string, unknown>,
  read: (file: string) => string,
  seen = new Set<string>(),
): boolean => {
  if (maintenance.test(name) || seen.has(name) || seen.size > 20 || typeof scripts[name] !== "string")
    return false;
  seen.add(name);
  const command = scripts[name] as string;
  if (serverCommand(command)) return true;
  const delegated = [...command.matchAll(/\b(?:npm|pnpm|yarn|bun)\s+run\s+['"]?([\w:.-]+)/g)];
  if (delegated.some((match) => packageServer(match[1]!, scripts, read, seen))) return true;
  if (
    !/\b(?:node|bun|deno|tsx|ts-node|nodemon|jiti)\b/.test(command) ||
    /\s--(?:check|test|help|version)\b/.test(command)
  )
    return false;
  const files = [...command.matchAll(/(?:^|[\s"'])([\w./-]+\.(?:[cm]?[jt]s|tsx|jsx))(?=$|[\s"'])/g)];
  return files.some((match) => /\.(?:listen|serve)\s*\(|\bBun\.serve\s*\(/.test(read(match[1]!)));
};
export const pythonServer = (
  filename: string,
  source: string,
  interpreter: string,
  quote: (s: string) => string,
): string | undefined => {
  source = source
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  if (/^(?:test_|conftest\.|setup\.)/.test(filename.split("/").at(-1)!)) return;
  if (/\b(?:uvicorn\.run|app\.run|server\.serve_forever|httpd\.serve_forever|\w+\.launch)\s*\(/.test(source))
    return `${interpreter} -u ${quote(filename)}`;
  if (/^(?:from\s+streamlit\b|import\s+streamlit\b)/m.test(source))
    return `${interpreter} -m streamlit run ${quote(filename)}`;
  const app = source.match(/^([A-Za-z_]\w*)\s*=\s*(FastAPI|Flask)\s*\(/m);
  if (app && /^[\w/]+\.py$/.test(filename)) {
    const target = filename.slice(0, -3).replaceAll("/", ".") + ":" + app[1];
    return app[2] === "FastAPI"
      ? `${interpreter} -m uvicorn ${quote(target)} --reload`
      : `${interpreter} -m flask --app ${quote(target)} run`;
  }
};
export const serverProjects = (projects: Project[]): Project[] =>
  projects.flatMap((p) => {
    const scripts = p.scripts.filter(
      (s) => s.server === true || (s.server === undefined && (!!s.url || serverCommand(s.command))),
    );
    return scripts.length ? [{ ...p, scripts }] : [];
  });
