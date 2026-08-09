import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/session/SessionContext';
import { colors } from '@/theme';

export default function Index() {
  const { ready, serverGate, user } = useSession();

  if (!ready || serverGate === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (serverGate === 'needs_setup' || serverGate === 'unreachable') {
    return <Redirect href="/server-setup" />;
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  return <Redirect href="/(main)/albums" />;
}
