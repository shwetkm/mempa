---
name: "mempa — Reading Companion (Primary Design System)"
source_project_primary: "projects/2305054258099708549 (Mempa Reading Companion · Dec 26, 2026)"
source_project_secondary: "projects/9601870768417295740 (Mempa Editorial Reading Companion · Dec 25, 2026)"
description: "Warm, contemporary editorial design system built on ivory paper surfaces, deep forest ink, coral commitment accents, and a signature deep forest-ink voice companion stage."
---

## Overview

**mempa** (*Memory Personal Assistant*) is a voice-first personal reading companion with persistent memory and reading accountability, built around the core philosophy:

> **LESS COLLECTING. MORE READING. BETTER REMEMBERING.**

The visual language draws from contemporary literary periodicals and calm analog reading tools rather than SaaS dashboards, bookstores, or generic AI chatbots. Warm ivory paper surfaces (`#FCF9F4`), deep forest ink (`#032517` / `#1B3B2B`), and restrained coral accents (`#AB3513` / `#FD6F49` / `#E05A36`) create an unhurried, human atmosphere—like a well-lit study where a curious, attentive companion remembers what you promised to read and talks through it with you.

- **Design Priority:** `Mempa Reading Companion` (`projects/2305054258099708549`) is the **primary source of truth**. Complementary Indic typography discipline (6-script `Noto Sans` font-family + 1.65–1.75 line-height rules) is retained from the secondary reference (`projects/9601870768417295740`) without ever overriding the primary design.
- **Audience:** Thoughtful readers overwhelmed by saved books, articles, research papers, PDFs, newsletters, and web links across English and Indian languages (Hindi, Kannada, Tamil, Telugu, Bengali, Malayalam).
- **Primary Navigation:** `Today`, `Library`, `My Memory`, and `Talk to Mempa` (mobile bottom bar: `Today`, `Library`, `Memory`, `Talk`). Nested Collections remain directly visible and manageable in `Library` (and accessible via the left editorial rail where appropriate), kept strictly separate from Reading States (`Reading Now`, `Planned`, `Waiting`, `Completed`, `Archived`).

## Colors

```yaml
colors:
  coral-accent: "#E05A36"
  forest-ink: "#1B3B2B"
  success: "#2D6A4F"
  warning: "#B45309"
  light:
    primary: "#032517"
    on-primary: "#FFFFFF"
    primary-container: "#1B3B2B"
    on-primary-container: "#D5FAE2"
    secondary: "#AB3513"
    on-secondary: "#FFFFFF"
    secondary-container: "#FD6F49"
    on-secondary-container: "#3C0800"
    tertiary: "#361618"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#4F2B2C"
    on-tertiary-container: "#FFEDEC"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FCF9F4"
    on-background: "#1C1C19"
    surface: "#FCF9F4"
    surface-dim: "#DCDAD5"
    surface-bright: "#FCF9F4"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F6F3EE"
    surface-container: "#F0EDE9"
    surface-container-high: "#EBE8E3"
    surface-container-highest: "#E5E2DD"
    on-surface: "#1C1C19"
    surface-variant: "#DEE4DD"
    on-surface-variant: "#424843"
    outline: "#727973"
    outline-variant: "#C1C8C2"
    inverse-surface: "#31302D"
    inverse-on-surface: "#F3F0EB"
    inverse-primary: "#ABCFB8"
  dark:
    primary: "#ABCFB8"
    on-primary: "#163627"
    primary-container: "#1B3B2B"
    on-primary-container: "#D5FAE2"
    secondary: "#FFB4A1"
    on-secondary: "#611300"
    secondary-container: "#902100"
    on-secondary-container: "#FFDBD1"
    tertiary: "#F0B9B9"
    on-tertiary: "#492627"
    tertiary-container: "#4F2B2C"
    on-tertiary-container: "#FFEDEC"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#131411"
    on-background: "#E5E2DD"
    surface: "#131411"
    surface-dim: "#131411"
    surface-bright: "#3A3936"
    surface-container-lowest: "#0E0E0C"
    surface-container-low: "#1C1C19"
    surface-container: "#20201D"
    surface-container-high: "#2A2A27"
    surface-container-highest: "#353532"
    on-surface: "#E5E2DD"
    surface-variant: "#424843"
    on-surface-variant: "#C1C8C2"
    outline: "#8B928C"
    outline-variant: "#424843"
    inverse-surface: "#E5E2DD"
    inverse-on-surface: "#31302D"
    inverse-primary: "#456553"
```

## Typography

A three-voice editorial hierarchy pairs **Crimson Pro** for literary headlines and book/article titles, **Commissioner** for clean interface copy and companion dialogue, and **Spline Sans Mono** for reading durations, page counts, and tabular progress figures. Indic scripts automatically resolve to their dedicated **Noto Sans** families (`Devanagari`, `Kannada`, `Tamil`, `Telugu`, `Bengali`, `Malayalam`) with generous `1.65–1.75` line-height so matras and conjuncts never clip.

```yaml
typography:
  display-lg:
    fontFamily: "Crimson Pro"
    fontSize: 44px
    fontWeight: 600
    lineHeight: 50px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Crimson Pro"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Crimson Pro"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Crimson Pro"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.15px
  headline-sm:
    fontFamily: "Crimson Pro"
    fontSize: 20px
    fontWeight: 500
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout, Spacing, Elevation & Shapes

- **Canvas:** Desktop-first responsive editorial grid (`max-w-6xl` / `1152px–1200px`), 12-column desktop grid collapsing cleanly to single column on mobile with a 4-item mobile bottom navigation bar (`Today`, `Library`, `Memory`, `Talk`).
- **Spacing:** `gutter-xs: 4px`, `gutter-sm: 8px`, `gutter-md: 16px`, `gutter-lg: 24px`, `gutter-xl: 32px`, `section: 48px`, `page-margin: 24px`.
- **Elevation:** Tonal paper layering (`#FCF9F4` → `#F6F3EE` → `#FFFFFF`) and `1px` hairline borders (`#C1C8C2`); restrained ambient shadows reserved exclusively for the floating voice companion dock or active popovers. No glassmorphism, no neon glows, no heavy SaaS card elevation.
- **Shapes:** `rounded-sm` (`2px`) for book/article cover thumbnails & progress rulers, `rounded` (`6px`) for buttons/inputs, `rounded-md` (`8px`) for cards/containers, `rounded-full` only for small status pills, avatars, and the voice microphone button.

## Signature Motion & Companion Visuals

- **Mempa Spoken-Ribbon Waveform:** Dual intertwined organic SVG curves (`#FD6F49` coral + `#D5FAE2` mint-ivory) inside the deep forest-ink (`#032517`) companion stage with a gentle `mempa-breathe` (4.2s) animation.
- **Subtle Listening Facial Feature:** When the user talks (`Listening` state), Mempa reveals a minimalist, fine-line editorial listening expression—two attentive, softly blinking eyes (`mempa-blink`, 5.4s) in mint-ivory (`#D5FAE2`) with delicate arched brows, warm coral listening arcs, and a calm coral smile curve (`#FD6F49`). Never a cartoon avatar or emoji face.
- **Margin-Tick Reading Progress Ruler:** Book-edge SVG tick scale with an `#E05A36` coral bookmark needle instead of generic horizontal progress bars.
- **Marginalia Thread:** Continuous vertical hairline paired with a coral anchor dot for remembered notes and memory timelines.
- **Timing:** `state-change: 120ms ease-out`, `surface-enter: 240ms cubic-bezier(0.2, 0, 0, 1)`, `surface-exit: 160ms cubic-bezier(0.3, 0, 1, 1)`. Always respect `prefers-reduced-motion`.

## Voice & Content Strategy

- **Tone:** Warm, curious, thoughtful, intelligent, and empathetic—never preaching, guilt-tripping, or robotic.
- **Capitalisation:** Sentence case for headings, buttons, and navigation labels; book and article titles keep their natural title case.
- **Terminology:** Use *Talk to Mempa*, *Reading Queue*, *Daily Commitment*, *Companion*, *My Memory*, and *Finish* rather than "Ask Mempa", "Inbox", "Tasks", "AI Bot", or "Streak".
- **Contrast Guardrails:** Use `bg-light-secondary` (`#AB3513`) with `text-light-on-secondary` (`#FFFFFF`) for coral buttons, and `text-light-secondary-container` (`#FD6F49`) for coral text on deep forest-ink (`#032517`) backgrounds to maintain ≥4.5:1 contrast.
- **Explicit Anti-Patterns:** No floating chat bubbles, cartoon avatars, 4-bar equalizers, generic horizontal progress bars, bookstore grids, discovery feeds, audiobook inputs, sparkle clichés, or purple AI gradients.
