const { withAndroidManifest } = require("expo/config-plugins");

const TEL_ACTIONS = [
  "android.intent.action.DIAL",
  "android.intent.action.CALL",
  "android.intent.action.VIEW",
];

/** Let the phone app receive a tel: number. Android 11 hides that app unless it is declared here. */
function withPhoneCalls(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!Array.isArray(manifest.queries)) manifest.queries = [];
    if (!manifest.queries.length) manifest.queries.push({});
    const block = manifest.queries[0];
    if (!Array.isArray(block.intent)) block.intent = [];
    for (const action of TEL_ACTIONS) {
      const already = block.intent.some(
        (intent) =>
          Array.isArray(intent.action) &&
          intent.action.some((item) => item.$ && item.$["android:name"] === action) &&
          Array.isArray(intent.data) &&
          intent.data.some((item) => item.$ && item.$["android:scheme"] === "tel"),
      );
      if (already) continue;
      block.intent.push({
        action: [{ $: { "android:name": action } }],
        data: [{ $: { "android:scheme": "tel" } }],
      });
    }
    return mod;
  });
}

module.exports = withPhoneCalls;
