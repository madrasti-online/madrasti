# Madrasti.online — Master Project Brief for Cursor

## Purpose of This Document

This document is the general product and implementation context for **Madrasti.online**.

Use it to understand the project before changing or implementing functionality.

**Important:** Existing Madrasti designs already exist. This document defines product behaviour, roles, modules, business rules and implementation principles. It is **not** a replacement UI design specification.

When working on the repository:

1. Inspect the existing implementation and relevant design first.
2. Reuse the existing visual language, components, spacing, navigation patterns, colours and responsive behaviour.
3. Do not redesign pages simply because this brief describes a feature differently.
4. Do not remove an existing feature unless the task explicitly requires it.
5. Do not invent missing business rules silently.
6. If an important decision is genuinely ambiguous after inspecting the code/design, explain the ambiguity and ask before choosing a destructive or difficult-to-reverse direction.
7. Prefer extending existing structures over creating duplicate modules.
8. Preserve backwards compatibility where practical.

---

# 1. Product Overview

Madrasti.online is a multilingual platform for **weekend schools, supplementary schools, community schools, Arabic schools, Quran schools, Islamic schools, heritage-language schools, cultural schools and other part-time education organisations**.

Many target schools currently operate using Excel, paper, WhatsApp, email and bank transfers.

The product should make school administration simple without feeling like a complicated enterprise ERP.

The wider ecosystem connects:

- Schools
- School staff
- Teachers
- Parents / guardians
- Students
- Independent tutors
- Marketplace sellers
- Platform administrators

---

# 2. Core Business Model

### Public school listing
Free.

### School management platform
Paid annual subscription based mainly on active student count.

Suggested launch tiers:

- Directory: Free
- Starter: up to 50 students — €79/year
- Community: up to 150 — €149/year
- Growth: up to 300 — €249/year
- Scale: up to 600 — €399/year
- Enterprise / multi-site: custom

Prices must be configurable. Do not hard-code commercial prices throughout UI/business logic.

### Variable-cost services
Separate paid add-ons, including where applicable:

- WhatsApp
- SMS
- Additional storage
- E-signature usage
- Heavy online-class / recording usage
- Premium integrations

### Marketplace
Potential commission-based model.

### Independent tutors
Potential booking commission model.

### Promoted school listings
Optional paid promotion. Organic listing remains available for free.

---

# 3. Product Areas

The system can contain several experiences sharing common identity and data.

## Public Website

Purpose:

- Explain Madrasti
- Search schools
- View school listings
- Discover classes / programmes
- Discover independent tutors when enabled
- Discover marketplace products when enabled
- School signup
- Parent signup
- Tutor signup
- Seller signup where applicable
- Login
- Pricing
- Public content / help pages

Follow the existing frontend design.

---

# 4. School Directory

A school can have a public profile/listing.

Possible data:

- Name
- Logo
- Description
- Address / location
- Service radius if relevant
- Contact details
- Website
- Social links
- Languages
- Subjects
- School type
- Saturday / Sunday / weekday operation
- Age range
- Opening / class times
- Photos
- Programmes
- Application / enquiry method
- Reviews if review functionality is enabled
- Verification status

A free listing must not automatically grant access to all paid school-management functionality.

Support the concept of a school claiming or managing its public listing.

---

# 5. Organisation / School Accounts

Each school is a tenant / organisation.

Data isolation between schools is critical.

A user may potentially have relationships with more than one organisation, depending on role and future requirements.

Do not assume one login = one school forever.

School settings can include:

- School identity
- Contact details
- Academic year
- Term dates
- Timezone
- Default language
- Currency
- Branding
- Notification settings
- Billing settings
- Enabled modules
- Payment configuration
- Class locations
- Staff permissions

---

# 6. School Roles

At minimum support the concepts below.

## School Admin
Broad administrative access for their school.

## School Manager
Operational management. Exact permission set should be configurable / based on current design and code.

## Accountant
Financial access without automatically granting access to every academic or administrative feature.

## Teacher
Limited primarily to assigned classes / students and permitted learning functions.

## Parent / Guardian
Access only to children they are authorised to view.

## Student
Age / school-policy appropriate access to their own learning information.

## Platform Admin
Madrasti-level administration across the platform.

Do not implement permissions as UI hiding only. Backend/API authorization must enforce access.

---

# 7. Parent / Guardian Model

This is important.

A parent can have **multiple children**.

Children may eventually attend **different schools**.

A child can have more than one authorised guardian.

Both authorised guardians may need visibility of:

- Student activity
- Attendance
- Homework
- Calendar
- Reports
- Fees
- Payment history
- Announcements
- Recommended classes

Do not assume one parent account belongs to only one child or one school.

The existing parent design may use a child-selection pattern. Preserve the existing UX pattern where already designed.

---

# 8. Student Management

Students may have:

- Identity / profile
- Guardians
- School
- Enrolment status
- Classes
- Courses
- Attendance
- Homework
- Submissions
- Progress
- Assessments
- Reports
- Certificates
- Payment / fee associations
- Documents
- Notes subject to permissions
- Consent records

Do not duplicate a student record unnecessarily for every class.

Preserve enrolment history where practical.

---

# 9. Classes / Courses

Support concepts such as:

- Class
- Course / programme
- Subject
- Level
- Teacher(s)
- Students
- Capacity
- Waiting list
- Venue / room
- Schedule
- Start / end dates
- Online / in-person mode
- Status

Schools should be able to manage their own class structure.

Avoid hard-coding Islamic terminology into generic class entities. Specialised fields can be enabled where relevant.

---

# 10. Attendance

Attendance is a core workflow and must be fast for teachers.

Support as required by the existing product design:

- Present
- Absent
- Late
- Excused / authorised absence
- Reason / note
- Date / session
- Teacher / staff actor
- History

Teacher permissions should normally restrict attendance actions to classes they are allowed to manage.

Parent accounts can view appropriate attendance information.

Attendance changes should be auditable where practical.

---

# 11. Homework

Teacher workflow may include:

- Create homework
- Class / students
- Title
- Description
- Attachments
- Due date
- Publish status

Student workflow may include:

- View
- Download
- Upload / submit
- Submission status

Teacher workflow may include:

- Review
- Feedback
- Grade / mark where relevant

Parents can view homework for their children where school settings permit.

---

# 12. Progress, Assessments & Reports

The system should support generic educational progress without assuming one curriculum.

Possible capabilities:

- Teacher notes
- Progress records
- Assessments
- Marks / grades
- Term reports
- Downloadable reports
- Certificates
- Transcripts / progress history where required

Specialised education modules may add domain-specific progress fields, e.g. Arabic or Quran / memorisation tracking, but do not make those concepts mandatory for every school.

---

# 13. School Fees, Billing & Payments

Schools can define their own fees.

Support concepts such as:

- Fee / charge
- Student / family association
- Invoice
- Instalment
- Discount
- Scholarship / adjustment
- Due date
- Paid / partly paid / unpaid / overdue
- Manual payment
- Bank transfer
- Online payment where connected
- Receipt
- Refund / adjustment where supported
- Audit history

Parents should be able to understand what was charged, what was paid, who paid where relevant, and what remains outstanding.

A school may use Madrasti for tracking without using online payment processing.

Do not make online payments mandatory.

Third-party payment processor fees and Madrasti fees must remain conceptually separate.

---

# 14. School Accounting Mini-Module

This is not intended to replace full professional accounting software initially.

Useful functions include:

- Fees due
- Fees collected
- Outstanding balances
- Payment history
- Simple reports
- Exports
- Receipts
- Basic transaction audit trail

The accountant role should be designed around these functions.

---

# 15. Calendar

Calendar can aggregate:

- School events
- Classes
- Holidays
- Homework due dates
- Parent-teacher meetings
- Tutor bookings where applicable
- Online classes

Views may vary by role.

A parent should see events relevant to the selected child / family.

A teacher should see permitted teaching commitments.

---

# 16. Parent–Teacher Meetings

Schools define available meeting slots.

Parents select from available slots.

Rules may include:

- Teacher
- Student
- Date / time
- Capacity
- Booking state
- Cancellation
- Rescheduling
- Notifications

Do not allow double booking where existing product rules prohibit it.

---

# 17. Communication

Possible channels:

- In-app notifications
- Push notifications
- Email
- Optional WhatsApp
- Optional SMS

School communication can include:

- Announcements
- Class messages
- Fee reminders
- Attendance notifications
- Homework reminders
- Event reminders

Allow users to have notification preferences where appropriate.

Do not send paid external messages unintentionally during development/testing.

Use provider abstraction where possible so communication vendors can change later.

---

# 18. Surveys

Schools can create surveys for their own community.

Possible concepts:

- Title
- Description
- Questions
- Audience
- Open / close dates
- Anonymous vs identified where permitted
- Responses
- Results

Keep permissions and school data isolation strict.

---

# 19. Consent

Support simple digital consent such as:

- Agree
- Disagree
- Pending
- Timestamp
- Consent subject
- Guardian / user
- Related student where applicable

An advanced legal e-signature service is a separate optional feature. Do not represent a simple click-consent feature as equivalent to a regulated electronic-signature service.

---

# 20. Notifications Centre

Each role may have a notification centre.

Notifications should support:

- Type
- Title
- Message
- Related object / deep link
- Read/unread
- Timestamp
- Delivery channel status where relevant

Avoid duplicating notification logic separately for each feature if a shared notification service already exists.

---

# 21. Independent Tutor Module

An independent tutor is **not the same entity/role as a teacher employed by a school**.

Independent tutor capabilities may include:

- Tutor profile
- Verification state
- Subjects
- Languages
- Qualifications
- Availability
- Calendar
- Classes
- One-to-one sessions
- Group sessions
- Class capacity
- Pricing
- Online / physical mode
- Bookings
- Students
- Earnings
- Payout / bank information
- Reviews

Use the existing tutor design as the source of UI truth.

Tutor financial data must only be visible to authorised users and platform administration as appropriate.

---

# 22. Online Classes

BigBlueButton (BBB) has been considered for online lessons.

The implementation should be integration-friendly rather than tightly coupling all education objects directly to one provider.

Possible data:

- Provider
- Meeting identifier
- Class/session
- Start / end
- Join permissions
- Recording status
- Recording reference

Recordings may appear in the relevant student / class area when permitted.

Recording storage and retention should be configurable.

---

# 23. Marketplace

The marketplace is operated at platform level.

**Do not implement every school as an independent shop by default.**

Marketplace sellers/stores are their own business actor.

Possible seller functions:

- Store profile
- Products
- Product categories
- Pricing
- Inventory
- Orders
- Shipping policy
- Shipping methods
- Returns policy
- Earnings
- Payout details

Each seller can have its own shipping policy.

Marketplace categories may include:

- Books
- Gifts
- Educational materials
- Courses
- Digital resources

Commission rules must be configurable.

---

# 24. School Recommendations to Parents

Schools may recommend additional classes / courses to a student or family.

Recommended classes should be visible to authorised guardians.

Parent can review and accept/register when the feature requires it.

Do not silently enrol a student solely because the school recommended a class unless an explicit workflow permits it.

---

# 25. Public Discovery

Parents can discover schools based on criteria such as:

- Distance / location
- Language
- Subject
- Programme type
- Age
- Day
- Availability
- School type

Listings can have organic and paid/promoted visibility.

Promoted content must be distinguishable from normal organic results.

Do not require a school-management subscription merely to have a free public listing.

---

# 26. Reviews

The platform may support reviews for:

- Schools
- Independent tutors
- Potentially other marketplace entities

Implement moderation, ownership and anti-abuse controls according to the existing product architecture.

Do not let a user edit another user's review unless acting with an authorised moderation role.

---

# 27. Registration / Onboarding

Registration is role-aware.

Possible entry roles include:

- Parent
- School / school administrator
- Teacher / school staff
- Independent tutor
- Seller where enabled

Existing design may use a multi-step wizard. Follow the current design.

General rules:

### Parent
Can create a personal account and later associate authorised children/schools.

### School
Creates / claims an organisation and goes through school onboarding.

### School Staff / Teacher
May require invitation or school approval before gaining access.

### Tutor
Has an independent profile and may require verification.

Do not automatically grant school staff access based only on an entered school name.

---

# 28. Spreadsheet Import

Import is strategically important because target schools often use spreadsheets.

A robust import process should eventually support:

1. Upload file.
2. Parse safely.
3. Show detected columns.
4. Let the user map columns.
5. Validate rows.
6. Identify duplicates / invalid data.
7. Preview import.
8. Confirm.
9. Import transactionally where practical.
10. Provide a result report.

Do not silently discard invalid records.

Do not create duplicate students just because data was re-imported.

Design idempotency / duplicate detection deliberately.

---

# 29. Language / Internationalisation

Initial languages include:

- English
- Arabic

The architecture should support additional languages later.

Requirements:

- RTL support for Arabic
- Locale-aware dates
- Locale-aware numbers
- Translatable system messages
- No hard-coded English strings in reusable logic where avoidable

Schools can have their own default language while users may have a personal language preference if supported by the current architecture.

---

# 30. Currency

Initial important currencies:

- EUR
- GBP
- USD

Architecture should support more currencies.

Never assume a currency from UI symbols alone.

Persist currency explicitly with monetary values where required.

Avoid floating-point errors for money. Follow the project's established monetary representation / library.

Subscription prices, school fees, marketplace prices and tutor prices are separate pricing domains.

---

# 31. Platform Admin

Madrasti platform administration may require visibility into:

- Schools
- Users
- Students where authorised/necessary
- Tutors
- Sellers
- Listings
- Subscriptions
- Payments / platform transactions
- Marketplace orders
- Reviews / moderation
- Support issues
- Notifications
- System configuration
- Feature flags
- Pricing configuration
- Audit logs
- Usage / KPIs

Platform admins should not need to impersonate or modify data casually. Sensitive actions should be auditable.

Follow the existing admin design and preserve current functions.

---

# 32. Subscription / Entitlement Model

Do not scatter plan checks throughout random UI components.

Prefer a central entitlement / subscription model.

Concepts may include:

- Plan
- Subscription
- Active student limit
- Trial state
- Renewal date
- Billing state
- Enabled features
- Add-ons
- Grace period

The public listing can remain active even when school-management subscription is not active, subject to moderation / listing status.

Avoid destructive downgrade behaviour. If a school exceeds a plan limit or subscription lapses, follow explicit product rules rather than deleting data.

---

# 33. Suggested Commercial Configuration

Treat these as configuration values, not permanent constants:

- Starter: 50 active students
- Community: 150
- Growth: 300
- Scale: 600
- Enterprise: custom

Subscription is annual-first.

A trial can provide temporary access to the paid product.

Do not add recurring monthly billing assumptions where the design/product task does not require them.

---

# 34. Security Requirements

This system includes children and financial information, so security is not optional.

At minimum:

- Server-side authorization
- Tenant isolation
- Secure password/authentication implementation
- Least-privilege permissions
- Input validation
- Output encoding
- CSRF protection where relevant to stack/auth model
- Secure file upload validation
- Rate limiting where appropriate
- Audit trails for important actions
- Secrets outside source code
- Secure reset / invite flows
- Session/token security
- Protection against IDOR / object-level authorization failures
- Safe logs that avoid unnecessary sensitive data

Never rely only on frontend route guards.

---

# 35. Child Data & Privacy

Treat student information as sensitive.

Important principles:

- Parent sees only authorised children.
- Teacher sees only permitted students/classes.
- School sees its own organisation data.
- Platform administration is permission controlled.
- Files are not publicly accessible merely because a URL exists.
- Exports require appropriate authorization.
- Sensitive operations should be logged.

Legal requirements can differ by country. Keep privacy / retention rules configurable where possible rather than inventing one universal legal rule in code.

---

# 36. Files & Documents

Possible uploaded files include:

- Homework
- Student submissions
- Certificates
- School documents
- Reports
- Seller assets
- Tutor documents

File handling must validate:

- Authorization
- File size
- File type
- Storage path / tenant ownership
- Access policy

Avoid exposing raw storage locations publicly.

---

# 37. Auditability

Important events should be traceable, especially:

- Payment changes
- Invoice changes
- Student enrolment changes
- Attendance edits
- Permission changes
- Consent changes
- Staff access
- Sensitive admin actions

Use the existing audit architecture if one exists rather than creating a second incompatible audit system.

---

# 38. Data Model Principle

Before adding a new model/table, inspect whether an equivalent concept already exists.

Avoid parallel representations such as:

- two student models
- separate parent identities for each module
- duplicate class models
- duplicate payment ledgers
- separate notification systems for every feature

Prefer clear shared domain entities and scoped relationships.

---

# 39. API / Backend Principle

For new backend work:

- Follow existing project conventions.
- Validate all user input.
- Authorise every protected object/action.
- Scope queries by tenant / ownership.
- Use pagination for potentially large lists.
- Avoid N+1 queries.
- Preserve API compatibility where required.
- Return predictable errors.
- Avoid leaking internal exceptions to end users.
- Add tests for permission boundaries and important state transitions.

---

# 40. Frontend Principle

Existing designs are the visual source of truth.

When implementing:

- Reuse design system/components.
- Preserve typography.
- Preserve icon style.
- Preserve responsive behaviour.
- Preserve navigation hierarchy unless task says otherwise.
- Use existing cards/tables/forms/modals/drawers patterns.
- Do not introduce a new visual framework unnecessarily.
- Keep forms understandable for non-technical school staff.
- Mobile teacher attendance should require as few interactions as reasonably possible.

If the design and business requirement conflict, identify the conflict rather than silently choosing one.

---

# 41. UX Principle

The target user may not be technically sophisticated.

Prefer:

- Clear language
- Strong defaults
- Guided setup
- Helpful empty states
- Import from Excel
- Minimal required fields
- Progressive disclosure
- Simple status labels

Avoid exposing internal system terminology unnecessarily.

Do not make a small weekend school configure enterprise-level options before it can take attendance.

---

# 42. Demo / Development Data

Development and design previews can use realistic sample data.

Do not use actual production personal information in fixtures unless the project already has a safe authorised process for it.

Seed data should cover important states such as:

- Paid / unpaid / partially paid
- Present / absent / late
- Multiple children
- Multiple guardians
- Teacher with several classes
- School with multiple staff roles
- Tutor bookings
- Marketplace orders

---

# 43. Notifications & External Side Effects During Development

Be extremely careful with:

- Email
- SMS
- WhatsApp
- Push notifications
- Payment capture
- Refunds
- Marketplace payouts
- Tutor payouts

Tests and local development should not accidentally trigger real customer communications or financial actions.

Use mocks / sandbox providers / explicit environment guards.

---

# 44. Implementation Priority

When deciding implementation order, prefer complete workflows over many incomplete pages.

Recommended core order if the project does not already dictate another order:

### Phase A — School Core
- Authentication
- Organisation / tenancy
- Roles / permissions
- Students
- Guardians
- Classes
- Teachers
- Attendance

### Phase B — Parent Value
- Parent access
- Child selector
- Homework
- Calendar
- Announcements
- Notifications

### Phase C — Finance
- Fees
- Invoices
- Payments tracking
- Receipts
- Accountant permissions

### Phase D — School Operations
- Reports
- Certificates
- Parent-teacher booking
- Surveys
- Consent
- Imports / exports

### Phase E — Ecosystem
- Independent tutors
- Online classes
- Marketplace
- School discovery
- Reviews
- Promoted listings

But first inspect what is already implemented. Do not rebuild completed modules simply because they appear in this order.

---

# 45. Important Domain Distinctions

Do not merge these concepts accidentally:

### School Teacher vs Independent Tutor
A school teacher operates under school permissions. An independent tutor operates their own tutoring profile/business relationship.

### School vs Marketplace Seller
A marketplace seller is not automatically a school.

### Parent vs Student
A guardian account can access multiple authorised students. A student account represents the learner.

### Public Listing vs Paid Subscription
A school can have a free public listing without a paid management subscription.

### Platform Payment vs School Fee
A school's subscription to Madrasti is different from tuition/fees parents owe the school.

### School Fee vs Marketplace Order
These should not share ambiguous accounting states merely because both involve money.

---

# 46. Do Not Assume

Do not assume:

- Every school is Islamic.
- Every school teaches Quran.
- Every school operates only on Saturday.
- Every parent has one child.
- Every child has one guardian.
- Every teacher works for one school forever.
- Every school uses online payments.
- Every country uses the same currency.
- Every school uses the same academic year.
- Every school wants WhatsApp enabled.
- Every school wants every module.
- Every platform user belongs to a school.

Build domain logic accordingly.

---

# 47. Before Implementing a Requested Feature

Cursor should first inspect:

1. Relevant routes/pages.
2. Existing components.
3. Existing database models/schema.
4. Existing API endpoints/services.
5. Existing permissions.
6. Existing design and responsive behaviour.
7. Existing tests.
8. Related workflows that could break.

Then provide a short implementation summary where appropriate:

- What exists now
- What needs changing
- What will be reused
- Any important ambiguity / risk

Do not give generic assumptions when the repository can answer the question.

---

# 48. Definition of Done

A feature is not complete merely because the screen renders.

Where applicable verify:

- UI matches existing design.
- Mobile/responsive state works.
- Backend permissions are enforced.
- Tenant isolation is correct.
- Validation works.
- Empty/loading/error states work.
- Important actions are auditable.
- Notifications do not duplicate.
- Financial calculations are consistent.
- Tests cover important logic.
- Existing flows still work.
- No existing feature was accidentally removed.

---

# 49. How Cursor Should Handle Design

**This instruction is critical.**

The project already has designs.

For any implementation request:

- Locate and inspect the existing page/design/component first.
- Implement the requested business behaviour inside the existing design language.
- Do not replace it with a generic dashboard or your own visual concept.
- Do not change navigation, colours, typography or layout unless the task explicitly asks for design changes.
- If a requested function has no obvious place in the current design, identify the best existing pattern and explain where you propose to put it before making a large structural redesign.
- If screenshots/HTML/reference designs are supplied for a task, treat those as primary visual references.

The business brief tells you **what Madrasti is and how it behaves**. The repository/design tells you **how it should look**.

---

# 50. Questions Cursor Should Ask Only When Necessary

Do not block work with unnecessary questions.

Ask only when the answer would materially affect business logic, data integrity, security, billing, permissions or a major design direction and the answer cannot be determined from the code/design.

Good examples:

- Should this role be allowed to edit or only view this financial record?
- Does an existing subscription include this new module or is it an add-on?
- When two guardians exist, can both authorise the same action?
- Which existing design state should represent this new workflow?

Bad examples:

- What colour should this button be? — inspect the design system.
- Should this page use cards or a table? — inspect equivalent existing pages.
- What database naming convention should I use? — inspect the codebase.

---

# 51. Main Product Principle

Every implementation decision should support the core purpose:

**Make it dramatically easier for a small or medium weekend/community school to run its daily operation without needing a specialist administrator.**

The platform can become large, but the user experience must remain simple.

The long-term ecosystem is:

**Schools → Teachers → Students → Parents → Tutors → Courses → Marketplace → Local Discovery**

Do not sacrifice the simplicity of the school's core workflow merely to expose the size of the overall platform.
