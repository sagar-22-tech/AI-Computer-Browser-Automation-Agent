import { exec } from 'child_process';

import { promisify } from 'util';

const execAsync = promisify(exec);

async function isChromeRunningLinux(): Promise<boolean> {
  try {
    // pgrep exits 0 if a match is found, non-zero (which makes execAsync throw) if not
    await execAsync('pgrep -x chrome');
    return true;
  } catch {
    return false;
  }
}

console.log((await isChromeRunningLinux()) ? "Chrome is running" : "Chrome is not running");

