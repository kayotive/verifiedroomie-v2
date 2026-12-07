import RegisterForm from "./RegisterForm";

// "/register" is for people looking for a room or a roommate.
// "/register?as=agent" is the shorter sign-up for agents who post vacant apartments.
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return <RegisterForm agent={sp.as === "agent"} />;
}
