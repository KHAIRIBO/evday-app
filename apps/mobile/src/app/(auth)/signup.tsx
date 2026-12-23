import { EmailAuthForm } from '@/components/email-auth-form';

export default function SignUpScreen() {
  return (
    <EmailAuthForm
      title={'Create your\nworkspace'}
      subtitle="Enter your email and we’ll send you a 6-digit code. No password needed."
      linkPrompt="Already have an account?"
      linkLabel="Log in"
      linkHref="/(auth)/signin"
    />
  );
}
