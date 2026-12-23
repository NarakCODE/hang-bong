import { getPasswordStrength } from "@/components/auth/password-strength"
import { cx } from "@workspace/ui/utils/cx"

const LEVEL = {
  strong: { bar: "bg-status-lime-text", text: "text-status-lime-text" },
  fair: { bar: "bg-status-yellow-text", text: "text-status-yellow-text" },
  weak: { bar: "bg-text-error-primary", text: "text-text-secondary" },
}

/** Keeps its height while empty, so the fields below never move. */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const strength = getPasswordStrength(password)
  const empty = password.length === 0
  const tone = LEVEL[strength.level]

  return (
    <div
      aria-hidden={empty || undefined}
      className={cx(
        "flex h-4 items-center gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
        empty && "opacity-0"
      )}
    >
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-background-tertiary-default">
        <div
          style={{ transform: `scaleX(${strength.scale})` }}
          className={cx(
            "size-full origin-left rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
            tone.bar
          )}
        />
      </div>
      <span
        className={cx("min-w-14 text-right text-caption-1-medium", tone.text)}
      >
        {empty ? "" : strength.label}
      </span>
    </div>
  )
}
