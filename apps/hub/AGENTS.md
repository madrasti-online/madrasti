<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Schools, classes, tutors and products live in `src/data/catalog.ts` (a temporary source until there's a database); pages look records up by slug.
- Public pages wrap their content in `PageShell`/`SiteHeader` from `src/components/site/SiteHeader.tsx`, so the menu is defined in one place.
- The homepage hero lives in a dedicated `HomeHero` component with styles in the global design system, keeping its imagery and motion independent of the catalog sections.
- Registration wizards are built from step configs fed into `src/components/wizard/Wizard.tsx`; add fields by editing the config, not the engine.
- Signup and dashboard completion share registration configs in `src/data/registration.ts`; keep validation centralized so optional signup fields remain editable later.
- Theme editing and registration drafts are explicitly session-only demo state until Cloud is enabled; never present demo saves as published changes or real approval submissions.
- Dashboard editing uses shared field configs and side drawers; real records/settings use owner-scoped Cloud tables with protected roles, while demo edits stay in the session query cache to prevent demo credentials granting real access.
- Financial transactions, audit logs, account roles and verification outcomes remain read-only in generic dashboard editors because changing labels must not execute privileged operations.
