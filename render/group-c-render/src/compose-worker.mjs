// One parallel compose segment: node compose-worker.mjs '<json options>'. Prints a JSON result line.
import { composeRange } from './compose.mjs';

const o = JSON.parse(process.argv[2]);
const r = await composeRange(o);
console.log(JSON.stringify(r));
