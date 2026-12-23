import { FilePenLine, Sparkles } from "lucide-react";

export function Lark() {
  return (
    <div className="lp-art" aria-hidden="true">
      <svg viewBox="0 0 600 500" fill="none">
        <defs>
          <radialGradient id="lp-halo">
            <stop stopColor="#dcd2ff" />
            <stop offset="1" stopColor="#eee8ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lp-wing" x2=".75" y2="1">
            <stop stopColor="#b19aff" />
            <stop offset="1" stopColor="#6c3bff" />
          </linearGradient>
          <linearGradient id="lp-fold" x2=".6" y2="1">
            <stop stopColor="#9066ff" />
            <stop offset="1" stopColor="#4513ce" />
          </linearGradient>
          <linearGradient id="lp-body" x1=".1" y1=".7" x2=".85" y2="0">
            <stop stopColor="#390fbb" />
            <stop offset="1" stopColor="#8154ff" />
          </linearGradient>
          <pattern
            id="lp-dots"
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1" fill="#9575ff" opacity=".34" />
          </pattern>
        </defs>
        <circle cx="302" cy="255" r="288" fill="url(#lp-halo)" />
        <circle
          cx="302"
          cy="255"
          r="222"
          fill="url(#lp-dots)"
          stroke="#ddd5fe"
        />
        <circle cx="302" cy="255" r="177" stroke="#d8ceff" />
        <g
          stroke="#a78aff"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="5 7"
        >
          <path d="M8 390C117 510 465 431 561 305C610 240 557 194 494 196" />
          <path d="M12 286C85 250 68 183 30 226C4 256 62 282 153 236" />
        </g>
        <g fill="#855aff">
          <path d="M174 39q2 17 17 19-15 2-17 19-2-17-17-19 15-2 17-19m339 202q2 22 21 24-19 2-21 24-2-22-21-24 19-2 21-24M58 316q1 12 13 14-12 1-13 14-1-13-13-14 12-2 13-14" />
          <circle cx="549" cy="237" r="4" />
          <circle cx="83" cy="202" r="4" />
        </g>
        {/* Two folded wings, forked tail and a single continuous breast. */}
        <path d="M277 220 327 15 389 202 329 275Z" fill="url(#lp-fold)" />
        <path d="M327 15 343 222 281 246Z" fill="#4321b8" />
        <path d="M311 276 107 414 179 312 267 257Z" fill="url(#lp-body)" />
        <path d="M265 243 28 307 190 330 310 277Z" fill="url(#lp-wing)" />
        <path d="M28 307 261 291 190 330Z" fill="#5225d8" />
        <path
          d="M159 343 406 148 458 145 487 173 367 282 278 306Z"
          fill="url(#lp-body)"
        />
        <path d="M406 148 458 145 524 166 451 178Z" fill="url(#lp-wing)" />
        <path d="M451 178 524 166 462 197Z" fill="#391891" />
        <path d="M451 178 462 197 367 282 278 306Z" fill="url(#lp-wing)" />
        <path d="M406 148 451 178 278 306Z" fill="#6834f6" />
        <path d="M278 306 56 68 321 167 361 215Z" fill="url(#lp-wing)" />
        <path d="M56 68 321 167 361 215Z" fill="#beadff" />
        <path d="M56 68 296 240 278 306Z" fill="url(#lp-fold)" />
        <path d="M296 240 361 215 278 306Z" fill="#4d20c8" />
        <path d="M56 68 296 240 361 215" stroke="#fff" opacity=".45" />
        <circle cx="433" cy="164" r="4" fill="#28127b" />
      </svg>
      <div className="lp-float lp-match">
        <Sparkles size={19} />
        <div>
          <span>Mango &amp; Co.</span>
          <strong>Strong fit</strong>
        </div>
      </div>
      <div className="lp-float lp-draft">
        <FilePenLine size={19} />
        <div>
          <span>Shopify redesign</span>
          <strong>Pitch ready for review</strong>
        </div>
      </div>
    </div>
  );
}
