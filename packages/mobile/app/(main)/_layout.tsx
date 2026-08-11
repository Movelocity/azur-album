import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconAlbums, IconSettings, IconUpload } from '@/ui/icons';
import { colors } from '@/theme';

function TabIcon({ focused, Icon }: { focused: boolean; Icon: typeof IconAlbums }) {
  const color = focused ? colors.accent : colors.muted;
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 2 }}>
      <Icon size={24} color={color} />
    </View>
  );
}

export default function MainLayout() {
  const insets = useSafeAreaInsets();
  const tabBarHeight = 56 + Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: tabBarHeight,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
          elevation: 0,
        },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="albums/index"
        options={{
          title: '相册',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={IconAlbums} />,
          tabBarAccessibilityLabel: '相册',
        }}
      />
      <Tabs.Screen
        name="albums/[id]"
        options={{
          href: null,
          title: '相册详情',
        }}
      />
      <Tabs.Screen
        name="upload"
        options={{
          title: '上传',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={IconUpload} />,
          tabBarAccessibilityLabel: '上传',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '设置',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} Icon={IconSettings} />,
          tabBarAccessibilityLabel: '设置',
        }}
      />
    </Tabs>
  );
}
