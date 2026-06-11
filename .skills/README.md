# cf-dns Skills

This folder contains skill markdown files for the cf-dns CLI project.

These are different from the Hermes Agent skills at `~/.hermes/skills/`. They are project-specific documentation that:

1. Helps new developers understand the codebase
2. Provides quick-reference for common tasks
3. Documents the architecture and design decisions
4. Lives with the code (versioned together)

## Skills in this folder

- **[cf-dns-usage.md](./cf-dns-usage.md)** — How to install and use the CLI
- **[cf-dns-dev.md](./cf-dns-dev.md)** — How to extend and contribute
- **[cf-dns-architecture.md](./cf-dns-architecture.md)** — Deep dive into the design

## When to add a new skill

Add a new skill file in this folder when:
- Onboarding a new team member would benefit from it
- A common task is non-obvious from the code
- The design rationale needs to be preserved across contributors
- Operations have a non-trivial runbook (debugging, recovery, etc.)

## Skill format

Each skill is a standalone markdown file. No required frontmatter — these are read by humans and AI assistants alike. Structure:

```markdown
# Title

Short description of what this skill covers.

## Section
Content...

## Section
Content...
```

Keep skills focused on one topic. Split into multiple files rather than creating one massive doc.
