import { randomUUID } from 'node:crypto';
import { Actor, log } from 'apify';
import {
  DEFAULT_VANEFORM_BULK_API_URL,
  runBulkTrafficActor,
  type ActorInput,
} from './bulk-runner.js';

await Actor.init();

try {
  const input = await Actor.getInput<Partial<ActorInput>>();
  const env = Actor.getEnv();
  const runId = env.actorRunId ?? `local-${randomUUID().slice(0, 12)}`;
  const endpointUrl =
    process.env.VANEFORM_BULK_API_URL?.trim() || DEFAULT_VANEFORM_BULK_API_URL;

  await runBulkTrafficActor({
    input,
    envApiKey: process.env.VANEFORM_BULK_API_KEY,
    runId,
    endpointUrl,
    pushData: (items) => Actor.pushData(items),
    charge: (options) => Actor.charge(options),
    logger: log,
  });

  await Actor.exit();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  log.error(message);
  await Actor.fail(message);
}
