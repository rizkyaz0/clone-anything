import { listStacks } from '../lib/stacks.mjs';

export const help = `clone-kit stacks

List the stack profiles you can clone into. Add your own by dropping a JSON file in stacks/.`;

export default async function stacks() {
  for (const s of await listStacks()) {
    console.log(`${s.id.padEnd(12)} ${s.name}\n${' '.repeat(13)}${s.summary}`);
  }
  console.log('\nUse: clone-kit init <url> --stack <id>');
}
