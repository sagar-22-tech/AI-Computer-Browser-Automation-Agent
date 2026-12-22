import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const execAsync = promisify(exec);

export interface TerminalCommandResult {
  exitCode: number | string;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

interface ExecException extends Error {
  code?: number | string;
  killed?: boolean;
  stdout?: string;
  stderr?: string;
}

export const runTerminalCommand = tool(
  async ({ command, cwd = process.cwd() }): Promise<string> => {
    try {
      const { stdout, stderr } = await execAsync(command, {
        cwd,
        timeout: 30_000,
        maxBuffer: 1024 * 1024, // 1MB limit
      });

      const result: TerminalCommandResult = {
        exitCode: 0,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      };

      return JSON.stringify(result);
    } catch (err) {
      const error = err as ExecException;

      const result: TerminalCommandResult = {
        exitCode: error.code ?? 1,
        stdout: error.stdout?.trim() ?? '',
        stderr: error.stderr?.trim() || error.message,
        timedOut: Boolean(error.killed),
      };

      return JSON.stringify(result);
    }
  },
  {
    name: 'run_terminal_command',
    description:
      'Executes a shell command on the local machine and returns exitCode, stdout, and stderr. ' +
      'Use this for file inspection, running scripts, git commands, or tests. ' +
      'Commands are non-interactive and time out after 30 seconds.',
    schema: z.object({
      command: z
        .string()
        .describe('The exact shell command to run (e.g., "ls -la" or "npm test").'),
      cwd: z
        .string()
        .optional()
        .describe('Optional working directory for the command.'),
    }),
  }
);