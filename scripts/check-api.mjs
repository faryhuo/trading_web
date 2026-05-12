import { getHealth } from '../lib/marketData.js';

const health = await getHealth();

for (const result of health.results) {
  if (result.ok) {
    console.log(`OK   ${result.name} ${result.summary}`);
  } else {
    console.error(`FAIL ${result.name} ${result.error}`);
  }
}

process.exitCode = health.ok ? 0 : 1;
