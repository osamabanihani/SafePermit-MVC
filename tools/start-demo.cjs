/* Starts the MVC demo together with its local mailbox, so "Forgot password?" works end to end on this computer:
     node tools/start-demo.cjs
   It builds the site, runs it with the settings of the "MVC Demo" launch profile (the approved demo database, providers off) and points outgoing mail at the mailbox.
   Ctrl+C stops both. No message leaves this computer and no mail account is used. */
'use strict';
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs'), net = require('node:net'), path = require('node:path');
const { AMBIENT_CONFIG } = require('./demo-setup.cjs');
const { createMailbox } = require('./demo-lib/local-mailbox.cjs');

const repo = path.resolve(__dirname, '..'), project = path.join(repo, 'src/SafePermit.Web');
const DATABASE = 'SafePermit_Demo_MVC20261213', SITE = 'http://safepermit.localhost:5285';
const PORTS = { site: 5285, smtp: 5286, mailbox: 5287 };

/** Outgoing mail to the mailbox and nowhere else. Every mail setting is named, because the environment outranks a user secret stored on this machine. */
const mailEnvironment = ({ smtpPort }) => ({
  Email__Smtp__Host: '127.0.0.1', Email__Smtp__Port: String(smtpPort), Email__Smtp__Security: 'none', Email__Smtp__Username: '', Email__Smtp__Password: '',
  Email__FromAddress: 'no-reply@demo.safepermit.test', Email__FromName: 'SafePermit', Email__DispatchIntervalSeconds: '2',
});

/** The launch profile's own settings without anything from the caller's shell, plus the mailbox. Refuses any database but the approved one. */
function siteEnvironment(shell, { smtpPort }) {
  const profile = JSON.parse(fs.readFileSync(path.join(project, 'Properties/launchSettings.json'), 'utf8')).profiles['MVC Demo'].environmentVariables;
  if (!new RegExp(`^Server=localhost;Database=${DATABASE};`).test(profile.ConnectionStrings__SafePermit)) throw Error('The "MVC Demo" profile does not name the approved demo database.');
  const env = {};
  for (const [name, value] of Object.entries(shell)) if (!AMBIENT_CONFIG.test(name)) env[name] = value;
  for (const [name, value] of Object.entries(profile)) if (!/^DOTNET_ROOT/.test(name)) env[name] = value;   // names a private runtime folder that need not exist; the installed runtime is used
  return { ...env, ...mailEnvironment({ smtpPort }) };
}

const free = port => new Promise(resolve => {
  const probe = net.createServer().once('error', () => resolve(false));
  probe.listen({ port, host: '127.0.0.1', exclusive: true }, () => probe.close(() => resolve(true)));
});

async function main() {
  if (!await free(PORTS.site)) throw Error(`Port ${PORTS.site} is in use: the site is already running in another window. Stop it there with Ctrl+C, then start again.`);
  const mailbox = await createMailbox({ smtpPort: PORTS.smtp, webPort: PORTS.mailbox, siteOrigin: SITE });
  try {
    const built = spawnSync('dotnet', ['build', project, '-c', 'Release', '-v', 'q', '--nologo'], { cwd: repo, stdio: 'inherit' });
    if (built.status !== 0) throw Error('The build failed. Nothing was started.');
    console.log(`\n  Site:     ${SITE}\n  Mailbox:  http://127.0.0.1:${mailbox.webPort}   (password reset links arrive here)\n  Stop:     Ctrl+C\n`);
    const site = spawn('dotnet', [path.join(project, 'bin/Release/net10.0/SafePermit.Web.dll')], { cwd: project, env: siteEnvironment(process.env, { smtpPort: mailbox.smtpPort }), stdio: 'inherit' });
    // Ctrl+C reaches the site as well: wait for its own orderly stop, then close the mailbox.
    process.on('SIGINT', () => {}); process.on('exit', () => site.kill());
    process.exitCode = await new Promise((resolve, reject) => { site.once('error', reject); site.once('exit', code => resolve(code ?? 1)); });
  } finally { await mailbox.close(); }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { siteEnvironment, mailEnvironment, DATABASE, SITE };
