import type { BusinessType } from "@hangbong/contracts"

import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import type { Locale } from "@/lib/hangbong-types"

export type BusinessChoiceId = BusinessType | "other"

export const BUSINESS_TYPE_KM_LABELS: Record<BusinessType, string> = {
  clothing_fashion: "សម្លៀកបំពាក់ និងម៉ូដ",
  electronics_gadgets: "គ្រឿងអេឡិចត្រូនិក",
  accessories_jewelry: "គ្រឿងអលង្ការ និងគ្រឿងបន្សំ",
  food_beverage: "អាហារ និងភេសជ្ជៈ",
  beauty_skincare: "សម្រស់ និងថែរក្សាស្បែក",
  digital_goods: "ផលិតផលឌីជីថល",
  services_bookings: "សេវាកម្ម និងការកក់",
  general_retail: "ហាងលក់រាយទូទៅ",
}

export interface OnboardingCopy {
  common: {
    continue: string
    skip: string
    back: string
    logout: string
    backToDashboard: string
  }
  password: {
    headingLine1: string
    headingLine2: string
    emailLabel: string
    emailPlaceholder: string
    sendCode: string
    resendCode: string
    changeEmail: string
    codeLabel: string
    verifyEmail: string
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
  store: {
    stepLabel: string
    headingLine1: string
    headingLine2: string
    storeNameLabel: string
    storeNamePlaceholder: string
    currencyLabel: string
    slugPrefix: string
    errors: {
      storeNameRequired: string
    }
  }
  businessType: {
    stepLabel: string
    headingLine1: string
    headingLine2: string
    selectOne: string
    otherLabel: string
  }
  bot: {
    stepLabel: string
    headingLine1: string
    headingLine2: string
    tokenLabel: string
    tokenPlaceholder: string
    connectAction: string
    connectedBadge: string
    connectAndFinish: string
    enterWorkspace: string
    opensInNewTab: string
    guideTitle: string
    guideOpenPrefix: string
    guideOpenSuffix: string
    guideCopyStep: string
    errors: {
      tokenInvalid: string
    }
  }
  ready: {
    title: string
    redirecting: string
  }
}

export const ONBOARDING_COPY: Record<Locale, OnboardingCopy> = {
  en: {
    common: {
      continue: "Continue",
      skip: "Skip",
      back: "Back",
      logout: "Log out",
      backToDashboard: "Back to dashboard",
    },
    password: {
      headingLine1: "Create your",
      headingLine2: "account password",
      emailLabel: "Email address",
      emailPlaceholder: "merchant@shop.com",
      sendCode: "Send verification code",
      resendCode: "Resend code",
      changeEmail: "Change email",
      codeLabel: "Verification code",
      verifyEmail: "Verify email",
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
    store: {
      stepLabel: "Store basics",
      headingLine1: "Setup store",
      headingLine2: "Name and currency",
      storeNameLabel: "Store name",
      storeNamePlaceholder: "My store",
      currencyLabel: "Primary currency",
      slugPrefix: resolveStorefrontUrlPrefix(),
      errors: {
        storeNameRequired: "Enter your store name.",
      },
    },
    businessType: {
      stepLabel: "What you sell",
      headingLine1: "What does your",
      headingLine2: "store sell?",
      selectOne: "Select one",
      otherLabel: "Other / custom catalog",
    },
    bot: {
      stepLabel: "Telegram bot",
      headingLine1: "Connect your",
      headingLine2: "Telegram bot",
      tokenLabel: "Token",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      connectAction: "Connect bot",
      connectedBadge: "Connected",
      connectAndFinish: "Connect & finish",
      enterWorkspace: "Enter workspace",
      opensInNewTab: " (opens in a new tab)",
      guideTitle: "How to get your bot token",
      guideOpenPrefix: "Open ",
      guideOpenSuffix: " in Telegram.",
      guideCopyStep: "Copy the HTTP API token and paste it above.",
      errors: {
        tokenInvalid:
          "Paste a valid @BotFather token (for example 7124890123:AAH...).",
      },
    },
    ready: {
      title: "You’re all set",
      redirecting: "Taking you to your dashboard...",
    },
  },
  km: {
    common: {
      continue: "បន្ត",
      skip: "រំលង",
      back: "ថយក្រោយ",
      logout: "ចាកចេញ",
      backToDashboard: "ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រង",
    },
    password: {
      headingLine1: "បង្កើតពាក្យសម្ងាត់",
      headingLine2: "គណនីរបស់អ្នក",
      emailLabel: "អាសយដ្ឋានអ៊ីមែល",
      emailPlaceholder: "merchant@shop.com",
      sendCode: "ផ្ញើកូដផ្ទៀងផ្ទាត់",
      resendCode: "ផ្ញើកូដម្តងទៀត",
      changeEmail: "ប្តូរអ៊ីមែល",
      codeLabel: "កូដផ្ទៀងផ្ទាត់",
      verifyEmail: "ផ្ទៀងផ្ទាត់អ៊ីមែល",
      passwordLabel: "ពាក្យសម្ងាត់",
      passwordHint: "យ៉ាងតិច ១០ តួអក្សរ។",
      confirmPasswordLabel: "បញ្ជាក់ពាក្យសម្ងាត់",
      saveAction: "រក្សាទុក និងបន្ត",
      errors: {
        emailInvalid: "សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលត្រឹមត្រូវ។",
        codeInvalid: "សូមបញ្ចូលកូដ ៦ ខ្ទង់។",
        passwordShort: "ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ១០ តួអក្សរ។",
        passwordMismatch: "ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។",
      },
    },
    store: {
      stepLabel: "ព័ត៌មានហាង",
      headingLine1: "រៀបចំហាង",
      headingLine2: "ឈ្មោះ និងរូបិយប័ណ្ណ",
      storeNameLabel: "ឈ្មោះហាង",
      storeNamePlaceholder: "My store",
      currencyLabel: "រូបិយប័ណ្ណគោល",
      slugPrefix: resolveStorefrontUrlPrefix(),
      errors: {
        storeNameRequired: "សូមបញ្ចូលឈ្មោះហាងរបស់អ្នក។",
      },
    },
    businessType: {
      stepLabel: "ប្រភេទទំនិញ",
      headingLine1: "តើហាងរបស់អ្នក",
      headingLine2: "លក់អ្វីខ្លះ?",
      selectOne: "ជ្រើសរើសមួយ",
      otherLabel: "ផ្សេងៗ / កាតាឡុកផ្ទាល់ខ្លួន",
    },
    bot: {
      stepLabel: "Telegram bot",
      headingLine1: "ភ្ជាប់",
      headingLine2: "Telegram bot",
      tokenLabel: "ថូខឹន",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      connectAction: "ភ្ជាប់ bot",
      connectedBadge: "បានភ្ជាប់",
      connectAndFinish: "ភ្ជាប់ និងបញ្ចប់",
      enterWorkspace: "បើកផ្ទាំងគ្រប់គ្រង",
      opensInNewTab: " (បើកក្នុងផ្ទាំងថ្មី)",
      guideTitle: "របៀបយកថូខឹន Bot",
      guideOpenPrefix: "បើក ",
      guideOpenSuffix: " ក្នុង Telegram។",
      guideCopyStep: "ចម្លង HTTP API token រួចបិទភ្ជាប់ខាងលើ។",
      errors: {
        tokenInvalid:
          "សូមបញ្ចូល @BotFather token ត្រឹមត្រូវ (ឧ. 7124890123:AAH...)។",
      },
    },
    ready: {
      title: "អ្នករួចរាល់ហើយ",
      redirecting: "កំពុងនាំអ្នកទៅផ្ទាំងគ្រប់គ្រង...",
    },
  },
}
