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
- `GET /modules/self_study/assessment/public-status`
- `GET /modules/academic/join/{code}`

School cards include `id`, `name`, `name_ar`, `slug`, `city`, `logo_url`, `cover_image_url`, `is_verified`.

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
