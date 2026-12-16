// Made-up notes for the screenshots: no real people, projects or data.

export const LAUNCH_PLAN = `# Launch plan

Ship the **beta** to the first testers by *Friday*. Notes from the [kickoff call](https://example.com/kickoff) are below.

## This week

- [x] Freeze the API
- [x] Write the migration guide
- [ ] Record the demo video
- [ ] Send the beta invites

## Owners

| Area    | Owner | Status      |
| ------- | ----- | ----------- |
| Backend | Maya  | Done        |
| Docs    | Leo   | In review   |
| Launch  | Sam   | Not started |

> Keep the changelog short: what changed, and why it matters.
`;

export const RETRY = `/** Retries \`task\` with exponential backoff, up to \`attempts\` times. */
export async function retry<T>(task: () => Promise<T>, attempts = 5): Promise<T> {
  let delay = 200;
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

const user = await retry(() => fetch('/api/me').then((res) => res.json()));
console.log(\`Signed in as \${user.name}\`);
`;

/** Folders and the notes imported into each, in the order they are imported. */
export const FOLDERS: readonly { readonly name: string; readonly notes: Readonly<Record<string, string>> }[] = [
  {
    name: 'Snippets',
    notes: {
      'deploy.sh': '#!/bin/sh\nset -eu\npnpm build\nrsync -az dist/ web:/srv/app\n',
      'retry.ts': RETRY,
      'queries.sql': 'SELECT name, count(*) AS notes\nFROM folders\nGROUP BY name\nORDER BY notes DESC;\n',
    },
  },
  {
    name: 'Personal',
    notes: {
      'groceries.md': '# Groceries\n\n- [ ] Oat milk\n- [x] Coffee beans\n- [ ] Lemons\n',
      'book-notes.md': '# Book notes\n\n> Make it work, make it right, make it fast.\n',
    },
  },
  {
    name: 'Work',
    notes: {
      'retro-notes.md': '# Sprint retro\n\n- Fewer meetings on Fridays\n- Pair on the flaky tests\n',
      'launch-plan.md': LAUNCH_PLAN,
    },
  },
];
