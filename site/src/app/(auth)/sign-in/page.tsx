import { AuthForm } from "@/components/ui/AuthForm";
import { getAuthProviders } from "@/server/auth";

export default function SignInPage() {
  return <AuthForm mode="sign-in" providers={getAuthProviders()} />;
}
