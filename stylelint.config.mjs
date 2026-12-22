/** @type {import("stylelint").Config} */
export default {
  extends: ["systomic/configs/stylelint.mjs"],
  // Rollout: everything is a warning. Limits and scales match DESIGN.md and .oxlintrc.json.
  rules: {
    "systomic/focus-visible": [true, { severity: "warning" }],
    "systomic/origin-aware-scale": [true, { severity: "warning" }],
    "systomic/animation-duration": [
      true,
      {
        severity: "warning",
        limits: {
          press: 150,
          tooltip: 200,
          dropdown: 200,
          modal: 200,
          toast: 250,
          default: 250,
        },
      },
    ],
    "systomic/concentric-radius": [
      true,
      {
        severity: "warning",
        radii: {
          sm: 6,
          md: 8,
          lg: 10,
          xl: 14,
          "2xl": 18,
          "3xl": 22,
          "4xl": 26,
        },
      },
    ],
    "systomic/letter-spacing": [
      true,
      { severity: "warning", min: "-2.5%", max: "1%" },
    ],
  },
}
