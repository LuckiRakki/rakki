// Settings → Add Account: the sign-in screen; the new account takes over when it's done.
import { router } from 'expo-router';

import { SignIn } from '~/screens/SignIn';

export default function AddAccount() {
  return <SignIn adding onDone={() => router.dismissAll()} />;
}
