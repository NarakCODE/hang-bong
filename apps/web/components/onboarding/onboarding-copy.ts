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
  password: {
    accountEmailLabel: string
    emailInputLabel: string
    emailInputPlaceholder: string
    sendCodeAction: string
    resendCodeAction: string
    changeEmailAction: string
    codeLabel: string
    verifyCodeAction: string
    emailVerifiedBadge: string
    passwordLabel: string
    passwordHint: string
    confirmPasswordLabel: string
    saveAction: string
    errors: {
      emailInvalid: string
      codeInvalid: string
      passwordShort: string
      passwordMismatch: string
    }
  }
  businessType: {
    previewCategoriesLabel: string
  }
  basics: {
    storeNameLabel: string
    storeNamePlaceholder: string
    slugPrefix: string
    slugLabel: string
    slugHint: string
    slugAvailable: string
    editLinkAction: string
    hideLinkAction: string
    locationLabel: string
    locationPlaceholder: string
    currencyLabel: string
    usdDescription: string
    khrDescription: string
    starterCategoriesLabel: string
    starterCategoriesHint: string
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
    connectAction: string
    reconnectAction: string
    connectedStatus: string
    webhookStatus: string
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
    createStore: string
    skipToDashboard: string
    launchStore: string
    saveAndReturn: string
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
      password: {
        pill: "Account password",
        title: "Create your account password",
        description:
          "Set a password so you can sign in with email and password as well as your linked account.",
      },
      business_type: {
        pill: "Business type",
        title: "What does your store sell?",
        description:
          "We tailor starter categories, storefront layout, and bot menus to match how you sell.",
      },
      basics: {
        pill: "Store basics",
        title: "Configure your store workspace",
        description:
          "Confirm your store name, default currency, and the starter categories to create right away.",
      },
      connect: {
        pill: "Go live (optional)",
        title: "Connect Telegram and KHQR",
        description:
          "Connect your @BotFather bot or Bakong ID now, or skip straight to your dashboard.",
      },
    },
    password: {
      accountEmailLabel: "Account email",
      emailInputLabel: "Email address",
      emailInputPlaceholder: "merchant@shop.com",
      sendCodeAction: "Send verification code",
      resendCodeAction: "Resend code",
      changeEmailAction: "Change email",
      codeLabel: "Verification code",
      verifyCodeAction: "Verify email",
      emailVerifiedBadge: "Verified",
      passwordLabel: "Password",
      passwordHint: "At least 10 characters.",
      confirmPasswordLabel: "Confirm password",
      saveAction: "Save password & continue",
      errors: {
        emailInvalid: "Enter a valid email address.",
        codeInvalid: "Enter the 6-digit verification code.",
        passwordShort: "Password must be at least 10 characters.",
        passwordMismatch: "Passwords do not match.",
      },
    },
    businessType: {
      previewCategoriesLabel: "Starter categories:",
    },
    basics: {
      storeNameLabel: "Store name",
      storeNamePlaceholder: "Roast & Co. Coffee",
      slugPrefix: "shop.hangbong.app/",
      slugLabel: "Storefront link",
      slugHint: "Lowercase letters, numbers, and hyphens only.",
      slugAvailable: "Valid link",
      editLinkAction: "Edit link",
      hideLinkAction: "Done",
      locationLabel: "City or neighborhood",
      locationPlaceholder: "Phnom Penh",
      currencyLabel: "Primary currency",
      usdDescription: "Formatted as $4.50 across catalog and KHQR cards.",
      khrDescription: "Formatted as 18,000៛ with zero decimals.",
      starterCategoriesLabel: "Starter categories",
      starterCategoriesHint:
        "Click to toggle which categories are created with your store.",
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
      connectAction: "Connect bot",
      reconnectAction: "Re-verify token",
      connectedStatus: "Connected",
      webhookStatus: "Webhook active",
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
      createStore: "Create store & continue",
      skipToDashboard: "Skip to dashboard",
      launchStore: "Launch store",
      saveAndReturn: "Save setup",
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
      password: {
        pill: "ពាក្យសម្ងាត់គណនី",
        title: "បង្កើតពាក្យសម្ងាត់គណនី",
        description:
          "កំណត់ពាក្យសម្ងាត់ដើម្បីអាចចូលប្រើទាំងតាមអ៊ីមែល និងគណនីភ្ជាប់របស់អ្នក។",
      },
      business_type: {
        pill: "ប្រភេទអាជីវកម្ម",
        title: "តើហាងរបស់អ្នកលក់អ្វី?",
        description:
          "យើងរៀបចំប្រភេទទំនិញ មុខហាង និងម៉ឺនុយ bot ឱ្យត្រូវនឹងប្រភេទអាជីវកម្មរបស់អ្នក។",
      },
      basics: {
        pill: "ព័ត៌មានហាង",
        title: "កំណត់ព័ត៌មានហាងរបស់អ្នក",
        description:
          "ពិនិត្យឈ្មោះហាង រូបិយប័ណ្ណគោល និងប្រភេទទំនិញដំបូងដែលត្រូវបង្កើត។",
      },
      connect: {
        pill: "ភ្ជាប់ប្រព័ន្ធ (ស្រេចចិត្ត)",
        title: "ភ្ជាប់ Telegram និង KHQR",
        description:
          "ភ្ជាប់ bot Telegram ឬ Bakong ID ឥឡូវនេះ ឬចូលទៅផ្ទាំងគ្រប់គ្រងជាមុនសិន។",
      },
    },
    password: {
      accountEmailLabel: "អ៊ីមែលគណនី",
      emailInputLabel: "អាសយដ្ឋានអ៊ីមែល",
      emailInputPlaceholder: "merchant@shop.com",
      sendCodeAction: "ផ្ញើកូដផ្ទៀងផ្ទាត់",
      resendCodeAction: "ផ្ញើកូដម្តងទៀត",
      changeEmailAction: "ប្តូរអ៊ីមែល",
      codeLabel: "កូដផ្ទៀងផ្ទាត់",
      verifyCodeAction: "ផ្ទៀងផ្ទាត់អ៊ីមែល",
      emailVerifiedBadge: "បានផ្ទៀងផ្ទាត់",
      passwordLabel: "ពាក្យសម្ងាត់",
      passwordHint: "យ៉ាងតិច ១០ តួអក្សរ។",
      confirmPasswordLabel: "បញ្ជាក់ពាក្យសម្ងាត់",
      saveAction: "រក្សាទុកពាក្យសម្ងាត់",
      errors: {
        emailInvalid: "សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលត្រឹមត្រូវ។",
        codeInvalid: "សូមបញ្ចូលកូដ ៦ ខ្ទង់។",
        passwordShort: "ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ១០ តួអក្សរ។",
        passwordMismatch: "ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។",
      },
    },
    businessType: {
      previewCategoriesLabel: "ប្រភេទទំនិញដំបូង៖",
    },
    basics: {
      storeNameLabel: "ឈ្មោះហាង",
      storeNamePlaceholder: "Roast & Co. Coffee",
      slugPrefix: "shop.hangbong.app/",
      slugLabel: "តំណភ្ជាប់ហាង",
      slugHint: "ប្រើតែអក្សរឡាតាំងតូច លេខ និងសញ្ញាដក (-)។",
      slugAvailable: "ត្រឹមត្រូវ",
      editLinkAction: "កែតំណ",
      hideLinkAction: "រួចរាល់",
      locationLabel: "ទីក្រុង ឬសង្កាត់",
      locationPlaceholder: "ភ្នំពេញ",
      currencyLabel: "រូបិយប័ណ្ណគោល",
      usdDescription: "បង្ហាញជា $4.50 លើទំនិញ និងកាត KHQR។",
      khrDescription: "បង្ហាញជា 18,000៛ ដោយគ្មានទសភាគ។",
      starterCategoriesLabel: "ប្រភេទទំនិញដំបូង",
      starterCategoriesHint: "ចុចដើម្បីជ្រើសរើសប្រភេទទំនិញដែលត្រូវបង្កើតជាមួយហាង។",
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
      connectAction: "ភ្ជាប់ bot",
      reconnectAction: "ផ្ទៀងផ្ទាត់ឡើងវិញ",
      connectedStatus: "បានភ្ជាប់",
      webhookStatus: "Webhook ដំណើរការ",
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
      createStore: "បង្កើតហាង និងបន្ត",
      skipToDashboard: "ចូលផ្ទាំងគ្រប់គ្រង",
      launchStore: "បើកដំណើរការហាង",
      saveAndReturn: "រក្សាទុកការកំណត់",
    },
  },
}
