# Smart Leads UI foundation

Use whitespace to group related information, dividers to separate sections, and one primary action per task. Prefer native HTML with the shared classes in `src/index.css`. Tailwind v4 reads its `@theme` directly: e.g. use `text-secondary`, `bg-subtle` or `var(--color-secondary)` rather than duplicating hex values in page styles.

| Role (`--color-*`) | Value | Use |
| --- | --- | --- |
| `primary`, `primary-hover`, `primary-active` | #4F46E5, #4338CA, #3730A3 | Primary action with white text; links and keyboard focus on light surfaces |
| `canvas`, `subtle`, `hover` | #FFFFFF, #F9FAFB, #F3F4F6 | Page, secondary surface, row/control hover |
| `ink`, `secondary`, `muted` | #111827, #4B5563, #6B7280 | Main text, supporting copy, hints on white |
| `divider`, `strong`, `control` | #E5E7EB, #D1D5DB, #6B7280 | Section lines, overlay borders, visible field boundaries |
| `success`, `warning`, `danger` | #15803D, #B45309, #B91C1C | Labelled outcomes, caution and errors on white |

**Type and spacing.** Inter is bundled locally via `@fontsource/inter` (weights 400–700 imported in `src/main.tsx`), falling back to `system-ui, sans-serif`. No remote font request. Use `text-title font-semibold` (28–32px), `text-section font-semibold` (20px), `text-subheading font-semibold` (16px), `text-body` (14px), and `text-support` (13px). Use 14px medium labels and tabular numerals for counts, dates and comparable numbers. Tailwind spacing steps `1/2/3/4/5/6/8/10/12/16` correspond to 4/8/12/16/20/24/32/40/48/64px at default zoom. Start with 8px between related controls, 16px between fields and 24–32px between sections.

**Buttons and inputs.** Pair `btn` with `btn-primary`, `btn-secondary`, `btn-ghost` or `btn-danger`. Add `btn-icon` and an accessible name to icon-only actions. Pending actions retain their label or use a verb such as “Saving…”; use native `disabled` and `aria-busy`. Buttons and fields are at least 40px high (44px on coarse pointers). Use `input` on text/password/search inputs, native selects and textareas. Keep checkbox behaviour native, and make the label clickable. Associate labels with controls, use `field-hint` for assistance and `field-error` for validation; connect text via `aria-describedby` and set `aria-invalid` on invalid controls. Keep React Hook Form registration on the native element.

**Data and feedback.** Wrap a semantic `table.data-table` in `.table-scroll`. Use `th scope="col"`, left-align text, right-align comparable numeric columns, and retain accessible names for sort/filter selects. Only add sortable headers when backed by real functionality (`button` in `th` and `aria-sort` on the sorted header). Status and source values are text, not coloured pills. Use `LoadingState`, `EmptyState`, `ErrorState` and their existing action callbacks. Announce loading politely and errors via `role="alert"`; colour alone cannot explain an outcome.

**Surfaces.** Normal containers use a thin divider, white fill, `rounded-control` (2px) and no shadow. For modal content, conditionally mount `Dialog`, provide a visible title via `labelledBy`, and pass the original close callback. It uses the native modal top layer for focus containment, Escape and background isolation. Keep confirmation separate from dismissal, with Cancel before the destructive action. Side panels and custom dropdowns should use the same canvas, strong border, maximum 4px corners and optional `shadow-overlay`; prefer native selects over creating a menu. A modal side panel needs dialog semantics; a non-modal panel does not.

**Interaction and layout.** Use existing Lucide outline icons: 16px inline, 18px navigation, 20px controls, 24px feedback. Supply readable action names; hide purely decorative icons from assistive technology. Keep visible focus on keyboard-operated elements, allow wrapping, and confine horizontal scrolling to the table region. Start at 360–390px, verify 768px tablet and 1366–1440px desktop; use Tailwind’s existing responsive breakpoints. Verify keyboard operation, zoom, errors, contrast and reduced motion on real screens. State transitions use 150ms and respect `prefers-reduced-motion`.

Avoid decorative gradients, blur, pills, floating cards, excessive shadows, oversized headings and motion as a status signal. Current pages use this foundation; do not create parallel component styles.
