import { Stack } from 'expo-router'

export const unstable_settings = {
  anchor: 'orders',
}

export default function OrdersStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTransparent: process.env.EXPO_OS === 'ios',
      }}>
      <Stack.Screen
        name="orders"
        options={{
          title: 'Orders',
          headerLargeTitleEnabled: true,
        }}
      />
    </Stack>
  )
}
