/**
 * The text of the Terms & Conditions, Privacy Policy and Community Guidelines.
 *
 * Everything the pages say lives in this ONE file, in plain text, so a lawyer's
 * corrections can be made here without touching any page code.
 *
 * Items marked "CONFIRM WITH LAWYER" are numbers or names that were still open
 * when this was written. Change them here and every page updates.
 */

// ---------------------------------------------------------------------------
// Things to confirm (change here, in one place)
// ---------------------------------------------------------------------------

/** The company or person who runs VerifiedRoomie, as registered. CONFIRM WITH LAWYER. */
export const LEGAL_NAME = "VerifiedRoomie";

/** Registered address. Leave empty until you have one; the pages leave it out when empty. */
export const LEGAL_ADDRESS = "";

/** Support email. Change it when you set up an address on your own domain. */
export const SUPPORT_EMAIL = "askverifiedroomie@gmail.com";

/** Shown at the top of every legal page. Update it each time the text changes. */
export const LAST_UPDATED = "2 December 2026";

/** Saved with each new account so there is a record of what they agreed to. */
export const LEGAL_VERSION = "2026-12-02";

/** How long messages from logged-out visitors are kept. CONFIRM WITH LAWYER. */
const VISITOR_MESSAGE_MONTHS = 12;

/** How quickly we answer data requests. CONFIRM WITH LAWYER. */
const REPLY_DAYS = 30;

/** Days a deleted listing or account can remain in a provider's backup. CONFIRM WITH LAWYER. */
const BACKUP_DAYS = 7;

/** Nigerian state whose courts handle disputes. Empty = "the courts of Nigeria". CONFIRM WITH LAWYER. */
const GOVERNING_STATE = "";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LegalItem = string | { label: string; text: string };

export type LegalSection = {
  heading: string;
  /** Paragraphs shown before the list */
  paragraphs?: string[];
  bullets?: LegalItem[];
  /** How the bullets look: a dot (default), a red cross (not allowed) or an alert mark (important) */
  bulletStyle?: "dot" | "cross" | "alert";
  /** Paragraphs shown after the list */
  after?: string[];
};

export type LegalDoc = {
  slug: "terms" | "privacy" | "community-guidelines";
  title: string;
  description: string;
  intro: string[];
  sections: LegalSection[];
};

const contactLines = [
  LEGAL_NAME + (LEGAL_ADDRESS ? `, ${LEGAL_ADDRESS}` : ""),
  `Email: ${SUPPORT_EMAIL}`,
];

// ---------------------------------------------------------------------------
// Terms & Conditions
// ---------------------------------------------------------------------------

export const terms: LegalDoc = {
  slug: "terms",
  title: "Terms & Conditions",
  description:
    "The rules for using VerifiedRoomie: who can join, how connect points and requests work, and what we expect from everyone.",
  intro: [
    `Welcome to VerifiedRoomie, a website and web app run by ${LEGAL_NAME} ("we", "us", "our").`,
    "By creating an account or using VerifiedRoomie, you agree to these Terms and to our Privacy Policy. If you do not agree, please do not use VerifiedRoomie.",
  ],
  sections: [
    {
      heading: "About VerifiedRoomie",
      paragraphs: [
        'VerifiedRoomie helps people who have a room or apartment to share ("owners") meet people who are looking for one ("seekers").',
        "We provide the platform only. We are not a landlord, agent or broker. We are not a party to any rent, housing or roommate arrangement between users. We do not own, manage or inspect any property, and we do not guarantee any listing or any person.",
      ],
    },
    {
      heading: "Who can use it",
      bullets: [
        "You must be at least 18 years old.",
        "You may have one account only, and each account needs its own phone number.",
        "The information you give must be true, and you must keep it up to date.",
        "You must use VerifiedRoomie only for lawful purposes and only to find a roommate or a room.",
      ],
    },
    {
      heading: "Your account",
      bullets: [
        "You are responsible for keeping your password safe and for everything done through your account.",
        "You must not share your account, sell it or pretend to be someone else.",
        "To protect everyone, you are signed out automatically after a short time away from the app.",
        "You can switch between seeker and owner, but not more than once every 7 days.",
      ],
    },
    {
      heading: "Your profile and verification badges",
      paragraphs: [
        "Your full name and gender are set when you register and cannot be changed afterwards. Contact us if one was entered by mistake.",
        "Badges show limited checks only:",
      ],
      bullets: [
        { label: "Email verified", text: "you confirmed your email address." },
        {
          label: "Photo verified",
          text: "our team looked at your profile photo and found it to be a clear photo of a person.",
        },
        {
          label: "ID verified",
          text: "our team reviewed an identity document you submitted.",
        },
        {
          label: "Apartment verified",
          text: "our team reviewed the listing information you gave.",
        },
      ],
      after: [
        "No badge is a guarantee about a person or a property, and no badge replaces your own checks.",
      ],
    },
    {
      heading: "Listings",
      bullets: [
        "Each owner may have one listing.",
        "A listing must describe a real place that you have the right to offer, with accurate price, area, availability and photos of that place.",
        "You must confirm availability regularly. A listing that has not been confirmed for 30 days stops showing to seekers until you confirm it again.",
        "Do not put phone numbers or other contact details in your bio, listing description or photos. Contact details are shared only through the connection process described below.",
        "We may hide, edit or remove any listing that breaks these Terms.",
      ],
    },
    {
      heading: "Connect points and requests",
      bullets: [
        "A seeker uses one connect point to send a request to an owner.",
        "New accounts start with no connect points. Points are bought in packages and do not expire. We may change the packages and prices.",
        "The point is not returned if the owner declines the request, or if you cancel it yourself.",
        "The point is returned if the request is not answered within 7 days and expires, if the listing is deleted, if the owner deletes their account, or if the owner switches to a seeker account.",
        "When a request is accepted, each person's phone number is shown to the other.",
        "Connect points have no cash value and cannot be transferred, sold or exchanged.",
        "If we start selling connect points, extra payment terms will apply and will be shown to you before you buy.",
      ],
    },
    {
      heading: "Your safety and your decisions",
      paragraphs: [
        "Meeting people and renting a room carry real risk. Never pay anyone before you have seen the place and met the person. Meet in daylight, tell someone where you are going, and read our Safety tips.",
        "You alone decide whether to contact, meet or live with anyone you find here.",
      ],
    },
    {
      heading: "Rules",
      paragraphs: ["You must not:"],
      bullets: [
        "post fake or misleading listings, or ask anyone for money before they have seen the place;",
        "commit or attempt fraud or scams, make threats, harass anyone, or send sexual or abusive messages;",
        "pretend to be someone else, or use a profile photo that is not of you;",
        "share another person's private information, or upload photos of people without their consent;",
        "post anything illegal, or use VerifiedRoomie for anything other than finding a roommate or a room;",
        "create more than one account, give or sell access to your account, or try to avoid limits, points or security checks;",
        "copy or collect data from the site by automated means, or interfere with how the service works.",
      ],
      after: ["Please also read our Community Guidelines, which explain what good behaviour looks like."],
    },
    {
      heading: "Reports, suspension and appeals",
      paragraphs: [
        "Users can report accounts and listings. We may warn, hide, suspend or remove any account or listing, with or without notice, if we believe these Terms have been broken or someone may be at risk.",
        'Where we can, we will show you the reason on your suspended-account page. You may appeal by using the Contact page and choosing "Appeal a suspension". We will review it and reinstate your account if we agree it was a mistake. Our decision after review is final.',
      ],
    },
    {
      heading: "Your content",
      paragraphs: [
        "You keep ownership of what you post. You give us a non-exclusive, worldwide, royalty-free licence to host, store, display and process it only to run and improve VerifiedRoomie.",
        "The licence ends when you delete the content or your account, except for copies we must keep by law.",
      ],
    },
    {
      heading: "Our content",
      paragraphs: [
        "The VerifiedRoomie name, logo, design and software belong to us and are protected by law. You may not copy, reproduce, change or distribute any part of the platform without our written permission.",
      ],
    },
    {
      heading: "Ending your account",
      paragraphs: [
        "You may delete your account at any time in the app. Your profile, listing, photos and other information are then removed as described in the Privacy Policy, and any unused connect points are lost.",
      ],
    },
    {
      heading: "The service as it is, and our limits",
      paragraphs: [
        "We work to keep VerifiedRoomie running, but we do not promise it will always be available or free of errors. We may change, pause or stop features.",
        "To the fullest extent the law allows, we are not responsible for what users do or say, for deals, payments or disputes between users, for loss of money, property or time caused by another user, or for personal injury arising from meeting or living with anyone found through the service.",
        "Nothing in these Terms removes any right or liability that cannot lawfully be removed.",
      ],
    },
    {
      heading: "Governing law",
      paragraphs: [
        GOVERNING_STATE
          ? `These Terms are governed by the laws of the Federal Republic of Nigeria. Disputes will be handled by the courts of ${GOVERNING_STATE} State.`
          : "These Terms are governed by the laws of the Federal Republic of Nigeria. Disputes will be handled by the courts of Nigeria.",
        "Before going to court, please contact us so we can try to resolve it.",
      ],
    },
    {
      heading: "Changes to these Terms",
      paragraphs: [
        'We may update these Terms. When we make important changes, we will update the "Last updated" date and tell you in the app or by email.',
        "If you keep using VerifiedRoomie after a change takes effect, you accept the new Terms.",
      ],
    },
    {
      heading: "Contact us",
      paragraphs: ["If you have questions about these Terms, contact us:", ...contactLines],
    },
  ],
};

// ---------------------------------------------------------------------------
// Privacy Policy
// ---------------------------------------------------------------------------

export const privacy: LegalDoc = {
  slug: "privacy",
  title: "Privacy Policy",
  description:
    "What personal information VerifiedRoomie collects, why, who can see it, how long we keep it and what rights you have.",
  intro: [
    `${LEGAL_NAME} ("we", "us", "our") runs VerifiedRoomie and is responsible for the personal information described here. We follow the Nigeria Data Protection Act 2023.`,
    "This page explains what we collect, why, who sees it, and what rights you have.",
  ],
  sections: [
    {
      heading: "Information we collect",
      bullets: [
        {
          label: "Account",
          text: "your email address, your password (stored scrambled, never readable by us) and your phone number.",
        },
        {
          label: "Profile",
          text: "your full name, gender, date of birth, occupation, smoking preference, optional religion, bio, profile photo, preferred roommate gender, and where and which apartment types you are looking for.",
        },
        {
          label: "Listings",
          text: "apartment type, yearly price, city and area, move-in date, description, house rules, photos and video.",
        },
        {
          label: "Identity documents",
          text: "a photo of an ID that you choose to submit for verification.",
        },
        {
          label: "Activity",
          text: "connection requests, saved listings, blocks, reports, notifications, connect points, and when you were last active.",
        },
        {
          label: "Messages to us",
          text: "your name, email, message, the page you were on, your device type and your network address.",
        },
        {
          label: "Technical",
          text: "your network address, browser type and the cookies that keep you logged in.",
        },
      ],
      after: [
        "Some of this is sensitive. Religion is optional and we collect it only if you choose to give it. Identity documents and profile photos are collected only for the verification you ask for.",
      ],
    },
    {
      heading: "How we use your information",
      bullets: [
        "To create and protect your account and run the service you signed up for.",
        "To show your profile and listing to other users and to power search and filters.",
        "To verify identity documents and photos and give you badges.",
        "To run connection requests, connect points and refunds.",
        "To keep users safe, prevent fraud, handle reports and appeals, and enforce our Terms.",
        "To email you about requests, account activity and appeals.",
        "To answer your messages and stop spam.",
        "To follow the law.",
      ],
    },
    {
      heading: "Our legal basis",
      bullets: [
        { label: "Contract", text: "we need your information to provide the service you signed up for." },
        {
          label: "Consent",
          text: "you give us optional details such as religion, and you choose to submit an ID or photo for verification. You can withdraw consent at any time.",
        },
        {
          label: "Legitimate interests",
          text: "keeping the platform safe, preventing fraud and handling reports.",
        },
        { label: "Legal duty", text: "where Nigerian law requires us to keep or share information." },
      ],
    },
    {
      heading: "Who can see what",
      bullets: [
        "Other users can see your profile photo, full name, age, gender, occupation, smoking preference, religion if you gave it, your bio, your badges, and the city or area you are looking in. Listing details are shown on the listing.",
        "Your phone number is shown only to the person you are connected with, after a request is accepted.",
        "Your email address is never shown to other users.",
        "Your date of birth is not shown to other users. They see your age only.",
        "Identity documents are seen only by our admin team for verification, and are never shown to other users.",
        "Our admin team can see the account and listing information needed to review reports, photos, verification and appeals.",
      ],
    },
    {
      heading: "Who handles information for us",
      paragraphs: [
        "We use trusted providers who handle information only on our instructions:",
      ],
      bullets: [
        { label: "Supabase", text: "database, login and file storage (hosted in Ireland)." },
        { label: "Vercel", text: "website hosting." },
        { label: "Resend", text: "sending emails." },
        { label: "Google", text: "our support email inbox." },
      ],
      after: [
        "If we add online payments, a payment provider will handle payment details and we will not see or store your card number.",
        "We do not sell or rent your personal information. We do not use advertising trackers. We may share information with the police or other authorities when the law requires it, or to protect someone's safety.",
      ],
    },
    {
      heading: "Cookies",
      paragraphs: [
        "We use only essential cookies that keep you logged in and keep the service secure. We do not use advertising or tracking cookies.",
      ],
    },
    {
      heading: "Transfers outside Nigeria",
      paragraphs: [
        "Our providers store or process information outside Nigeria, including in Ireland and the United States. We use providers that protect personal information by contract, as the Nigeria Data Protection Act requires.",
      ],
    },
    {
      heading: "How long we keep information",
      paragraphs: ["We keep your information while your account is active."],
      bullets: [
        {
          label: "Deleting a listing",
          text: "removes the listing, its photos and its video straight away. Connections made through it end, and requests still waiting return the connect point to the seeker.",
        },
        {
          label: "Deleting your account",
          text: "removes your profile, phone number, listing, photos, video, identity documents, profile photo, requests, saved listings, blocks, notifications and any messages you sent us while logged in. This happens the moment you confirm, and you cannot undo it.",
        },
        {
          label: "Requests nobody answers",
          text: "are removed automatically after 7 days, and the connect point is returned to the sender.",
        },
        {
          label: "Removing a card from your Requests page",
          text: "hides a connection or a declined request from your own list. A declined request is deleted straight away. A connection is deleted for good once both people have removed it.",
        },
        {
          label: "Reports",
          text: "about other people are kept only as long as the account concerned exists. Reports you made about someone else are removed when you delete your account.",
        },
        {
          label: "Messages from visitors who were not logged in",
          text: `cannot be linked to an account, so they are kept for ${VISITOR_MESSAGE_MONTHS} months and then deleted.`,
        },
        {
          label: "Copies we cannot remove ourselves",
          text: `our email provider keeps a log of the emails we send for a limited time, and database backups, if they are switched on, are overwritten after about ${BACKUP_DAYS} days. Deleted information can remain in these for that time.`,
        },
        "We may keep limited records for longer where the law requires it, or where we need them to deal with fraud or a dispute.",
      ],
    },
    {
      heading: "Security",
      paragraphs: [
        "We limit who can access information, use encrypted connections, restrict database access so users see only what they should, and limit how often sign-ups and messages can be sent.",
        "No system is completely safe. If a breach puts your information at risk, we will tell the Nigeria Data Protection Commission and the people affected, as the law requires.",
      ],
    },
    {
      heading: "Your rights",
      paragraphs: ["You may ask us to:"],
      bullets: [
        "give you a copy of your information;",
        "correct information that is wrong;",
        "delete your information;",
        "restrict or object to how we use it;",
        "move it to another service;",
        "stop using information you gave us with your consent.",
      ],
      after: [
        `You can edit most profile details in the app and delete your account from there. For anything else, email ${SUPPORT_EMAIL}. We will reply within ${REPLY_DAYS} days.`,
        "You may also complain to the Nigeria Data Protection Commission.",
      ],
    },
    {
      heading: "Children",
      paragraphs: [
        "VerifiedRoomie is for people aged 18 and over. We do not knowingly collect information from anyone younger, and we will delete it if we learn that we have.",
      ],
    },
    {
      heading: "Changes to this policy",
      paragraphs: [
        'We may update this policy. Important changes will be shown in the app or sent by email, and the "Last updated" date above will change.',
      ],
    },
    {
      heading: "Contact us",
      paragraphs: [
        "If you have questions or complaints about this policy or how your information is handled, contact us:",
        ...contactLines,
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Community Guidelines
// ---------------------------------------------------------------------------

export const guidelines: LegalDoc = {
  slug: "community-guidelines",
  title: "Our Community Guidelines",
  description:
    "How we expect everyone on VerifiedRoomie to behave, so that finding a housemate stays safe, honest and respectful.",
  intro: [
    "VerifiedRoomie is an inclusive community where everyone is expected to treat each other with respect. Bad behaviour and discrimination are not acceptable and can lead to a warning, a suspended account or permanent removal from the community.",
    "These guidelines apply to both seekers and owners, and they go together with our Terms & Conditions.",
  ],
  sections: [
    {
      heading: "What we expect from you",
      paragraphs: ["As a member of VerifiedRoomie, you are expected to:"],
      bullets: [
        "Treat every member with respect and stay polite in all your messages and calls.",
        "Use VerifiedRoomie only to find a roommate or a room and to share housing costs. Do not approach people for any other reason.",
        "Treat everyone equally, whatever their tribe, religion, gender, age, disability or background.",
        "List only a real place that is fit to live in, and that you would be happy to live in yourself.",
        "Be truthful about yourself, your housemates and your property. Use your real name and a clear photo of yourself.",
        "Keep your listing up to date, and confirm it when we ask you to.",
        "Keep phone numbers out of your bio, listing and photos. Numbers are shared only after a request is accepted.",
        "Reply to requests, or decline them politely, so nobody is left waiting.",
        "Obey the laws of Nigeria.",
      ],
    },
    {
      heading: "What is not allowed",
      paragraphs: ["Unacceptable behaviour includes, but is not limited to:"],
      bulletStyle: "cross",
      bullets: [
        "Offensive, abusive or insulting language",
        "Threats, harassment, and physical or verbal violence",
        "Using VerifiedRoomie for dating",
        "Offering free or cheaper rent in exchange for sexual favours",
        "Explicit or suggestive messages",
        "Sending or asking for inappropriate photos",
        "Fake or misleading listings, or photos of a place that is not yours to offer",
        "Asking for money, a deposit or any fee before the other person has seen the place",
        "Pretending to be someone else, or using a photo that is not of you",
        "Sharing another person's private information or photos without their permission",
        "Sending requests to people in bulk, creating more than one account, or trying to get around limits, points or security checks",
        "Using someone's phone number for anything other than arranging to live together",
      ],
    },
    {
      heading: "Important to know",
      bulletStyle: "alert",
      bullets: [
        "Breaking these standards, or any of our other terms, can lead to a warning, a hidden listing, a suspended account or permanent removal. Where the law requires it, we may report serious cases to the police or other authorities.",
        "Content on VerifiedRoomie is created by members. Our badges show limited checks only. We do not visit properties or meet members in person, so always do your own checks and read our Safety tips.",
        "Contact details are shared only after a request is accepted. After that, you talk by phone or WhatsApp outside the website, so stay careful and never pay before you have seen the place and met the person.",
        "To help us remove inappropriate content and behaviour, use the Report button at the bottom of any listing or profile. You can also use Block to stop someone from contacting you.",
        `You can also report a problem by email to ${SUPPORT_EMAIL}. Please include screenshots that clearly show the content that breaks these standards, together with the person's name, email or phone number.`,
        "If you think we made a mistake, you can appeal through the Contact page.",
      ],
      after: ["Read our Terms & Conditions and Safety tips to learn more."],
    },
    {
      heading: "Contact us",
      paragraphs: ["Questions about these guidelines? Contact us:", ...contactLines],
    },
  ],
};