const { getDefaultConfig } = require("expo/metro-config");

// Expo finds the workspaces of this repository by itself, so the shared package and the texts of the website can be used as they are.
module.exports = getDefaultConfig(__dirname);
