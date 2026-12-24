import type { Locale } from "@/lib/hangbong-types"

export type StoryId = "city" | "khqr" | "packing" | "parcels"

export interface PricingTier {
  id: "free" | "starter" | "growth" | "pro"
  name: string
  summary: string
  monthlyUsd: number
  yearlyUsd: number
  yearlyTotalUsd: number
  recommended?: boolean
  ctaLabel: string
  features: readonly string[]
}

export interface LandingCopy {
  metadata: { title: string; description: string }
  nav: {
    skipToMain: string
    tryIt: string
    pricing: string
    faq: string
    signIn: string
    openDashboard: string
    switchLanguageAria: string
    languageButtonLabel: string
  }
  /** The main button for a visitor who has no shop yet. */
  openShop: string
  hero: {
    photoAlt: string
    heading: string
    subtitle: string
    trySample: string
  }
  story: {
    label: string
    chapters: readonly {
      id: StoryId
      time: string
      title: string
      body: string
    }[]
    openedInTelegram: string
    order: string
    paid: string
    paidWith: string
    packing: readonly { order: string; item: string }[]
    onItsWay: string
    trackingSent: string
  }
  demo: { heading: string; subtitle: string }
  everything: { heading: string; items: readonly string[] }
  pricing: {
    heading: string
    periodLabel: string
    monthly: string
    yearly: string
    perMonth: string
    tiers: readonly PricingTier[]
  }
  faq: {
    heading: string
    items: readonly { question: string; answer: string }[]
  }
  closing: { photoAlt: string; heading: string; subtitle: string }
  footer: { copyright: string; privacy: string; terms: string }
}

export const LANDING_COPY: Record<Locale, LandingCopy> = {
  en: {
    metadata: {
      title: "HangBong: your shop, open inside Telegram",
      description:
        "Customers browse, order and pay by KHQR inside Telegram. You run orders, stock, chats and delivery from one place.",
    },
    nav: {
      skipToMain: "Skip to main content",
      tryIt: "Try it",
      pricing: "Pricing",
      faq: "Questions",
      signIn: "Sign in",
      openDashboard: "Open dashboard",
      switchLanguageAria: "ខ្មែរ, switch to Khmer",
      languageButtonLabel: "ខ្មែរ",
    },
    openShop: "Open your shop",
    hero: {
      photoAlt: "A Cambodian shophouse at dusk with its lights on",
      heading: "Closed at six. Still selling at nine.",
      subtitle:
        "HangBong keeps your shop open inside Telegram. Customers browse, order and pay by KHQR, and you pack in the morning.",
      trySample: "Try a sample shop",
    },
    story: {
      label: "One order, from evening to morning",
      chapters: [
        {
          id: "city",
          time: "8:40 pm",
          title: "Someone finds you in Telegram",
          body: "They tap your link on the way home. Your shop opens inside the chat, with photos, prices and what is left in stock. There is no app to install.",
        },
        {
          id: "khqr",
          time: "8:43 pm",
          title: "They order and pay by KHQR",
          body: "The total shows in dollars and riel. They scan with their own banking app, and HangBong takes no cut of the sale.",
        },
        {
          id: "packing",
          time: "7:30 am",
          title: "You wake up to a packing list",
          body: "Every night order is waiting, already checked against your stock. Tick off each one and the customer hears from you in the same chat.",
        },
        {
          id: "parcels",
          time: "9:15 am",
          title: "The courier takes it from here",
          body: "Choose J&T, Vireak Buntham, GrabExpress or another courier you already use. The tracking link goes out by itself.",
        },
      ],
      openedInTelegram: "Opened in Telegram",
      order: "Order #1048",
      paid: "Paid",
      paidWith: "184,500 riel, by KHQR",
      packing: [
        { order: "#1046", item: "Card holder" },
        { order: "#1047", item: "Face serum × 2" },
        { order: "#1048", item: "Leather strap watch" },
      ],
      onItsWay: "Order #1048 is on its way",
      trackingSent: "Tracking link sent to Sophea",
    },
    demo: {
      heading: "Now you be the customer",
      subtitle:
        "This is Sala Goods, the shop from that evening. Buy the watch, or open another chat and ask how it all works.",
    },
    everything: {
      heading: "One quiet place for the whole shop",
      items: [
        "Telegram and Messenger in one inbox",
        "A stock count for every branch",
        "Staff who see only their own work",
        "Coupons, points and cart reminders",
      ],
    },
    pricing: {
      heading: "Pay for the plan, not the sale",
      periodLabel: "Billing period",
      monthly: "Monthly",
      yearly: "Yearly, save 20%",
      perMonth: "a month",
      tiers: [
        {
          id: "free",
          name: "Free",
          summary: "Launch your first bilingual Telegram Mini App.",
          monthlyUsd: 0,
          yearlyUsd: 0,
          yearlyTotalUsd: 0,
          ctaLabel: "Start free",
          features: [
            "1 branch",
            "Up to 20 products",
            "2 staff seats",
            "Khmer & English Mini App",
          ],
        },
        {
          id: "starter",
          name: "Starter",
          summary: "Automate daily orders, inbox, and stock.",
          monthlyUsd: 15,
          yearlyUsd: 12,
          yearlyTotalUsd: 144,
          ctaLabel: "Choose Starter",
          features: [
            "1 branch",
            "Up to 100 products",
            "5 staff seats · 5 broadcasts/mo",
            "Automated order & stock alerts",
          ],
        },
        {
          id: "growth",
          name: "Growth",
          summary: "Scale multiple branches, CRM, and cart recovery.",
          monthlyUsd: 39,
          yearlyUsd: 31,
          yearlyTotalUsd: 374,
          recommended: true,
          ctaLabel: "Start with Growth",
          features: [
            "Up to 3 branches",
            "500 products · 15 staff seats",
            "25 broadcasts/mo · Cart recovery",
            "Loyalty points, coupons & couriers",
          ],
        },
        {
          id: "pro",
          name: "Pro",
          summary: "Full audit logs, RBAC, and high-volume limits.",
          monthlyUsd: 89,
          yearlyUsd: 71,
          yearlyTotalUsd: 854,
          ctaLabel: "Choose Pro",
          features: [
            "Up to 15 branches",
            "5,000 products · 50 staff seats",
            "100 broadcasts/mo · Priority webhooks",
            "Immutable RBAC & finance audit logs",
          ],
        },
      ],
    },
    faq: {
      heading: "Questions shop owners ask",
      items: [
        {
          question: "Do you take a cut of my sales?",
          answer:
            "No. You pay a flat monthly or yearly price and nothing per order. The Free plan costs nothing at all.",
        },
        {
          question: "Which chat apps can I connect?",
          answer:
            "Telegram and Messenger today. Both land in the same inbox. Instagram and WhatsApp are coming soon.",
        },
        {
          question: "Can I show prices in riel and dollars?",
          answer:
            "Yes. Set prices in either currency and show both totals in the shop and on receipts.",
        },
        {
          question: "What stops two people buying the last one?",
          answer:
            "Stock is held for 15 minutes when someone checks out. If they don't pay, it goes back on the shelf by itself.",
        },
        {
          question: "Can my staff see only their own branch?",
          answer:
            "Yes. Give each person a role, such as manager or cashier, and choose the branch they work in.",
        },
        {
          question: "What do I need to start?",
          answer:
            "A Telegram account and a few product photos. You create a bot in Telegram, paste its key into HangBong and add your products.",
        },
      ],
    },
    closing: {
      photoAlt: "A café owner preparing a drink behind the counter",
      heading: "Leave the lights on tonight.",
      subtitle:
        "Start on the Free plan with one branch, 20 products and two staff.",
    },
    footer: {
      copyright: "© 2026 HangBong, Phnom Penh",
      privacy: "Privacy",
      terms: "Terms",
    },
  },
  km: {
    metadata: {
      title: "HangBong៖ ហាងរបស់អ្នក បើកក្នុង Telegram",
      description:
        "អតិថិជនមើលទំនិញ បញ្ជាទិញ និងបង់តាម KHQR ក្នុង Telegram។ អ្នកគ្រប់គ្រងការបញ្ជាទិញ ស្តុក ឆាត និងការដឹកជញ្ជូននៅកន្លែងតែមួយ។",
    },
    nav: {
      skipToMain: "រំលងទៅមាតិកាចម្បង",
      tryIt: "សាកល្បង",
      pricing: "តម្លៃ",
      faq: "សំណួរ",
      signIn: "ចូលប្រើ",
      openDashboard: "បើកផ្ទាំងគ្រប់គ្រង",
      switchLanguageAria: "EN, ប្តូរទៅភាសាអង់គ្លេស",
      languageButtonLabel: "EN",
    },
    openShop: "បើកហាងរបស់អ្នក",
    hero: {
      photoAlt: "ផ្ទះល្វែងលក់ដូរនៅកម្ពុជាពេលព្រលប់ មានភ្លើងបំភ្លឺ",
      heading: "បិទហាងម៉ោង ៦ ល្ងាច។ ម៉ោង ៩ យប់នៅតែលក់ដាច់។",
      subtitle:
        "HangBong ធ្វើឱ្យហាងរបស់អ្នកបើកជានិច្ចក្នុង Telegram។ អតិថិជនមើលទំនិញ បញ្ជាទិញ និងបង់តាម KHQR រួចអ្នកវេចខ្ចប់នៅពេលព្រឹក។",
      trySample: "សាកល្បងហាងគំរូ",
    },
    story: {
      label: "ការបញ្ជាទិញមួយ ពីល្ងាចដល់ព្រឹក",
      chapters: [
        {
          id: "city",
          time: "៨:៤០ យប់",
          title: "មានអតិថិជនរកឃើញអ្នកក្នុង Telegram",
          body: "ពួកគេចុចតំណរបស់អ្នកពេលធ្វើដំណើរទៅផ្ទះ។ ហាងរបស់អ្នកបើកក្នុងឆាតតែម្តង មានរូបភាព តម្លៃ និងចំនួនស្តុកដែលនៅសល់។ មិនបាច់ដំឡើងកម្មវិធីអ្វីទេ។",
        },
        {
          id: "khqr",
          time: "៨:៤៣ យប់",
          title: "ពួកគេបញ្ជាទិញ ហើយបង់តាម KHQR",
          body: "តម្លៃសរុបបង្ហាញជាដុល្លារ និងរៀល។ ពួកគេស្កេនដោយកម្មវិធីធនាគាររបស់ខ្លួន ហើយ HangBong មិនកាត់ភាគរយពីការលក់ទេ។",
        },
        {
          id: "packing",
          time: "៧:៣០ ព្រឹក",
          title: "ភ្ញាក់ឡើង បញ្ជីវេចខ្ចប់រង់ចាំរួចរាល់",
          body: "ការបញ្ជាទិញពេលយប់ទាំងអស់មានក្នុងបញ្ជី ហើយបានផ្ទៀងផ្ទាត់ជាមួយស្តុករួចហើយ។ គូសធីកម្តងមួយ អតិថិជននឹងទទួលដំណឹងក្នុងឆាតដដែល។",
        },
        {
          id: "parcels",
          time: "៩:១៥ ព្រឹក",
          title: "ក្រុមហ៊ុនដឹកជញ្ជូនបន្តពីនេះ",
          body: "ជ្រើស J&T, Vireak Buntham, GrabExpress ឬក្រុមហ៊ុនផ្សេងដែលអ្នកប្រើស្រាប់។ តំណតាមដានផ្ញើទៅអតិថិជនដោយស្វ័យប្រវត្តិ។",
        },
      ],
      openedInTelegram: "បើកក្នុង Telegram",
      order: "ការបញ្ជាទិញ #1048",
      paid: "បានបង់",
      paidWith: "184,500 រៀល តាម KHQR",
      packing: [
        { order: "#1046", item: "កាបូបកាត" },
        { order: "#1047", item: "សេរ៉ូមលាបមុខ × 2" },
        { order: "#1048", item: "នាឡិកាខ្សែស្បែក" },
      ],
      onItsWay: "ការបញ្ជាទិញ #1048 កំពុងដឹក",
      trackingSent: "បានផ្ញើតំណតាមដានទៅ Sophea",
    },
    demo: {
      heading: "ឥឡូវអ្នកធ្វើជាអតិថិជនម្តង",
      subtitle:
        "នេះជា Sala Goods ហាងក្នុងរឿងខាងលើ។ សាកទិញនាឡិកា ឬបើកឆាតផ្សេងដើម្បីសួរពីរបៀបដំណើរការ។",
    },
    everything: {
      heading: "កន្លែងតែមួយសម្រាប់ហាងទាំងមូល",
      items: [
        "Telegram និង Messenger ក្នុងប្រអប់សារតែមួយ",
        "ចំនួនស្តុកសម្រាប់សាខានីមួយៗ",
        "បុគ្គលិកឃើញតែការងាររបស់ខ្លួន",
        "គូប៉ុង ពិន្ទុ និងសាររំលឹកកន្ត្រក",
      ],
    },
    pricing: {
      heading: "បង់ថ្លៃគម្រោង មិនមែនបង់តាមការលក់",
      periodLabel: "រយៈពេលបង់ប្រាក់",
      monthly: "ប្រចាំខែ",
      yearly: "ប្រចាំឆ្នាំ សន្សំ 20%",
      perMonth: "ក្នុងមួយខែ",
      tiers: [
        {
          id: "free",
          name: "ឥតគិតថ្លៃ",
          summary: "ចាប់ផ្តើម Telegram Mini App ពីរភាសាដំបូង។",
          monthlyUsd: 0,
          yearlyUsd: 0,
          yearlyTotalUsd: 0,
          ctaLabel: "ចាប់ផ្តើមឥតគិតថ្លៃ",
          features: [
            "១ សាខា",
            "ផលិតផល ២០ មុខ",
            "បុគ្គលិក ២ នាក់",
            "Mini App ខ្មែរ និងអង់គ្លេស",
          ],
        },
        {
          id: "starter",
          name: "Starter",
          summary: "ប្រតិបត្តិការសាខាតែមួយ ប្រអប់សារ និងស្តុកស្វ័យប្រវត្តិ។",
          monthlyUsd: 15,
          yearlyUsd: 12,
          yearlyTotalUsd: 144,
          ctaLabel: "ជ្រើស Starter",
          features: [
            "១ សាខា",
            "ផលិតផល ១០០ មុខ",
            "បុគ្គលិក ៥ នាក់ · ផ្សព្វផ្សាយ ៥/ខែ",
            "ជូនដំណឹងការកម្ម៉ង់ និងស្តុកស្វ័យប្រវត្តិ",
          ],
        },
        {
          id: "growth",
          name: "Growth",
          summary: "ពង្រីកច្រើនសាខា CRM និងតាមដានកន្ត្រក។",
          monthlyUsd: 39,
          yearlyUsd: 31,
          yearlyTotalUsd: 374,
          recommended: true,
          ctaLabel: "ចាប់ផ្តើម Growth",
          features: [
            "រហូតដល់ ៣ សាខា",
            "ផលិតផល ៥០០ · បុគ្គលិក ១៥ នាក់",
            "ផ្សព្វផ្សាយ ២៥/ខែ · តាមដានកន្ត្រក",
            "ពិន្ទុ គូប៉ុង និងដឹកជញ្ជូន",
          ],
        },
        {
          id: "pro",
          name: "Pro",
          summary: "សវនកម្មពេញលេញ RBAC និងកម្រិតធំ។",
          monthlyUsd: 89,
          yearlyUsd: 71,
          yearlyTotalUsd: 854,
          ctaLabel: "ជ្រើស Pro",
          features: [
            "រហូតដល់ ១៥ សាខា",
            "ផលិតផល ៥,០០០ · បុគ្គលិក ៥០ នាក់",
            "ផ្សព្វផ្សាយ ១០០/ខែ · Webhook អាទិភាព",
            "សវនកម្ម RBAC និងហិរញ្ញវត្ថុពេញលេញ",
          ],
        },
      ],
    },
    faq: {
      heading: "សំណួរដែលម្ចាស់ហាងតែងសួរ",
      items: [
        {
          question: "តើ HangBong កាត់ភាគរយពីការលក់ទេ?",
          answer:
            "ទេ។ អ្នកបង់តែថ្លៃថេរប្រចាំខែ ឬប្រចាំឆ្នាំ គ្មានកម្រៃតាមការបញ្ជាទិញទេ។ គម្រោងឥតគិតថ្លៃមិនអស់លុយទាល់តែសោះ។",
        },
        {
          question: "តើភ្ជាប់កម្មវិធីឆាតណាខ្លះបាន?",
          answer:
            "ពេលនេះមាន Telegram និង Messenger ដែលចូលមកក្នុងប្រអប់សារតែមួយ។ Instagram និង WhatsApp នឹងមកដល់ឆាប់ៗ។",
        },
        {
          question: "តើបង្ហាញតម្លៃជារៀល និងដុល្លារបានទេ?",
          answer:
            "បាន។ កំណត់តម្លៃជារូបិយប័ណ្ណណាមួយ ហើយបង្ហាញសរុបទាំងពីរក្នុងហាង និងលើវិក្កយបត្រ។",
        },
        {
          question: "បើមនុស្សពីរនាក់ទិញទំនិញចុងក្រោយព្រមគ្នា?",
          answer:
            "ពេលមានគេបញ្ជាទិញ ស្តុកត្រូវបានរក្សាទុក 15 នាទី។ បើពួកគេមិនបង់ ទំនិញត្រឡប់ទៅលក់វិញដោយស្វ័យប្រវត្តិ។",
        },
        {
          question: "តើបុគ្គលិកអាចឃើញតែសាខារបស់ខ្លួនបានទេ?",
          answer:
            "បាន។ ផ្តល់តួនាទីដល់ម្នាក់ៗ ដូចជាអ្នកគ្រប់គ្រង ឬអ្នកគិតលុយ រួចជ្រើសសាខាដែលពួកគេធ្វើការ។",
        },
        {
          question: "តើត្រូវមានអ្វីខ្លះដើម្បីចាប់ផ្តើម?",
          answer:
            "គណនី Telegram និងរូបភាពទំនិញពីរបី។ អ្នកបង្កើតបូតក្នុង Telegram បិទភ្ជាប់កូដសម្ងាត់របស់វាក្នុង HangBong រួចបញ្ចូលទំនិញ។",
        },
      ],
    },
    closing: {
      photoAlt: "ម្ចាស់ហាងកាហ្វេកំពុងឆុងភេសជ្ជៈនៅក្រោយបញ្ជរ",
      heading: "យប់នេះ ទុកភ្លើងហាងឱ្យភ្លឺ។",
      subtitle: "ចាប់ផ្តើមដោយគម្រោងឥតគិតថ្លៃ មាន ១ សាខា ២០ មុខទំនិញ និងបុគ្គលិក ២ នាក់។",
    },
    footer: {
      copyright: "© 2026 HangBong រាជធានីភ្នំពេញ",
      privacy: "ឯកជនភាព",
      terms: "លក្ខខណ្ឌ",
    },
  },
}
