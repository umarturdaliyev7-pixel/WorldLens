#!/bin/sh
# Builds the app for a browser with the values of the stand-in project (apps/web/e2e/local-supabase.mjs). For tests only.
cd "$(dirname "$0")/.." && EXPO_PUBLIC_SUPABASE_URL=http://localhost:54321 EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_test EXPO_PUBLIC_SITE_URL=http://localhost:3100 EXPO_NO_TELEMETRY=1 CI=1 \
  node ../../node_modules/expo/bin/cli export --platform web --output-dir dist
