import type { Locale } from "@/lib/hangbong-types"
import type { PhotoId } from "@/components/marketing/landing-parts"

export type ChatThreadId =
  "shop" | "hangbong" | "payments" | "delivery" | "team"

export type ChatCardId =
  "shop" | "setup" | "products" | "khqr" | "tracking" | "couriers"

export type ChatMessage = string | { card: ChatCardId }

/** Says the next thing in this chat, or opens another chat. */
export type ChatReply =
  | { label: string; to: string }
  | { label: string; open: ChatThreadId | "pricing" }

export interface ChatNode {
  say: readonly ChatMessage[]
  replies: readonly ChatReply[]
}

export interface ChatThread {
  id: ChatThreadId
  name: string
  about: string
  preview: string
  time: string
  /** The chat begins at `start`. */
  nodes: Readonly<Record<string, ChatNode>>
}

export interface ChatScript {
  chats: string
  allChats: string
  chatWith: string
  typing: string
  shopCard: { about: string; enter: string }
  setup: readonly { title: string; body: string }[]
  products: readonly { id: PhotoId; name: string; price: number }[]
  khqrDemo: string
  khqrAlt: string
  tracking: { title: string; body: string }
  threads: readonly ChatThread[]
}

/** The sample shop is made up. No order or payment is real. */
export const CHAT_SCRIPT: Record<Locale, ChatScript> = {
  en: {
    chats: "Chats",
    allChats: "All chats",
    chatWith: "Chat with",
    typing: "typing…",
    shopCard: {
      about: "A sample shop with six products",
      enter: "Step inside",
    },
    setup: [
      {
        title: "Create a bot",
        body: "Telegram's BotFather makes one for you.",
      },
      { title: "Paste its key into HangBong", body: "That connects the two." },
      {
        title: "Add your products",
        body: "A photo, a price and how many you have.",
      },
    ],
    products: [
      { id: "watch", name: "Leather strap watch", price: 45 },
      { id: "headphones", name: "Studio headphones", price: 39 },
      { id: "camera", name: "Compact camera", price: 129 },
      { id: "cardholder", name: "Card holder", price: 18 },
      { id: "serum", name: "Amber face serum", price: 16 },
      { id: "cream", name: "Daily face cream", price: 14 },
    ],
    khqrDemo: "Demo",
    khqrAlt: "Demo KHQR code",
    tracking: {
      title: "Order #1048 is on its way",
      body: "J&T Express, tracking link inside",
    },
    threads: [
      {
        id: "shop",
        name: "Sala Goods",
        about: "A sample shop. You are the customer",
        preview: "Hello! Here is what's new this week.",
        time: "2 min",
        nodes: {
          start: {
            say: [
              "Hello! Welcome to Sala Goods. Here is what's new this week:",
              { card: "products" },
            ],
            replies: [
              { label: "I'll take the watch", to: "pay" },
              { label: "Is it in stock?", to: "stock" },
            ],
          },
          stock: {
            say: [
              "Yes, 12 left at our BKK1 branch. We hold one for 15 minutes while you pay.",
            ],
            replies: [{ label: "I'll take the watch", to: "pay" }],
          },
          pay: {
            say: [
              "That's $45.00, or 184,500 riel. Scan to pay:",
              { card: "khqr" },
            ],
            replies: [{ label: "I've paid", to: "paid" }],
          },
          paid: {
            say: [
              "Payment received, thank you! Order #1048 is being packed.",
              { card: "tracking" },
            ],
            replies: [
              { label: "What did the shop see?", to: "behind" },
              { label: "Start again", to: "start" },
            ],
          },
          behind: {
            say: [
              "A paid order at the top of their dashboard, with stock already counted down. They accepted it, picked a courier, and the tracking message went out by itself.",
            ],
            replies: [
              { label: "What does it cost?", open: "pricing" },
              { label: "Start again", to: "start" },
            ],
          },
        },
      },
      {
        id: "hangbong",
        name: "HangBong",
        about: "How it works",
        preview: "I put your shop inside Telegram.",
        time: "5 min",
        nodes: {
          start: {
            say: [
              "Hi! I put your shop inside Telegram, right where your customers already chat.",
              "They browse, order and pay by KHQR without leaving the app. You run it all from one dashboard.",
              { card: "shop" },
              "What would you like to see?",
            ],
            replies: [
              { label: "Let me try a shop", open: "shop" },
              { label: "What does it cost?", open: "pricing" },
              { label: "How do I start?", to: "setup" },
            ],
          },
          setup: {
            say: [
              "Three steps, and you can do them on your phone:",
              { card: "setup" },
              "Then share your shop link anywhere you talk to customers.",
            ],
            replies: [
              { label: "What does it cost?", open: "pricing" },
              { label: "Who else can use it?", open: "team" },
            ],
          },
        },
      },
      {
        id: "payments",
        name: "Getting paid",
        about: "KHQR, dollars and riel",
        preview: "Customers scan KHQR with their bank app.",
        time: "12 min",
        nodes: {
          start: {
            say: [
              "Each order comes with its own KHQR code. Customers scan it with the banking app they already have.",
              { card: "khqr" },
            ],
            replies: [
              { label: "Riel or dollars?", to: "currency" },
              { label: "What if they don't pay?", to: "unpaid" },
            ],
          },
          currency: {
            say: [
              "Either. Set your prices in one, and the shop and the receipt show both.",
            ],
            replies: [
              { label: "What if they don't pay?", to: "unpaid" },
              { label: "And delivery?", open: "delivery" },
            ],
          },
          unpaid: {
            say: [
              "The item goes back on the shelf after 15 minutes. You can send a reminder about the cart they left.",
            ],
            replies: [
              { label: "Riel or dollars?", to: "currency" },
              { label: "And delivery?", open: "delivery" },
            ],
          },
        },
      },
      {
        id: "delivery",
        name: "Delivery",
        about: "Six Cambodian couriers",
        preview: "J&T, Vireak Buntham, GrabExpress and more.",
        time: "20 min",
        nodes: {
          start: {
            say: ["Keep the couriers you already use:", { card: "couriers" }],
            replies: [
              { label: "What does the customer get?", to: "track" },
              { label: "Can they pick it up?", to: "pickup" },
            ],
          },
          track: {
            say: [
              "A message like this one, in the same chat they ordered from:",
              { card: "tracking" },
            ],
            replies: [
              { label: "Can they pick it up?", to: "pickup" },
              { label: "Try a shop", open: "shop" },
            ],
          },
          pickup: {
            say: ["Yes. They choose a branch, and that branch sees the order."],
            replies: [
              { label: "I have several branches", open: "team" },
              { label: "Try a shop", open: "shop" },
            ],
          },
        },
      },
      {
        id: "team",
        name: "Staff and branches",
        about: "Everyone sees their own work",
        preview: "Give each person a role and a branch.",
        time: "1 h",
        nodes: {
          start: {
            say: [
              "Give each person a role, such as manager or cashier, and the branch they work in. They see that branch and nothing else.",
              "Every branch keeps its own stock count, and you can move stock between them.",
            ],
            replies: [
              { label: "Which chat apps can we answer from?", to: "inbox" },
              { label: "Which plan has branches?", open: "pricing" },
            ],
          },
          inbox: {
            say: [
              "Telegram and Messenger, together in one inbox. Instagram and WhatsApp are coming soon.",
            ],
            replies: [
              { label: "Which plan has branches?", open: "pricing" },
              { label: "Try a shop", open: "shop" },
            ],
          },
        },
      },
    ],
  },
  km: {
    chats: "ឆាត",
    allChats: "ឆាតទាំងអស់",
    chatWith: "ឆាតជាមួយ",
    typing: "កំពុងសរសេរ…",
    shopCard: { about: "ហាងគំរូ មានទំនិញ ៦ មុខ", enter: "ចូលមើលហាង" },
    setup: [
      { title: "បង្កើតបូត", body: "BotFather របស់ Telegram បង្កើតឱ្យអ្នក។" },
      {
        title: "បិទភ្ជាប់កូដសម្ងាត់ក្នុង HangBong",
        body: "វាភ្ជាប់បូតជាមួយហាងរបស់អ្នក។",
      },
      { title: "បញ្ចូលទំនិញ", body: "រូបភាព តម្លៃ និងចំនួនដែលមាន។" },
    ],
    products: [
      { id: "watch", name: "នាឡិកាខ្សែស្បែក", price: 45 },
      { id: "headphones", name: "កាសស្តាប់ត្រចៀក", price: 39 },
      { id: "camera", name: "កាមេរ៉ា", price: 129 },
      { id: "cardholder", name: "កាបូបកាត", price: 18 },
      { id: "serum", name: "សេរ៉ូមលាបមុខ", price: 16 },
      { id: "cream", name: "ក្រែមលាបមុខ", price: 14 },
    ],
    khqrDemo: "គំរូ",
    khqrAlt: "កូដ KHQR គំរូ",
    tracking: {
      title: "ការបញ្ជាទិញ #1048 កំពុងដឹក",
      body: "J&T Express មានតំណតាមដាន",
    },
    threads: [
      {
        id: "shop",
        name: "Sala Goods",
        about: "ហាងគំរូ អ្នកជាអតិថិជន",
        preview: "សួស្តី! នេះជាទំនិញថ្មីសប្តាហ៍នេះ។",
        time: "2 នាទី",
        nodes: {
          start: {
            say: [
              "សួស្តី! សូមស្វាគមន៍មកកាន់ Sala Goods។ នេះជាទំនិញថ្មីសប្តាហ៍នេះ៖",
              { card: "products" },
            ],
            replies: [
              { label: "ខ្ញុំយកនាឡិកា", to: "pay" },
              { label: "មានស្តុកទេ?", to: "stock" },
            ],
          },
          stock: {
            say: [
              "មាន នៅសល់ 12 នៅសាខា BKK1។ យើងរក្សាទុកឱ្យអ្នក 15 នាទី ពេលអ្នកកំពុងបង់ប្រាក់។",
            ],
            replies: [{ label: "ខ្ញុំយកនាឡិកា", to: "pay" }],
          },
          pay: {
            say: [
              "សរុប $45.00 ឬ 184,500 រៀល។ ស្កេនដើម្បីបង់ប្រាក់៖",
              { card: "khqr" },
            ],
            replies: [{ label: "ខ្ញុំបង់រួចហើយ", to: "paid" }],
          },
          paid: {
            say: [
              "បានទទួលប្រាក់ហើយ សូមអរគុណ! កំពុងវេចខ្ចប់ការបញ្ជាទិញ #1048។",
              { card: "tracking" },
            ],
            replies: [
              { label: "ម្ចាស់ហាងឃើញអ្វី?", to: "behind" },
              { label: "ចាប់ផ្តើមម្តងទៀត", to: "start" },
            ],
          },
          behind: {
            say: [
              "ការបញ្ជាទិញដែលបានបង់ប្រាក់ បង្ហាញនៅខាងលើគេក្នុងផ្ទាំងគ្រប់គ្រង ហើយស្តុកត្រូវបានកាត់រួច។ ពួកគេទទួលយក ជ្រើសក្រុមហ៊ុនដឹកជញ្ជូន ហើយសារតាមដានផ្ញើចេញដោយស្វ័យប្រវត្តិ។",
            ],
            replies: [
              { label: "តម្លៃប៉ុន្មាន?", open: "pricing" },
              { label: "ចាប់ផ្តើមម្តងទៀត", to: "start" },
            ],
          },
        },
      },
      {
        id: "hangbong",
        name: "HangBong",
        about: "របៀបដំណើរការ",
        preview: "ខ្ញុំដាក់ហាងរបស់អ្នកក្នុង Telegram។",
        time: "5 នាទី",
        nodes: {
          start: {
            say: [
              "សួស្តី! ខ្ញុំដាក់ហាងរបស់អ្នកក្នុង Telegram កន្លែងដែលអតិថិជនឆាតស្រាប់។",
              "ពួកគេមើលទំនិញ បញ្ជាទិញ និងបង់តាម KHQR ដោយមិនចេញពីកម្មវិធី។ អ្នកគ្រប់គ្រងទាំងអស់ពីផ្ទាំងតែមួយ។",
              { card: "shop" },
              "តើអ្នកចង់មើលអ្វី?",
            ],
            replies: [
              { label: "សាកល្បងហាង", open: "shop" },
              { label: "តម្លៃប៉ុន្មាន?", open: "pricing" },
              { label: "ចាប់ផ្តើមដូចម្តេច?", to: "setup" },
            ],
          },
          setup: {
            say: [
              "មានបីជំហាន ហើយធ្វើលើទូរស័ព្ទបាន៖",
              { card: "setup" },
              "បន្ទាប់មក ចែករំលែកតំណហាងនៅកន្លែងណាក៏បានដែលអ្នកនិយាយជាមួយអតិថិជន។",
            ],
            replies: [
              { label: "តម្លៃប៉ុន្មាន?", open: "pricing" },
              { label: "អ្នកណាទៀតអាចប្រើបាន?", open: "team" },
            ],
          },
        },
      },
      {
        id: "payments",
        name: "ការទទួលប្រាក់",
        about: "KHQR ដុល្លារ និងរៀល",
        preview: "អតិថិជនស្កេន KHQR ដោយកម្មវិធីធនាគារ។",
        time: "12 នាទី",
        nodes: {
          start: {
            say: [
              "ការបញ្ជាទិញនីមួយៗមានកូដ KHQR ផ្ទាល់ខ្លួន។ អតិថិជនស្កេនដោយកម្មវិធីធនាគារដែលមានស្រាប់។",
              { card: "khqr" },
            ],
            replies: [
              { label: "រៀល ឬដុល្លារ?", to: "currency" },
              { label: "បើពួកគេមិនបង់?", to: "unpaid" },
            ],
          },
          currency: {
            say: ["បានទាំងពីរ។ កំណត់តម្លៃជារូបិយប័ណ្ណមួយ ហាង និងវិក្កយបត្រនឹងបង្ហាញទាំងពីរ។"],
            replies: [
              { label: "បើពួកគេមិនបង់?", to: "unpaid" },
              { label: "ចុះការដឹកជញ្ជូន?", open: "delivery" },
            ],
          },
          unpaid: {
            say: [
              "ទំនិញត្រឡប់ទៅលក់វិញក្រោយ 15 នាទី។ អ្នកអាចផ្ញើសាររំលឹកពីកន្ត្រកដែលពួកគេទុកចោល។",
            ],
            replies: [
              { label: "រៀល ឬដុល្លារ?", to: "currency" },
              { label: "ចុះការដឹកជញ្ជូន?", open: "delivery" },
            ],
          },
        },
      },
      {
        id: "delivery",
        name: "ការដឹកជញ្ជូន",
        about: "ក្រុមហ៊ុនដឹកជញ្ជូន ៦ ក្នុងស្រុក",
        preview: "J&T, Vireak Buntham, GrabExpress និងផ្សេងទៀត។",
        time: "20 នាទី",
        nodes: {
          start: {
            say: ["ប្រើក្រុមហ៊ុនដែលអ្នកស្គាល់ស្រាប់៖", { card: "couriers" }],
            replies: [
              { label: "អតិថិជនទទួលបានអ្វី?", to: "track" },
              { label: "មកយកផ្ទាល់បានទេ?", to: "pickup" },
            ],
          },
          track: {
            say: [
              "សារបែបនេះ ក្នុងឆាតដដែលដែលពួកគេបានបញ្ជាទិញ៖",
              { card: "tracking" },
            ],
            replies: [
              { label: "មកយកផ្ទាល់បានទេ?", to: "pickup" },
              { label: "សាកល្បងហាង", open: "shop" },
            ],
          },
          pickup: {
            say: ["បាន។ ពួកគេជ្រើសសាខា ហើយសាខានោះឃើញការបញ្ជាទិញ។"],
            replies: [
              { label: "ខ្ញុំមានច្រើនសាខា", open: "team" },
              { label: "សាកល្បងហាង", open: "shop" },
            ],
          },
        },
      },
      {
        id: "team",
        name: "បុគ្គលិក និងសាខា",
        about: "ម្នាក់ៗឃើញការងាររបស់ខ្លួន",
        preview: "ផ្តល់តួនាទី និងសាខាដល់ម្នាក់ៗ។",
        time: "1 ម៉ោង",
        nodes: {
          start: {
            say: [
              "ផ្តល់តួនាទីដល់ម្នាក់ៗ ដូចជាអ្នកគ្រប់គ្រង ឬអ្នកគិតលុយ និងសាខាដែលពួកគេធ្វើការ។ ពួកគេឃើញតែសាខានោះប៉ុណ្ណោះ។",
              "សាខានីមួយៗមានចំនួនស្តុកផ្ទាល់ខ្លួន ហើយអ្នកអាចផ្ទេរស្តុករវាងសាខាបាន។",
            ],
            replies: [
              { label: "ឆ្លើយពីកម្មវិធីឆាតណាខ្លះបាន?", to: "inbox" },
              { label: "គម្រោងណាមានច្រើនសាខា?", open: "pricing" },
            ],
          },
          inbox: {
            say: [
              "Telegram និង Messenger ក្នុងប្រអប់សារតែមួយ។ Instagram និង WhatsApp នឹងមកដល់ឆាប់ៗ។",
            ],
            replies: [
              { label: "គម្រោងណាមានច្រើនសាខា?", open: "pricing" },
              { label: "សាកល្បងហាង", open: "shop" },
            ],
          },
        },
      },
    ],
  },
}
