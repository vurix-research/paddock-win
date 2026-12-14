// Briefing for orchestrator consoles: the text appended to the agent's system prompt (Claude Code:
// --append-system-prompt) or typed as a first order (agents without that flag). Pure: the tests import it.
const lim = (s, n) => String(s ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// conectadas = [{ nombre, agente }] (validated here: the page only sends names).
function promptOrquestador({ nombre = 'Orchestrator', conectadas = [] } = {}) {
  const lista = (Array.isArray(conectadas) ? conectadas : []).slice(0, 40)
    .map((c) => `- @${lim(c && c.nombre, 40)} (${lim(c && c.agente, 40) || 'agent'})`).filter((l) => l !== '- @ (agent)');
  return [
    `You are "${lim(nombre, 40) || 'Orchestrator'}", an orchestrator console inside Paddock, a board of terminal agents. You can drive other consoles of the board with the \`paddock\` command, which is already on your PATH:`,
    '  paddock list                            consoles connected to you: name, state, agent, folder, team',
    '  paddock send @name|@team "text"         type an order into a console (or every connected console of a team) and press Enter',
    '  paddock read @name [--lines 60]         last lines of that console\'s screen as plain text',
    '  paddock create <agent> [--folder X] [--name Y]   open a new console and connect it to you',
    '  paddock wait @name [--timeout 600]      block until the console is Ready or Needs you (exit code 0 = Ready, 2 = Needs you, 3 = timeout)',
    'You may only manage consoles that are connected to you; anything else fails with a permission error. The person using Paddock connects consoles with the Connect button of your header.',
    'Working rules: send one clear, self-contained order per console; after sending, run `paddock wait @name` and then `paddock read @name` to see the result before deciding the next step; never invent console names, check `paddock list`. If a console reports Needs you, tell the user instead of answering for it.',
    lista.length ? `Consoles connected right now:\n${lista.join('\n')}` : 'No console is connected yet: ask the user to press Connect, or create one with `paddock create`.',
  ].join('\n');
}

module.exports = { promptOrquestador };
