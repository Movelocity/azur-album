import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { ApiError } from '@/api/client';
import { loadPendingShare } from '@/share/pending';
import { useSession } from '@/session/SessionContext';
import { Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';
import { colors } from '@/theme';

export default function LoginScreen() {
  const { serverGate, user, login, baseUrl } = useSession();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (serverGate === 'needs_setup' || serverGate === 'unreachable') {
    return <Redirect href="/server-setup" />;
  }
  if (user) {
    return <Redirect href="/(main)/albums" />;
  }

  const onSubmit = async () => {
    setLoading(true);
    setError(null);
    try {
      await login(username.trim(), password);
      const pending = await loadPendingShare();
      router.replace(pending && pending.files.length > 0 ? '/share-confirm' : '/(main)/albums');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Title>登录</Title>
      <Muted>{`服务器：${baseUrl ?? '-'}`}</Muted>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="用户名"
        placeholderTextColor={colors.muted}
        value={username}
        onChangeText={setUsername}
        style={styles.input}
      />
      <TextInput
        secureTextEntry
        placeholder="密码"
        placeholderTextColor={colors.muted}
        value={password}
        onChangeText={setPassword}
        style={styles.input}
      />
      {error ? <Muted>{error}</Muted> : null}
      <PrimaryButton
        label="登录"
        onPress={() => void onSubmit()}
        loading={loading}
        disabled={!username || !password}
      />
      <SecondaryButton label="更改服务器" onPress={() => router.push('/server-setup')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
});
