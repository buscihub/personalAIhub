import { describe, expect, it } from "vitest";
import {
  createTestUser,
  deleteUsersByEmail,
  publishableClient,
  strongPassword,
} from "./helpers";

describe("local Supabase", () => {
  it("answers the publishable-key client", async () => {
    const supabase = publishableClient();

    // An unknown user: Auth must reply with a proper error, not a network failure.
    const { data, error } = await supabase.auth.signInWithPassword({
      email: "nobody@example.com",
      password: "not-a-real-password",
    });

    expect(data.session).toBeNull();
    expect(error?.code).toBe("invalid_credentials");
  });

  it("refuses public sign-up (enable_signup = false)", async () => {
    const supabase = publishableClient();

    const { data, error } = await supabase.auth.signUp({
      email: "signup-test@example.invalid",
      password: "Signup-test-password-1",
    });

    expect(data.user).toBeNull();
    expect(error?.code).toBe("signup_disabled");
  });

  // Guards config.toml: sign-ups are closed by [auth] enable_signup, while the email provider
  // ([auth.email] enabled) stays on, so the single account can still log in with a password.
  it("lets an admin-created user sign in with a password", async () => {
    const email = "signin-test@example.invalid";
    const password = strongPassword();

    try {
      await createTestUser(email, password);

      const { data, error } = await publishableClient().auth.signInWithPassword(
        {
          email,
          password,
        },
      );

      expect(error).toBeNull();
      expect(data.session).not.toBeNull();
      expect(data.user?.email).toBe(email);
    } finally {
      await deleteUsersByEmail(email);
    }
  });
});
