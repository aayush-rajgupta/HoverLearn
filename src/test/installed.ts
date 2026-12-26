import * as assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import * as vscode from 'vscode';
import type { ParseResponse } from '../context/context';

export async function run() {
  const extension = vscode.extensions.getExtension('shivamrawat.hoverlearn');
  assert.ok(extension);
  const path = extension.extensionPath;
  assert.equal(realpathSync(path), realpathSync(process.env.HOVERLEARN_INSTALLED!));
  await extension.activate();
  assert.ok(extension.isActive);
  const commands = await vscode.commands.getCommands();
  assert.ok(commands.includes('hoverlearn.authorize'));
  await vscode.commands.executeCommand('hoverlearn.disable');
  assert.equal(vscode.workspace.getConfiguration('hoverlearn').get('enabled'), false);
  const source = "import m from 'mongoose';const s=new m.Schema({email:{type:String,trim:true}});";
  const worker = new Worker(join(path, 'out/context/worker.js'));
  try {
    const start = source.indexOf('trim');
    const message = once(worker, 'message', { signal: AbortSignal.timeout(5000) });
    worker.postMessage({
      id: 1,
      revision: 1,
      language: 'javascript',
      source,
      target: { start, end: start + 4, selection: false, maxContextSize: 2000 },
    });
    const [result] = (await message) as [ParseResponse];
    assert.equal(result.context?.role, 'object property');
    assert.match(result.context.evidence.join(' '), /mongoose/);
    console.log(
      'VSIX_OK installed package activated, commands available, bundled worker resolved Mongoose',
    );
  } finally {
    await worker.terminate();
  }
}
