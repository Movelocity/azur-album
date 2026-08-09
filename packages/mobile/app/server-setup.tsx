import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSession } from '@/session/SessionContext';
import { Muted, PrimaryButton, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

export default function ServerSetupScreen() {
  const { baseUrl, serverGate, setServerUrl, recheckServer } = useSession();
  const [value, setValue] = useState(baseUrl ?? 'http://');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const onSave = async () => {
    setLoading(true);
    setError(null);
    const result = await setServerUrl(value);
    setLoading(false);
    if (!result.ok) {
      setError(result.error ?? '配置失败');
      return;
    }
    router.replace('/login');
  };

  const onRetry = async () => {
    setLoading(true);
    setError(null);
    const ok = await recheckServer();
    setLoading(false);
    if (ok) {
      router.replace('/login');
    } else {
      setError('仍然无法连接，请修改地址后保存');
    }
  };

  return (
    <Screen>
      <Title>连接 Azur Album</Title>
      <Muted>
        {serverGate === 'unreachable'
          ? '当前配置的服务器不可达。请检查局域网 IP、端口，或改用可达地址。'
          : '首次使用请填写自托管服务地址，支持局域网 http://192.168.x.x:端口。'}
      </Muted>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="http://192.168.1.10:3000"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={setValue}
        style={styles.input}
      />
      {error ? <Muted>{error}</Muted> : null}
      <PrimaryButton label="保存并检测" onPress={() => void onSave()} loading={loading} />
      {serverGate === 'unreachable' ? (
        <View style={{ marginTop: 8 }}>
          <PrimaryButton label="重试当前地址" onPress={() => void onRetry()} loading={loading} />
        </View>
      ) : null}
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
