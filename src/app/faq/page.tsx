import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import ContactLinks from "@/components/ContactLinks";
import { PAYMENTS_LIVE } from "@/lib/legal";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers to common questions about VerifiedRoomie: verification, Connect Points, safety, accounts and more.",
};

type QA = { q: string; a: string };
type Group = { icon: string; title: string; items: QA[] };

const groups: Group[] = [
  {
    icon: "👋",
    title: "Getting started",
    items: [
      {
        q: "What is VerifiedRoomie?",
        a: "VerifiedRoomie helps students, corps members, working professionals and other adults across all 36 Nigerian states and the FCT find compatible, verified housemates. You can have a space and look for a housemate, look for a space and a housemate, search together with a group, rent a vacant apartment on your own, or (if you are an estate agent) show vacant apartments to groups and to people renting alone.",
      },
      {
        q: "Is it free to join?",
        a: "Creating a profile and browsing are free, and so is starting a search group. Connect Points are not free: you buy them, and you use one point when you send a connection request, ask to join a group, invite someone to your group, or contact an agent. To send a connection request you must have points. Accepting a request is always free. Agents never pay.",
      },
      {
        q: "How do I sign up?",
        a: "Tap Get started, fill in your details and confirm your email using the link we send you. Then add your photo and tell us whether you have an apartment or are looking for one.",
      },
      {
        q: "I didn't get the confirmation email. What should I do?",
        a: "Check your spam or junk folder first. The email comes from noreply@verifiedroomie.com. If it still isn't there after a few minutes, try registering again with the same email, or contact us using the details at the bottom of this page.",
      },
      {
        q: "How do I get help?",
        a: "Tap the green WhatsApp button in the bottom corner to chat with our team, or the blue Feedback button to send us a note inside the app. You can also use the contact details at the bottom of this page. Our WhatsApp chat is handled by WhatsApp, so only the messages you choose to send reach us there.",
      },
      {
        q: "Can I see what other owners charge?",
        a: "Yes. If you have an apartment, open the Similar apartments tab next to Your apartments on your dashboard. You can see the first photo of the room, the apartment type, the area, the yearly rent and when it was posted, so you can price and present your room well. It is for looking only: you cannot see the other owner's name, their own photo, the exact place or contact details, and they cannot see yours there.",
      },
      {
        q: "Can I get alerts on my phone?",
        a: "Yes. Open your Profile or Notifications page and tap Turn on phone alerts. You'll get a buzz when someone sends or answers a request, even when the app is closed. On an iPhone, first add VerifiedRoomie to your Home Screen (iPhone software 16.4 or newer). Alerts keep working after you log out or the app signs you out, so you never miss one. You can turn them off at any time from your Profile page. If another person logs in on the same phone, your alerts stop on that phone.",
      },
      {
        q: "What is the difference between “I have an apartment” and “I'm looking”?",
        a: "If you have an apartment, you add it to the app and can browse people who are looking for a place. If you are looking, you browse apartments, save the ones you like and send connection requests.",
      },
      {
        q: "I am an estate agent. Can I join?",
        a: "Yes. Choose the agent option when you set up your profile. You must get your ID approved before you can post, and every vacant apartment is checked by our team before it shows. Posting is free. An agent account cannot look for roommates and cannot switch to another type of account.",
      },
      {
        q: "What is the Founding Agent label?",
        a: "It is a thank-you to the first agents on VerifiedRoomie. An agent whose first apartment is approved by 31 January 2027 gets a Founding Agent label, which shows on their dashboard and on every apartment they post. It is not a rating or a guarantee about the agent, and we may remove it if the agent breaks our Terms.",
      },
      {
        q: "Can I switch between “I have an apartment” and “I'm looking”?",
        a: "Yes, but not more than once every 7 days. When you switch, requests still waiting are cancelled and the Connect Points spent on them go back to the people who sent them.",
      },
      {
        q: "Can I change my name, gender or date of birth later?",
        a: "No. Your full name, gender and date of birth are locked after you sign up, so other members can trust what they see. You can change your photo, bio and most other details from My profile.",
      },
    ],
  },
  {
    icon: "🛡️",
    title: "Verification",
    items: [
      {
        q: "What does “ID verified” mean?",
        a: "You uploaded a government ID and our team reviewed it. The badge only appears after our team approves it. Agents must have it before they can post.",
      },
      {
        q: "What does “Apartment verified” mean?",
        a: "Our team reviewed the apartment's photos and location before the badge was added to the apartment. We may also ask an owner for proof that the place is theirs to offer, such as a tenancy or ownership document or a utility bill.",
      },
      {
        q: "How do I get my ID verified?",
        a: "Open the menu under your photo and choose Verify your ID, then upload a clear photo of your ID. If it is rejected, you'll get a notification and an email explaining that you can upload it again.",
      },
      {
        q: "Does a verified badge guarantee someone is safe?",
        a: "No. Badges mean our team checked documents. They help, but they don't replace your own checks. Please read our Safety tips before you meet anyone or pay anything.",
      },
      {
        q: "What kind of profile photo should I use?",
        a: "A clear photo of yourself, taken with your camera or picked from your gallery. Photos of houses, objects, documents or text (including phone numbers) aren't allowed. A photo that breaks the rules can be flagged and your profile may be suspended until you change it.",
      },
      {
        q: "Can I take photos with the app instead of uploading them?",
        a: "Yes. Wherever you add an apartment photo or an ID document, tap Take a photo to open your camera inside the page, or Choose a file to pick one from your phone. Your browser will ask for camera permission the first time. The camera is used only while it is open, and nothing is saved or sent until you submit the form. A PDF can only be added with Choose a file.",
      },
    ],
  },
  {
    icon: "🤝",
    title: "Connecting with people",
    items: [
      {
        q: "What are Connect Points?",
        a: "Connect Points are what you spend to reach someone. One point is used each time you send a connection request, ask to join a group, invite someone to your group, or (as a group leader) contact an agent.",
      },
      {
        q: "How do I connect with someone?",
        a: "Tap Send a connection request on a card, or open the apartment or profile first if you want to read more. A box asks you to confirm before a Connect Point is used. If you have no points, it opens the packages instead. The other person gets a notification and an email, and can accept or decline.",
      },
      {
        q: "What does the other person see when I send a request?",
        a: "Your profile card: your photo, name, age and details, who you are looking for (or accepting), and whether you have an apartment. A seeker's card also shows the place they are looking in. Other seekers see the apartment type a seeker wants only after a request between them is accepted, and owners never see it. An owner's card shows the apartment type, the area and the price.",
      },
      {
        q: "When do I see someone's phone number?",
        a: "Only after your request is accepted. The number then appears on your Requests page. We don't show phone numbers before that, and we don't put them in emails. In a group, members share the group's WhatsApp chat instead. When a group leader accepts you, the leader sees your WhatsApp number, and the leader may let you see theirs. Group members never see each other's numbers in the app. A group leader sees an agent's WhatsApp number after contacting that agent.",
      },
      {
        q: "What happens if my request is declined?",
        a: "You'll get a notification and an email. If the person chose to give a short reason, it is shown to you there, and only you can see it. A declined request is not refunded. You and that person will not see each other again on the app, even if they post a new apartment, and neither of you can send the other a new request. If a Connect Point is returned to you for another reason, you'll get a notification for that too.",
      },
      {
        q: "Someone sent me a request. What should I do?",
        a: "Open your Requests page. Tap Accept to connect (it is always free), or Decline. When you decline, you can pick a quick reason and add a short note, or leave it blank. Only the person who sent the request sees it. After you accept, we suggest you hide your apartment from the feed (owners) or pause your profile (seekers) so more people do not send requests while you talk to them. You can bring it back any time, or stay visible if you want more options.",
      },
      {
        q: "When do I get my Connect Point back?",
        a: "When a request is not answered within 3 days, when the apartment or group is deleted or closed, when the other person deletes their account, when an owner switches to a seeker account, when the group you invited someone to fills up, and when a group leader takes a point back from an agent who never replied (up to 2 times in 30 days). You do not get it back if the request is declined, if you cancel it yourself, or if you join a group and your other waiting requests are cancelled.",
      },
      {
        q: "How will I know when someone sends me a request?",
        a: "You'll see it under Requests, in the bell icon, and in an email with a link that takes you straight to the request.",
      },
      {
        q: "Can I say how many housemates I want?",
        a: "Yes. There is no separate setting for it. Owners can mention it in the apartment description or house rules, and seekers can say it in their bio.",
      },
    ],
  },
  {
    icon: "💳",
    title: "Connect Points and payments",
    items: [
      {
        q: "Do I have to pay to use VerifiedRoomie?",
        a: PAYMENTS_LIVE
          ? "Browsing and creating a profile are free. You buy Connect Points only when you want to contact someone, in the packages shown on the home page. You can top up any time, even if you still have points: open Connect Points in your account menu. Payment is handled by Paystack."
          : "Not right now. Payments are not open yet and no money can be charged. When they start, you will see the packages on the home page.",
      },
      {
        q: "I paid but my points did not arrive. What now?",
        a: "Payments are handled by Paystack. Points are added as soon as Paystack confirms the payment, which is usually within a minute. If they have not arrived after a few minutes, contact us with the date, the amount and your email, and we will check with Paystack and add the points.",
      },
      {
        q: "Can I get my money back for points I bought?",
        a: "Points you have bought are not refunded as money. A point that is returned to you by one of the rules above goes back as a point.",
      },
      {
        q: "Do Connect Points expire?",
        a: "No. Points you buy never expire.",
      },
      {
        q: "Will anyone ask me for money to contact them?",
        a: "VerifiedRoomie never asks you to send money to a member in order to “unlock” contact. If someone asks you for money before you have met them and seen the place, report them.",
      },
    ],
  },
  {
    icon: "🏠",
    title: "Apartments (for owners)",
    items: [
      {
        q: "How do I post an apartment?",
        a: "Choose “I have an apartment” when you set up your profile, then add an apartment with the yearly rent, area, move-in date, a short description, clear photos.",
      },
      {
        q: "Why isn't my apartment verified yet?",
        a: "Every apartment is reviewed by our team before the badge appears. Make sure your photos are clear, taken at the apartment, and match the location you entered.",
      },
      {
        q: "Can I use photos from the internet or someone else's apartment?",
        a: "No. Use your own photos of the actual apartment. Our system checks for photos and descriptions that are reused across different accounts, and apartments that look copied may be reviewed and removed.",
      },
      {
        q: "Why is there a VerifiedRoomie mark on apartment photos?",
        a: "When you post an apartment photo, we add a faint VerifiedRoomie mark with your first name across the middle. It stops other people from copying the photo and posting it as their own apartment. It is added once when you upload, and your original photo on your phone is not changed. Photos uploaded before this change are being marked too.",
      },
      {
        q: "How do I hide my apartment once it is taken?",
        a: "Open the apartment from your dashboard and use the controls to mark it as taken or to confirm availability.",
      },
      {
        q: "Why did my apartment disappear from seekers?",
        a: "An apartment that has not been confirmed for 30 days stops showing until you confirm that it is still available. We remind you by notice and email on day 25. Open it from your dashboard and confirm. If you found your roommate, tap “I found my roommate” on your apartment and it is hidden straight away. Five days after you accept a connection we also ask you whether you found someone. Our team may also hide or remove an apartment that breaks the rules, and you will be told why.",
      },
      {
        q: "Why did the team ask me for proof?",
        a: "To keep fake apartments out. We may ask you to send proof that you may offer the apartment, such as a tenancy or ownership document or a utility bill. Once we have seen it we mark the apartment as verified.",
      },
    ],
  },
  {
    icon: "🔎",
    title: "Searching (for seekers)",
    items: [
      {
        q: "How do I search for a place?",
        a: "Choose a state first, then an area in that state, and the apartments update. You can also use the filters to narrow your search.",
      },
      {
        q: "I found a place. Can I hide my profile?",
        a: "Yes. Once you have found somewhere, you can hide your profile so owners stop finding you. You can show it again whenever you like.",
      },
    ],
  },
  {
    icon: "👥",
    title: "Search groups (Looking Together)",
    items: [
      {
        q: "Can I connect with another seeker without forming a group?",
        a: "Yes. Open the Seekers tab. You can see other seekers, men and women, and filter by city, area or gender. Tap Connect to send a request (one Connect Point, returned if they do not answer in 3 days). If they accept, you both see each other's phone number. Until then they only see your photo, first name, age, gender, occupation, About text and the area you are looking in. If you prefer not to be shown, switch off “Show me to other seekers” at the top of the Seekers tab.",
      },
      {
        q: "What is a search group?",
        a: "A group of seekers of the same gender who look for a place together. Anyone without an apartment can start one for free. Others ask to join (one Connect Point), or the leader invites people who switched on “Open to being invited” (one Connect Point for the leader).",
      },
      {
        q: "Do I need a WhatsApp group to start a group?",
        a: "No. You can start a group straight away and add the WhatsApp group link later, when your first person joins. The people you accept appear in your group with a WhatsApp button, and you can let them message your own number too. They never see each other's numbers.",
      },
      {
        q: "Who sees the group's WhatsApp chat?",
        a: "Only the leader and accepted members. Please do not share the link with anyone else.",
      },
      {
        q: "What if the leader wants to leave?",
        a: "The leader taps Make leader on another member, and then can leave. A leader cannot close a group while other people are in it. If the leader is away for 14 days, leadership passes to the member who has been in the group longest.",
      },
      {
        q: "Can I leave a group and come back?",
        a: "You can leave and ask to join again once. After you leave a second time you cannot ask to join that group again. If a leader removes you, you cannot ask to join that group again or be invited to it.",
      },
      {
        q: "My group is not full after a long time. What happens?",
        a: "A group that stays open for 30 days without filling up pauses itself. The leader can open it again at any time.",
      },
      {
        q: "We found a place. What do I do?",
        a: "The leader taps “We found a place” and tells us whether it was an agent's apartment. The group closes as housed, and if it was an agent's apartment we mark it as rented. Members can still see the past group card for 7 days.",
      },
    ],
  },
  {
    icon: "🏢",
    title: "Agents and vacant apartments",
    items: [
      {
        q: "Who can see the vacant apartments?",
        a: "Any seeker who is not in a group can look at the vacant apartments and contact an agent on their own, for one Connect Point. If you are in a group, the group leader does it: the leader of a full group can contact an agent, and the leader of a group that is still gathering people can look early but cannot contact yet. Other group members cannot contact agents in the app. Contacting an agent shows you the agent's WhatsApp number, and the agent is told that a person or a group asked.",
      },
      {
        q: "The agent never replied. Can I get my point back?",
        a: "Yes. If the agent has not replied within 3 days, a button appears under that agent in Agents you contacted. Tapping it returns your point and hides the agent's number. It does not work if the agent has said they replied.",
      },
      {
        q: "How do agents reply?",
        a: "The person or group leader who contacted you gets your WhatsApp number and messages you. When you have replied to them, tap “I replied”. Agents get a reminder after 2 days. Apartments must be confirmed as still available every 30 days, with a reminder on day 25, and marked as rented when taken.",
      },
      {
        q: "Does VerifiedRoomie take a fee from agents or groups?",
        a: "No. Posting is free for agents. We never take rent, a deposit or an agent fee through the app. If an agent asks you to pay before you have seen the place, report the agent from the apartment page.",
      },
    ],
  },
  {
    icon: "🔐",
    title: "Account and privacy",
    items: [
      {
        q: "Who can see my phone number?",
        a: "Only a person whose connection request you have accepted (or whose request was accepted by you). It is never shown on your public profile.",
      },
      {
        q: "Can I use one phone number on two accounts?",
        a: "No. Each phone number can be used on only one account.",
      },
      {
        q: "I forgot my password. What do I do?",
        a: "On the Login page, tap “Forgot your password?”, enter your email and follow the link we send you. After you set a new password, you'll be asked to log in again.",
      },
      {
        q: "My account was suspended. What can I do?",
        a: "The suspended page shows the reason. If you think it was a mistake, use the Contact page and choose “Appeal a suspension”. Every appeal is reviewed, and your account is reinstated if we agree. While an account is suspended we do not send it ordinary emails. If a suspended account is not appealed within 90 days, we send one warning and delete it 15 days later.",
      },
      {
        q: "How do I delete my account?",
        a: "Open Profile and choose Delete account. Your profile, photos, ID document, apartment and requests are removed straight away, and unused Connect Points are lost. If you lead a group, the group is deleted. We keep only the financial record of any points you bought, because the law requires accounting records. This cannot be undone.",
      },
      {
        q: "I registered as an owner. What happens if I never post an apartment?",
        a: "We send you reminders, then a final notice about 10 days after you sign up. If you still have not posted an apartment by about day 14, your account is deleted, and any points on it are lost. To avoid this, post your apartment, or switch to a seeker account from your profile if you no longer have an apartment. An account that has bought points is never deleted this way.",
      },
      {
        q: "Why do I get emails about meeting other seekers?",
        a: "If you are a seeker, we send up to 5 short reminders, 3 to 5 days apart, about connecting with other seekers and renting a place together. Your dashboard may also show a few seekers you could connect with. They stop as soon as you send a roommate request, join a Looking together group or buy points. Pause your profile or hide it from other seekers and they stop too.",
      },
      {
        q: "What other helpful emails will I get?",
        a: "Owners with a live apartment get at most one email a week when new seekers join in their state. Seekers get one email 4 days after a connection is accepted, asking if they got to meet. We never include names or personal details in these emails,.",
      },
      {
        q: "What happens if I stop using my account?",
        a: "If you have not been active for 90 days, your profile and apartment are hidden from other members. Log in again and they come back. If you do not log in for 12 months, we email you and delete your account 30 days later unless you log in. Accounts that hold Connect Points or have a purchase record are not deleted this way.",
      },
      {
        q: "Why was I logged out?",
        a: "To protect your account, we sign you out after a few minutes of inactivity, or if you leave the app for a while. Just log in again.",
      },
      {
        q: "How do I stop someone from contacting me?",
        a: "Use Block on their profile or apartment. You can see and manage blocked people from Blocked users in the menu under your photo.",
      },
    ],
  },
  {
    icon: "🚩",
    title: "Safety and reporting",
    items: [
      {
        q: "How do I report a suspicious apartment or person?",
        a: "Use the Report button at the bottom of any apartment or profile. Our team reviews reports and can suspend accounts.",
      },
      {
        q: "Should I pay before I see the apartment?",
        a: "No. Never pay rent, a deposit, an inspection fee, an agent fee or a booking fee before you have seen the place in person and met the person face to face.",
      },
      {
        q: "Will VerifiedRoomie ever ask for my password, PIN or an OTP code?",
        a: "Never. Don't share them with anyone, including someone who says they work for VerifiedRoomie.",
      },
    ],
  },
];

export default async function FaqPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
      <Link href={user ? "/dashboard" : "/"} className="text-sm font-semibold text-brand-700">
        {user ? "← Back" : "← Home"}
      </Link>

      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
        Frequently asked questions
      </h1>
      <p className="mt-2 text-slate-600">
        Quick answers about how VerifiedRoomie works. Can&apos;t find yours? Contact us at the bottom
        of this page.
      </p>

      <nav aria-label="Topics" className="mt-6 flex flex-wrap gap-2">
        {groups.map((g, i) => (
          <a
            key={g.title}
            href={`#topic-${i}`}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
          >
            <span aria-hidden="true">{g.icon}</span> {g.title}
          </a>
        ))}
      </nav>

      <div className="mt-8 grid gap-6">
        {groups.map((g, i) => (
          <section
            key={g.title}
            id={`topic-${i}`}
            className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              <span aria-hidden="true">{g.icon}</span>
              {g.title}
            </h2>
            <div className="mt-3 divide-y divide-slate-100">
              {g.items.map((item) => (
                <details key={item.q} className="group py-3">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <span
                      aria-hidden="true"
                      className="mt-0.5 text-xl leading-none text-brand-600 transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-2 leading-relaxed text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-8 rounded-3xl border border-slate-200 bg-slate-50 p-5">
        <p className="text-lg font-extrabold text-slate-900">Still need help?</p>
        <p className="mb-4 mt-1 text-slate-600">
          Read our{" "}
          <Link href="/safety" className="font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 hover:decoration-brand-600">
            Safety tips
          </Link>
          , or send us a message:
        </p>
        <Link
          href="/contact"
          className="mb-5 inline-flex rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white transition hover:bg-brand-700"
        >
          Contact us
        </Link>
        <ContactLinks showFormLink={false} />
      </div>
    </main>
  );
}