/*
 * `astro check` beside the build instead of before it. Before, a build waited for the check, then
 * read its content a second time. This starts once the build has read the content and written its
 * types (Astro does it before `astro:build:start`), so nothing writes what the check reads. The
 * build fails when the check does: nothing is deployed.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

export function typeCheck(): AstroIntegration {
  let root = process.cwd();
  let result: Promise<{ code: number | null; said: string; seconds: string }>;
  return {
    name: 'type-check',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = fileURLToPath(config.root);
      },
      'astro:build:start': () => {
        const file = createRequire(join(root, 'package.json')).resolve('astro/package.json');
        const { bin } = createRequire(file)(file);
        const start = Date.now();
        const command = join(dirname(file), typeof bin === 'string' ? bin : bin.astro);
        const check = spawn(process.execPath, [command, 'check', '--noSync'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
        const stop = () => void check.kill();
        process.once('exit', stop);
        let said = '';
        for (const out of [check.stdout, check.stderr]) out.setEncoding('utf8').on('data', (text) => (said += text));
        result = new Promise((done) => {
          const end = (code: number | null) => {
            process.removeListener('exit', stop);
            done({ code, said, seconds: ((Date.now() - start) / 1000).toFixed(1) });
          };
          check.once('error', (error) => {
            said += error.message;
            end(1);
          });
          check.once('close', end);
        });
      },
      'astro:build:done': async ({ logger }) => {
        const { code, said, seconds } = await result;
        if (code !== 0) throw new Error(`astro check failed\n${said}`);
        logger.info(`types checked in ${seconds} s, beside the build`);
      },
    },
  };
}
