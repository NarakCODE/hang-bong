import { runPrototype } from "../harness/harness"

import { CompanionAuth } from "./variant-companion"
import { EveningAuth } from "./variant-evening"
import { StepAuth } from "./variant-step"

runPrototype([
  { name: "Evening", render: EveningAuth },
  { name: "Companion", render: CompanionAuth },
  { name: "Steps", render: StepAuth },
])
