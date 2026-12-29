import { Stack } from 'expo-router'

export const unstable_settings = {
  anchor: 'catalog',
}

export default function CatalogStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTransparent: process.env.EXPO_OS === 'ios',
      }}>
      <Stack.Screen
        name="catalog"
        options={{
          title: 'Catalog',
          headerLargeTitleEnabled: true,
        }}
      />
    </Stack>
  )
}
