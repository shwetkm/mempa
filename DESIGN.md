---
name: "mempa — Warm & Curious (Direction A)"
description: "A warm, expressive, curiosity-driven personal reading and knowledge companion anchored in forest green with muted coral, butter yellow, and periwinkle Thought Trail accents."
---

## Overview

mempa (Memory Personal Assistant) is a welcoming space for intellectual curiosity—helping people read deeply, remember meaningful ideas, and connect knowledge across books, articles, and research papers.

Direction A (**Warm & Curious**) pairs friendly contemporary sans-serif typography (**Plus Jakarta Sans**) with selective serif warmth (**Newsreader**) for actual reading passages and quotations. Its signature motif—**The Thought Trail** (`Passage → Highlight → Idea → Reflection → Connection`)—uses subtle organic lines and color-coded nodes (coral, butter yellow, periwinkle, forest green) to make thinking visible without feeling corporate, academic, or gamified.

### Do's and Don'ts

- **Do** use warm white paper (`#FDFBF7`) and soft earthy neutrals (`#F4F0E6`) with expressive accent colors to distinguish highlights, memory reflections, and AI connections.
- **Do** use **Plus Jakarta Sans** for all UI, navigation, and headings, reserving **Newsreader** strictly for long-form reading passages and literary quotes.
- **Do** use **The Thought Trail** (subtle organic SVG paths and colored nodes) to link passages, notes, and cross-source ideas.
- **Don't** use repeated identical card grids, excessive pill buttons, nested rounded containers, or statistics-heavy dashboards.
- **Don't** make every component forest green—balance forest green with muted coral, butter yellow, and periwinkle.

## Colors

```yaml
colors:
  light:
    primary: "#1B4332"
    on-primary: "#FFFFFF"
    primary-container: "#2D5A45"
    on-primary-container: "#F2FBF5"
    secondary: "#B84A39"
    on-secondary: "#FFFFFF"
    secondary-container: "#FCEAE6"
    on-secondary-container: "#5C1E14"
    tertiary: "#435399"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#EAEFFF"
    on-tertiary-container: "#1E2959"
    butter: "#F5D97E"
    on-butter: "#3D2E05"
    butter-container: "#FDF6DC"
    on-butter-container: "#4A3908"
    background: "#FDFBF7"
    on-background: "#1F2421"
    surface: "#FDFBF7"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5F1E8"
    surface-container: "#ECE6D9"
    surface-container-high: "#E3DDD0"
    on-surface: "#1F2421"
    on-surface-variant: "#4F5450"
    outline: "#757872"
    outline-variant: "#DDD7C9"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
  dark:
    primary: "#9FD1B7"
    on-primary: "#0E291D"
    background: "#161816"
    on-background: "#EAE6DC"
    surface: "#161816"
    surface-container-low: "#1F221E"
    surface-container: "#272B26"
    on-surface: "#EAE6DC"
    on-surface-variant: "#B9BEB9"
    outline-variant: "#3B403B"
```

## Typography

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 42px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  reading-lg:
    fontFamily: "Newsreader"
    fontSize: 21px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: 0px
  reading-md:
    fontFamily: "Newsreader"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 29px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.5px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.1px
```

## Layout & Spacing

Asymmetric studio compositions on a `1200px` max-width canvas with intentional breathing room, `1px` warm dividers, and organic Thought Trail connectors.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Warm tonal surface shifts (`surface` → `surface-container-low` → `butter-container` / `secondary-container` / `tertiary-container`) with subtle tactile paper shadows on book covers only.

## Shapes

Friendly, contemporary corners (`8px`–`12px` for soft studio containers, `4px` for book covers) without excessive pill clutter.

```yaml
rounded:
  none: 0px
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

```yaml
motion:
  state-change:
    duration: 140ms
    delay: 0ms
    timingFunction: ease-out
```

## Indic & Multilingual Typography

Indic scripts require script-specific font families and generous line heights (`1.65`–`1.75`) so matras, conjuncts, and ascenders/descenders breathe naturally alongside **Plus Jakarta Sans** and **Newsreader**. Never force Indic scripts into tight Latin line-height metrics.

```yaml
indic-typography:
  devanagari:
    fontFamily: "Noto Sans Devanagari, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.75
    lineHeightDisplay: 1.55
  kannada:
    fontFamily: "Noto Sans Kannada, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.75
    lineHeightDisplay: 1.55
  tamil:
    fontFamily: "Noto Sans Tamil, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.75
    lineHeightDisplay: 1.55
  telugu:
    fontFamily: "Noto Sans Telugu, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.75
  bengali:
    fontFamily: "Noto Sans Bengali, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.70
  malayalam:
    fontFamily: "Noto Sans Malayalam, Plus Jakarta Sans, sans-serif"
    lineHeightBody: 1.75
```

- **Code-mixed text**: Preserve key English technical terms inline in **Plus Jakarta Sans** (`font-medium` / `font-semibold`) inside Indic sentences so concepts remain scannable and accurate.

## Voice & Content Strategy

Warm, curious, and conversational—inviting exploration rather than tracking productivity.

- **AI Visual Signature**: Use the **Organic Thread Mark** (two nodes joined by a subtle arc in `#435399` periwinkle and `#B84A39` coral / `#1B4332` forest green). Never use robot mascots, sparkle icons, or glowing gradients.
- **Five Conversational Moments**: Distinguish **Thought worth keeping** (left coral rule), **Something connects** (periwinkle bridge), **One for you to consider** (open question), **A little nudge** (butter yellow, zero urgency), and **A different perspective** (hairline counterpoint).
