/** Public legal & trust documents for Madrasti.online (operated by VoxBulk Ltd). */

export type LegalDocId =
  | "terms"
  | "privacy"
  | "cookies"
  | "refunds"
  | "safeguarding"
  | "verification"
  | "complaints";

export type LegalSection = {
  id: string;
  title: string;
  /** Plain paragraphs; use bullet lines starting with "• " for lists. */
  body: string[];
  /** Optional HTML body (admin-controlled). When set, public pages render this instead of plain body. */
  html?: string;
};

export type LegalDocPath =
  | "/terms"
  | "/privacy"
  | "/cookies"
  | "/refunds"
  | "/safeguarding"
  | "/verification"
  | "/complaints";

export type LegalDoc = {
  id: LegalDocId;
  path: LegalDocPath;
  group: "legal" | "trust";
  title: string;
  navLabel: string;
  summary: string;
  effective: string;
  lastUpdated: string;
  sections: LegalSection[];
};

export const COMPANY = {
  tradingName: "Madrasti.online",
  legalName: "VoxBulk Ltd",
  number: "17096983",
  office: "128 City Road, London, United Kingdom, EC1V 2NX",
  supportEmail: "hello@madrasti.online",
  privacyEmail: "privacy@madrasti.online",
  safeguardingEmail: "safeguarding@madrasti.online",
} as const;

const META = {
  effective: "11 December 2026",
  lastUpdated: "11 December 2026",
} as const;

export const LEGAL_DOCS: LegalDoc[] = [
  {
    id: "terms",
    path: "/terms",
    group: "legal",
    title: "Terms and Conditions",
    navLabel: "Terms & Conditions",
    summary:
      "These terms govern use of Madrasti.online, operated by VoxBulk Ltd. Separate school, tutor and commercial agreements may also apply.",
    ...META,
    sections: [
      {
        id: "about",
        title: "1. About these terms",
        body: [
          "Madrasti.online is operated by VoxBulk Ltd, registered in England and Wales, company number 17096983, registered office 128 City Road, London, United Kingdom, EC1V 2NX. These terms govern use of our website, applications and associated services. Separate school, tutor and commercial agreements may apply.",
        ],
      },
      {
        id: "services",
        title: "2. Our services",
        body: [
          "Madrasti provides school and tutor discovery, school administration, parent and student applications, Arabic exercises, Quran memorisation, homework, progress tracking, communications and online classes, subject to availability and the applicable subscription.",
          "Supplementary learning does not replace compulsory education or qualified educational supervision. We do not claim formal accreditation unless expressly stated and verified. Quran memorisation tools support practice and repetition; they do not certify Tajweed accuracy or replace a qualified teacher.",
        ],
      },
      {
        id: "accounts",
        title: "3. Accounts and eligibility",
        body: [
          "Provide accurate information, protect your credentials and report unauthorised access. Parents or guardians must authorise children's participation where appropriate. Children must not independently enter into paid agreements. Use only accounts and information you are authorised to access.",
        ],
      },
      {
        id: "schools-tutors",
        title: "4. Schools and tutors",
        body: [
          "Schools remain responsible for their own teaching, admissions, staff, safeguarding, records and compliance obligations. Independent tutors must provide accurate qualifications, identity and availability, meet applicable verification requirements, maintain professional conduct and respect children's safety.",
          "Verification badges represent only the specific completed checks described. Where an independent provider supplies teaching, the identity of the contractual provider and relevant conditions must be disclosed before booking. VoxBulk Ltd remains responsible for its own services and statutory obligations.",
        ],
      },
      {
        id: "payments",
        title: "5. Prices, payments and subscriptions",
        body: [
          "Before a purchase, we will disclose the total price, included services, applicable taxes, billing frequency, duration, fees, renewal arrangements and cancellation terms. Payments may be handled by authorised payment providers. Recurring payments require agreement to the relevant arrangements.",
          "Customers can end automatic renewal using the applicable subscription management process or by contacting us. Ending renewal does not affect any separate statutory cancellation or refund right. School subscriptions and paid modules are governed by the applicable business agreement.",
        ],
      },
      {
        id: "cancellation",
        title: "6. Cancellation and refunds",
        body: [
          "See the Cancellations & Refunds policy for cancellation rights, lesson bookings and refunds. Any statutory rights to cancel, including applicable renewal cooling-off rights, and remedies for defective services or digital content remain available. A purchase confirmation will set out the applicable conditions.",
        ],
      },
      {
        id: "conduct",
        title: "7. Acceptable conduct and safeguarding",
        body: [
          "Do not abuse, harass, exploit or threaten others; distribute unlawful or harmful content; impersonate others; submit false credentials; arrange unauthorised private contact with children; disclose another person's information unlawfully; or interfere with platform security.",
          "Report concerns using Report a Concern. We may take proportionate protective action and refer concerns to relevant authorities where appropriate.",
        ],
      },
      {
        id: "classes",
        title: "8. Online classes and recordings",
        body: [
          "Participants must behave professionally and comply with safeguarding requirements. Unauthorised recording, sharing or publication of lessons or children's personal information is prohibited. Where recording is permitted, relevant participants must receive appropriate information and legally required authorisation must be obtained.",
        ],
      },
      {
        id: "ip",
        title: "9. Intellectual property",
        body: [
          "Our software, branding and educational materials belong to VoxBulk Ltd or the relevant rights holders. You may use authorised materials for their intended educational or administrative purpose. You must not unlawfully copy, redistribute, resell or commercially exploit them. You retain rights in your submitted material and grant us the limited permissions necessary to operate the requested service.",
        ],
      },
      {
        id: "accuracy",
        title: "10. Educational accuracy and availability",
        body: [
          "AI-assisted resources may contain errors and should be reviewed where accuracy is particularly important. We do not guarantee examination results, language fluency or successful memorisation. We may maintain or update the service; material changes to paid services will be communicated and appropriate remedies provided where required. Nothing removes our duty to provide services with reasonable care and skill or applicable consumer rights.",
        ],
      },
      {
        id: "suspension",
        title: "11. Suspension and termination",
        body: [
          "We may proportionately restrict or suspend access for serious violations, fraud, security or safeguarding concerns. Where appropriate and safe, we will explain the decision and provide a review route. School data export and retention are governed by the school agreement and applicable law. Consumer remedies are not excluded.",
        ],
      },
      {
        id: "liability",
        title: "12. Liability and governing law",
        body: [
          "Nothing excludes liability for death or personal injury caused by negligence, fraud, fraudulent misrepresentation or any liability that cannot lawfully be excluded. These terms are governed by the law of England and Wales, without limiting mandatory protections or court access available to consumers in their country of residence. Separate business agreements may contain additional lawful provisions.",
        ],
      },
      {
        id: "contact",
        title: "13. Contact and complaints",
        body: [
          `Use Contact Us or see our Complaints Policy. Support email: ${COMPANY.supportEmail}.`,
        ],
      },
    ],
  },
  {
    id: "privacy",
    path: "/privacy",
    group: "legal",
    title: "Privacy Policy",
    navLabel: "Privacy Policy",
    summary:
      "This notice explains how VoxBulk Ltd handles personal information on Madrasti.online, our applications and related services.",
    ...META,
    sections: [
      {
        id: "who",
        title: "1. Who we are",
        body: [
          `Madrasti.online is an educational technology service operated by VoxBulk Ltd, company number ${COMPANY.number}, registered office: ${COMPANY.office}. This notice explains how we handle personal information on our website, applications and related services.`,
          `Privacy enquiries: ${COMPANY.privacyEmail}.`,
        ],
      },
      {
        id: "collect",
        title: "2. Information we collect and where it comes from",
        body: [
          "Depending on the services used, we may receive information directly from users, parents, schools, tutors and service providers, or collect it through use of the platform.",
          "• Account and contact information, including names, email addresses, telephone numbers, age or date of birth, and account roles.",
          "• School enrolment, attendance, homework, assessments, educational progress, Arabic exercises and Quran memorisation records.",
          "• Parent or guardian details, school and tutor profiles, qualifications, references and verification records.",
          "• Learning submissions, messages, support requests and voice recordings where the relevant feature is used.",
          "• Subscription, transaction and billing information; payment details handled by the relevant payment provider.",
          "• Device and usage information, IP addresses, approximate location, security logs and privacy preferences.",
          "We identify required fields when collecting information. If necessary information is not supplied, some services may not be available.",
        ],
      },
      {
        id: "lawful",
        title: "3. Why we use information and our lawful bases",
        body: [
          "Accounts, subscriptions, bookings and delivery of requested services — contract with the individual where necessary; otherwise an appropriate lawful basis such as legitimate interests.",
          "Learning progress, recommendations and administration — contract or legitimate interests in delivering and improving education, where these do not override individual rights; school instructions where acting as processor.",
          "Security, fraud prevention, support and service improvement — legitimate interests in operating a secure, reliable service; legal obligation where applicable.",
          "Tax, regulatory and safeguarding obligations — legal obligation or another applicable basis, including vital interests in emergencies where appropriate.",
          "Optional marketing or features requiring consent — consent where required; legitimate interests only where permitted by applicable rules.",
          "Where information reveals religious beliefs, health details or other special category data, we need both a lawful basis and a separate valid special category condition. Criminal record information is subject to additional legal restrictions.",
        ],
      },
      {
        id: "children",
        title: "4. Children's information",
        body: [
          "We aim to place the best interests of children first. We use children's information for education, account administration, safety and authorised communications. Children should have age-appropriate privacy information and privacy-protective default settings.",
          "Where consent is the basis for an online service offered directly to a child, parental authorisation is required under UK law for children under 13; other countries may have different rules. We do not permit the use of children's personal information for personalised advertising.",
          "Parents and guardians may contact us about their child's account, taking into account the child's own rights and ability to exercise them.",
        ],
      },
      {
        id: "schools",
        title: "5. Schools and tutors",
        body: [
          "When a school determines how its student information is used and instructs us to process it, the school is the controller and VoxBulk Ltd acts as processor under a data processing agreement. For our own account administration, billing, platform security and other purposes that we determine, VoxBulk Ltd acts as controller.",
          "Schools and independent tutors may also act as controllers for their own activities. If a request concerns records controlled by a school, we may direct it to that school and assist as appropriate.",
        ],
      },
      {
        id: "ai",
        title: "6. AI, learning tools and recordings",
        body: [
          "Some features may use automated tools for educational content, learning recommendations, translation, assessment assistance or support. Recommendations are not a substitute for qualified educational judgement. Voice recordings are collected only where a recording feature is used.",
          "We do not permit identifiable children's data to be used for general-purpose AI model training without a separately established lawful basis, appropriate safeguards and clear notice. Where applicable, users can request human review and challenge significant automated decisions.",
        ],
      },
      {
        id: "recipients",
        title: "7. Who receives information",
        body: [
          "Relevant information may be shared with authorised parents, schools and tutors, hosting and communications suppliers, payment processors, educational technology suppliers, professional advisers, verification services and competent authorities where lawful and necessary. We limit access to what is needed for the relevant purpose.",
        ],
      },
      {
        id: "transfers",
        title: "8. International transfers",
        body: [
          "Where personal information is transferred outside the UK or EEA, as applicable, we use legally recognised mechanisms such as adequacy decisions or appropriate contractual safeguards, together with any required assessments. Contact us for information about the applicable safeguards and how to obtain a copy.",
        ],
      },
      {
        id: "retention",
        title: "9. Retention and security",
        body: [
          "We retain information for as long as necessary for its purpose, considering active accounts, school instructions, statutory obligations, dispute periods and safety needs. When information is no longer required, it should be securely deleted or anonymised. We apply appropriate technical and organisational measures to protect information.",
        ],
      },
      {
        id: "rights",
        title: "10. Your rights",
        body: [
          "Depending on the law and processing activity, you may request access, correction, deletion, restriction, portability, objection, withdrawal of consent and safeguards relating to automated decisions. Withdrawal does not affect earlier lawful processing. You may object to direct marketing at any time.",
          `Contact our privacy team at ${COMPANY.privacyEmail} to exercise your rights or make a complaint. We may verify your identity proportionately.`,
          "You may also complain to the Information Commissioner's Office (ico.org.uk) or, where applicable, your local European supervisory authority.",
        ],
      },
      {
        id: "deletion",
        title: "11. Account deletion, cookies and updates",
        body: [
          "Request account deletion via account settings where available or our contact page. Some records may lawfully be retained, and school-controlled records may require school instructions. See the Cookie Policy for device storage information. We will update this notice and notify users of significant changes when appropriate.",
        ],
      },
    ],
  },
  {
    id: "cookies",
    path: "/cookies",
    group: "legal",
    title: "Cookie Policy",
    navLabel: "Cookie Policy",
    summary:
      "Cookies and similar technologies can store or access information on your device. VoxBulk Ltd operates Madrasti.online and uses such technologies in accordance with applicable privacy rules, including PECR and UK GDPR.",
    ...META,
    sections: [
      {
        id: "covers",
        title: "1. What this policy covers",
        body: [
          "Cookies and similar technologies, including local storage, tags, pixels and application SDKs, can store or access information on your device. VoxBulk Ltd operates Madrasti.online and uses such technologies only in accordance with applicable privacy rules, including PECR and UK GDPR.",
        ],
      },
      {
        id: "categories",
        title: "2. Categories of technologies",
        body: [
          "• Essential: technologies necessary for requested functionality, such as authentication, security and core service operations.",
          "• Functional: optional features and preferences, such as interface personalisation, where not covered by a lawful exception.",
          "• Analytics: measurement to improve the service. Optional analytics only run when configured and, where required, after appropriate consent.",
          "• Marketing: optional advertising and campaign measurement where used and permitted. Children's data must not be used for personalised advertising.",
          "Technologies requiring consent must not be activated before valid consent. Where a lawful exception is relied upon, the relevant conditions, transparency and any required objection mechanism must be satisfied.",
        ],
      },
      {
        id: "inventory",
        title: "3. What we use today",
        body: [
          "Essential storage is used for signed-in sessions, security and language preference on this device.",
          "Optional analytics (for example GA4) only run when configured by platform administrators. We do not use children's personal information for personalised advertising.",
          "A detailed production cookie inventory will be published here as third-party technologies are enabled. Browser controls may also allow removal or blocking of cookies; blocking essential cookies can affect requested functionality.",
        ],
      },
      {
        id: "manage",
        title: "4. Manage preferences",
        body: [
          "Rejecting optional cookies should not affect essential services. Browser settings can clear or block cookies. When interactive cookie settings are available on Madrasti, they will be linked from this page and the site footer.",
        ],
      },
      {
        id: "contact",
        title: "5. Contact and changes",
        body: [
          `We update this policy when our technologies or legal requirements change. Contact ${COMPANY.privacyEmail} or see our Privacy Policy for more information.`,
        ],
      },
    ],
  },
  {
    id: "refunds",
    path: "/refunds",
    group: "legal",
    title: "Cancellations & Refunds",
    navLabel: "Cancellations & Refunds",
    summary:
      "How cancellations and refunds work for Madrasti subscriptions, lessons and school business agreements, without limiting statutory consumer rights.",
    ...META,
    sections: [
      {
        id: "self-study",
        title: "1. Self-study subscriptions",
        body: [
          "Arabic learning exercises and Quran memorisation subscriptions may be cancelled for future renewal through the relevant subscription management process. Unless a statutory or contractual refund entitlement applies, access continues until the end of the paid period.",
        ],
      },
      {
        id: "consumer",
        title: "2. Consumer cancellation rights",
        body: [
          "UK consumers generally have 14 days to cancel qualifying distance contracts. For services and digital content, the period generally begins the day after the contract is entered into.",
          "Where applicable, a consumer requesting early performance of a service may be liable for a lawful proportionate charge. For digital content supplied immediately, cancellation rights may be lost only if the legal conditions, including express consent, acknowledgement and required confirmation, have been met. Any additional statutory renewal cancellation rights apply where required.",
        ],
      },
      {
        id: "lessons",
        title: "3. Lessons and tutoring",
        body: [
          "Lesson cancellation and rescheduling conditions are displayed before booking. Where a provider cancels a paid lesson, an appropriate refund or mutually agreed alternative will be offered in accordance with the applicable contract and law.",
          "Fees and marketplace purchases processed for schools or independent sellers follow the seller's or school's stated policy unless a refund is required by law.",
        ],
      },
      {
        id: "schools",
        title: "4. School subscriptions",
        body: [
          "Business subscriptions, modules and related services are governed by the relevant agreement with VoxBulk Ltd.",
        ],
      },
      {
        id: "faulty",
        title: "5. Faulty or unavailable services",
        body: [
          "If purchased digital content or services are defective or not supplied as agreed, contact us. We will provide appropriate statutory remedies, which may include repair, replacement, repeat performance, price reduction or refund as applicable.",
        ],
      },
      {
        id: "how",
        title: "6. How to cancel or request a refund",
        body: [
          `Contact us through Contact Us or email ${COMPANY.supportEmail}. You may use the following cancellation wording or make another clear statement:`,
          "I give notice that I cancel my contract for the following service or digital content: [service]. Ordered on: [date]. Name: [name]. Address: [address]. Date: [date].",
          "Refunds due under law will be issued within the applicable statutory deadline and normally by the original payment method. Nothing in this policy restricts statutory consumer rights.",
        ],
      },
    ],
  },
  {
    id: "safeguarding",
    path: "/safeguarding",
    group: "trust",
    title: "Safeguarding Policy",
    navLabel: "Safeguarding",
    summary:
      "The safety, dignity and wellbeing of children are central to Madrasti.online. This policy applies to our staff, participating schools, teachers, tutors, parents, learners and other platform users.",
    ...META,
    sections: [
      {
        id: "commitment",
        title: "1. Our commitment",
        body: [
          "We aim to provide a safe, respectful and age-appropriate online learning environment. Abuse, exploitation, grooming, harassment, discrimination, bullying and inappropriate contact are not acceptable.",
        ],
      },
      {
        id: "responsibilities",
        title: "2. Responsibilities",
        body: [
          "VoxBulk Ltd designates a safeguarding lead responsible for receiving concerns, coordinating responses and maintaining appropriate records. Schools and tutors must meet applicable child protection responsibilities, maintain professional boundaries and cooperate with lawful safeguarding investigations.",
          `Safeguarding contact: ${COMPANY.safeguardingEmail}.`,
        ],
      },
      {
        id: "recruitment",
        title: "3. Safer recruitment and verification",
        body: [
          "Tutors working with children must satisfy the applicable identity, qualifications, references and safeguarding checks before being approved for the relevant services. Criminal record checks must be appropriate to the role and jurisdiction, including DBS checks in the UK where eligible and overseas checks where relevant. Verification is not a guarantee of future conduct.",
        ],
      },
      {
        id: "online",
        title: "4. Online learning and communications",
        body: [
          "Lessons and messages must be professional and related to education. Tutors must not request unnecessary personal details, initiate inappropriate private contact or arrange unauthorised meetings with children. Recording or sharing children's images, voices or information without appropriate authorisation is prohibited. Parents should be able to raise concerns without fear of retaliation.",
        ],
      },
      {
        id: "report",
        title: "5. How to report a concern",
        body: [
          "Use Report a Concern. Do not investigate suspected abuse yourself or confront the person concerned if doing so could put someone at risk. Safeguarding information should be shared only with those who need it to protect a child or comply with the law.",
        ],
      },
      {
        id: "responding",
        title: "6. Responding to reports",
        body: [
          "Reports will be assessed according to risk. The responsible person may take protective action, preserve relevant information securely, restrict accounts or refer concerns to children's services, police or other competent authorities. We cannot promise absolute confidentiality where disclosure is necessary to protect someone or required by law.",
        ],
      },
      {
        id: "emergencies",
        title: "7. Emergencies",
        body: [
          "Madrasti is not an emergency service. If a child is in immediate danger in the UK, call 999. Outside the UK, contact your local emergency services. For non-emergency child protection concerns, you may also contact the relevant local children's services or police.",
        ],
      },
      {
        id: "review",
        title: "8. Review",
        body: [
          "This policy is reviewed regularly and following significant incidents or changes in law, guidance or platform operations. VoxBulk Ltd is responsible for implementing the platform's safeguarding procedures.",
        ],
      },
    ],
  },
  {
    id: "verification",
    path: "/verification",
    group: "trust",
    title: "Tutor Verification",
    navLabel: "Tutor Verification",
    summary:
      "Madrasti's verification approach distinguishes between different types of checks rather than treating a single badge as a guarantee of suitability.",
    ...META,
    sections: [
      {
        id: "checks",
        title: "1. Types of checks",
        body: [
          "• Identity — relevant identity evidence has been checked.",
          "• Qualifications — specified qualification documents or credentials have been reviewed.",
          "• Teaching references — relevant references have been obtained and checked.",
          "• Criminal record / safeguarding — the appropriate eligible checks for the role and country have been reviewed.",
          "• Professional conduct — required conduct and safeguarding commitments have been accepted; training status is shown separately where applicable.",
        ],
      },
      {
        id: "badges",
        title: "2. Understanding badges",
        body: [
          "Only checks actually completed should be shown as verified. A pending or unavailable check must not be displayed as completed. A badge is not government accreditation, a guarantee of teaching quality, a guarantee of safety or certification of Quran recitation accuracy. Where appropriate, the type and date of the check should be clear.",
        ],
      },
      {
        id: "international",
        title: "3. International tutors",
        body: [
          "Requirements vary by jurisdiction. Relevant overseas identity, qualification and criminal record checks may be needed. A UK DBS check does not replace appropriate overseas checks. Where a required check cannot be completed, the tutor should not be approved for the affected role until the risk and requirements have been addressed.",
        ],
      },
      {
        id: "choosing",
        title: "4. Choosing a tutor",
        body: [
          "Parents should consider the tutor's experience, relevant qualifications, teaching approach, completed checks and suitability for their child. Families can ask questions before booking.",
        ],
      },
      {
        id: "concern",
        title: "5. Raise a concern",
        body: [
          "If you believe a profile contains misleading information or a tutor has behaved inappropriately, use Report a Concern.",
        ],
      },
    ],
  },
  {
    id: "complaints",
    path: "/complaints",
    group: "trust",
    title: "Complaints Policy",
    navLabel: "Complaints",
    summary:
      "VoxBulk Ltd aims to provide a fair and respectful service through Madrasti.online. This policy explains how to raise a complaint and what happens next.",
    ...META,
    sections: [
      {
        id: "making",
        title: "1. Making a complaint",
        body: [
          "You may complain about educational services, payments, subscriptions, platform content, tutor or school conduct, technical problems, customer service or personal information.",
          "Use Contact Us and select the appropriate complaint category. Include relevant dates, transaction or account references where available, and the outcome you are seeking. Do not send passwords or payment card details.",
        ],
      },
      {
        id: "next",
        title: "2. What happens next",
        body: [
          "We aim to acknowledge complaints within two working days and provide an initial substantive response within ten working days where reasonably possible. Complex matters may require more time, in which case we aim to explain the delay.",
        ],
      },
      {
        id: "escalation",
        title: "3. Escalation and review",
        body: [
          "If dissatisfied with the initial outcome, you may request further review. We will consider additional information and explain the outcome. Where required, we will provide information about applicable dispute resolution arrangements. Nothing prevents you from exercising statutory rights or contacting a competent authority.",
        ],
      },
      {
        id: "safety",
        title: "4. Child safety concerns",
        body: [
          "Use Report a Concern for safeguarding matters rather than the ordinary complaints process. In an emergency, contact emergency services immediately.",
        ],
      },
      {
        id: "data",
        title: "5. Data protection complaints",
        body: [
          `For privacy concerns, contact ${COMPANY.privacyEmail}. We will handle data protection complaints in accordance with applicable statutory requirements. You may also complain to the ICO or another competent supervisory authority.`,
        ],
      },
      {
        id: "contact",
        title: "6. Contact",
        body: [
          `${COMPANY.legalName}, ${COMPANY.office}. Support email: ${COMPANY.supportEmail}.`,
        ],
      },
    ],
  },
];

export function getLegalDoc(id: LegalDocId): LegalDoc {
  const doc = LEGAL_DOCS.find((d) => d.id === id);
  if (!doc) throw new Error(`Unknown legal doc: ${id}`);
  return doc;
}

export function legalDocsByGroup(group: "legal" | "trust"): LegalDoc[] {
  return LEGAL_DOCS.filter((d) => d.group === group);
}
