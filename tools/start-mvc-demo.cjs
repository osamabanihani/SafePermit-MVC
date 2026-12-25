// Starts this MVC copy against its explicitly approved, independently seeded database.
// Reuses all target/state validation and provider isolation in the existing demo tool.
'use strict';
const { spawnSync } = require('node:child_process');
const { main, realDeps } = require('./demo-setup.cjs');
const { validateTarget } = require('./demo-lib/target.cjs');
const fs = require('node:fs'), path = require('node:path');
const runtime = path.join(process.env.LOCALAPPDATA, 'SafePermit', 'mvc-runtime-10.0.16');
const dotnet = path.join(runtime, 'dotnet.exe');
const application = path.resolve(__dirname, '../.mvc-run/current/SafePermit.Web.dll');
if (!fs.existsSync(dotnet) || !fs.existsSync(application))
  throw Error('The isolated MVC runtime and published build are required. See docs/mvc/DATABASE-SETUP.md.');

const server = 'localhost';
const database = 'SafePermit_Demo_MVC20261213';
// The host listens on this computer only. People open it by name: browsers refuse fingerprint and face sign-in on a numeric address, and every *.localhost name is this computer.
const listen = 'http://127.0.0.1:5285', origin = 'http://safepermit.localhost:5285';
const approved = validateTarget({ server, database });
if (!approved.ok) throw Error('The MVC demo database target is invalid.');
const deps = realDeps();
const output = deps.out;
deps.out = message => output(message.replaceAll('http://localhost:5285', origin));
deps.foreground = (command, args, { env }) => {
  if (command !== 'dotnet' || env.ConnectionStrings__SafePermit !== approved.connection)
    throw Error('Refusing to start with a different database target.');
  // Keep browser cookies and local storage separate from the source copy's localhost origin.
  const result = spawnSync(dotnet, [application], {
    cwd: path.dirname(application), windowsHide: true, stdio: 'inherit',
    // The owner requested hiding the presentation banner in this MVC copy.
    env: { ...env, DOTNET_ROOT: runtime, ASPNETCORE_URLS: listen, PublicBaseUrl: origin, Demo__Enabled: 'false', Auth__Passkeys__Enabled: 'true',
      // The local usage assistant (Ollama) is opt-in: set SAFEPERMIT_ASSISTANT=1 before starting.
      ...(process.env.SAFEPERMIT_ASSISTANT === '1' ? { Assistant__Enabled: 'true', Assistant__VoiceInput: 'true' } : {}) }
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
};
main(['start', '--server', server, '--database', database, '--port', '5285'], deps)
  .then(code => { process.exitCode = code; })
  .catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
