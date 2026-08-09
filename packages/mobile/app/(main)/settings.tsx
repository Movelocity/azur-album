import { Redirect, useRouter } from 'expo-router';
import { useSession } from '@/session/SessionContext';
import { Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';

export default function SettingsScreen() {
  const { user, baseUrl, serverGate, logout, recheckServer } = useSession();
  const router = useRouter();

  if (serverGate === 'needs_setup' || serverGate === 'unreachable') {
    return <Redirect href="/server-setup" />;
  }
  if (!user) {
    return <Redirect href="/login" />;
  }

  return (
    <Screen>
      <Title>设置</Title>
      <Muted>{`用户：${user.username}`}</Muted>
      <Muted>{`服务器：${baseUrl}`}</Muted>
      <PrimaryButton label="更改服务器" onPress={() => router.push('/server-setup')} />
      <SecondaryButton
        label="重新检测连接"
        onPress={() => {
          void recheckServer();
        }}
      />
      <SecondaryButton
        label="退出登录"
        onPress={() => {
          void logout().then(() => router.replace('/login'));
        }}
      />
    </Screen>
  );
}
