// Feedback line under a form. role="alert" for errors so screen readers announce them.
export function FormMessage({
  message,
  tone,
}: {
  message: string | null | undefined;
  tone: "error" | "info";
}) {
  if (!message) return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error" ? "text-sm text-red-600" : "text-sm text-muted"
      }
    >
      {message}
    </p>
  );
}
