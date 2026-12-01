import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
for (const name of ['game-hub', 'party-host', 'manila']) {
  console.log(`\n--- ${name} ---`);
  const result = spawnSync(process.execPath, ['--test'], {
    cwd: fileURLToPath(new URL(`../${name}/`, import.meta.url)),
    stdio: 'inherit',
    env: {...process.env, HUB_REQUIRE_LOGIN:'0', ACCOUNT_SEED:'', GAME_USERS:''}
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
