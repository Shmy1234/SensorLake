import { AuthForm } from "@/components/ui/AuthForm";
import { getAuthProviders } from "@/server/auth";

export default function SignUpPage() {
  return <AuthForm mode="sign-up" providers={getAuthProviders()} />;
}
