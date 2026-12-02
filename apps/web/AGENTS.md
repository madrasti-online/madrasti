<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Classroom

- Classroom language is a per-user local choice (lobby → Classroom prop), not room metadata; each person picks EN/AR themselves.
- Chat state lives in `useChat` inside Classroom so messages and unread counts arrive even while the chat panel is closed.
- Menus that float use shadcn Popover/Sheet (collision-aware) instead of absolutely positioned divs, which went off-screen.
- Shared lessons render inside the Whiteboard as the canvas background; drawings carry a `pg` key (doc name + page) so each page keeps its own annotations.
- Breakout groups use teacher-signed LiveKit data messages for membership/chat and selective track subscriptions for media privacy; teachers may monitor every group.
- Assignment workspaces use a unique whiteboard `boardId` per student or group so their annotations never mix with the main board.
