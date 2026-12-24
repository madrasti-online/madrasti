# Madrasti mobile API knowledge

The Madrasti Expo app talks to `https://api.madrasti.online/api/v1`. Paths below are relative to that base. The OpenAPI file uses full paths that already include `/api/v1`.

This API returns **the signed-in account’s data**. It does not return every user on the platform.

## Auth

`POST /auth/login`  
Body: `{ "email": "parent@example.com", "password": "..." }`  
`email` may also be a child username.  
Response: `{ "access_token", "refresh_token", "token_type": "bearer" }`

`POST /auth/register`  
Body: `{ "email", "password", "full_name", "preferred_language": "en" }`  
Response: tokens.

`POST /auth/refresh`  
Body: `{ "refresh_token" }`  
Response: new tokens.

`GET /auth/me`  
Header: `Authorization: Bearer <access_token>`  
Important fields: `id`, `email`, `username`, `full_name`, `preferred_language`, `avatar_url`, `global_role`, `memberships[]` (`organisation_id`, `role`, `organisation_name`), `tutor_profile`, `teacher_kind` (`school` \| `private` \| null), `account_kind`, `active_journeys`, `entitlements`, `has_parent_pin`.

`POST /auth/onboarding`  
Body: `{ "account_kind": "parent" | "adult_learner", "starting_journey": "school" | "self_study" | "quran" | "tutor_student" }`

`POST /auth/forgot-password` body `{ "email" }`  
`POST /auth/parent-pin` and `POST /auth/parent-pin/verify` body `{ "pin": "1234" }`

There is one parent PIN on the parent account. There is no PIN per child and no child-only server session. Child mode on the phone stays on the parent token. A child signs in with their own username when the app needs the child account.

`GET /auth/oauth/providers` returns `{ "providers": [ { "id": "google"|"facebook"|"apple", "label", "configured" } ] }`. Use email / username until a provider is `configured: true`.

Errors are `{ "detail": "..." }` with HTTP 401 / 403 / 404 / 422.

## Public (no login)

- `GET /health`
- `GET /modules/directory/schools?channel=mobile`
- `GET /modules/directory/schools/{slug}?channel=mobile`
- `GET /modules/directory/tutors`
- `GET /modules/directory/tutors/{slug}`
- `GET /modules/directory/places`
- `GET /modules/directory/guest-lessons`
- `GET /modules/directory/guest-lesson?external_id=MAD-AR-0001`
- `GET /modules/directory/guest-plans`
- `GET /modules/ops/billing/catalog`
- `GET /modules/self_study/assessment/public-status`
- `GET /modules/academic/join/{code}`
- `GET /auth/oauth/providers`

School cards include `id`, `name`, `name_ar`, `slug`, `city`, `logo_url`, `cover_image_url`, `is_verified`.

## Self-study plans and Quran questionnaire

These two signed-in routes currently have an empty OpenAPI schema. Use the live JSON, not invented fields. Full copies are in `samples/`.

`GET /modules/self_study/plans` needs a Bearer token. A parent account currently receives:

```json
{ "plans": [] }
```

That empty list is real: no self-study plan is active. Do not invent plan cards. When a plan is active, each item uses:

`id`, `code`, `name_en`, `name_ar`, `description_en`, `description_ar`, `product_scope`, `price_amount`, `currency`, `billing_period`, `includes_arabic`, `includes_quran`, `is_active`, `sort_order`.

`GET /modules/self_study/quran/questionnaire` needs a Bearer token. Live shape:

```json
{
  "version": "quran-v1",
  "screens": [
    {
      "id": "quran_readiness",
      "group": "readiness",
      "title_en": "Quran readiness",
      "title_ar": "...",
      "fields": [
        {
          "id": "can_recognise_letters",
          "type": "single_choice",
          "required": true,
          "label_en": "...",
          "label_ar": "...",
          "options": [{ "id": "yes", "label_en": "Yes", "label_ar": "..." }]
        }
      ],
      "note_en": "...",
      "note_ar": "..."
    }
  ],
  "reuses_module": "/modules/quran"
}
```

The live screens are `quran_readiness`, `prior_memorisation`, `recitation_support`, and `quran_goals`. Field types on the live response are `single_choice`, `multi_choice`, and `text`. `study_days` options are the seven weekdays. `session_minutes` options are `15`, `20`, `30`, `45`. Render those server options. Do not replace them with preview values such as 3/5/7 days or 10/15/20 minutes.

`GET /modules/directory/guest-plans` currently returns `source: "demo"` because no admin plan is active. Show the returned `price_en` and pack prices. Do not mix them with the hour rates.

`GET /modules/ops/billing/catalog` returns `rates[]` (`code`, `name`, `description`, `price_gbp`, `unit`), `bank_ready`, and `trial`. Live hour rates are `arabic_hour` £7 and `recording_hour` £7. `bank_ready` is currently `false`. If checkout cannot complete, say so. Do not fake a payment.

`GET /modules/ops/billing/hours` returns `arabic_minutes`, `recording_minutes`, `arabic_hour_price_gbp`, `learner_id`. A recording upload charges a started hour: each started 60 minutes removes 60 prepaid minutes.

## Parent

- `GET /modules/academic/parent/family-children`
- `POST /modules/academic/parent/family-children` `{ "full_name", "username", "password" }`
- `GET /modules/academic/parent/children`
- `GET /modules/academic/parent/attendance`
- `GET /modules/learning/mobile/agenda?role=parent&start=<ISO>&end=<ISO>&child_id=`
- `GET /modules/learning/homework/mine?student_id=`
- `GET /modules/fees/mine`
- `GET /modules/ops/messages`
- `POST /modules/ops/messages`
- `GET /modules/announcements/mine?channel=mobile`
- `GET /modules/self_study/parent/children`
- `GET /modules/quran/parent/children`
- `GET /modules/ops/parent/bookings`
- `POST /modules/academic/join` with a school join code

Agenda window must be at most 32 days and include timezone offsets.

## Student / child

- `GET /modules/learning/homework/mine`
- `GET /modules/learning/progress/mine`
- `GET /modules/learning/mobile/agenda?role=student&start=&end=`
- `GET /modules/self_study/learners/me`
- `GET /modules/self_study/learners/{learnerId}/today`
- `GET /modules/self_study/sessions/{sessionId}/runner`
- `GET /modules/study/lessons/{id}`
- `POST /modules/study/progress`
- `GET /modules/quran/me/status`
- `GET /modules/quran/me/today`
- `GET /modules/study/school/homework/mine`

Lesson bodies live in the study lesson payload. Render the returned pages. Do not rewrite Arabic text.

## Teacher (school)

- `GET /modules/academic/classes`
- `GET /modules/academic/classes/{classId}/roster`
- `POST /modules/academic/attendance/take`
- `GET /modules/learning/homework`
- `GET /modules/learning/mobile/agenda?role=teacher&start=&end=`
- `GET /modules/classroom/sessions/live`

School teachers must not see tutor payout screens.

## Private tutor

- `GET /modules/ops/tutor/profile`
- `GET /modules/ops/tutor/offerings`
- `GET /modules/ops/tutor/students`
- `GET /modules/ops/tutor/profit`
- `GET /modules/learning/mobile/agenda?role=tutor&start=&end=`
- `POST /modules/classroom/tutor/start`

## Media

Uploaded files are served from `https://api.madrasti.online/uploads/...`.  
If a URL is already absolute, keep it. Private documents need the Bearer header.

## Client rules

- Base URL ends with `/api/v1`. Do not call `https://madrasti.online` for JSON.
- JSON requests use `Content-Type: application/json`. File uploads use `multipart/form-data` and must not set Content-Type by hand.
- 401 → refresh once, then send the user to sign in.
- Map `memberships[].role` to navigation. One person can have more than one role.
- Do not cache another account’s data after logout.
