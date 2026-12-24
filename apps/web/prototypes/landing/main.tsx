import { runPrototype } from "../harness/harness"

import { ChatVariant } from "./variant-chat"
import { EveningVariant, MergedVariant } from "./variant-evening"

runPrototype([
  { name: "Merged", render: MergedVariant },
  { name: "Evening", render: EveningVariant },
  { name: "Chat", render: ChatVariant },
])
