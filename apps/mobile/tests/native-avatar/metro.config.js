// Standalone Expo Go fixture. Resolve the real application's packages even in a linked worktree.
const fs = require("node:fs");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const modules = fs.realpathSync(path.resolve(__dirname, "../../node_modules"));
config.watchFolders = [path.resolve(__dirname, "../../../.."), modules];
config.resolver.nodeModulesPaths = [modules];
// Prevent Expo from registering a push device; the test only needs authenticated account restore.
config.resolver.resolveRequest = (ctx, name, platform) => name === "../lib/push"
  ? { type: "empty" } : ctx.resolveRequest(ctx, name, platform);
module.exports = config;
