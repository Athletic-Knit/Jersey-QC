// The entry point of `npm run db -- <command>` (see db/cli.js for the commands). vite-node hands the
// script only what follows its own name: process.argv is [node, vite-node, ...the command].
import { main } from "./cli.js";

main(process.argv.slice(2)).catch(e => { console.error(e.message || e); process.exit(1); });
