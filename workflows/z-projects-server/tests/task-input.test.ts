import { expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { taskSpawnOptions, bridgeInput } from "../src/task-input.ts";

test("detached command input uses a pipe rather than the parent terminal device", () => {
  const options = taskSpawnOptions("/fixture/project");
  expect(options.detached).toBe(true);
  expect(options.cwd).toBe("/fixture/project");
  expect(options.stdio).toEqual(["pipe", "pipe", "pipe", "pipe"]);
});

test("input is forwarded and cleanup leaves the parent's stream available", () => {
  const parent = new PassThrough(),
    child = new PassThrough();
  const received: string[] = [];
  child.on("data", (chunk) => received.push(chunk.toString()));
  const disconnect = bridgeInput(parent, child);
  parent.write("answer\n");
  expect(received).toEqual(["answer\n"]);
  disconnect();
  parent.write("next shell\n");
  expect(received).toEqual(["answer\n"]);
  expect(parent.destroyed).toBe(false);
  expect(parent.isPaused()).toBe(true);
  expect(child.destroyed).toBe(true);
  parent.destroy();
});

test("an exiting child's broken pipe stops forwarding without closing terminal stdin", () => {
  const parent = new PassThrough(),
    child = new PassThrough();
  const disconnect = bridgeInput(parent, child);
  child.emit("error", Object.assign(new Error("closed"), { code: "EPIPE" }));
  expect(parent.isPaused()).toBe(true);
  expect(parent.destroyed).toBe(false);
  disconnect();
  parent.destroy();
});
