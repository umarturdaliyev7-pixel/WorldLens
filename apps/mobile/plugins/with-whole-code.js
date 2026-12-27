const { withGradleProperties } = require("expo/config-plugins");

const WANTED = {
  // The shrinker (R8) removes what it believes nobody calls. It took the constructor of the view that expo-gl draws the globe in,
  // because that one is only called by name, and the finished app closed the moment it was opened. Nothing is left out now.
  "android.enableMinifyInReleaseBuilds": "false",
  "android.enableShrinkResourcesInReleaseBuilds": "false",
  // The libraries are unpacked while installing. The file to download is smaller, and every kind of processor finds them in the usual place.
  "expo.useLegacyPackaging": "true",
};

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => !(p.type === "property" && p.key in WANTED));
    for (const [key, value] of Object.entries(WANTED)) c.modResults.push({ type: "property", key, value });
    return c;
  });
