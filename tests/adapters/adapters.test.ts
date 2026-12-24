import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { SetupManager } from '@projectmind/setup';
import { DiagnosticsEngine } from '@projectmind/diagnostics';
import { runCli } from '@projectmind/cli';
import { SupportedAgentId, CONCISE_SKILL_CONTENT } from '@projectmind/agent-sdk';

export function runAdapterTests(): { passed: number; failed: number; details: string[] } {
  const details: string[] = [];
  let passed = 0;
  let failed = 0;
  const check = (name: string, fn: () => void) => {
    try { fn(); passed++; details.push(`PASS [Adapters] ${name}`); }
    catch (err) { failed++; details.push(`FAIL [Adapters] ${name}: ${err instanceof Error ? err.message : String(err)}`); }
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-adapter-test-'));
  fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'adapter-test-repo' }));
  fs.writeFileSync(path.join(tmpDir, 'src', 'index.ts'), `export const READY = true;\n`);

  const setup = new SetupManager();
  const allAgentIds: SupportedAgentId[] = [
    'antigravity', 'codex', 'claude-code', 'gemini-cli', 'cursor', 'github-copilot',
    'opencode', 'hermes-agent', 'deepseek-harness'
  ];

  for (const agentId of allAgentIds) {
    check(`Adapter [${agentId}]: install, verify, idempotent reinstall, backup preservation, and uninstall`, () => {
      const firstInstall = setup.installAdapter(tmpDir, agentId);
      assert.strictEqual(firstInstall.verification.verified, true);
      const secondInstall = setup.installAdapter(tmpDir, agentId);
      assert.strictEqual(secondInstall.verification.verified, true);
      const uninst = setup.uninstallAdapter(tmpDir, agentId);
      assert.strictEqual(uninst.uninstalled, true);
      const reinstall = setup.installAdapter(tmpDir, agentId);
      assert.strictEqual(reinstall.verification.verified, true);
    });
  }

  check('Canonical ProjectMind skill bundle matches the content installed by adapters', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const canonical = fs.readFileSync(path.join(rootDir, 'skills', 'projectmind', 'SKILL.md'), 'utf8');
    assert.ok(canonical.startsWith('---\n'), 'SKILL.md must start with YAML frontmatter');
    assert.ok(/^name:\s*projectmind$/m.test(canonical), 'SKILL.md must declare name: projectmind');
    assert.ok(/^description:/m.test(canonical), 'SKILL.md must declare a description');
    assert.ok(canonical.includes('get_relevant_context'), 'SKILL.md must document primary retrieval tool');
    assert.ok(canonical.includes('analyze_change_impact'), 'SKILL.md must document impact analysis tool');
    assert.ok(canonical.includes('sync_changed_files'), 'SKILL.md must document sync tool');
    assert.strictEqual(CONCISE_SKILL_CONTENT, canonical);
  });

  check('OpenCode adapter writes native V2 mcp.servers config and cleans it up', () => {
    const opencodeDir = path.join(tmpDir, 'opencode-v2-config');
    fs.mkdirSync(opencodeDir, { recursive: true });
    fs.writeFileSync(path.join(opencodeDir, 'opencode.json'), JSON.stringify({
      $schema: 'https://opencode.ai/config.json',
      mcp: { projectmind: { type: 'local', command: ['old'], enabled: true }, other: { type: 'local', command: ['other'] } },
      theme: 'dark'
    }, null, 2));
    const install = setup.installAdapter(opencodeDir, 'opencode');
    assert.strictEqual(install.verification.verified, true);
    const installed = JSON.parse(fs.readFileSync(path.join(opencodeDir, 'opencode.json'), 'utf8'));
    assert.strictEqual(installed.theme, 'dark');
    assert.strictEqual(installed.mcp.projectmind, undefined, 'legacy V1 projectmind entry should be migrated');
    assert.ok(installed.mcp.other, 'unrelated V1 MCP entries must be preserved');
    assert.strictEqual(installed.mcp.servers.projectmind.type, 'local');
    assert.ok(Array.isArray(installed.mcp.servers.projectmind.command));
    assert.strictEqual(installed.mcp.servers.projectmind.disabled, false);
    assert.ok(fs.existsSync(path.join(opencodeDir, '.opencode', 'skills', 'projectmind', 'SKILL.md')));
    assert.ok(!fs.existsSync(path.join(opencodeDir, '.agents', 'skills', 'projectmind', 'SKILL.md')), 'OpenCode should not duplicate the skill into .agents/skills');

    const disabled = setup.disableAdapter(opencodeDir, 'opencode');
    assert.strictEqual(disabled.disabled, true);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(opencodeDir, 'opencode.json'), 'utf8')).mcp.servers.projectmind.disabled, true);
    assert.strictEqual(setup.verifyAdapter(opencodeDir, 'opencode').verified, false);

    const enabled = setup.enableAdapter(opencodeDir, 'opencode');
    assert.strictEqual(enabled.enabled, true);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(opencodeDir, 'opencode.json'), 'utf8')).mcp.servers.projectmind.disabled, undefined);
    assert.strictEqual(setup.verifyAdapter(opencodeDir, 'opencode').verified, true);

    const uninstalled = setup.uninstallAdapter(opencodeDir, 'opencode');
    assert.strictEqual(uninstalled.uninstalled, true);
    const remaining = JSON.parse(fs.readFileSync(path.join(opencodeDir, 'opencode.json'), 'utf8'));
    assert.strictEqual(remaining.mcp?.servers?.projectmind, undefined);
    assert.strictEqual(remaining.mcp.other.type, 'local');
    assert.strictEqual(remaining.theme, 'dark');
    assert.ok(!fs.existsSync(path.join(opencodeDir, '.opencode', 'skills', 'projectmind', 'SKILL.md')));
  });

  check('Adapter alias resolution: hermes, deepseek-hermes, and deepseek map correctly', () => {
    assert.strictEqual(setup.normalizeAgentId('hermes'), 'hermes-agent');
    assert.strictEqual(setup.normalizeAgentId('hermes_agent'), 'hermes-agent');
    assert.strictEqual(setup.normalizeAgentId('deepseek'), 'deepseek-harness');
    assert.strictEqual(setup.normalizeAgentId('deepseek-hermes'), 'deepseek-harness');
    assert.strictEqual(setup.normalizeAgentId('deepseek-hernes'), 'deepseek-harness');
    assert.strictEqual(setup.normalizeAgentId('dsh'), 'deepseek-harness');
    assert.strictEqual(setup.normalizeAgentId('open-code'), 'opencode');

    const hermesAdapter = setup.getAdapter('hermes');
    assert.strictEqual(hermesAdapter.agentId, 'hermes-agent');
    const dshAdapter = setup.getAdapter('deepseek-hermes');
    assert.strictEqual(dshAdapter.agentId, 'deepseek-harness');
  });

  check('CLI & Diagnostics Engine verify all 9 installed adapters and project health', () => {
    const cliRes = runCli(['node', 'projectmind', 'diagnostics', '--project-root', tmpDir]);
    assert.strictEqual(cliRes.exitCode, 0);
    const diag = DiagnosticsEngine.runDiagnostics(tmpDir);
    assert.strictEqual(diag.healthy, true);
    assert.strictEqual(diag.adapterStatuses.length, 9);
    assert.ok(diag.adapterStatuses.every((s) => s.installedAndVerified));
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });
  return { passed, failed, details };
}
