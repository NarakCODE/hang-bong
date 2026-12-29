import { Stack } from 'expo-router'

export const unstable_settings = {
  anchor: 'more',
}

export default function MoreStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTransparent: process.env.EXPO_OS === 'ios',
      }}>
      <Stack.Screen
        name="more"
        options={{
          title: 'More',
          headerLargeTitleEnabled: true,
        }}
      />
    </Stack>
  )
}
