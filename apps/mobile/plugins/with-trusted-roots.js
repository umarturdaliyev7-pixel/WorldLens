const { copyFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const ROOTS = ["isrg_root_x1", "isrg_root_x2"];

/**
 * Android 7.0 does not know the root certificates of Let's Encrypt. The servers of the map (EOX), Panoramax and Wikipedia use them,
 * so without this the map stays empty there. Only for the finished app: while developing, Expo needs plain http to the computer.
 */
module.exports = (config) =>
  withDangerousMod(config, [
    "android",
    (c) => {
      const release = join(c.modRequest.platformProjectRoot, "app/src/release");
      for (const dir of ["res/raw", "res/xml"]) mkdirSync(join(release, dir), { recursive: true });
      for (const name of ROOTS) copyFileSync(join(c.modRequest.projectRoot, `certs/${name}.pem`), join(release, `res/raw/${name}.pem`));
      writeFileSync(
        join(release, "res/xml/network_security_config.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
${ROOTS.map((name) => `      <certificates src="@raw/${name}" />`).join("\n")}
    </trust-anchors>
  </base-config>
</network-security-config>
`,
      );
      writeFileSync(
        join(release, "AndroidManifest.xml"),
        `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:networkSecurityConfig="@xml/network_security_config" />
</manifest>
`,
      );
      return c;
    },
  ]);
