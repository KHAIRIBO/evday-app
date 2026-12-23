import { EmailAuthForm } from '@/components/email-auth-form';
import { useControls } from '@/stores/controls';

export default function SignUpScreen() {
  const open = useControls((s) => s.signupsOpen);
  return (
    <EmailAuthForm
      signingUp
      closed={!open}
      title={open ? 'Create your\nworkspace' : 'Sign-ups are\nclosed'}
      subtitle={open ? 'Enter your email and we’ll send you a 6-digit code. No password needed.' : 'New accounts can’t be created right now. Try again later.'}
      linkPrompt="Already have an account?"
      linkLabel="Log in"
      linkHref="/(auth)/signin"
    />
  );
}
