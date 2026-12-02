const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);
// @pm/shared is TypeScript source one folder up; resolve everything else from this app only (one copy of react).
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../packages/shared")];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];
config.resolver.disableHierarchicalLookup = true;
module.exports = config;
