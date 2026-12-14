import type { Readable, Writable } from "node:stream";
import type { SpawnOptions } from "node:child_process";

/** A detached macOS child must not inherit another session's TTY: Node aborts in tcgetattr(). */
export const taskSpawnOptions = (cwd: string): SpawnOptions => ({
  cwd,
  detached: true,
  stdio: ["pipe", "pipe", "pipe", "pipe"],
});

/** The terminal has already loaded the user's environment. Do not reset it with another login. */
export const taskShellArgs = (): string[] => ["-f"];

/** Forward ordinary input without lending the detached group the terminal device itself. */
export const bridgeInput = (source: Readable, destination: Writable): (() => void) => {
  const onError = (): void => {
    // A command can exit before the next keystroke arrives. Stop forwarding; keep the terminal open.
    source.unpipe(destination);
    source.pause();
  };
  destination.on("error", onError);
  source.pipe(destination);
  return () => {
    source.unpipe(destination);
    source.pause();
    // Only the child's pipe is closed. The user's terminal stdin remains open for the next shell.
    destination.destroy();
  };
};
