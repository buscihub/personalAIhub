import { logout } from "@/app/auth/actions";

// Logout through the server action: a plain form, so it works before the JavaScript loads.
export function LogoutButton() {
  return (
    <form action={logout}>
      <button
        type="submit"
        className="min-h-11 rounded-full px-3 text-sm font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Esci
      </button>
    </form>
  );
}
