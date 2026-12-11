// Signing in on the TV: the server's address, then Quick Connect (a code to approve on your
// phone or computer, the easy way with a remote) or a username and password.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import {
  authenticateByName,
  authenticateWithQuickConnect,
  getPublicInfo,
  normalizeServerUrl,
  quickConnectEnabled,
  quickConnectInitiate,
  quickConnectState,
  type PublicSystemInfo,
  type Session,
} from '@/api/jellyfin';
import { signInAccount } from '@/auth/actions';
import { useAuth } from '@/auth/store';
import { useTheme } from '@/ui/theme';
import { PillButton } from '~/tv/Buttons';
import { Field } from '~/tv/Field';
import { FocusScope } from '~/tv/Focus';
import { TT, TV } from '~/tv/ui';

interface Server {
  url: string;
  info: PublicSystemInfo;
  quickConnect: boolean;
}

async function finish(s: Server, deviceId: string, r: Pick<Session, 'userId' | 'userName' | 'token'>, onDone?: () => void) {
  await signInAccount({ ...r, serverUrl: s.url, serverName: s.info.ServerName, deviceId });
  onDone?.();
}

function message(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.';
}

export function SignIn({ adding = false, onDone }: { adding?: boolean; onDone?: () => void }) {
  const t = useTheme();
  const deviceId = useAuth((s) => s.deviceId);
  const lastServer = useAuth((s) => s.lastServer);

  const [serverInput, setServerInput] = useState(lastServer);
  const [server, setServer] = useState<Server | null>(null);
  const [mode, setMode] = useState<'quick' | 'password'>('quick');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [quick, setQuick] = useState<{ code: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    if (!serverInput.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      const url = normalizeServerUrl(serverInput);
      const info = await getPublicInfo(url, deviceId);
      const qc = await quickConnectEnabled(url, deviceId);
      setServer({ url, info, quickConnect: qc });
      setMode(qc ? 'quick' : 'password');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    if (!server || !username.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      await finish(server, deviceId, await authenticateByName(server.url, deviceId, username.trim(), password), onDone);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  // Quick Connect: get a code as soon as it's the way in, then wait for it to be approved.
  useEffect(() => {
    if (!server || mode !== 'quick' || quick) return;
    let gone = false;
    quickConnectInitiate(server.url, deviceId)
      .then((r) => !gone && setQuick({ code: r.Code, secret: r.Secret }))
      .catch((e) => !gone && setError(message(e)));
    return () => {
      gone = true;
    };
  }, [server, mode, quick, deviceId]);

  useEffect(() => {
    if (!quick || !server || mode !== 'quick') return;
    let done = false;
    const timer = setInterval(async () => {
      if (done) return;
      try {
        const s = await quickConnectState(server.url, deviceId, quick.secret);
        if (s.Authenticated && !done) {
          done = true;
          clearInterval(timer);
          await finish(server, deviceId, await authenticateWithQuickConnect(server.url, deviceId, quick.secret), onDone);
        }
      } catch {
        // Keep waiting: a dropped request now and then is fine.
      }
    }, 2500);
    return () => {
      done = true;
      clearInterval(timer);
    };
  }, [quick, server, mode, deviceId, onDone]);

  const back = () => {
    setServer(null);
    setQuick(null);
    setError(null);
    setPassword('');
  };

  return (
    <FocusScope>
      <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
        <LinearGradient colors={['rgba(255,107,61,0.30)', 'rgba(255,107,61,0.05)', t.colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.page}>
          <View style={styles.left}>
            {adding ? (
              <TT variant="display">Add Account</TT>
            ) : (
              <TT style={[styles.wordmark, { fontFamily: t.fonts.display, color: t.colors.text }]}>
                Rakki<TT style={[styles.wordmark, { fontFamily: t.fonts.display, color: t.colors.accent }]}>.</TT>
              </TT>
            )}
            <TT variant="heading" color={t.colors.textSecondary} style={{ marginTop: 10 }}>
              {adding ? 'Another server, or another user on yours.' : 'Your Jellyfin music, word by word.'}
            </TT>
            {server ? (
              <TT variant="body" color={t.colors.textMuted} style={{ marginTop: 28 }}>
                {server.info.ServerName} · {server.url}
              </TT>
            ) : null}
          </View>

          <View style={styles.right}>
            {!server ? (
              <>
                <TT variant="label">Server Address</TT>
                <Field
                  memo="server"
                  preferred
                  value={serverInput}
                  onChangeText={setServerInput}
                  placeholder="192.168.1.10:8096"
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => void connect()}
                />
                <View style={styles.buttons}>
                  <PillButton primary label={busy ? 'Connecting…' : 'Connect'} icon="arrow-forward" onPress={() => void connect()} disabled={busy} memo="connect" />
                </View>
              </>
            ) : mode === 'quick' ? (
              <>
                <TT variant="label">Quick Connect</TT>
                <TT variant="body" color={t.colors.textSecondary}>
                  In Rakki or Jellyfin on your phone or computer, open Settings → Quick Connect and enter this code.
                </TT>
                <View style={[styles.code, { borderColor: 'rgba(255,255,255,0.14)' }]}>
                  {quick ? (
                    <TT style={{ fontFamily: t.fonts.display, fontSize: 56, letterSpacing: 10, color: t.colors.text }}>{quick.code}</TT>
                  ) : (
                    <ActivityIndicator color={t.colors.textSecondary} />
                  )}
                </View>
                <TT variant="caption" color={t.colors.textMuted}>
                  Rakki signs in by itself once it’s approved.
                </TT>
                <View style={styles.buttons}>
                  <PillButton label="Use a Password" icon="key-outline" onPress={() => setMode('password')} preferred memo="use-password" />
                  <PillButton label="Change Server" onPress={back} memo="change-server" />
                </View>
              </>
            ) : (
              <>
                <TT variant="label">Sign In</TT>
                <Field memo="username" preferred icon="person-outline" value={username} onChangeText={setUsername} placeholder="Username" autoCapitalize="none" autoCorrect={false} returnKeyType="next" />
                <Field memo="password" icon="lock-closed-outline" value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry returnKeyType="go" onSubmitEditing={() => void signIn()} />
                <View style={styles.buttons}>
                  <PillButton primary label={busy ? 'Signing In…' : 'Sign In'} icon="arrow-forward" onPress={() => void signIn()} disabled={busy || !username.trim()} memo="sign-in" />
                  {server.quickConnect ? <PillButton label="Use Quick Connect" onPress={() => setMode('quick')} memo="use-quick" /> : null}
                  <PillButton label="Change Server" onPress={back} memo="change-server" />
                </View>
              </>
            )}
            {error ? (
              <TT variant="bodyStrong" color={t.colors.danger}>
                {error}
              </TT>
            ) : null}
          </View>
        </View>
      </View>
    </FocusScope>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: TV.edgeX + 40, gap: 64 },
  left: { flex: 1 },
  right: { flex: 1, gap: 16 },
  wordmark: { fontSize: 72, letterSpacing: -2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 },
  code: { height: 120, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)' },
});
