// Wait until a repo (by full name) is cloned and indexed by repo-intel on the
// isolated demo stack. Usage: node wait-indexed.mjs <owner/name> [timeoutSec]
// Exits 0 when index-state is full/partial, 1 on failure/timeout.
const API = process.env.NEXT_PUBLIC_API_BASE;
const [fullName, timeoutArg] = process.argv.slice(2);
if (!API || !fullName) throw new Error('usage: wait-indexed.mjs <owner/name> [timeoutSec] (run via stack.sh)');
const deadline = Date.now() + Number(timeoutArg ?? 600) * 1000;
const get = async (p) => (await fetch(API + p)).json();
let last = '';
while (Date.now() < deadline) {
  const repo = (await get('/repos')).find((r) => r.full_name === fullName);
  if (repo) {
    const st = await get(`/repos/${repo.id}/index-state`);
    const line = `${fullName}: clone=${repo.clone_path ? 'yes' : 'no'} index=${st.status ?? '?'}`;
    if (line !== last) console.log(line), (last = line);
    if (repo.clone_path && (st.status === 'full' || st.status === 'partial')) process.exit(0);
    if (st.status === 'failed') process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 3000));
}
console.error(`timeout waiting for ${fullName} to be indexed`);
process.exit(1);
