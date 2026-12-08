import { checkEmbeds } from "./check";
import { exitCode, renderJson, renderLines } from "./report";
import { embedUrls } from "./urls";

const args = process.argv.slice(2);
const flags = args.filter((arg) => arg.startsWith("--"));
const unknown = flags.filter((flag) => flag !== "--json");
if (unknown.length > 0) {
  console.error(`unknown flag: ${unknown.join(", ")}`);
  process.exit(2);
}

const report = await checkEmbeds(embedUrls());
console.log(
  flags.includes("--json") ? renderJson(report) : renderLines(report),
);
process.exit(exitCode(report));
