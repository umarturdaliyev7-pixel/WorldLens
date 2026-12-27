import type { ExpoConfig } from "expo/config";

/** "store" builds follow the rules of the app stores: PRO can be used but not bought in them. */
const config: ExpoConfig = {
  // Expo's number for this project, needed for builds and push notifications: `npm run eas -- init` shows it.
  extra: { eas: { projectId: process.env.EXPO_PROJECT_ID } },
  name: "WorldLens",
  slug: "worldlens",
  version: "0.1.4",
  scheme: "worldlens",
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  ios: { bundleIdentifier: "app.worldlens.mobile", supportsTablet: true, config: { usesNonExemptEncryption: false } },
  android: {
    package: "app.worldlens.mobile",
    versionCode: 5,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", monochromeImage: "./assets/adaptive-icon.png", backgroundColor: "#071126" },
  },
  web: { output: "single", bundler: "metro", favicon: "./assets/icon.png" },
  plugins: [
    "./plugins/with-trusted-roots",
    "./plugins/with-whole-code",
    "expo-router",
    "expo-sqlite",
    "expo-secure-store",
    "expo-localization",
    "expo-image",
    "expo-sharing",
    "expo-web-browser",
    "@react-native-community/datetimepicker",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 180, backgroundColor: "#071126" }],
    ["expo-notifications", { icon: "./assets/notification.png", color: "#ffcb7d" }],
    ["expo-image-picker", { photosPermission: "WorldLens uses a photo you choose as your profile picture.", cameraPermission: false, microphonePermission: false }],
    ["expo-sensors", { motionPermission: "WorldLens can turn a 360° photo as you move your phone." }],
  ],
  experiments: { typedRoutes: true },
};

export default config;
