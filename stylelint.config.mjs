/** @type {import("stylelint").Config} */
export default {
  extends: ["systomic/configs/stylelint.mjs"],
  // Rollout: everything is a warning.
  rules: {
    "systomic/focus-visible": [true, { severity: "warning" }],
    "systomic/origin-aware-scale": [true, { severity: "warning" }],
    "systomic/animation-duration": [true, { severity: "warning" }],
    "systomic/concentric-radius": [true, { severity: "warning" }],
    "systomic/letter-spacing": [true, { severity: "warning" }],
  },
}
