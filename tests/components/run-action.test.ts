import { notFound, redirect } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { runAction } from "@/components/forms/run-action";

// Task 1.2: a server action that throws becomes a message, but redirect() must not be swallowed.

const log = vi.spyOn(console, "error").mockImplementation(() => {});
afterEach(() => log.mockClear());

describe("runAction", () => {
  it("gives back the answer of the action", async () => {
    expect(await runAction(Promise.resolve({ error: null }))).toEqual({
      error: null,
    });
    expect(log).not.toHaveBeenCalled();
  });

  it("turns an exception into a generic message", async () => {
    const failure = new TypeError("Failed to fetch");
    expect(await runAction(Promise.reject(failure))).toEqual({
      error: UNEXPECTED_ERROR_MESSAGE,
    });
    expect(log).toHaveBeenCalledWith(failure);
  });

  it.each([
    ["redirect()", () => redirect("/task")],
    ["notFound()", () => notFound()],
  ])("lets %s through", async (_, interrupt) => {
    const action = (async () => interrupt())();
    await expect(runAction(action)).rejects.toThrow(/^NEXT_/);
    expect(log).not.toHaveBeenCalled();
  });
});
