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
  * Display a floating Liquid-Glass Bottom Tab Pill (`.glass-nav-pill`) anchored above `max(0.75rem, env(safe-area-inset-bottom))` with `inset-x-3` and `max-w-md` centered horizontally.
  * Each tab slot is at least `48px` tall (`min-h-[48px]`) and `~68px` wide at `375px`, meeting Apple HIG `44pt` touch-target minimums.
  * Reserve vertical clearance via `--mobile-nav-clearance` (`calc(3.75rem + max(0.75rem, env(safe-area-inset-bottom)))`). Main scroll padding, the FAB stack (`FloatingActionStack`), scan options popover, toasts (`Toaster`), update banner (`AppUpdateWatcher`), and `SubscriptionOffer` all anchor above `--mobile-nav-clearance` so nothing overlaps the floating pill.
* **Tablet & Desktop Environment (`>= md`):**
  * Hide the Bottom Tab Pill and display a fixed Sidebar on the left (similar to macOS Finder or iPad Settings).
  * Center the main content area with max-width and side padding to prevent it from stretching too far.

## 4. Core Component Styles

### A. Inset Grouped Lists
Group lists (like transaction histories or settings) inside rounded cards with side margins, rather than full-width lines.
* **Card Background (`.card-inset`):** `bg-white dark:bg-gray-800 rounded-card shadow-sm` (`20px` radius).
* **List Item Dividers:** Use very faint dividers between items, starting from the text alignment. 
  * *Classes:* `divide-y divide-gray-100 dark:divide-gray-700`

### B. Glassmorphism & Liquid-Glass Navigation
* **Top Header & Desktop Sidebar (`.glass-bar`):** Translucent frosted backdrop (`bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-gray-200/50 dark:border-gray-800/50`).
* **Floating Mobile Bottom Bar (`.glass-nav-pill`):** Capsule (`rounded-pill`) with `backdrop-filter: blur(24px) saturate(180%)`, subtle tinted glass gradient (`rgba(255,255,255,0.80)` to `rgba(246,249,255,0.72)` in light mode; `rgba(31,41,55,0.78)` to `rgba(17,24,39,0.72)` in dark mode), crisp 1px specular top catchlight and perimeter hairline, and soft elevation shadow.
* **Sliding Selection Indicator (`.glass-nav-indicator`):** Frosted inner lens pill that glides between tabs on the compositor thread using `transform: translate3d(...)` and `--spring-slide` easing (pure CSS, zero JS measurement). Active tab text/icon uses `text-blue-600 dark:text-blue-300 font-semibold`; inactive tabs use `text-gray-600 dark:text-gray-400 font-medium`, keeping contrast above 4.5:1 in both themes.
* **Reduced Transparency, High Contrast & Forced Colors:**
  * `@media (prefers-reduced-transparency: reduce)` switches `.glass-bar`, `.glass-nav-pill`, `.glass-nav-indicator`, and `.glass-fab` to solid, high-contrast surfaces with `backdrop-filter: none`.
  * `@media (prefers-contrast: more)` reinforces borders to 2px with solid surfaces.
  * `@media (forced-colors: active)` draws explicit `CanvasText` / `Highlight` outlines on the floating pill and active indicator.

### C. Buttons, Inputs & Squircles
Apply smooth, rounded corners to all interactive elements.
* **Primary Action Button (`.btn-primary` / `Button`):** Uses the signature tint color (System Blue), `rounded-control`, and `.pressable`.
  * *Classes:* `pressable bg-blue-500 hover:bg-blue-600 active:bg-blue-700 text-white font-semibold rounded-control px-4 py-2.5 min-h-12`
* **Inputs & Selects:** No visible border in light mode (a transparent one keeps the size the same). In dark mode a text input sits on the same color as the sheet behind it, so it gets a light `dark:border-gray-600` border. `Dropdown`, `Segmented` and buttons use a different fill, so they have no dark border (`Dropdown` and `Segmented` keep `border-gray-200` in light mode). Add a border only where the edge cannot be seen. Add a soft focus ring.
  * *Classes:* `bg-gray-50 dark:bg-gray-900 border border-transparent dark:border-gray-600 rounded-control px-4 py-2.5 min-h-12 focus:ring-2 focus:ring-blue-500`
* **Control height:** Form controls (`.input-field`, `Dropdown`, `Segmented`, `.btn-primary`, `Button size="lg"`) are 48px (`h-12` / `min-h-12`). Dense rows (`Dropdown size="sm"`, `Button size="sm"`, table-row inputs) are 36px (`h-9`). Tabs and chips have their own step. The Amount input in the settle/move modal keeps its large size.

### D. Corner Radius Tokens
All corner radii flow from CSS custom properties in `frontend/app/globals.css` and are exposed in `frontend/tailwind.config.ts` (and registered in `frontend/lib/utils.ts` for `tailwind-merge`):

| Token | Value | Tailwind Class | Usage |
| --- | --- | --- | --- |
| `--radius-control-sm` | `0.75rem` (`12px`) | `rounded-control-sm` | Dense controls (`sm` buttons, `sm` segmented, `sm` dropdowns, menu options) |
| `--radius-control` | `1rem` (`16px`) | `rounded-control` | Standard buttons, `.input-field`, `Dropdown`, `Segmented`, sidebar nav items |
| `--radius-card` | `1.25rem` (`20px`) | `rounded-card` | `.card-inset` cards, popovers, toasts, update banner, floating callouts |
| `--radius-sheet` | `1.75rem` (`28px`) | `rounded-sheet` / `rounded-t-sheet` | Modal sheets and dialogs (`TransactionModal`, `SubscriptionRegisterModal`, `AccountRegisterModal`, `InviteModal`, `BudgetQuickModal`, scan queue sheet) |
| `--radius-pill` | `9999px` | `rounded-pill` | Floating mobile nav bar, sliding tab indicator, FABs, capsule badges |

### E. Press Feedback & Motion
* **Shared Press Class (`.pressable`):** Wired into `Button`, `.btn-primary`, `Segmented`, `Dropdown` trigger, and both mobile and desktop navigation items. On press (`:active` when enabled), controls scale to `0.96` in `90ms`, then release with a crisp spring recovery (`220ms`, `--spring-press` with `cubic-bezier(0.34, 1.4, 0.64, 1)` fallback).
* **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):** Disables press scaling (`transform: none`) and indicator sliding transitions (`transition: none`) while preserving color and background state feedback. Loading spinners (`animate-spin`) and skeleton pulses continue running.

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