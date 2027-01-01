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
export const LEGAL_NAME = "Atel Solprovider Enterprise (trading as VerifiedRoomie)";

/** Registered address. Leave empty until you have one; the pages leave it out when empty. */
export const LEGAL_ADDRESS = "Abuja, Nigeria";

/** Support email. Change it when you set up an address on your own domain. */
export const SUPPORT_EMAIL = "askverifiedroomie@gmail.com";

/** Shown at the top of every legal page. Update it each time the text changes. */
export const LAST_UPDATED = "24 December 2026";

/** Saved with each new account so there is a record of what they agreed to. */
export const LEGAL_VERSION = "2026-12-24";

/**
 * True from the soft open (18 Dec 2026): real payments are open through Paystack.
 * The FAQ then says that points can be bought; when false it says payments are not open yet.
 */
export const PAYMENTS_LIVE = true;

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
        'VerifiedRoomie helps people who have a room or apartment to share ("owners") meet people who are looking for one ("seekers"). Seekers can also search together in a group ("Looking Together"), and estate agents ("agents") can show vacant apartments to groups that are ready to rent and to seekers who are renting on their own.',
        "We provide the platform only. We are not a landlord, agent or broker. We are not a party to any rent, housing or roommate arrangement between users. Agents are independent people. We do not employ, represent or endorse them, we do not take part in their rent or fees, and we do not own, manage or inspect any property. We do not guarantee any apartment, group, agent or person.",
      ],
    },
    {
      heading: "Who can use it",
      bullets: [
        "You must be at least 18 years old.",
        "You may have one account only, and each account needs its own phone number.",
        "The information you give must be true, and you must keep it up to date.",
        "You must use VerifiedRoomie only for lawful purposes and only to find a roommate or a room.",
        "An agent account is for estate agents only. An agent must have an approved ID before posting, cannot look for roommates and cannot switch to another type of account.",
      ],
    },
    {
      heading: "Your account",
      bullets: [
        "You are responsible for keeping your password safe and for everything done through your account.",
        "You must not share your account, sell it or pretend to be someone else.",
        "To protect everyone, you are signed out automatically after a short time away from the app.",
        "You can switch between seeker and owner, but not more than once every 7 days. When you switch, requests still waiting are cancelled and any Connect Points spent on them go back to the sender.",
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
          text: "our team reviewed an identity document you submitted. Agents must have this before they can post.",
        },
        {
          label: "Apartment verified",
          text: "our team reviewed the apartment information you gave. We may ask you for proof that you may offer the place, such as a tenancy or ownership document or a utility bill, and we may remove an apartment if the proof is not given.",
        },
      ],
      after: [
        "No badge is a guarantee about a person or a property, and no badge replaces your own checks.",
      ],
    },
    {
      heading: "Apartments",
      bullets: [
        "Each owner may have one apartment.",
        "An apartment must describe a real place that you have the right to offer, with accurate price, area, availability and photos of that place.",
        "You must confirm availability regularly. An apartment that has not been confirmed for 30 days stops showing to seekers until you confirm it again. We send a reminder after 25 days, and we may ask you whether you found your roommate after you accept a connection. If you found someone, please close your apartment.",
        "Do not put phone numbers or other contact details in your bio, apartment description or photos. Contact details are shared only through the connection process described below.",
        "We may hide, edit or remove any apartment that breaks these Terms. When we remove an apartment, the owner is told why.",
        "An apartment that copies another person's photos or text may be treated as a duplicate and removed.",
        "Other owners can see your apartment on a read-only \"Similar apartments\" page: the apartment type, area, yearly rent, how long ago it was posted and the first photo of the room. They do not see your name, your own photo, the exact address or your contact details.",
      ],
    },
    {
      heading: "Seekers connecting with each other",
      bullets: [
        "Seekers can see other seekers, men and women, and ask to connect without forming a group. This is on by default and each seeker can switch it off in the Seekers tab.",
        "Sending a roommate request costs one connect point. Accepting is free. A declined request or a request you cancel yourself is not refunded. A request that is not answered within 3 days ends by itself and the point is returned. The point is also returned if the other person deletes their account or stops being a seeker.",
        "Phone numbers are shared only after the other seeker accepts. Do not use these requests for dating, adverts or anything other than finding a housemate. Use Report or Block if someone breaks the Community Guidelines.",
        "We do not check a seeker's background beyond the badges shown on their profile. You are responsible for deciding whether to live with someone. Read our Safety tips first.",
      ],
    },
    {
      heading: "Search groups (Looking Together)",
      paragraphs: [
        "A seeker who has no apartment yet can start a search group. Starting a group is free. Groups are for people of the same gender.",
      ],
      bullets: [
        "To join a group, a seeker sends a request that costs one Connect Point. A group leader can also invite a seeker who has switched on \"Open to being invited\". An invitation costs the leader one Connect Point. Accepting an invitation is free.",
        "The leader accepts or declines requests. A declined request or a declined invitation is not refunded. A request or invitation that nobody answers within 3 days ends by itself and the point is returned. If you join a group yourself, your other waiting requests are cancelled and their points are not returned. Points are also returned if the group is closed, marked as housed or deleted, if it fills up while an invitation is waiting, or if the person joins another group or deletes their account.",
        "The group's WhatsApp chat link is shown only to the leader and accepted members. Do not share it with anyone else. A leader can start a group without a chat link. The leader sees the WhatsApp number of each person they accept, and may choose to let those people see and message the leader's own number. Members never see each other's numbers in the app.",
        "A leader may remove a member. A removed person cannot ask to join that group again and cannot be invited to it again. A person who leaves by choice may return once. After leaving a second time, they cannot ask to join that group again.",
        "A leader cannot simply walk away. A leader who wants to leave must first make another member the leader. A leader cannot close a group while other people are in it, except to say the group has found a place. If a leader is away for 14 days, leadership passes to the member who has been in the group longest.",
        "A group that is open for 30 days without filling up pauses itself. The leader can open it again.",
        "When a group ends (found a place, or closed), each member can still see the past group card, with the housemates and the chat link, for 7 days. We keep a record of who was in each group so that complaints and safety problems can be looked into.",
      ],
    },
    {
      heading: "Agents and vacant apartments",
      bullets: [
        "A seeker who is not in a group can see vacant apartments and contact an agent on their own. Otherwise only the leader of a group can: a leader of a full, open group can contact an agent, and a leader of a group still gathering people can only look. Whoever contacts an agent spends one Connect Point and sees the agent's WhatsApp number. The agent is told that a person or a group asked. A seeker who rents an apartment they contacted on their own can tap \"I rented this apartment\", and we mark it as rented and tell the agent.",
        "Agents post for free. An agent whose first apartment is approved by 31 January 2027 may receive a \"Founding agent\" label as a thank-you. It is not a rating, guarantee or endorsement of the agent, and we may remove it if the agent breaks these Terms. Every vacant apartment is checked by our team before it shows, and its photos must cover the main rooms (kitchen, a bedroom, a bathroom and a living room, unless it is a self-contained room).",
        "An agent must confirm that an apartment is still available every 30 days. We send a reminder after 25 days. An apartment that is not confirmed is hidden from groups. An agent must mark an apartment as rented as soon as it is taken, and we may do it for them if they go quiet.",
        "If an agent has not replied within 3 days, the person who contacted them (or the group leader) may take the Connect Point back. The agent's number is then hidden from them. Nobody may take the point back after the agent has replied.",
        "An agent who contacts or replies to groups should tap \"I replied\" so the group knows. When a group tells us it took an apartment, we mark the apartment as rented and tell the agent.",
        "A seeker or leader can report an agent from the apartment page. We may warn, hide or remove an agent and their apartments.",
        "VerifiedRoomie does not charge agents or groups any fee for a tenancy, and never asks you to pay an agent through us. Any rent, deposit or agent fee is a matter between you and the agent.",
      ],
    },
    {
      heading: "Connect points and requests",
      bullets: [
        "A seeker uses one connect point to send a request to an owner.",
        "A connect point is also used to ask to join a search group, to invite a seeker to a group, to send a roommate request to another seeker, and for a group leader to contact an agent. The sections on groups, roommate requests and agents explain each case.",
        "Connect points are not free. To send a connection request, or to use a connect point in any other way described here, you must buy points. New accounts start with no connect points, and posting an apartment does not give any. Agents do not need connect points. Points are bought in packages and do not expire. We may change the packages and prices.",
        "Payments are handled by our payment provider, Paystack. We add the points to your account only after Paystack confirms the payment. If you paid and the points did not arrive, contact us with your payment details and we will check with Paystack and fix it.",
        "The point is not returned if the owner declines the request, if you cancel it yourself, or if you join a group and your other waiting requests are cancelled.",
        "When a request or invitation is declined, the two people stay hidden from each other and cannot send each other new requests, even if the owner posts a new apartment.",
        "When you decline a connection request or a roommate request, you may add a short reason, which is optional. Only the person who sent the request sees it, in the app and in the email we send them. Keep it polite and short. Do not put phone numbers, links or contact details in it, and do not use it to insult, threaten or discriminate against anyone. We may remove a reason that breaks these rules, and breaking them can lead to action on your account.",
        "The point is returned if the request is not answered within 3 days and expires, if the apartment is deleted, if the owner deletes their account, or if the owner switches to a seeker account.",
        "When a request is accepted, each person's phone number is shown to the other.",
        "Connect points have no cash value. Points you have bought are not refunded as money, and they cannot be transferred, sold or exchanged.",
        "We may add points to your account by hand to correct a mistake, such as a payment that did not arrive.",
      ],
    },
    {
      heading: "Your safety and your decisions",
      paragraphs: [
        "Meeting people and renting a room carry real risk. Never pay anyone before you have seen the place and met the person. For a first meeting, take one or two friends or family members as witnesses (whoever you are meeting), meet in daylight, tell someone where you are going, and read our Safety tips.",
        "You alone decide whether to contact, meet or live with anyone you find here.",
      ],
    },
    {
      heading: "Rules",
      paragraphs: ["You must not:"],
      bullets: [
        "post fake or misleading apartments, or ask anyone for money before they have seen the place;",
        "commit or attempt fraud or scams, make threats, harass anyone, or send sexual or abusive messages;",
        "pretend to be someone else, or use a profile photo that is not of you;",
        "share another person's private information, or upload photos of people without their consent;",
        "post anything illegal, or use VerifiedRoomie for anything other than finding a roommate or a room;",
        "create more than one account, give or sell access to your account, or try to avoid limits, points or security checks;",
        "copy or collect data from the site by automated means, or interfere with how the service works;",
        "post a vacant apartment that is not available or that you have no right to rent out, or post the same apartment more than once;",
        "ask a group or a seeker for an inspection fee, booking fee or any payment before they have seen the place;",
        "share a group's WhatsApp chat link with outsiders, or use a group chat for adverts or spam;",
        "take a Connect Point back when the agent has replied, or otherwise misuse refunds.",
      ],
      after: ["Please also read our Community Guidelines, which explain what good behaviour looks like."],
    },
    {
      heading: "Reports, suspension and appeals",
      paragraphs: [
        "Users can report accounts, apartments and agents. We may warn, hide, suspend or remove any account, apartment, group or vacant apartment, with or without notice, if we believe these Terms have been broken or someone may be at risk. We may ask you for proof, for example that an apartment is yours to offer, and we may keep a record of the actions we take and why.",
        'Where we can, we will show you the reason on your suspended-account page. You may appeal by using the Contact page and choosing "Appeal a suspension". We will review it and reinstate your account if we agree it was a mistake. Our decision after review is final. If an account stays suspended for 90 days with no appeal, we email a warning and then delete the account 15 days later. We do not delete an account that has an appeal waiting, a purchase record, or an open report, so that evidence is kept.',
        "We may also send announcements about the service, such as new prices, planned downtime or rule changes. They appear in your notifications and, for important news, by email.",
      ],
    },
    {
      heading: "Your content",
      paragraphs: [
        "You keep ownership of what you post. You give us a non-exclusive, worldwide, royalty-free licence to host, store, display and process it only to run and improve VerifiedRoomie.",
        "The licence ends when you delete the content or your account, except for copies we must keep by law.",
        "When you post an apartment photo, we add a faint VerifiedRoomie mark with your first name across the middle of the picture, so that the photo cannot be passed off as someone else's. The mark stays on the copy we show in the app. You keep your own original photo.",
      ],
    },
    {
      heading: "Our content",
      paragraphs: [
        "The VerifiedRoomie name, logo, design, software, videos, guides, pictures and written material (our \"content\") belong to us and are protected by law. We let you view them for your own personal use of VerifiedRoomie, nothing more.",
      ],
      bullets: [
        "You may not copy, download, record (including screen recording), reproduce, change, re-upload, sell or share any of our content, in whole or in part, without our written permission.",
        "Our videos and guides carry the VerifiedRoomie name on purpose. You may not remove, hide or crop it.",
        "If you break this rule, we may ask you to take the copy down, suspend your account, and take any other step the law allows.",
      ],
      after: [
        "To ask for permission, contact us using the details at the end of these Terms.",
      ],
    },
    {
      heading: "Ending your account",
      paragraphs: [
        "You may delete your account at any time in the app. Your profile, apartment, photos and other information are then removed as described in the Privacy Policy, and any unused connect points are lost. If you lead a search group, the group is deleted and requests still waiting get their points back.",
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
          text: "your full name, gender, date of birth, occupation, smoking preference, optional religion, bio, profile photo, preferred roommate gender, and where and which apartment types you are looking for. If you choose to answer, we also keep how you heard about VerifiedRoomie. Only our team sees that answer.",
        },
        {
          label: "Apartments",
          text: "apartment type, yearly price, city and area, move-in date, description, house rules and photos.",
        },
        {
          label: "Identity documents",
          text: "a photo of an ID that you choose to submit for verification. If you use the in-app camera for this or for apartment photos, the camera is on only while you have it open, and nothing is recorded, saved or uploaded until you submit the form. We also note whether each apartment photo was taken with the in-app camera, so our admin team can use that as one sign that the apartment is genuine. Owners can also add an optional photo of themselves inside the apartment. It is seen only by our admin team, never by other members, and is used to check that the apartment belongs to the person apartment it.",
        },
        {
          label: "Groups",
          text: "the groups you start or join (area, budget, number of people wanted, a description and the WhatsApp chat link you add), your requests and invitations, your \"Open to being invited\" and \"Show me to other seekers\" settings, your roommate requests (who you asked, who asked you, and the answer), and a record of who was in each group, including who left or was removed, and when.",
        },
        {
          label: "Agents",
          text: "for estate agents: the vacant apartments you post (details and photos), the WhatsApp number you give, and the people and groups that contact you.",
        },
        {
          label: "Payments",
          text: "the amount, date, reference and status of each purchase of Connect Points. We never see or store your card number.",
        },
        {
          label: "Activity",
          text: "connection requests, saved apartments, blocks, a record of who declined whom, the short reason a person chooses to give when they decline a request (shown only to the person who sent it, in the app and by email), reports, notifications, connect points, and when you were last active.",
        },
        {
          label: "Admin records",
          text: "a log of actions our team takes on accounts, apartments and reports (for example approving or rejecting an ID, suspending an account, removing an apartment, asking for proof, or sending an announcement), with the reason. We also record each time a member of our team opens an identity document, and which one.",
        },
        {
          label: "Points record",
          text: "every change to your Connect Points balance (the date, the amount, the reason and the balance afterwards).",
        },
        {
          label: "Messages to us",
          text: "your name, email, message, the page you were on, your device type and your network address. We also keep a status for each message (new, in progress or done) and our team's private notes about how we handled it.",
        },
        {
          label: "Technical",
          text: "your network address, browser type and the cookies that keep you logged in. If you turn on phone alerts, we also keep a technical address that your browser's notification service gives us, so we can send alerts to that device. It is removed when you turn alerts off, when another person logs in on that device, or when you delete your account.",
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
        "To show your profile and apartment to other users and to power search and filters.",
        "To verify identity documents and photos and give you badges.",
        "To add a faint VerifiedRoomie mark with your first name to apartment photos, so they cannot be reused elsewhere. When we add the mark to older photos, we keep a private copy of each unmarked original for a short time in case something goes wrong, then delete it.",
        "To run connection requests, search groups, invitations, vacant apartments, connect points, payments and refunds.",
        "To check apartments and agents, ask for proof, and remove duplicate or false apartments.",
        "To send you announcements about the service.",
        "To keep users safe, prevent fraud, handle reports and appeals, and enforce our Terms.",
        "To run automatic checks for unusual activity, for example many accounts using the same phone number or many role changes in a short time. These checks only mark an account for a person on our team to look at. They never suspend or remove anyone by themselves.",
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
        "Other users can see your profile photo, full name, age, gender, occupation, smoking preference, religion if you gave it, your bio, your badges, and the city or area you are looking in. Apartment details are shown on the apartment.",
        "Your phone number is shown only to the person you are connected with, after a request is accepted.",
        "Members of a group can see each other's profile details, and the group's WhatsApp chat link. The group leader also sees the WhatsApp number of each member they accept, and, if the leader switches it on, accepted members can see the leader's WhatsApp number. Members never see each other's phone numbers. The leader of an open group can see the profile of seekers who have switched on \"Open to being invited\" and match the group's gender and area.",
        "Other seekers: seekers can see each other, men and women, in a \"Seekers\" tab. Another seeker sees your profile photo, first name, age, gender, occupation, smoking preference, About text and the area you are looking in. They do not see your phone number, last name, date of birth or the apartment type you want until you both accept a request. Owners never see the apartment type you want. This is on by default, and you can switch it off at any time with \"Show me to other seekers\" in the Seekers tab. When it is off you disappear from the list and nobody can send you a roommate request.",
        "Roommate requests between seekers: a request costs the sender one connect point. It is returned if the request is not answered within 3 days, or the other person deletes their account or stops being a seeker. It is not returned if the request is declined or the sender cancels it. Your phone number is shown to the other seeker only after you accept their request, and theirs to you.",
        "Other owners: an owner can look at other owners' apartments on a read-only \"Similar apartments\" page. They see the apartment type, the area, the yearly rent, how long ago it was posted and the first photo of the room. They never see your name, your own photo, the exact address or your contact details. A photo of you in the room is never shown there.",
        "An agent's WhatsApp number is shown to the seeker, or the group leader, who contacts that agent. An agent sees that person's first name and photo when they contact them, and, for a group, the group's area and total budget.",
        "Your email address is never shown to other users.",
        "Your date of birth is not shown to other users. They see your age only.",
        "Identity documents are seen only by our admin team for verification, and are never shown to other users.",
        "Our admin team can see the account and apartment information needed to review reports, photos, verification and appeals.",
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
        { label: "Paystack", text: "online payments for Connect Points. Paystack handles your card or bank details. We send Paystack your name, email address and the package you chose, and we receive only the result of the payment." },
        { label: "Cloudflare", text: "a bot check (Turnstile) on sign-up and login, which helps stop automated abuse." },
      ],
      after: [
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
          label: "Unfinished sign-ups",
          text: "if you create an account but never confirm your email, we send you one reminder email about a day after you sign up and delete the account automatically after 48 hours. If you confirm your email but never finish setting up your profile, we send you one reminder email and delete it after 5 days of no activity. We do not send an email when the deletion happens, and you can register again at any time.",
        },
        {
          label: "Accounts nobody uses",
          text: "if you have not been active for 90 days, your profile and apartment are hidden from other members until you log in again. If you do not log in for 12 months, we email you and delete your account 30 days later unless you log in. Accounts that still hold connect points or have a purchase record are not deleted this way. Suspended accounts that are not appealed within 90 days are deleted after a warning email.",
        },
        {
          label: "Owners who never post an apartment",
          text: "if you register as an owner and do not post an apartment, we email you reminders. About 10 days after you sign up we send a final notice, and about 14 days after you sign up we delete your account unless you have posted an apartment or switched to a seeker account. Any free promotional points on the account are lost with it. An account that has bought points is never deleted this way.",
        },
        {
          label: "Reminders to connect",
          text: "if you are a seeker, we email you up to 5 short reminders, 3 to 5 days apart, about meeting other seekers and renting a place together. Your main page may also show a few other seekers who have chosen to be visible to seekers, and only logged-in seekers can see them. They stop as soon as you send a roommate request, join a group or buy points, and they never go to anyone who is paused or hidden from other seekers.",
        },
        {
          label: "Other helpful emails",
          text: "if you are an owner with a live apartment, we email you at most once a week when new seekers join in your state. Four days after a connection is accepted, seekers get one email asking if they met.",
        },
        {
          label: "Deleting an apartment",
          text: "removes the apartment and its photos straight away. Connections made through it end, and requests still waiting return the connect point to the seeker.",
        },
        {
          label: "Deleting your account",
          text: "removes your profile, phone number, apartment, photos, identity documents, profile photo, group memberships, requests, invitations, saved apartments, blocks, declined-request records, notifications and any messages you sent us while logged in. If you are an agent, your vacant apartments and their photos are removed too. This happens the moment you confirm, and you cannot undo it.",
        },
        {
          label: "Requests nobody answers",
          text: "are removed automatically after 3 days, and the connect point is returned to the sender. The same applies to requests to join a group and to group invitations. If an agent deletes their account or an apartment, the Connect Point of any group that contacted them about it is returned.",
        },
        {
          label: "Groups",
          text: "when a group ends, its members can see the past group card for 7 days. We keep a record of who was in the group, and of who left or was removed, for as long as the accounts concerned exist, so that we can handle complaints and safety problems. If you lead a group and delete your account, the group is deleted.",
        },
        {
          // CONFIRM WITH LAWYER/ACCOUNTANT: how long purchase records must be kept.
          label: "Payments",
          text: "when you delete your account, we keep a financial record of each purchase you made (the date, amount, package and the name and email you had when you paid), because we must keep accounting and tax records. We also keep the points record and the record of identity-document openings by our team. They carry an account number only, with no name or email. Paystack keeps its own record of a payment under its own rules.",
        },
        {
          label: "Records that an account was deleted",
          text: "when you delete your account we keep a record with no name or email, only the date and the type of account (seeker, owner or agent), so that we can count how many accounts are deleted.",
        },
        {
          label: "Admin records",
          text: "the log of actions our team takes about your account is removed when you delete your account. The points record and the record of identity-document openings stay, with an account number only and no name or email, so that we can check our own accounts and look into misuse.",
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
        "Keep your apartment up to date, and confirm it when we ask you to.",
        "Keep phone numbers out of your bio, apartment and photos. Numbers are shared only after a request is accepted.",
        "Reply to requests, or decline them politely, so nobody is left waiting. A short, kind reason when you decline is welcome but optional.",
        "In a search group, be honest about your budget and plans, be fair when you accept or remove people, and hand over leadership if you can no longer lead.",
        "When you ask another seeker to connect, be honest and respectful, send a request only if you really want a housemate, and accept a no politely.",
        "Agents: post only apartments that are really available and that you may rent out, confirm availability, mark an apartment as rented once it is taken, and reply to groups quickly (within 3 days).",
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
        "Fake or misleading apartments, or photos of a place that is not yours to offer",
        "Asking for money, a deposit or any fee before the other person has seen the place",
        "Pretending to be someone else, or using a photo that is not of you",
        "Sharing another person's private information or photos without their permission",
        "Sending requests to people in bulk, creating more than one account, or trying to get around limits, points or security checks",
        "Using someone's phone number for anything other than arranging to live together",
        "Asking a group or a seeker for an inspection fee, booking fee or any money before they have seen the place",
        "Posting an apartment that is not available, copying another agent's photos, or posting the same apartment twice",
        "Removing, covering or editing the VerifiedRoomie mark on an apartment photo, or using a photo from VerifiedRoomie on another site or in another advert",
        "Removing a member from a group unfairly, or pressuring members for money",
        "Sharing a group's WhatsApp chat link with outsiders, or using a group chat for adverts or spam",
        "Taking a Connect Point back after the agent has replied, or other tricks to get points for free",
      ],
    },
    {
      heading: "Important to know",
      bulletStyle: "alert",
      bullets: [
        "Breaking these standards, or any of our other terms, can lead to a warning, a hidden apartment, a suspended account or permanent removal. Where the law requires it, we may report serious cases to the police or other authorities.",
        "Content on VerifiedRoomie is created by members. Our badges show limited checks only. We do not visit properties or meet members in person, so always do your own checks and read our Safety tips.",
        "Contact details are shared only after a request is accepted. After that, you talk by phone or WhatsApp outside the website, so stay careful and never pay before you have seen the place and met the person.",
        "To help us remove inappropriate content and behaviour, use the Report button at the bottom of any apartment or profile. You can also use Block to stop someone from contacting you.",
        `You can also report a problem by email to ${SUPPORT_EMAIL}. Please include screenshots that clearly show the content that breaks these standards, together with the person's name, email or phone number.`,
        "We may ask you for proof, such as that an apartment is yours to offer, and we may remove apartments that cannot be proved.",
        "If you think we made a mistake, you can appeal through the Contact page. Every appeal is reviewed and gets a reply.",
      ],
      after: ["Read our Terms & Conditions and Safety tips to learn more."],
    },
    {
      heading: "Contact us",
      paragraphs: ["Questions about these guidelines? Contact us:", ...contactLines],
    },
  ],
};