import { AuthForm } from "../auth-form";
import { signup } from "../actions";

export const metadata = {
  title: "Sign Up",
  description: "Create your free ModelSpawn account: 20 free tokens, no card needed.",
  alternates: { canonical: "/signup" },
};

export default function SignupPage() {
  return <AuthForm mode="signup" action={signup} />;
}
