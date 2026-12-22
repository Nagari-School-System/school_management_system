# Nagari interface guide

A student should find today's lesson at a glance, and a staff member should know where to start work.

The school register informs the type hierarchy, the aligned time column and the open book mark. The courtyard is original artwork for this interface. It does not depict an actual campus. Keep it decorative and out of the reading order. Reserve deep green for identity and primary actions. Avoid extra headings above titles, gradients and decorative separators.

## Examples

These Chrome screenshots use fictional records and a fixed Lagos school day. The baseline is main at 63fcb92 with external requests blocked, so earlier Google fonts may use fallbacks.

| Screen | Before | After |
| --- | --- | --- |
| login | [Before](login-before.png) | [After](login-after.png) |
| staff | [Before](staff-before.png) | [After](staff-after.png) |
| student | [Before](student-before.png) | [After](student-after.png) |
| login-mobile | [Before](login-mobile-before.png) | [After](login-mobile-after.png) |
| staff-mobile | [Before](staff-mobile-before.png) | [After](staff-mobile-after.png) |
| student-mobile | [Before](student-mobile-before.png) | [After](student-mobile-after.png) |

## Type and spacing

Source Serif 4 lends headings the feel of a printed register. Source Sans 3 keeps small labels and tabular figures legible. Both variable families ship locally via Fontsource under SIL OFL 1.1. The licences ship in frontend/public/licenses. The display face is preloaded. The Latin extended subset covers ₦. Verify ₦24,500 and names with diacritics when updating fonts.

Use frontend/src/design/tokens.css for named roles. Body is 1rem, hints .875rem, lead 1.125rem and section titles 1.625rem. Use 4px increments, with 16px field gaps, 24px panel padding and 32px section gaps. Use 6px corners on controls and 12px on large surfaces. Keep hit areas at least 44px square. The new views require no motion. Respect reduced motion in the shell.

## Contrast

Ratios use linearized sRGB relative luminance and the lighter plus 0.05 divided by the darker plus 0.05. These are token checks, not a whole-site accessibility certification.

| Use | Foreground | Background | Ratio |
|---|---|---|---|
| Body | #142622 | #FFFFFF | 15.79 |
| Metadata | #455E57 | #DCEFE9 | 5.87 |
| Secondary | #455E57 | #F6F9F8 | 6.63 |
| Display | #104638 | #DCEFE9 | 8.98 |
| Primary button | #FFFFFF | #104638 | 10.74 |
| Hover | #FFFFFF | #1A5C49 | 7.86 |
| Input outline | #73867F | #FFFFFF | 3.86 |
| Focus | #1655B0 | #F6F9F8 | 6.70 |
| Error | #922042 | #FFF0F5 | 7.59 |

## Reuse and migration

Import from frontend/src/design/Controls.tsx. Keep form state in the feature. Supply a unique field ID, a visible label and optional hint. Button defaults to type button. Set type submit explicitly. Busy blocks duplicate activation. Use a native HelpDialog for supporting text. Use Register with a caption and scoped headers, Empty for valid zero rows and Notice for status or errors.

```tsx
<Field id="class-name" label="Class name" required />
<Button disabled>Save class</Button>
<Button busy>Saving…</Button>
<Notice>Class saved.</Notice>
<Notice error>Unable to save. Check the class name.</Notice>
<Empty>No classes yet.</Empty>
```

For each remaining route, migrate one component at a time and search for its selectors across frontend/src. Move its layout into the feature folder, remove unused rules from styles.css, visual-refresh.css and journal.css, then compare desktop and phone layouts before deleting shared selectors. Keep global additions limited to tokens and reusable primitives. Navigation behavior remains in #32.

## Reproduce

From frontend run npm ci and npm run build. From the repository root with Chrome installed run the following in PowerShell. All API requests in the script use synthetic responses.

```powershell
npm install --prefix "$env:TEMP/nagari-local-ui-test" --no-save playwright-core
$env:NODE_PATH="$env:TEMP/nagari-local-ui-test/node_modules"
node checks/design31.cjs
node checks/scheduleui.cjs
```

The first script writes redesign0.png through redesign11.png to the temporary directory. Tab to Need help, press Enter, then Escape and verify focus returns. Check password reveal, submit a fictional code with a leading zero, verify the failed sign-in message, then retry. Check the pending enrollment reminder. Verify the lesson table by keyboard and inspect the empty term and unavailable notices examples. Browser fixtures do not exercise production authentication.

[Integrated redesign evidence and test instructions](review/README.md)

## Unvibe audit on PR 45

A school register should make the right lesson, learner or action easy to find with one hand.

The audit follows Koladele Olaitan’s Unvibe prompt and the website examples from the AI Design Kit. Use Source Serif 4 for the visual hierarchy of a printed register and Source Sans 3 for legibility in dense records. Keep the courtyard for orientation on the entry and overview pages. Task screens give priority to the record itself.

| Finding | Change |
|---|---|
| Academic and schedule headings measured 3.96 to 1 | Changed to #455e57 on #f2f7f4, now 6.48 to 1 |
| 36px score inputs and 42–43px controls | Increased to at least 44px on the tested phone layouts |
| Repeated uppercase categories and dotted metadata | Replaced them with descriptive headings and inline context |
| Approval forms relied on placeholders | Added persistent field labels in the question bank |
| Old student theme and decorative gradients | Removed unused theme rules and moved the remaining handover styles |
| Narrow attendance table broke words apart | Show a separate empty message and keep populated rows inside a labelled scroll region |

Run `node checks/unvibe.cjs` from the root after the Chrome setup above. Set NAGARI_CAPTURE to a folder to save screenshots. This is a project-specific check built for Nagari. It uses synthetic records, blocks external requests and tests 17 route scenarios at 390px and 1440px. The script prints foreground/background ratios, the number of text elements using the primary pair and failures. It samples default visible states, measures computed solid colours and checks selected phone controls. It cannot certify every dialog, disabled state, image, transparency layer, keyboard interaction or assistive technology.

The final pass observed 68 primary-colour text or background uses across 34 renders. Text ratios ranged from 5.54 to 21. The primary action measured 10.74 on white. The primary brand pair is used for identity and actions. Dark ink carries ordinary content.

[Practice](STUDENT--practice-390.png) / [Family records](PARENT--parent-portal-390.png) / [Question bank](PRINCIPAL--practice-question-bank-1440.png) / [Grades](PRINCIPAL--academics-390.png)
