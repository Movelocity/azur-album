import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { colors } from '@/theme';

function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  return (
    <Text style={{ color: focused ? colors.accent : colors.muted, fontSize: 12, fontWeight: '600' }}>
      {label}
    </Text>
  );
}

export default function MainLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="albums/index"
        options={{
          title: '相册',
          tabBarLabel: ({ focused }) => <TabLabel label="相册" focused={focused} />,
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
          tabBarLabel: ({ focused }) => <TabLabel label="上传" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '设置',
          tabBarLabel: ({ focused }) => <TabLabel label="设置" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
