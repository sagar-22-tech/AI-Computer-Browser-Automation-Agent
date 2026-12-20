import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

export async function getUserInput(): Promise<string>{
    const rl = readline.createInterface({input, output})
    const query = await rl.question("What task you want to do ?\n")
    rl.close();
    return query
}