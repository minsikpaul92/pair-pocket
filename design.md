# Apple HIG-Inspired Design Guide for PairPocket (design.md)

## 1. Core Principles
* **Minimalism & Clarity:** Minimize unnecessary decorations and borders. Use spacing, subtle shadows, and typography to establish visual hierarchy.
* **Consistent Cross-Platform Experience:** Guarantee the exact same UI across iOS, Android, and Desktop by using the 'Pretendard' web font.
* **Native Feel:** Utilize glassmorphism (blur effects) and smooth rounded corners (squircles) to mimic a native application.
* **Perfect Dark Mode:** Every component must fully support both light and dark modes using Tailwind's `dark:` variant.

## 2. Typography & Text Control
* **Primary Font:** Strictly use the **'Pretendard'** web font to prevent layout shifts and inconsistent line heights across different devices.
* **Tailwind Configuration:** `font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, Roboto, sans-serif;`
* **Text Overflow Management (Crucial):** To prevent UI breakage on smaller screens, apply the following Tailwind utility classes for single-line text areas (like transaction names or amounts):
  * `whitespace-nowrap`: Prevents text from wrapping to the next line.
  * `truncate`: Adds an ellipsis (...) when the text exceeds the container width.
* **Large Title (iOS Style Header):** Place a large, bold title at the top left of the page.
  * *Classes:* `text-3xl font-bold tracking-tight text-gray-900 dark:text-white`
* **Body Text:** Maintain adequate line height for readability.
  * *Classes:* `text-base text-gray-700 dark:text-gray-300`

## 3. Layout & Responsive Structure
* **Mobile Environment (`< md`):**
  * **Interface Style Preference (`pairpocket.navStyle`):** Users can switch between **Liquid Glass** (default) and **Classic** in **Settings -> App**.
  * **Liquid Glass mode (`glass`, default):** Floating Liquid-Glass capsules on the functional layer only (never content cards). The mobile header uses a scroll-edge gradient fade (`.glass-header-shell`) with paired floating glass pills (`.glass-chrome-pill`) for scope toggles and notification/settings actions (`44x44` targets). The mobile bottom bar is a floating pill (`.glass-nav-pill`) anchored above `max(0.75rem, env(safe-area-inset-bottom))` with `inset-x-3`, `max-w-md`, and a soft bottom scroll-edge fade (`.glass-bottom-edge`).
  * **Classic mode (`classic`):** Edge-to-edge docked translucent top header and docked bottom tab bar (`.glass-bar` with 1px top/bottom hairlines) while retaining press feedback, tactile dark-mode elevation, and `44pt` touch targets.
  * Each mobile tab slot is at least `48px` tall (`min-h-[48px]`) and `~68px` wide at `375px`, meeting Apple HIG `44pt` touch-target minimums.
  * Reserve vertical clearance via `--mobile-nav-clearance` (`calc(3.75rem + max(0.75rem, env(safe-area-inset-bottom)))` in `glass` mode; `calc(3.85rem + max(0.5rem, env(safe-area-inset-bottom)))` in `classic` mode). Main scroll padding, `FloatingActionStack`, the scan options popover, `Toaster`, `AppUpdateWatcher`, and `SubscriptionOffer` all anchor above `--mobile-nav-clearance` so nothing overlaps the bottom bar.
* **Tablet & Desktop Environment (`>= md`):**
  * Hide the mobile bottom bar and display a left Sidebar.
  * In **Liquid Glass mode (`glass`)**, the sidebar floats cleanly off the window edges (`inset-y-3 left-3 rounded-[20px]`, `.glass-sidebar` with `blur(28px) saturate(1.45)` and slightly higher surface opacity for rich list legibility) and the sticky header uses `.glass-header-shell` with separated `h-11` `.glass-chrome-pill` capsules for partner/country toggles and the trailing notification + theme utility capsule.
  * In **Classic mode (`classic`)**, both the desktop sidebar and header remain edge-to-edge docked `.glass-bar` panels (`border-r` / `border-b`).
  * Center the main content area with max-width and side padding to prevent it from stretching too far.

## 4. Core Component Styles

### A. Inset Grouped Lists
Group lists (like transaction histories or settings) inside rounded cards with side margins, rather than full-width lines.
* **Card Background (`.card-inset`):** `bg-white dark:bg-gray-800 rounded-card shadow-sm` (`16px` radius).
* **List Item Dividers:** Use very faint dividers between items, starting from the text alignment. 
  * *Classes:* `divide-y divide-gray-100 dark:divide-gray-700`

### B. Glassmorphism & Liquid-Glass Navigation
Liquid Glass is strictly reserved for the floating functional layer (floating desktop sidebar, header capsules, mobile bottom tab bar, FABs) and is never applied to content cards or list rows.
* **Classic Docked Bars (`.glass-bar`):** Translucent frosted backdrop (`bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-gray-200/50 dark:border-gray-800/50`).
* **Floating Desktop Sidebar (`.glass-sidebar`):** `rounded-[20px]` floating panel with `backdrop-filter: blur(28px) saturate(1.45)`, slightly higher opacity (`rgba(255,255,255,0.82)` to `0.76` in light mode; `rgba(26,31,42,0.82)` to `rgba(18,22,30,0.78)` in dark mode), 1px hairline border, top specular catchlight, and ambient shadow.
* **Floating Header & Mobile Nav Capsules (`.glass-nav-pill` & `.glass-chrome-pill`):** Capsule (`rounded-pill`) with `backdrop-filter: blur(24px) saturate(1.4)`, subtle tinted glass gradient (`rgba(255,255,255,0.80)` to `rgba(246,249,255,0.72)` in light mode; `rgba(31,41,55,0.78)` to `rgba(17,24,39,0.72)` in dark mode), crisp 1px specular top catchlight and perimeter hairline, and soft elevation shadow.
* **Sliding Selection Indicator (`.glass-nav-indicator`):** Frosted inner lens pill that glides between tabs on the compositor thread using `transform: translate3d(...)` and `--spring-slide` easing (pure CSS, zero JS measurement). Active tab text/icon uses `text-blue-600 dark:text-blue-300 font-semibold`; inactive tabs use `text-gray-600 dark:text-gray-400 font-medium`, keeping contrast above 4.5:1 in both themes.
* **Reduced Transparency, High Contrast & Forced Colors:**
  * `@media (prefers-reduced-transparency: reduce)` switches `.glass-bar`, `.glass-sidebar`, `.glass-nav-pill`, `.glass-chrome-pill`, `.glass-nav-indicator`, and `.glass-fab` to solid, high-contrast surfaces with `backdrop-filter: none`.
  * `@media (prefers-contrast: more)` reinforces borders to 2px with solid surfaces.
  * `@media (forced-colors: active)` draws explicit `CanvasText` / `Highlight` outlines on the floating sidebar, pills, and active indicator.

### C. Buttons, Inputs & Segmented Controls
Apply Apple-balanced squircle corners and tactile depth to interactive controls.
* **Primary Action Button (`.btn-primary` / `Button`):** Uses the signature tint color (System Blue), `rounded-control`, `.pressable`, and `.btn-raised`.
  * *Classes:* `pressable btn-raised border border-blue-600/20 dark:border-blue-400/25 bg-blue-500 hover:bg-blue-600 active:bg-blue-700 text-white font-semibold rounded-control px-4 py-2.5 min-h-12`
* **Tactile Dark-Mode Elevation (`.btn-raised` & `.seg-track` / `.seg-thumb`):**
  * Clickable buttons (`Button` default/secondary/outline, `Segmented`, `Dropdown` trigger) carry subtle `1px` hairline borders (`dark:border-white/[0.14]`), a top-edge specular sheen (`inset 0 1px 0 rgba(255,255,255,0.14)`), and soft drop shadow (`0 1px 3px rgba(0,0,0,0.45)`) so controls feel lifted off dark cards and depress cleanly on `:active`.
  * Inline segmented groups (`.seg-track` / `.seg-track-sm`) use a recessed dark well (`dark:bg-black/34` with `1px` `rgba(255,255,255,0.10)` border and inset shadow) paired with an elevated active thumb (`.seg-thumb`, `dark:bg-gray-700` with `1px` `rgba(255,255,255,0.15)` border and top catchlight).
* **Inputs:** No visible border in light mode (a transparent one keeps the size the same). In dark mode a text input gets a `dark:border-gray-600` border and a soft focus ring.
  * *Classes:* `bg-gray-50 dark:bg-gray-900 border border-transparent dark:border-gray-600 rounded-control px-4 py-2.5 min-h-12 focus:ring-2 focus:ring-blue-500`
* **Control height:** Form controls (`.input-field`, `Dropdown`, `Segmented`, `.btn-primary`, `Button size="lg"`) are 48px (`h-12` / `min-h-12`). Dense rows (`Dropdown size="sm"`, `Button size="sm"`, table-row inputs) are 36px (`h-9`). Tabs and chips have their own step. The Amount input in the settle/move modal keeps its large size.

### D. Corner Radius Tokens (Concentric Nesting)
All corner radii flow from CSS custom properties in `frontend/app/globals.css`, exposed in `frontend/tailwind.config.ts`, and registered in `frontend/lib/utils.ts` (`extendTailwindMerge`). Nested controls follow concentric curvature (`R_inner = R_outer - padding`):

| Token | Value | Tailwind Class | Usage |
| --- | --- | --- | --- |
| `--radius-control-sm` | `0.5rem` (`8px`) | `rounded-control-sm` | Dense controls (`sm` buttons/segmented/dropdowns), menu options, and thumbs inside `10px/2px` or `12px/4px` tracks |
| `--radius-track-sm` | `0.625rem` (`10px`) | `rounded-track-sm` | Compact inline segmented tracks (`.seg-track-sm`, `2px` padding -> `8px` thumb) |
| `--radius-control` | `0.75rem` (`12px`) | `rounded-control` | Standard buttons, `.input-field`, `Dropdown`, `Segmented`, standard tracks (`.seg-track`, `4px` padding -> `8px` thumb), sidebar nav items |
| `--radius-card` | `1rem` (`16px`) | `rounded-card` | `.card-inset` cards, popovers, toasts, update banner, floating callouts |
| `--radius-sheet` | `1.5rem` (`24px`) | `rounded-sheet` / `rounded-t-sheet` | Modal sheets and dialogs (`TransactionModal`, `SubscriptionRegisterModal`, `AccountRegisterModal`, `InviteModal`, `BudgetQuickModal`, scan queue sheet) |
| `--radius-pill` | `9999px` | `rounded-pill` | Floating Liquid-Glass mobile nav & header capsules, sliding tab indicator, FABs, capsule badges |

### E. Press Feedback, Motion & Scrollbars
* **Shared Press Class (`.pressable`):** Wired into `Button`, `.btn-primary`, `Segmented`, `Dropdown` trigger, inline segmented tabs, and both mobile and desktop navigation items. On press (`:active` when enabled), controls scale to `0.96` in `90ms`, then release with a crisp spring recovery (`220ms`, `--spring-press` with `cubic-bezier(0.34, 1.4, 0.64, 1)` fallback).
* **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):** Disables press scaling (`transform: none`) and indicator sliding transitions (`transition: none`) while preserving color and background state feedback. Loading spinners (`animate-spin`) and skeleton pulses continue running.
* **Dark-Mode Scrollbars:** `.dark` sets `color-scheme: dark` and subtle translucent scrollbar thumbs so horizontal scroll containers never render bright white tracks in dark mode.

## 5. PWA (Progressive Web App) Meta Tags
Include these tags in the HTML `<head>` to ensure a native-like full-screen experience on mobile devices.
* `<meta name="apple-mobile-web-app-capable" content="yes" />`
* `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`
* `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />` (Pinch-to-zoom stays available; never set `maximum-scale` or `user-scalable=no`)
* **Inputs are at least 16px on mobile.** iOS zooms in when a field under 16px gets focus, so every input, textarea and select uses `text-base` below `sm` and may drop to its denser size above it (for example `text-base sm:text-sm`). `.input-field` does this by default.

## 6. Color Palette
* **App Background:** `bg-gray-50 dark:bg-black`
* **Surface (Cards/Modals):** `bg-white dark:bg-gray-900`
* **Primary Accent:** `text-blue-500` (Apple System Blue)
* **Destructive/Warning:** `text-red-500` (Apple System Red)
* **Text Hierarchy:** Primary text is `text-gray-900 dark:text-white`. Secondary text (captions, form labels, timestamps, inactive tabs, meaningful icons, placeholders) is `text-gray-500 dark:text-gray-400`, which keeps at least 4.5:1 on white, gray-50, gray-800 and gray-900. Do not use `text-gray-400` or lighter for text in light mode, or `dark:text-gray-500` or darker in dark mode. Hover states go one step darker in light mode (`hover:text-gray-700`) and one step lighter in dark mode. Only disabled controls may be lighter.
* **Chart Colors:** Category colors come from the mid-tone set in `components/DashboardAnalytics.tsx`. Every chart color must reach at least 3:1 against both white and the gray-800/900 dark cards, and neighboring series must stay easy to tell apart. Do not add white, near-white or near-black swatches.
* **Currency Distinction (Optional):** Use subtle visual cues (like different soft background tints or icons) to differentiate CAD and KRW transactions.