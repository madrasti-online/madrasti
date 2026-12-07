# Madrasti MCP server

Connects an AI client to the Madrasti lesson library and self-study data through the normal API.

## Setup (Windows)

```powershell
cd apps\mcp
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
```

Set your login once (use an account listed in `STUDY_TEST_ACCOUNT_EMAILS`), then restart Cursor:

```powershell
setx MADRASTI_EMAIL "you@example.com"
setx MADRASTI_PASSWORD "your-password"
```

This is the broad, local-only studio server (stdio, uses a real login). It is no longer hosted.
The hosted server at `https://api.madrasti.online/mcp` is the read-only Self Study one in `apps/mcp-selfstudy`.
Test this local build: `.\.venv\Scripts\python smoke_test.py`.

## What it can do

Read: `list_lessons`, `get_lesson`, `get_lesson_by_slug`, `library_gaps`, `library_inventory`,
`recording_queue`, `image_queue`, `list_curriculum_plan`, `check_duplicates`, `self_study_status`,
`self_study_plans`, `my_learner_profile`, `child_study_guide`, `child_weekly_report`.

Write: `create_lesson_draft`, `update_lesson_meta`, `set_lesson_pages`, `add_lesson_activity`,
`send_lesson_to_review`, `generate_learner_curriculum`, `activate_learner_curriculum`,
`set_learner_schedule`, `materialise_learner_schedule`.

Self-study curriculum reads: `list_self_study_curricula`, `get_self_study_curriculum`,
`get_learner_curriculum`, `learner_today`, `learner_sessions`, `self_study_content_inventory`.

It cannot approve or publish. Approvals and publishing stay in the studio.
Edits are refused on approved or published lessons.
Set `MADRASTI_MCP_READONLY=1` to remove all write tools.

Prompts: `continue_library`, `build_lesson`, `self_study_helper`.
