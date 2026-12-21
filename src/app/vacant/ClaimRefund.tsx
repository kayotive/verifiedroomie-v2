"use client";

import RpcButton from "@/components/RpcButton";

/** Small strip under each contacted agent: replied, took it, or ask for the point back after 3 days. */
export default function ClaimRefund({
  contactId,
  replied,
  refunded,
  took,
  canClaim,
  daysLeft,
  solo = false,
}: {
  contactId: string;
  replied: boolean;
  refunded: boolean;
  took: boolean;
  canClaim: boolean;
  daysLeft: number;
  solo?: boolean;
}) {
  if (took) return <p className="mt-1 px-1 text-sm font-medium text-green-800">{solo ? "You took this apartment. 🎉" : "Your group took this apartment. 🎉"}</p>;
  const rentedButton =
    solo && !refunded ? (
      <div className="mt-2 max-w-xs">
        <RpcButton
          fn="mark_rented_solo"
          args={{ p_contact: contactId }}
          tone="green"
          confirm="Did you rent this apartment? We will mark it as rented and tell the agent. Only tap this if it is really yours."
          successText="Congratulations! Marked as rented."
        >
          🎉 I rented this apartment
        </RpcButton>
      </div>
    ) : null;

  const status = (() => {
    if (refunded) return <p className="mt-1 px-1 text-sm text-slate-600">You took your point back for this one.</p>;
    if (replied) return <p className="mt-1 px-1 text-sm font-medium text-green-800">The agent says they replied to you.</p>;
    if (canClaim) {
      return (
        <div className="mt-2 max-w-xs">
          <RpcButton
            fn="claim_contact_refund"
            args={{ p_contact: contactId }}
            tone="soft"
            confirm="Take your Connect Point back? Only do this if the agent never replied to you, on WhatsApp too. You can do this at most 2 times in 30 days."
            successText="Your point is back."
          >
            No reply yet? Take my point back
          </RpcButton>
        </div>
      );
    }
    return (
      <p className="mt-1 px-1 text-sm text-slate-600">
        No reply yet. You can take your point back in {daysLeft} {daysLeft === 1 ? "day" : "days"}.
      </p>
    );
  })();

  return (
    <>
      {status}
      {rentedButton}
    </>
  );
}
