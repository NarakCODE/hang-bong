import type { Locale, OnboardingStepId } from "@/lib/hangbong-types"

export interface OnboardingCopy {
  header: {
    backToDashboard: string
    skipToDemo: string
    fillMockup: string
    clearForm: string
  }
  stages: Record<
    OnboardingStepId,
    {
      pill: string
      title: string
      description: string
    }
  >
  account: {
    continueWithGoogle: string
    orWithEmail: string
    fullNameLabel: string
    fullNamePlaceholder: string
    contactLabel: string
    contactPlaceholder: string
    contactHint: string
    passwordLabel: string
    passwordPlaceholder: string
    passwordHint: string
    strengthLabels: {
      weak: string
      fair: string
      strong: string
    }
    errors: {
      nameRequired: string
      contactRequired: string
      passwordTooShort: string
    }
  }
  basics: {
    storeNameLabel: string
    storeNamePlaceholder: string
    slugLabel: string
    slugHint: string
    slugAvailable: string
    locationLabel: string
    locationPlaceholder: string
    currencyLabel: string
    usdDescription: string
    khrDescription: string
    errors: {
      storeNameRequired: string
      slugInvalid: string
    }
  }
  bot: {
    guideTitle: string
    guideItems: readonly string[]
    tokenLabel: string
    tokenPlaceholder: string
    tokenHint: string
    fillDemoToken: string
    connectAction: string
    reconnectAction: string
    connectedStatus: string
    webhookStatus: string
    skipStep: string
    errors: {
      tokenInvalid: string
    }
  }
  khqr: {
    telegramCardTitle: string
    telegramCardDescription: string
    linkTelegramAction: string
    linkedBadge: string
    alertsToggleLabel: string
    paymentModeLabel: string
    bakongIdLabel: string
    bakongIdPlaceholder: string
    bakongIdHint: string
  }
  actions: {
    back: string
    next: string
    launchStore: string
    saveAndReturn: string
    selectHint: string
    selectedLabel: string
  }
  preview: {
    storefrontTab: string
    khqrTab: string
    defaultStoreName: string
    defaultLocation: string
    sampleProductName: string
    sampleButtonLabel: string
    botPending: string
    botConnected: string
    alertsLinked: string
    alertsPending: string
    copyLink: string
    copiedLink: string
    testScanNote: string
  }
}

export const ONBOARDING_COPY: Record<Locale, OnboardingCopy> = {
  en: {
    header: {
      backToDashboard: "Back to dashboard",
      skipToDemo: "Open demo store",
      fillMockup: "Fill mockup",
      clearForm: "Clear form",
    },
    stages: {
      account: {
        pill: "Account",
        title: "Create your owner account",
        description:
          "Register as the store owner to manage orders, Telegram bots, and KHQR payouts.",
      },
      basics: {
        pill: "Store",
        title: "Name your store workspace",
        description:
          "Set your public HangBong link and default checkout currency.",
      },
      bot: {
        pill: "Telegram bot",
        title: "Connect your Telegram bot",
        description:
          "Each HangBong store runs inside its own @BotFather bot with instant Mini App checkout.",
      },
      khqr: {
        pill: "Alerts & KHQR",
        title: "Receive order alerts and KHQR payments",
        description:
          "Link your Telegram account for instant slip verification and test your $1.00 KHQR card.",
      },
    },
    account: {
      continueWithGoogle: "Continue with Google",
      orWithEmail: "or create with email",
      fullNameLabel: "Full name",
      fullNamePlaceholder: "Sok Dara",
      contactLabel: "Email or phone number",
      contactPlaceholder: "dara@roastco.kh",
      contactHint: "Used to sign in and receive account recovery links.",
      passwordLabel: "Password",
      passwordPlaceholder: "At least 8 characters",
      passwordHint: "Use letters and numbers for stronger protection.",
      strengthLabels: {
        weak: "Too short",
        fair: "Fair",
        strong: "Strong",
      },
      errors: {
        nameRequired: "Enter your full name.",
        contactRequired: "Enter a valid email address or phone number.",
        passwordTooShort: "Password must be at least 8 characters.",
      },
    },
    basics: {
      storeNameLabel: "Store name",
      storeNamePlaceholder: "Roast & Co. Coffee",
      slugLabel: "Storefront link",
      slugHint: "Lowercase letters, numbers, and hyphens only.",
      slugAvailable: "Available",
      locationLabel: "City or neighborhood",
      locationPlaceholder: "BKK1, Phnom Penh",
      currencyLabel: "Primary currency",
      usdDescription: "Formatted as $4.50 across catalog and KHQR cards.",
      khrDescription: "Formatted as 18,000៛ with zero decimals.",
      errors: {
        storeNameRequired: "Enter your store name.",
        slugInvalid: "Use at least 3 lowercase letters, numbers, or hyphens.",
      },
    },
    bot: {
      guideTitle: "How to get a token from @BotFather",
      guideItems: [
        "Open @BotFather in Telegram and send /newbot.",
        "Pick a display name and a username ending in _bot.",
        "Paste the HTTP API token below to bind your Mini App menu.",
      ],
      tokenLabel: "Bot token",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      tokenHint: "Encrypted at rest and never shown again after saving.",
      fillDemoToken: "Use sample token",
      connectAction: "Connect bot",
      reconnectAction: "Re-verify token",
      connectedStatus: "Connected",
      webhookStatus: "Webhook active",
      skipStep: "Skip for now",
      errors: {
        tokenInvalid:
          "Paste a valid @BotFather token (for example 7124890123:AAH...).",
      },
    },
    khqr: {
      telegramCardTitle: "Owner order alerts",
      telegramCardDescription:
        "Receive customer transfer screenshots directly in Telegram to approve in one tap.",
      linkTelegramAction: "Link my Telegram",
      linkedBadge: "Linked",
      alertsToggleLabel: "Send instant payment slip alerts",
      paymentModeLabel: "KHQR payment mode",
      bakongIdLabel: "Bakong account ID",
      bakongIdPlaceholder: "yourshop@aclb",
      bakongIdHint:
        "Generates exact-amount KHQR cards for ABA, ACLEDA, Wing, and Bakong.",
    },
    actions: {
      back: "Back",
      next: "Continue",
      launchStore: "Launch store",
      saveAndReturn: "Save setup",
      selectHint: "Select",
      selectedLabel: "Selected",
    },
    preview: {
      storefrontTab: "Storefront",
      khqrTab: "KHQR card",
      defaultStoreName: "Your store",
      defaultLocation: "Phnom Penh",
      sampleProductName: "Iced Khmer latte",
      sampleButtonLabel: "Open store",
      botPending: "Waiting for bot token",
      botConnected: "Mini App menu synced",
      alertsLinked: "Order alerts active",
      alertsPending: "Telegram alerts not linked",
      copyLink: "Copy link",
      copiedLink: "Copied",
      testScanNote:
        "Scan this $1.00 preview with ABA Mobile, ACLEDA, Wing, or Bakong.",
    },
  },
  km: {
    header: {
      backToDashboard: "ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រង",
      skipToDemo: "បើកហាងសាកល្បង",
      fillMockup: "បំពេញទិន្នន័យសាកល្បង",
      clearForm: "សម្អាតទិន្នន័យ",
    },
    stages: {
      account: {
        pill: "គណនី",
        title: "បង្កើតគណនីម្ចាស់ហាង",
        description:
          "ចុះឈ្មោះជាម្ចាស់ហាង ដើម្បីគ្រប់គ្រងការបញ្ជាទិញ Telegram bot និងការទូទាត់ KHQR។",
      },
      basics: {
        pill: "ហាង",
        title: "កំណត់ឈ្មោះ និងតំណហាង",
        description:
          "កំណត់តំណភ្ជាប់ HangBong និងរូបិយប័ណ្ណគោលសម្រាប់ការទូទាត់។",
      },
      bot: {
        pill: "Bot Telegram",
        title: "ភ្ជាប់ Telegram bot របស់អ្នក",
        description:
          "ហាងនីមួយៗដំណើរការលើ @BotFather bot ផ្ទាល់ខ្លួនជាមួយ Mini App។",
      },
      khqr: {
        pill: "KHQR និងការជូនដំណឹង",
        title: "ទទួលការជូនដំណឹង និងការទូទាត់ KHQR",
        description:
          "ភ្ជាប់គណនី Telegram ដើម្បីពិនិត្យវិក្កយបត្រផ្ទេរប្រាក់ និងសាកល្បងកាត KHQR។",
      },
    },
    account: {
      continueWithGoogle: "បន្តជាមួយ Google",
      orWithEmail: "ឬបង្កើតដោយអ៊ីមែល",
      fullNameLabel: "ឈ្មោះពេញ",
      fullNamePlaceholder: "សុខ តារា",
      contactLabel: "អ៊ីមែល ឬលេខទូរស័ព្ទ",
      contactPlaceholder: "dara@roastco.kh",
      contactHint: "ប្រើសម្រាប់ចូលគណនី និងស្តារសុវត្ថិភាពគណនី។",
      passwordLabel: "ពាក្យសម្ងាត់",
      passwordPlaceholder: "យ៉ាងតិច ៨ តួអក្សរ",
      passwordHint: "ប្រើអក្សរ និងលេខរួមគ្នាសម្រាប់សុវត្ថិភាពខ្ពស់។",
      strengthLabels: {
        weak: "ខ្លីពេក",
        fair: "មធ្យម",
        strong: "រឹងមាំ",
      },
      errors: {
        nameRequired: "សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក។",
        contactRequired: "សូមបញ្ចូលអ៊ីមែល ឬលេខទូរស័ព្ទត្រឹមត្រូវ។",
        passwordTooShort: "ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។",
      },
    },
    basics: {
      storeNameLabel: "ឈ្មោះហាង",
      storeNamePlaceholder: "Roast & Co. Coffee",
      slugLabel: "តំណភ្ជាប់ហាង",
      slugHint: "ប្រើតែអក្សរឡាតាំងតូច លេខ និងសញ្ញាដក (-)។",
      slugAvailable: "អាចប្រើបាន",
      locationLabel: "ទីក្រុង ឬសង្កាត់",
      locationPlaceholder: "បឹងកេងកង ១ ភ្នំពេញ",
      currencyLabel: "រូបិយប័ណ្ណគោល",
      usdDescription: "បង្ហាញជា $4.50 លើទំនិញ និងកាត KHQR។",
      khrDescription: "បង្ហាញជា 18,000៛ ដោយគ្មានទសភាគ។",
      errors: {
        storeNameRequired: "សូមបញ្ចូលឈ្មោះហាងរបស់អ្នក។",
        slugInvalid: "សូមប្រើអក្សរតូច លេខ ឬសញ្ញាដកយ៉ាងតិច ៣ តួអក្សរ។",
      },
    },
    bot: {
      guideTitle: "របៀបយក token ពី @BotFather",
      guideItems: [
        "បើក @BotFather ក្នុង Telegram ហើយផ្ញើពាក្យ /newbot។",
        "កំណត់ឈ្មោះហាង និង username ដែលបញ្ចប់ដោយ _bot។",
        "បិទភ្ជាប់ HTTP API token ខាងក្រោមដើម្បីភ្ជាប់ Mini App។",
      ],
      tokenLabel: "Bot token",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      tokenHint: "ត្រូវបានអ៊ិនគ្រីបទុក និងមិនបង្ហាញម្តងទៀតទេបន្ទាប់ពីរក្សាទុក។",
      fillDemoToken: "ប្រើ token សាកល្បង",
      connectAction: "ភ្ជាប់ bot",
      reconnectAction: "ផ្ទៀងផ្ទាត់ឡើងវិញ",
      connectedStatus: "បានភ្ជាប់",
      webhookStatus: "Webhook ដំណើរការ",
      skipStep: "រំលងសិន",
      errors: {
        tokenInvalid: "សូមបញ្ចូល @BotFather token ត្រឹមត្រូវ (ឧ. 7124890123:AAH...)។",
      },
    },
    khqr: {
      telegramCardTitle: "ការជូនដំណឹងម្ចាស់ហាង",
      telegramCardDescription:
        "ទទួលរូបភាពវិក្កយបត្រផ្ទេរប្រាក់ភ្លាមៗក្នុង Telegram ដើម្បីអនុម័តដោយចុចតែម្តង។",
      linkTelegramAction: "ភ្ជាប់ Telegram ខ្ញុំ",
      linkedBadge: "បានភ្ជាប់",
      alertsToggleLabel: "ផ្ញើការជូនដំណឹងវិក្កយបត្រភ្លាមៗ",
      paymentModeLabel: "របៀបទទួលប្រាក់ KHQR",
      bakongIdLabel: "Bakong account ID",
      bakongIdPlaceholder: "yourshop@aclb",
      bakongIdHint:
        "បង្កើតកាត KHQR តាមចំនួនទឹកប្រាក់ពិតប្រាកដសម្រាប់ ABA, ACLEDA, Wing និង Bakong។",
    },
    actions: {
      back: "ថយក្រោយ",
      next: "បន្ត",
      launchStore: "បើកដំណើរការហាង",
      saveAndReturn: "រក្សាទុកការកំណត់",
      selectHint: "ជ្រើសរើស",
      selectedLabel: "បានជ្រើស",
    },
    preview: {
      storefrontTab: "មុខហាង",
      khqrTab: "កាត KHQR",
      defaultStoreName: "ហាងរបស់អ្នក",
      defaultLocation: "ភ្នំពេញ",
      sampleProductName: "កាហ្វេទឹកដោះគោទឹកកក",
      sampleButtonLabel: "បើកហាង",
      botPending: "រង់ចាំ bot token",
      botConnected: "បានភ្ជាប់ម៉ឺនុយ Mini App",
      alertsLinked: "ការជូនដំណឹងដំណើរការ",
      alertsPending: "មិនទាន់ភ្ជាប់ Telegram",
      copyLink: "ចម្លងតំណ",
      copiedLink: "បានចម្លង",
      testScanNote:
        "សាកល្បងស្កេនកាត $1.00 នេះតាម ABA Mobile, ACLEDA, Wing ឬ Bakong។",
    },
  },
}
