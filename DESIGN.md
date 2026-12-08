---
name: BIS Design System
description: Plain, exact and printable like a result sheet; black, brown and white with gold marking what matters. The public site is editorial: bold uppercase section titles over a black rule, photo cards and joined sheets of cells.
colors:
  black: "#0e0c0a"
  white: "#ffffff"
  neutral-50: "#f7f6f5"
  neutral-100: "#efedeb"
  neutral-200: "#e2dfdc"
  neutral-300: "#cfcac5"
  neutral-500: "#7a736c"
  neutral-600: "#5c564f"
  neutral-700: "#433e39"
  neutral-900: "#171412"
  brown-50: "#f6f1ec"
  brown-100: "#e8dccf"
  brown-800: "#3b2819"
  brown-900: "#2b1d14"
  brown-950: "#1c130d"
  gold-50: "#fff8e1"
  gold-100: "#fdedb5"
  gold-300: "#f0c84f"
  gold-400: "#e4b22e"
  gold-500: "#c99a1b"
  gold-700: "#7f5e0d"
  success: "#2f7d4e"
  success-soft: "#e3f1e9"
  warning: "#b85c0a"
  warning-soft: "#fcebd9"
  danger: "#b3261e"
  danger-hover: "#9a1f19"
  danger-soft: "#fbe4e2"
typography:
  display:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "clamp(1.625rem, 1.3rem + 1vw, 2.25rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.08em"
  section-title:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "clamp(1.25rem, 1rem + 1.1vw, 1.75rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.gold-400}"
    textColor: "{colors.black}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.gold-300}"
  button-primary-active:
    backgroundColor: "{colors.gold-500}"
  button-primary-xl:
    height: "64px"
    padding: "0 32px"
    typography: "{typography.title}"
  button-secondary:
    textColor: "{colors.neutral-900}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 20px"
  button-secondary-hover:
    backgroundColor: "{colors.neutral-50}"
  button-ghost:
    textColor: "{colors.neutral-700}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 16px"
  button-ghost-hover:
    backgroundColor: "{colors.neutral-100}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.white}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 16px"
  button-danger-hover:
    backgroundColor: "{colors.danger-hover}"
  input:
    backgroundColor: "{colors.neutral-50}"
    textColor: "{colors.neutral-900}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 14px"
  card:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.lg}"
    padding: "20px"
  badge:
    textColor: "{colors.neutral-600}"
    typography: "{typography.small}"
  table-header:
    backgroundColor: "{colors.white}"
    textColor: "{colors.neutral-600}"
    typography: "{typography.small}"
    padding: "12px 16px 12px 0"
  table-row-highlight:
    backgroundColor: "{colors.gold-50}"
  dialog:
    backgroundColor: "{colors.white}"
    textColor: "{colors.neutral-900}"
    rounded: "{rounded.lg}"
    padding: "24px"
  toast:
    backgroundColor: "{colors.brown-950}"
    textColor: "{colors.white}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
---

# Design System: BIS

## Overview

**Creative North Star: "The Result Sheet"**

BIS looks like the paper it replaces: the printed "Qualified Solos for the final" sheet, with its heavy header band, hairline rules and columns of back numbers. Numbers come first. Counts, cutoffs, ties and placings are shown plainly and are never hidden behind decoration. The system is flat, exact and printable, so the same screen can be glanced at on an adjudicator's phone, read across a scrutineer's laptop, or projected for a crowd.

Black, brown and white carry the structure. Gold is the one voice: it marks the single action that matters, the active tab, an approved or highlighted row. Its rarity is the point. Controls are precise and sturdy: clear edges, confident sizes, nothing ornamental, so a wrong tap is hard to make and a wrong value is easy to spot.

The public site (home, competitions, rankings) carries the same system in a more editorial voice: a black hero and footer around a white page, uppercase section titles over a 1px black rule, and large type for the figures that matter (a day number, a count). Gold appears on the hover and on one call-to-action cell, never as a wash.

No role has a priority layout. Every screen works from 375px phones to a 1920px venue screen, and each role's sizes are tuned for its own device.

**Key Characteristics:**
- Flat surfaces with hairline borders; one shadow, reserved for overlays.
- Mono type for numbers and data, sans for everything else.
- One gold action per screen.
- Status colors only for payment, round and connection state.
- Works offline: all fonts and assets are bundled.

## Colors

A warm-black and white base, brown for dark and secondary surfaces, and gold as the single accent. Neutrals carry a faint brown tint so they sit with the brown without turning beige.

### Primary
- **Podium Gold** (#e4b22e, `gold-400`): Primary button fill and the main call to action. Always carries Ink Black text. Hover Pale Gold (#f0c84f, `gold-300`), pressed Aged Gold (#c99a1b, `gold-500`).
- **Brass Text** (#7f5e0d, `gold-700`): Gold used as text on white, such as a status word. Never use a gold fill as text on white.
- **Winner Tint** (#fff8e1, `gold-50`) and **Gold Wash** (#fdedb5, `gold-100`): highlighted table rows (ties at a recall cutoff).
- **Focus Gold** (#c99a1b, `gold-500`): the 2px focus ring on every focusable element.

### Secondary
- **Espresso** (#2b1d14, `brown-900`): dark surfaces and the toast ground.
- **Deep Roast** (#1c130d, `brown-950`): toasts, the venue screen and navigation grounds.
- **Cocoa Line** (#3b2819, `brown-800`): secondary button border.
- **Brown Mist** (#f6f1ec, `brown-50`) and **Brown Fog** (#e8dccf, `brown-100`): secondary button hover and pressed fills.

### Neutral
- **Ink Black** (#0e0c0a, `black`): text on gold, the darkest ground.
- **Charcoal Brown** (#171412, `neutral-900`): body text.
- **Slate Taupe** (#433e39, `neutral-700`), **Muted Taupe** (#5c564f, `neutral-600`): secondary text, table header text.
- **Quiet Stone** (#7a736c, `neutral-500`): disabled text and the smallest captions.
- **Hairline** (#e2dfdc, `neutral-200`): borders on cards and tables. **Soft Rule** (#cfcac5, `neutral-300`): input borders. **Table Bone** (#f7f6f5, `neutral-50`), **Pale Stone** (#efedeb, `neutral-100`): sticky table header, hover and ghost fills.
- **White** (#ffffff): page and surface ground.

### Status
- **Confirm Green** (#2f7d4e) on **Green Wash** (#e3f1e9): approved, submitted.
- **Caution Orange** (#b85c0a) on **Orange Wash** (#fcebd9): offline, warning. Kept clearly apart from gold.
- **Alert Red** (#b3261e) on **Red Wash** (#fbe4e2): rejected, errors, destructive actions.

### Named Rules
**The One Voice Rule.** Gold marks one thing at a time: the primary action, the active tab, or a highlighted row. If two golds compete on a screen, one is wrong. On the public site the one call-to-action may be a full gold cell (How to join), and a card's hover may turn its arrow and border gold.

**The Hover Rule.** Hover is quiet and light: an arrow that turns gold and rotates 45°, a gold border, a pale Winner Tint, or a photo going from black and white to colour. Never fill a row or card solid black on hover, never blur, and never use a gradient wash behind text.

**The Black-on-Gold Rule.** Gold fills always carry Ink Black text, never white. Gold text on white uses Brass Text (`gold-700`).

**The Status Only Rule.** Green, orange and red mean state (payment, round, connection, error). They are never decoration.

## Typography

**Display Font:** Manrope Variable (with system-ui, sans-serif)
**Body Font:** Manrope Variable
**Label/Mono Font:** JetBrains Mono Variable (with ui-monospace, monospace)

**Character:** Manrope is clear and geometric, readable at phone size and on a projector. JetBrains Mono gives numbers an even rhythm and the metadata a printed-sheet feel.

### Hierarchy
- **Display** (600, fluid 1.375rem to 1.625rem, 1.2, -0.02em): page titles.
- **Title** (600, 1rem, 1.4, -0.01em): section headings and dialog titles.
- **Body** (400, 0.875rem, 1.55): paragraphs and form text. Keep lines near 65ch.
- **Small** (500 to 600, 0.75rem, 1.5): table cells, field labels, hints, tabs, buttons. Table headers use 0.6875rem. Do not enlarge this scale; type was reduced twice on request.
- **Label** (mono, 500, 0.75rem, 0.08em): short data labels only. Numbers in tables and meta lines use mono with `tabular-nums`.
- **Section title** (700, fluid 1.25rem to 1.75rem, 1, -0.02em, uppercase): public-page section titles ("Upcoming events", "On the floor"), always over a 1px black rule. Keep these small; titles at 3rem and above were rejected as too big.
- **Figure** (600, 2rem to 3rem, 0.85, -0.05em, tabular): one large number per card, such as the day of a competition or a count on the floor.

### Named Rules
**The No Costume Rule.** Mono is for numbers and data, not for decoration. Short uppercase mono is allowed only for data: a date (`DEC 2026`), a status, a place, a count label, a footer column title. It never sits above a heading as an eyebrow, and never serves as a badge. No label sits above a heading; the heading carries itself.

**The Mono Numbers Rule.** Back numbers, X counts, placings, prices and event numbers are always mono and tabular so columns line up.

## Layout

Fluid and mobile-first. Pages are a single column that opens into a wider content area on laptops, with generous padding (16px on phones). Spacing runs on the 4px Tailwind scale, with 16px and 24px as the common steps. Tables scroll inside their own container and never push the page sideways. Roles differ in density, not in structure: adjudicator screens use large targets (at least 56px), staff screens use dense readable tables, the venue screen scales type up for 1920px and distance.

### Phones and tablets

- **Breakpoint.** "Mobile and tablet" means below `lg` (1024px); laptop layouts start at `lg`. Text steps up one notch below 640px (body 15px, small 13px, smallest 12px, titles 17px) by overriding the text tokens in `index.css`; components never set their own mobile sizes.
- **Staff and admin.** A sticky black header with the logo on the left and a hamburger on the right. The menu is a right drawer with the account link, the grouped sections (a gold left border marks the current one) and Sign out. The connection shows in the header only when the server cannot be reached ("Offline"); a healthy connection is not announced.
- **Public site.** The same black header with a hamburger on the right. The drawer carries the site links and, for a signed-out visitor, a Sign in button. There is no Sign in button in the bar itself below `lg`.
- **Athlete, coach and team pages.** The account links become a black strip, fixed under the navbar, scrolling sideways if needed. From `lg` they are the fixed left sidebar. Page content clears the strip with top padding.
- **Menus and bells.** The account menu and the notification panel open full width under the navbar on phones and as a dropdown from `sm` up.
- **Filters.** A toolbar lays its filters out in one row: they share the width equally, and a single filter takes the full width. The page's buttons go on their own row below the filters at their natural width, never stretched. On wider screens the buttons sit at the far right of the filter row.
- **Hero.** Below `lg` the home hero and the navbar together fill 85% of the screen height (small-viewport units, so a phone's address bar does not change it). The photo is anchored to the top and set a little below the navbar so the dancers' heads are clear of it.

### Motion and behaviour

- **Every new page, and every reload, starts at the top.** Changing only a query or filter on the same page does not scroll.
- **Drawers slide in from the right and slide out; dialogs fade and rise in and fade out; their backdrops fade.** Links, buttons, inputs and tabs ease their colours over 160ms. `prefers-reduced-motion` removes all of it.
- **Anything that can be clicked shows the pointer cursor** (links, enabled buttons, tabs, selects, menu items, checkboxes); disabled controls show "not allowed".
- **Loading is a skeleton, never a spinner or a blank.** Tables show skeleton rows; lists and forms use `SkeletonList`; the first paint before the session is known is a static skeleton in `index.html`.

## Elevation & Depth

Flat by default. Depth comes from hairline borders and tonal fills (Table Bone, Pale Stone), not shadows. The only shadow is the overlay shadow, used on dialogs and toasts.

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 12px 32px -8px rgb(14 12 10 / 0.35)`): dialogs and toasts only. Dialog backdrop is 60% black.

### Named Rules
**The Flat-By-Default Rule.** Cards, tables and inputs never carry a shadow.

## Shapes

Gently squared. Small elements (badges) use 4px, controls 8px, containers 12px. Borders are 1px hairlines. Status dots are the only circles. There are no pill shapes and no decorative clipping.

## Components

### Buttons
- **Shape:** 8px radius, semibold, 40px tall by default (32 small, 44 large, 64 extra large with 24px labels for adjudicator phones).
- **Primary:** Podium Gold fill with Ink Black text, `0 16px` padding. Hover Pale Gold, pressed Aged Gold.
- **Secondary:** 1px Soft Rule border with Charcoal Brown text; hover fills Table Bone.
- **Ghost:** Slate Taupe text; hover fills Pale Stone.
- **Danger:** Alert Red fill with white text; hover `#9a1f19`.
- **Disabled:** 40% opacity, no pointer.

### Inputs / Fields
- **Style:** Table Bone fill, 1px Soft Rule border, 8px radius, 40px tall. A visible label always sits above; a placeholder never replaces it.
- **Focus:** fill turns white, border shifts to Charcoal Brown and the gold focus ring appears.
- **Error:** Alert Red border with the message below in red (role alert). Hints use Muted Taupe.
- **Disabled:** Pale Stone fill.

### Cards / Containers
- **Corner Style:** 12px. **Background:** white. **Border:** 1px Hairline. **Shadow:** none. **Padding:** 20px. Never nest a card inside a card.

### Tables
- A plain contained surface: 1px Hairline border, 12px radius, a white header with small muted labels over a hairline, hairline rules between rows and a soft hover. Names read at full strength, supporting columns (venue, username) in Muted Taupe. Numbers are mono and right-aligned. No date tiles, chips or other decoration on rows. Highlight rows with Winner Tint (ties at the cutoff). Loading shows skeleton rows of the same shape; empty shows the empty state.
- **Every table and list paginates, at most 10 rows a page, with the pager always shown.** The footer reads "Showing 1–10 of 33" on the left and the pager on the right; it returns to page 1 when a filter or search changes.
- **Row actions** are icon buttons (edit, delete, and others such as reset password), 32px, muted until hovered; delete turns Alert Red. Rows are not clickable except where a row opens a read-only view (Payments drawer, Rankings); editing is only through the edit icon.

### Status
- A dot and a word in the status color, no fill and no pill. Tones: neutral, gold, success, warning, danger. Never stack more than a few in one row.

### Tabs
- Underline style: active tab has a 2px gold underline and Charcoal text; inactive text is Muted Taupe. An optional count follows the label in small muted mono. Arrow keys move selection. A large variant (56px tall) serves adjudicator phones.

### Dialog
- Built on Radix Dialog (focus trap, scroll lock, Esc, portal). 12px radius, max 28 to 32rem wide, hidden scrollbar, plain 50% black backdrop with no blur. A title and one-line description with a close button at the top-right, the form below, and the actions in a Table Bone footer bar under a hairline, right-aligned. Creating and editing a record (competition, staff account, adjudicator) happens in this modal on the list page, never on a separate page.

### Drawer
- Off-canvas panel from the right edge (max 36rem, full width on phones), built on Radix Dialog like Dialog, with the same plain 50% black backdrop. Title and status under it, close button top-right, hidden-scrollbar body, and a footer bar pinned to the bottom for decisions (Payments: Reject and Approve). Opens from a table row click; the table stays the list.

### Toast
- Built on Sonner, styled with project tokens: Deep Roast fill with white text, top-centred on every screen size, 4s. `toast.success` turns the fill green and `toast.error` red.

### Staff sidebar
- From laptop width, fixed to the viewport (the page never scrolls it): 15rem, collapsible to a 4.5rem icon rail, remembered on the device. The surface is flat Table Bone with hairline rules, no cards. The logo is centred at the top with the collapse button at its top-right (above the logo in the collapsed rail). Between two hairlines under it, the signed-in person: initials avatar on the left, name over role on the right. Each section has a Lucide icon (18px, 1.75 stroke) and a label. The current section is a white row with a hairline border and a gold icon; the rest are Muted Taupe with a soft hover. Collapsed, labels stay in the page for screen readers and a dark tooltip shows beside the icon on hover and focus. Under a hairline at the bottom: the connection status as a plain dot and word (Confirm Green online, Caution Orange offline) and Sign out in Alert Red. On laptops there is no top bar; those controls live in the sidebar. Below laptop width the sidebar is replaced by the black mobile header and its right-hand drawer (see Phones and tablets).

### Filters
- Filters are selects with a visible label, not button groups, and their options carry no counts. A list's toolbar reads left to right: search, the select filters, then the page's primary action pushed to the far right of the same row, level with the inputs. The two-option view switch on the adjudicators page is the only toggle-button group left (36px, 8px radius, the chosen option fills Charcoal Brown); gold stays reserved for the one primary action. On phones the filters share one row and the buttons wrap below them (see Phones and tablets).

### Pagination
- A circular pager: a round bordered arrow, the page numbers as round buttons with the current page filled Charcoal Brown, then the next arrow. Long runs collapse with an ellipsis around the current page. On phones it reads "Page 2 of 6" between the two arrows.

### Avatars
- Overlapping initials circles for a solo dancer or a couple (36px; 56px on a profile), tinted Brown Mist and Pale Stone with a white ring. An athlete, coach or team can add a square picture to their account; it replaces the initials where it is shown.

### Ranking rows
- Rank in mono (top three at full strength, the rest muted), competitor with their team underneath, then competitions and points right-aligned in mono. Equal points share a rank and the next rank is skipped. Whole rows open the competitor's page.

### Page header
- Display title, optional description, actions on the right. No label above the title.

### Dark panel (the screen's status box)
The black box at the top of the Live board, Rounds, Heats, Recall, the adjudicator mark sheet and the public program's "On the floor" panel. One shared component (`DarkPanel`) so every screen matches.
- **Surface:** brown-950 (black on the public program), 12px radius, a 1px white-at-10% edge. Behind the content sit soft silver orbs under a sheet of smoked glass (a dark scrim with a heavy blur), kept dim so the panel still reads as dark.
- **Blocks on it** (the submitted count, the adjudicator list, the heat bars, the Rounds figures) are frosted: white at 6% fill, a 1px white-at-10% border and a light inner edge along the top. Rows inside a block are split by hairlines.
- **Padding and type shrink on phones** (16px padding, 30px title) and grow from `sm` and `lg`. Status is a dot and a word at the top.
- This is the one place glass is allowed. Everything else stays flat.

### Pop-up notification
- A hairline card with a gold left edge, a bold title and a grey detail line; the X sits in the top-right corner. Hovering anywhere on it, X included, turns it a pale solid gold (never transparent). It chimes once as it arrives.
- Bottom-right on laptops and full width across the top on phones and tablets. After 9 seconds, or on dismiss or click, it fades out while sliding to the right on laptops and upward on phones and tablets.
- Shown to every role except the adjudicator and compere. Athletes, coaches and teams see what is saved in their notifications; staff see live alerts that are not kept.

### Member ID card
- ID-1 size (85.6 × 54 mm), drawn in mm so the screen preview, the PDF and the print match. Front: a black band with the logo and the role (ATHLETE or COACH) in white; then the photo, the name, data rows with small mono labels (an athlete's coach included), and under a 1px black rule the ID number large in mono with the valid-until date. Back: a thin black band, the QR code, "Check this card" with the check address (typed by hand when the code cannot be scanned), a signature line and a return note. The card says BOSS. On the ID card page a side opens large on its own over a dark backdrop (no dialog frame); a click turns it over.
- Following WDSF, no address, phone or email is printed. The QR opens `/verify/<ID>`, which shows the name, team and status; the photo appears only with the card's own code.
- On the A4 sheet the corners are square with dashed cut lines, four cards to a page, centred, each back 4 mm under its front; printed on one side, cut out and laminated back to back.

### Public site
These apply to the public pages only. They reuse the tokens above; nothing here introduces a colour.

- **Hero:** black, edge to edge, flush under the navbar (85% of the screen height with the navbar on phones and tablets). A plain headline and one short paragraph on the left; the dance photo fades in from the right with a mask. No gradient glow, no marquee, no logo art.
- **Section head:** Section title over a 1px Charcoal rule, with the link ("All events →") at the right in small semibold with a 2px gold underline. Sections are separated by generous space, not boxes.
- **Photo card (upcoming events):** 8px radius, 4:5 on laptop and square on phones, 24px gap. The photo fills the card in black and white and goes to colour with a slow zoom on hover. A dark scrim under the text only. The day is a Figure in white, the month and year small mono (white, gold on hover), a countdown ("In 34 days") top right, the name and venue at the foot. Each card shows its own competition's photo: the form for a competition requires one (cropped to a 4:5 portrait on upload), and a competition made before that requirement shows the shared dance photo until a photo is added. A "Register" bar (full width, Podium Gold, Ink Black text, arrow rotating on hover) slides up from the bottom edge on hover while the name moves up; below laptop width it is not shown at all, and the photo is in colour from the start. Use photos only where a real one exists.
- **Joined sheet (How to join):** cells share 1px Hairline borders in one grid, like a result sheet. Each step has a small gold mono number, a title and a grey line; the fourth cell is solid Podium Gold and is the call to action. Titles line up across the row.
- **Competition panel (On the floor):** a black header band with the competition name (1.25rem), date and venue, the gold action and a "Program" link, over a light body. The live round shows a status dot, event and round in small gold mono, the dance in large type, and three Figures (Dancing, Heats, Recalled) at the right.
- **Disciplines:** one row per discipline: its name and event counts on the left, the dances as a run of large type with small gold numbers on the right.
- **Footer:** black, a larger logo, column titles in small gold mono caps, links in white at 70% that turn gold on hover, a hairline and a bottom bar with the copyright and "Integrity | Precision | Excellence".

## Do's and Don'ts

### Do:
- **Do** use one gold primary action per screen.
- **Do** put black text on every gold fill.
- **Do** set numbers in mono with tabular figures.
- **Do** give every field a visible label.
- **Do** give every screen empty, loading (skeleton matching the final layout) and error states.
- **Do** keep touch targets at 56px or more for adjudicators.
- **Do** keep motion short and honour `prefers-reduced-motion`.
- **Do** hide scrollbars inside dialogs, tables and tab strips while content still scrolls.
- **Do** check a change at 390px and 1280px, and at tablet width, before calling it done.
- **Do** keep buttons and pills on one line (no text wrapping inside a button or a badge).

### Don't:
- **Don't** use gold as text on white; use `gold-700`.
- **Don't** add shadows to cards, tables or inputs.
- **Don't** nest cards inside cards or wrap every item in a card; rule content with hairlines instead.
- **Don't** put an eyebrow or kicker above a heading, or set mono uppercase as decoration.
- **Don't** use green, orange or red as decoration.
- **Don't** use placeholder text in place of a label.
- **Don't** use low-contrast text or a beige palette.
- **Don't** load fonts or assets from a CDN; BIS must work offline.
- **Don't** say "judge"; say "adjudicator".
- **Don't** use blur, frosted glass or a gradient as decoration. The exceptions are a scrim behind text on a photo, the dim and blur behind a dialog or drawer, a subtle blur on the navbar once the page scrolls, and the Dark panel above, which is a deliberate glass surface for the live status boxes only.
- **Don't** fill a card or row solid black on hover.
- **Don't** set a section title larger than the Section title size, or a day or count larger than a Figure.
- **Don't** reach for the stock layouts: a numbered timeline with a connecting line, three equal icon-and-text columns, a centred band of steps, pastel-tinted cards, a pin icon on every row.
- **Don't** repeat one photo with different crops to look varied.
