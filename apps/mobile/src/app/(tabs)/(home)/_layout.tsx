import { Stack } from 'expo-router'

export const unstable_settings = {
  anchor: 'index',
}

export default function HomeStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTransparent: process.env.EXPO_OS === 'ios',
      }}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Home',
          headerLargeTitleEnabled: true,
        }}
      />
    </Stack>
  )
}
