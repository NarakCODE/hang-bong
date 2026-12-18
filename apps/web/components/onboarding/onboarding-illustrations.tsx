"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

export type OnboardingIllustrationKind =
  | "password"
  | "store"
  | "business_type"
  | "bot"
  | "ready"

export interface OnboardingIllustrationProps {
  kind: OnboardingIllustrationKind
  className?: string
}

export function OnboardingIllustration({
  kind,
  className,
}: OnboardingIllustrationProps) {
  switch (kind) {
    case "password":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 240 240"
          fill="none"
          aria-hidden="true"
          className={cn("block shrink-0", className)}
        >
          <ellipse
            cx="120"
            cy="196"
            rx="74"
            ry="13"
            className="fill-bg-tertiary/80"
          />
          <g transform="rotate(-7 118 118)">
            <rect
              x="60"
              y="66"
              width="116"
              height="104"
              rx="18"
              className="fill-bg-tertiary"
            />
            <rect
              x="65"
              y="64"
              width="116"
              height="104"
              rx="18"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <rect
              x="81"
              y="84"
              width="48"
              height="6"
              rx="3"
              className="fill-bg-quaternary"
            />
            <rect
              x="81"
              y="98"
              width="84"
              height="20"
              rx="6"
              className="fill-bg-secondary"
            />
            <circle cx="95" cy="108" r="3" className="fill-primary" />
            <circle cx="107" cy="108" r="3" className="fill-primary" />
            <circle cx="119" cy="108" r="3" className="fill-primary" />
            <circle cx="131" cy="108" r="3" className="fill-primary" />
            <circle cx="143" cy="108" r="3" className="fill-primary" />
            <rect
              x="81"
              y="128"
              width="84"
              height="20"
              rx="6"
              className="fill-bg-secondary"
            />
            <circle cx="95" cy="138" r="3" className="fill-text-tertiary" />
            <circle cx="107" cy="138" r="3" className="fill-text-tertiary" />
            <circle cx="119" cy="138" r="3" className="fill-text-tertiary" />
            <circle cx="131" cy="138" r="3" className="fill-text-tertiary" />
          </g>
          <path
            d="M162 46L188 57V77C188 95 176 106 162 112C148 106 136 95 136 77V57L162 46Z"
            className="fill-primary"
          />
          <rect
            x="151"
            y="77"
            width="22"
            height="17"
            rx="4"
            className="fill-primary-foreground"
          />
          <path
            d="M156 77V72C156 68.7 158.7 66 162 66C165.3 66 168 68.7 168 72V77"
            className="stroke-primary-foreground"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="162" cy="85.5" r="2.2" className="fill-primary" />
          <path
            d="M66 54L69 60L75 63L69 66L66 72L63 66L57 63L63 60L66 54Z"
            className="fill-amber-base"
          />
        </svg>
      )

    case "store":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 240 240"
          fill="none"
          aria-hidden="true"
          className={cn("block shrink-0", className)}
        >
          <ellipse
            cx="120"
            cy="196"
            rx="84"
            ry="15"
            className="fill-bg-tertiary/80"
          />
          <g transform="rotate(8 156 96)">
            <rect
              x="108"
              y="46"
              width="98"
              height="74"
              rx="12"
              className="fill-bg-tertiary"
            />
            <rect
              x="104"
              y="44"
              width="98"
              height="74"
              rx="12"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <circle cx="116" cy="56" r="2.5" className="fill-text-tertiary" />
            <circle cx="124" cy="56" r="2.5" className="fill-border-gray" />
            <circle cx="132" cy="56" r="2.5" className="fill-border-gray" />
            <rect
              x="114"
              y="66"
              width="28"
              height="24"
              rx="5"
              className="fill-bg-secondary"
            />
            <rect
              x="148"
              y="68"
              width="42"
              height="5"
              rx="2.5"
              className="fill-primary/40"
            />
            <rect
              x="148"
              y="77"
              width="30"
              height="4"
              rx="2"
              className="fill-bg-tertiary"
            />
            <rect
              x="148"
              y="86"
              width="26"
              height="9"
              rx="4.5"
              className="fill-primary"
            />
            <rect
              x="114"
              y="96"
              width="22"
              height="14"
              rx="4"
              className="fill-bg-secondary"
            />
            <rect
              x="141"
              y="96"
              width="22"
              height="14"
              rx="4"
              className="fill-bg-secondary"
            />
            <rect
              x="168"
              y="96"
              width="22"
              height="14"
              rx="4"
              className="fill-bg-secondary"
            />
          </g>
          <path
            d="M134 114L162 102V178L134 190V114Z"
            className="fill-bg-tertiary"
          />
          <path
            d="M48 104L78 92L164 102L134 114L48 104Z"
            className="fill-bg-secondary"
          />
          <path
            d="M62 103L81 96L149 104L130 111L62 103Z"
            className="fill-bg-tertiary/70"
          />
          <path
            d="M52 108L134 118V190L52 180V108Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.5"
          />
          <path
            d="M62 140L104 145V174L62 169V140Z"
            className="fill-blue-muted-fill"
          />
          <path
            d="M72 142L82 143L68 169L62 168L72 142Z"
            className="fill-bg-primary/60"
          />
          <path
            d="M111 146L127 148V188L111 186V146Z"
            className="fill-bg-quaternary"
          />
          <path d="M46 112L63 114L57 132L40 130L46 112Z" className="fill-primary" />
          <path d="M63 114L80 116L74 134L57 132L63 114Z" className="fill-bg-primary" />
          <path d="M80 116L97 118L91 136L74 134L80 116Z" className="fill-primary" />
          <path d="M97 118L114 120L108 138L91 136L97 118Z" className="fill-bg-primary" />
          <path d="M114 120L132 122L126 140L108 138L114 120Z" className="fill-primary" />
          <circle cx="48.5" cy="131" r="8.5" className="fill-primary/85" />
          <circle cx="65.5" cy="133" r="8.5" className="fill-bg-secondary" />
          <circle cx="82.5" cy="135" r="8.5" className="fill-primary/85" />
          <circle cx="99.5" cy="137" r="8.5" className="fill-bg-secondary" />
          <circle cx="116.5" cy="139" r="8.5" className="fill-primary/85" />
          <g transform="rotate(-18 68 68)">
            <ellipse cx="71" cy="70" rx="13" ry="15" className="fill-primary/70" />
            <ellipse cx="67" cy="68" rx="13" ry="15" className="fill-primary" />
            <ellipse
              cx="67"
              cy="68"
              rx="8"
              ry="9.5"
              className="fill-primary-foreground/20"
            />
          </g>
          <g transform="rotate(14 96 86)">
            <ellipse cx="99" cy="88" rx="12" ry="13.5" className="fill-amber-emphasis" />
            <ellipse cx="95" cy="86" rx="12" ry="13.5" className="fill-amber-base" />
            <ellipse
              cx="95"
              cy="86"
              rx="7.5"
              ry="8.5"
              className="fill-amber-muted-fill"
            />
          </g>
          <ellipse cx="182" cy="190" rx="12" ry="3.5" className="fill-bg-quaternary/60" />
          <path
            d="M182 140C170.95 140 162 148.95 162 160C162 173.5 178 188 182 191C186 188 202 173.5 202 160C202 148.95 193.05 140 182 140Z"
            className="fill-primary"
          />
          <circle cx="182" cy="160" r="7.5" className="fill-primary-foreground" />
        </svg>
      )

    case "business_type":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 240 240"
          fill="none"
          aria-hidden="true"
          className={cn("block shrink-0", className)}
        >
          <ellipse
            cx="120"
            cy="196"
            rx="88"
            ry="16"
            className="fill-bg-tertiary/80"
          />
          <g transform="rotate(-12 110 72)">
            <rect
              x="68"
              y="46"
              width="82"
              height="44"
              rx="10"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <rect
              x="77"
              y="56"
              width="24"
              height="24"
              rx="6"
              className="fill-bg-secondary"
            />
            <circle cx="85" cy="64" r="3.5" className="fill-text-tertiary" />
            <path d="M84 76L91 66L98 76H84Z" className="fill-text-secondary/60" />
            <rect
              x="108"
              y="58"
              width="32"
              height="4.5"
              rx="2.25"
              className="fill-bg-quaternary"
            />
            <rect
              x="108"
              y="66"
              width="22"
              height="3.5"
              rx="1.75"
              className="fill-bg-tertiary"
            />
            <rect
              x="108"
              y="74"
              width="24"
              height="8"
              rx="4"
              className="fill-primary"
            />
          </g>
          <path
            d="M150 90V76C150 67 168 67 168 76V90"
            className="stroke-primary/60"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M174 88L194 96L200 176L178 184L174 88Z"
            className="fill-blue-muted-fill"
          />
          <path
            d="M118 86L174 88L178 184L114 176L118 86Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.5"
          />
          <path
            d="M138 96V80C138 71 158 71 158 80V96"
            className="stroke-primary"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <circle cx="138" cy="96" r="2.5" className="fill-primary" />
          <circle cx="158" cy="96" r="2.5" className="fill-primary" />
          <path
            d="M36 158L114 146L142 164L142 176L68 188L36 170V158Z"
            className="fill-bg-tertiary"
          />
          <path
            d="M38 140L110 128L138 148L138 162L68 174L38 154V140Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.5"
          />
          <path
            d="M38 140L110 128L138 148L68 160L38 140Z"
            className="fill-bg-secondary"
          />
          <path
            d="M66 135L84 128L96 138L80 144L66 135Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.2"
          />
          <path
            d="M84 140C90 142 95 144 100 146"
            className="stroke-text-tertiary"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <g transform="rotate(14 108 150)">
            <rect
              x="98"
              y="142"
              width="24"
              height="14"
              rx="4"
              className="fill-amber-base"
            />
            <circle cx="104" cy="149" r="2" className="fill-bg-primary" />
          </g>
          <path
            d="M150 132H184L178 188C178 190 156 190 156 188L150 132Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.5"
          />
          <path
            d="M152 146H182L180 170H154L152 146Z"
            className="fill-green-base"
          />
          <rect
            x="146"
            y="124"
            width="42"
            height="9"
            rx="4.5"
            className="fill-text-secondary"
          />
          <rect
            x="151"
            y="119"
            width="32"
            height="7"
            rx="3.5"
            className="fill-text-tertiary"
          />
        </svg>
      )

    case "bot":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 240 240"
          fill="none"
          aria-hidden="true"
          className={cn("block shrink-0", className)}
        >
          <ellipse
            cx="118"
            cy="206"
            rx="62"
            ry="11"
            className="fill-bg-tertiary/80"
          />
          <g transform="rotate(10 116 118)">
            <rect
              x="76"
              y="40"
              width="86"
              height="156"
              rx="18"
              className="fill-bg-quaternary"
            />
            <rect
              x="71"
              y="38"
              width="86"
              height="156"
              rx="18"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="2"
            />
            <rect
              x="78"
              y="46"
              width="72"
              height="140"
              rx="12"
              className="fill-bg-surface"
            />
            <rect
              x="102"
              y="46"
              width="24"
              height="5"
              rx="2.5"
              className="fill-bg-tertiary"
            />
            <circle cx="89" cy="61" r="4.5" className="fill-bg-tertiary" />
            <rect
              x="98"
              y="58.5"
              width="28"
              height="5"
              rx="2.5"
              className="fill-bg-tertiary"
            />
            <rect
              x="84"
              y="72"
              width="60"
              height="54"
              rx="8"
              className="fill-blue-muted-fill"
            />
            <rect
              x="84"
              y="134"
              width="60"
              height="18"
              rx="5"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1"
            />
            <rect
              x="89"
              y="139"
              width="8"
              height="8"
              rx="2"
              className="fill-primary/25"
            />
            <rect
              x="101"
              y="140"
              width="28"
              height="3"
              rx="1.5"
              className="fill-bg-quaternary"
            />
            <rect
              x="101"
              y="145"
              width="20"
              height="2.5"
              rx="1.25"
              className="fill-bg-tertiary"
            />
            <rect
              x="84"
              y="158"
              width="60"
              height="18"
              rx="5"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1"
            />
            <rect
              x="89"
              y="163"
              width="8"
              height="8"
              rx="2"
              className="fill-primary/25"
            />
            <rect
              x="101"
              y="164"
              width="24"
              height="3"
              rx="1.5"
              className="fill-bg-quaternary"
            />
            <rect
              x="101"
              y="169"
              width="16"
              height="2.5"
              rx="1.25"
              className="fill-bg-tertiary"
            />
          </g>
          <g transform="rotate(-11 66 96)">
            <rect
              x="40"
              y="72"
              width="52"
              height="52"
              rx="10"
              className="fill-bg-tertiary"
            />
            <rect
              x="38"
              y="70"
              width="52"
              height="52"
              rx="10"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <rect
              x="47"
              y="79"
              width="12"
              height="12"
              rx="2"
              className="stroke-text-secondary"
              strokeWidth="2.5"
            />
            <rect x="51" y="83" width="4" height="4" className="fill-text-secondary" />
            <rect
              x="69"
              y="79"
              width="12"
              height="12"
              rx="2"
              className="stroke-text-secondary"
              strokeWidth="2.5"
            />
            <rect x="73" y="83" width="4" height="4" className="fill-text-secondary" />
            <rect
              x="47"
              y="101"
              width="12"
              height="12"
              rx="2"
              className="stroke-text-secondary"
              strokeWidth="2.5"
            />
            <rect x="51" y="105" width="4" height="4" className="fill-text-secondary" />
            <rect x="65" y="96" width="6" height="6" rx="1" className="fill-primary" />
            <rect x="74" y="104" width="7" height="7" rx="1" className="fill-primary" />
            <rect x="64" y="106" width="5" height="5" rx="1" className="fill-text-tertiary" />
          </g>
          <path
            d="M118 88L194 64L142 104L118 88Z"
            className="fill-primary"
          />
          <path
            d="M194 64L162 118L142 104L194 64Z"
            className="fill-primary/85"
          />
          <path
            d="M142 104L147 120L156 112L142 104Z"
            className="fill-primary/65"
          />
          <g transform="rotate(6 168 152)">
            <rect
              x="130"
              y="132"
              width="72"
              height="40"
              rx="10"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <path
              d="M142 172L136 180L152 172H142Z"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect
              x="141"
              y="143"
              width="34"
              height="4.5"
              rx="2.25"
              className="fill-bg-quaternary"
            />
            <rect
              x="141"
              y="153"
              width="44"
              height="4"
              rx="2"
              className="fill-bg-tertiary"
            />
            <circle cx="188" cy="145" r="4.5" className="fill-green-base" />
          </g>
          <path
            d="M84 52L86 57L91 59L86 61L84 66L82 61L77 59L82 57L84 52Z"
            className="fill-primary/50"
          />
          <circle cx="192" cy="112" r="2.5" className="fill-green-base/70" />
        </svg>
      )

    case "ready":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 240 240"
          fill="none"
          aria-hidden="true"
          className={cn("block shrink-0", className)}
        >
          <ellipse
            cx="120"
            cy="192"
            rx="84"
            ry="15"
            className="fill-bg-tertiary/80"
          />
          <g transform="rotate(-7 104 124)">
            <rect
              x="44"
              y="72"
              width="120"
              height="94"
              rx="14"
              className="fill-bg-tertiary"
            />
            <rect
              x="49"
              y="70"
              width="120"
              height="94"
              rx="14"
              className="fill-bg-primary stroke-border-gray"
              strokeWidth="1.5"
            />
            <rect
              x="62"
              y="84"
              width="36"
              height="5"
              rx="2.5"
              className="fill-bg-quaternary"
            />
            <rect
              x="62"
              y="93"
              width="24"
              height="4"
              rx="2"
              className="fill-bg-tertiary"
            />
            <rect
              x="72"
              y="128"
              width="14"
              height="20"
              rx="3"
              className="fill-primary/60"
            />
            <rect
              x="92"
              y="116"
              width="14"
              height="32"
              rx="3"
              className="fill-primary/75"
            />
            <rect
              x="112"
              y="102"
              width="14"
              height="46"
              rx="3"
              className="fill-primary/90"
            />
            <rect
              x="132"
              y="88"
              width="14"
              height="60"
              rx="3"
              className="fill-primary"
            />
            <line
              x1="64"
              y1="150"
              x2="152"
              y2="150"
              className="stroke-border-gray"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M128 134L164 120L198 134L162 148L128 134Z"
            className="fill-bg-secondary"
          />
          <path
            d="M128 134L162 148V192L128 178V134Z"
            className="fill-bg-primary stroke-border-gray"
            strokeWidth="1.5"
          />
          <path
            d="M162 148L198 134V178L162 192V148Z"
            className="fill-bg-tertiary"
          />
          <path
            d="M142 128.5L178 125.5L184 128.5L149 142.5L142 128.5Z"
            className="fill-primary"
          />
          <path
            d="M142 140L151 143.5V160L146.5 156L142 158V140Z"
            className="fill-primary"
          />
          <path
            d="M146 172L158 177V185L146 180V172Z"
            className="fill-amber-base"
          />
          <path
            d="M156 50L180 60V78C180 94 169 104 156 109C143 104 132 94 132 78V60L156 50Z"
            className="fill-green-base"
          />
          <path
            d="M146 79L153 86L167 71"
            className="stroke-text-white"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M64 60L67 67L74 70L67 73L64 80L61 73L54 70L61 67L64 60Z"
            className="fill-amber-base"
          />
          <path
            d="M188 106L191 113L198 116L191 119L188 126L185 119L178 116L185 113L188 106Z"
            className="fill-amber-base"
          />
          <path
            d="M196 86L198 90L202 92L198 94L196 98L194 94L190 92L194 90L196 86Z"
            className="fill-primary/45"
          />
        </svg>
      )
  }
}
