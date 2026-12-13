// Privacy Notice and Terms of Use shown in the app (sign-up and Profile).
// Written for C-19 Motor Shop; have the shop owner check the details (contact
// person, retention period) before release. Kept in English, the usual
// language for legal text in the Philippines.

export type LegalDoc = 'privacy' | 'terms';
export type LegalSection = { heading: string; body: string[] };

export const LEGAL_UPDATED = 'December 8, 2026';

// Who people contact about their data. Fill in before release.
export const SHOP_CONTACT = 'the front desk of C-19 Motor Shop (in person, or through Messages on any of your bookings)';

export const PRIVACY: LegalSection[] = [
  {
    heading: 'Who we are',
    body: [
      'MotoCare is the booking and repair tracking app of C-19 Motor Shop. The shop decides how your personal data is used and is responsible for it under the Data Privacy Act of 2012 (Republic Act No. 10173).',
    ],
  },
  {
    heading: 'What we collect',
    body: [
      'Account details: your name, email address, mobile number, home address and, if you add one, a profile photo. If you sign in with Google, we receive your name, email address and Google profile photo link.',
      'Motorcycle details: model, plate number and odometer readings.',
      'Service records: your bookings, notes to the mechanic, the work done, parts and labour, prices, payments, ratings and messages with the shop.',
      'Card and e-wallet details are entered on PayMongo’s secure page. The shop never sees or stores them; we only keep the payment method, amount and PayMongo reference.',
    ],
  },
  {
    heading: 'Why we use it',
    body: [
      'To book, carry out and track your repairs, contact you about them (in the app and by email), keep your service history and remind you of appointments and upcoming services.',
      'To process payments and keep sales records required by Philippine tax rules.',
      'To improve our service, using your ratings and comments.',
      'We do not sell your data or use it for advertising.',
    ],
  },
  {
    heading: 'Who else handles it',
    body: [
      'Supabase (hosting and database), Google (email delivery and, if you use it, Google sign-in) and PayMongo (online payments) process data for us under their own security and privacy terms. Shop staff and the mechanic assigned to your job see the details they need for the job.',
    ],
  },
  {
    heading: 'How long we keep it',
    body: [
      'Your account data is kept until you delete your account. Records of completed jobs and payments are kept as long as Philippine tax law requires, but once you delete your account they no longer show your name or contact details (only the motorcycle model and plate).',
    ],
  },
  {
    heading: 'Your rights',
    body: [
      'You may access and correct your data (Profile), download your receipts (History), and delete your account at any time (Profile → Delete account). You may also object to processing, ask for a copy of your data, and file a complaint with the National Privacy Commission (privacy.gov.ph).',
      `For any privacy question or request, contact ${SHOP_CONTACT}.`,
    ],
  },
];

export const TERMS: LegalSection[] = [
  {
    heading: 'Using MotoCare',
    body: [
      'You need an account to book. Give true details and keep your password private; you are responsible for bookings made with your account.',
    ],
  },
  {
    heading: 'Bookings',
    body: [
      'A booking reserves a time slot. Please arrive on time; the shop allows a 30-minute grace period. You can reschedule or cancel a booking in the app until work starts. If you miss your appointment the shop may mark it as a no-show.',
      'Joining a waitlist does not reserve a slot: when one opens, the first person to book it gets it.',
    ],
  },
  {
    heading: 'Prices and extra work',
    body: [
      'Service prices in the app are estimates. If the mechanic finds that extra parts or labour are needed, you will be asked to approve each item first; nothing is added to your bill without your approval. The final amount is shown on your receipt.',
    ],
  },
  {
    heading: 'Payment',
    body: [
      'Pay at the shop (cash, GCash, Maya or card) or online in the app once the job is completed. Online payments are processed by PayMongo. Refunds, where due, are made by the shop.',
    ],
  },
  {
    heading: 'Messages and ratings',
    body: ['Be respectful in messages and ratings. The shop may close a conversation or remove content that is abusive.'],
  },
  {
    heading: 'Changes',
    body: [
      'The shop may update the app and these terms. Important changes will be announced in the app. Questions? Contact ' + SHOP_CONTACT + '.',
    ],
  },
];
