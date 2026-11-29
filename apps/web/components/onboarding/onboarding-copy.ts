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
    staticQrTitle: string
    staticQrDescription: string
    uploadQrAction: string
    replaceQrAction: string
    removeQrAction: string
    qrUploadedSummary: string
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
      staticQrTitle: "Your bank QR image",
      staticQrDescription:
        "Sent directly to customers on checkout without modifying the QR or pre-filling an amount.",
      uploadQrAction: "Upload QR image",
      replaceQrAction: "Replace QR image",
      removeQrAction: "Remove",
      qrUploadedSummary: "Static QR image ready",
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
      staticQrTitle: "រូបភាព QR ធនាគាររបស់អ្នក",
      staticQrDescription:
        "ផ្ញើជូនអតិថិជនដោយផ្ទាល់ពេលទូទាត់ ដោយមិនកែប្រែ QR ឬកំណត់ចំនួនទឹកប្រាក់ជាមុនទេ។",
      uploadQrAction: "ផ្ទុករូបភាព QR",
      replaceQrAction: "ប្តូររូបភាព QR",
      removeQrAction: "លុបចេញ",
      qrUploadedSummary: "បានរៀបចំរូបភាព QR",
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
