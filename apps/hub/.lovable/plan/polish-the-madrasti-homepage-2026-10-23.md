# Polish the Madrasti homepage

## Your answers
- Focus: polish the current homepage, then add school, class and tutor pages and sign-up wizards for schools and tutors
- Animation: lively
- Language: working English and Arabic, with Arabic shown right-to-left
- Sign In / Register / Search: dashboards for schools, parents, students and tutors come later. For now these buttons open a "choose your account type" pop-up that says the dashboards are coming soon. The parent option links to the existing parent app login.

## What gets done
1. **Visual check of every section** at desktop, tablet and phone sizes. Fix spacing, overflow and alignment problems, and fix any broken images.
2. **Lively animation**
   - Sections slide in as you scroll
   - The hero has slow-moving background shapes and floating cards
   - Stats count up when they come into view
   - Cards lift and their images zoom slightly on hover
   - Category icons bounce gently
   - The marquee strip scrolls
   - Animation is turned off for visitors who ask for reduced motion
3. **English / Arabic switch**
   - The header toggle swaps all homepage text
   - Arabic flips the layout right-to-left and uses the Arabic font
   - The choice is remembered on the next visit
4. **Account-type pop-up** opens from Sign In, Register and the search buttons, with four options: School, Parent, Student, Tutor. Parent goes to /parent-app. The other three say "coming soon".
5. **Mobile menu**: the header collapses into a slide-out menu on phones.
6. **School page** (opens when a school card is clicked)
   - Large header image with the school logo, name, rating and registration status
   - Photo gallery
   - About text
   - Classes, each with ages, days, times and fee
   - Subjects
   - Address with a map placeholder
   - Contacts: phone, email, website
   - Opening hours and facilities
   - Reviews
   - Buttons: Register interest, Message school
7. **Class page**
   - Cover image and title
   - Teacher card linking to the tutor page
   - Schedule, length, level and age range
   - Price and how many seats are left
   - What students will learn
   - Requirements
   - Reviews
   - Enrol button (shows "coming soon")
8. **Tutor page**
   - Photo, verified badge and bio
   - Subjects, languages and qualifications
   - Hourly rate and availability
   - Classes they teach
   - Reviews
   - Book button (shows "coming soon")
9. **Register wizards** for schools and tutors, step by step with a progress bar. They are linked from "Register Your School", "Become a teacher" and the account pop-up.
   - School steps: basic info, then address and contacts, then classes and subjects, then photos and logo, then review and submit
   - Tutor steps: personal info, then subjects and qualifications, then rates and availability, then photo and ID, then review and submit
   - Each step checks its fields before you can continue. Submitting shows a "thank you, we'll review your application" screen.
   - Details are not saved online yet. Saving comes with the dashboards later.
10. **Sample data**: 4 schools, 4 classes and 4 tutors with full details. Homepage cards link to their pages.


## Technical details
- Translations live in a small dictionary module (en/ar) and are read through a language context in `__root.tsx`. The context sets `<html lang dir>`. The saved choice is read in an effect so the page does not mismatch on first load.
- A reusable `Reveal` wrapper (IntersectionObserver) and a `CountUp` hook. Existing keyframes in styles.css are extended with hover and bounce utilities.
- Use logical spacing classes (`ms-`/`me-`, `start-`/`end-`) so the layout mirrors correctly in Arabic.
- Index `head()` gets a unique title, description and og tags.
- Verify with Playwright screenshots in both languages and at phone width.
