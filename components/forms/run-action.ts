import { unstable_rethrow } from "next/navigation";
import { UNEXPECTED_ERROR_MESSAGE } from "./messages";

// Waits for a server action called from the browser. When it throws (no network, a 500, a
// deployment that replaced the action) the answer is a generic error, so the form stays on screen
// with what was written instead of giving way to the error page.
// redirect() and notFound() also travel as exceptions: they are Next's, and go on their way.
export async function runAction<Result>(
  action: Promise<Result>,
): Promise<Result | { error: string }> {
  try {
    return await action;
  } catch (error) {
    unstable_rethrow(error);
    console.error(error);
    return { error: UNEXPECTED_ERROR_MESSAGE };
  }
}
