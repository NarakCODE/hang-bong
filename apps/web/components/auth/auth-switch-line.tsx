import { TextNextLink } from "@/components/ui/links"

/** Moves between sign-in and sign-up, and keeps where the person was going. */
export function AuthSwitchLine({
  mode,
  nextPath,
}: {
  mode: "signin" | "signup"
  nextPath?: string | null
}) {
  const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : ""
  return (
    <p className="mt-6 text-center text-body-regular text-text-secondary">
      {mode === "signin" ? "New to HangBong?" : "Already have a shop?"}{" "}
      <TextNextLink
        href={mode === "signin" ? `/signup${query}` : `/login${query}`}
      >
        {mode === "signin" ? "Create an account" : "Sign in"}
      </TextNextLink>
    </p>
  )
}
