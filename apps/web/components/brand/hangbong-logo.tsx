import * as React from "react"

import { cn } from "@/lib/utils"

const ISOTYPE_PATH =
  "M98 20H158L123 104H233L178 236H118L153 152H103L83 200H23Z"

const WORDMARK_PATHS = [
  {
    x: "0.000",
    d: "M507 331V0H657V729H506V456H218V729H68V0H218V331Z",
  },
  {
    x: "117.035",
    d: "M501 147 549 0H703L451 729H285L26 0H179L228 147ZM460 272H270L365 557Z",
  },
  {
    x: "234.070",
    d: "M511 0H661V729H511V233L222 729H68V0H218V504Z",
  },
  {
    x: "351.105",
    d: "M711 392H419V267H585C581 226 571 201 549 175C513 131 457 105 400 105C278 105 192 211 192 361C192 518 268 613 396 613C448 613 492 598 525 569C546 551 557 534 570 496H711C693 647 571 741 395 741C185 741 42 586 42 359C42 138 186 -23 383 -23C481 -23 547 12 603 94L621 -2H711Z",
  },
  {
    x: "477.032",
    d: "M82 0H410C494 0 550 16 594 53C638 90 666 151 666 210C666 282 628 339 545 387C617 433 645 475 645 537C645 588 620 640 579 676C536 713 485 729 407 729H82ZM232 604H395C465 604 501 576 501 522C501 467 465 439 395 439H232ZM232 314H411C484 314 522 282 522 219C522 157 484 125 411 125H232Z",
  },
  {
    x: "594.067",
    d: "M390 741C288 741 204 707 142 640C77 570 40 468 40 359C40 250 77 147 142 78C205 10 287 -23 391 -23C495 -23 577 10 640 78C703 145 742 251 742 354C742 468 705 571 640 640C576 709 496 741 390 741ZM391 613C514 613 592 513 592 355C592 205 511 105 391 105C269 105 190 205 190 359C190 513 269 613 391 613Z",
  },
  {
    x: "719.993",
    d: "M511 0H661V729H511V233L222 729H68V0H218V504Z",
  },
  {
    x: "837.028",
    d: "M711 392H419V267H585C581 226 571 201 549 175C513 131 457 105 400 105C278 105 192 211 192 361C192 518 268 613 396 613C448 613 492 598 525 569C546 551 557 534 570 496H711C693 647 571 741 395 741C185 741 42 586 42 359C42 138 186 -23 383 -23C481 -23 547 12 603 94L621 -2H711Z",
  },
] as const

export function HangBongMark({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      className={cn("text-brand-cobalt", className)}
      {...props}
    >
      <path d={ISOTYPE_PATH} />
    </svg>
  )
}

export function HangBongWordmark({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 939.12 106.407"
      fill="currentColor"
      aria-hidden="true"
      className={cn("text-brand-cobalt", className)}
      {...props}
    >
      <g transform="translate(-10.797 103.203)">
        {WORDMARK_PATHS.map((letter) => (
          <path
            key={letter.x}
            transform={`translate(${letter.x} 0) scale(0.1587744 -0.1392758)`}
            d={letter.d}
          />
        ))}
      </g>
    </svg>
  )
}

export function HangBongLogo({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1128 176"
      fill="currentColor"
      role="img"
      aria-label="HangBong"
      className={cn("text-brand-cobalt", className)}
      {...props}
    >
      <g transform="scale(.6875)">
        <path d={ISOTYPE_PATH} />
      </g>
      <g transform="translate(188 34.8)">
        <g transform="translate(-10.797 103.203)">
          {WORDMARK_PATHS.map((letter) => (
            <path
              key={letter.x}
              transform={`translate(${letter.x} 0) scale(0.1587744 -0.1392758)`}
              d={letter.d}
            />
          ))}
        </g>
      </g>
    </svg>
  )
}
