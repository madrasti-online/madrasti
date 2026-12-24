Build a native iPhone and Android app called Madrasti (مدرستي) with Expo and React Native.

This app must use the existing Madrasti server. Do not create a new backend, Supabase project, or local fake users.

API base URL: `https://api.madrasti.online/api/v1`

Use the uploaded `openapi-mobile.json` and the knowledge file. Generate a typed API client. Store `access_token` and `refresh_token` in Expo SecureStore. After login call `GET /auth/me` and route by role.

Auth:
- Parents and staff sign in with email + password: `POST /auth/login` body `{ "email", "password" }`
- Children sign in with the username their parent created, in the same `email` field
- Login returns `{ access_token, refresh_token, token_type }` only. Then call `GET /auth/me`
- Access tokens expire. On 401, `POST /auth/refresh` with `{ "refresh_token" }`, then retry once
- Send `Authorization: Bearer <access_token>` on private routes
- Public routes (schools, tutors, guest lessons, health) need no token

Roles from `/auth/me`:
- parent: `account_kind=parent` or parent membership
- student / child: student membership or child username login
- teacher: school membership role `teacher` (`teacher_kind=school`)
- tutor: `tutor_profile` present and `teacher_kind=private`
- Keep school teacher and private tutor screens separate

First screens to build with live data:
1. Guest home: schools from `GET /modules/directory/schools?channel=mobile`
2. Sign in
3. Parent home: `GET /auth/me`, `GET /modules/academic/parent/family-children`, `GET /modules/academic/parent/children`, `GET /modules/learning/mobile/agenda?role=parent&start=...&end=...`
4. Student home: self-study `GET /modules/self_study/learners/me` and `GET /modules/self_study/learners/{id}/today`, plus `GET /modules/learning/homework/mine`
5. Teacher home: `GET /modules/academic/classes` and agenda with `role=teacher`

Rules:
- Show real names, classes, and lessons from the API. Do not invent children, schools, or progress.
- Arabic screens are RTL. Keep English and Arabic.
- Empty API lists are empty states, not dummy rows.
- Never put tokens in URLs.
- Never call `/admin` routes from this app.
- Payments: open the `pay_url` returned by the API in the browser. Do not invent a checkout.

Brand: warm paper background, teal `#007787`, saffron `#f2af48`. Product name Madrasti / مدرستي.
