import { Stack } from 'expo-router'

export const unstable_settings = {
  anchor: 'inbox',
}

export default function InboxStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTransparent: process.env.EXPO_OS === 'ios',
      }}>
      <Stack.Screen
        name="inbox"
        options={{
          title: 'Inbox',
          headerLargeTitleEnabled: true,
        }}
      />
    </Stack>
  )
}
