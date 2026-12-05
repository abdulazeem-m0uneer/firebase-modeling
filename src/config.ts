import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

export interface Config {
  out: string;
  concurrency: number;
  limit?: number;
  projectId?: string;
  /** Service account file from the legacy variable; otherwise Application Default Credentials apply. */
  credentialsPath?: string;
}

export function parseConfig(args: string[], env: Record<string, string | undefined>): Config {
  const { values } = parseArgs({
    args,
    options: {
      out: { type: 'string' },
      limit: { type: 'string' },
      concurrency: { type: 'string' },
      project: { type: 'string' },
    },
  });
  if (values.out === '') throw new Error('--out needs a file path');

  const emulator = Boolean(env.FIRESTORE_EMULATOR_HOST);
  const projectId = values.project || env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT || undefined;
  if (emulator && !projectId) throw new Error('The emulator needs a project: pass --project or set GCLOUD_PROJECT');

  return {
    out: path.resolve(values.out ?? path.join(homedir(), 'schema.json')),
    concurrency: positiveInteger('--concurrency', values.concurrency) ?? 10,
    limit: positiveInteger('--limit', values.limit),
    projectId,
    credentialsPath: emulator || env.GOOGLE_APPLICATION_CREDENTIALS ? undefined : env.adminsdkJSONFullPath || undefined,
  };
}

function positiveInteger(flag: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${flag} must be a positive integer, got "${value}"`);
  return number;
}
