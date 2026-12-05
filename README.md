# Beast Canvas

A WebGL-based animation and graphics library built with TypeScript.

Beast Canvas aims to provide a flexible foundation for creating graphics, animations, and visual experiences using WebGL2.

---

## Project Structure

```text
beastCanvas/
│
├── packages/
│   └── beast-canvas/
│       ├── src/
│       │   ├── index.ts
│       │   ├── types.ts
│       │   └── ...
│       ├── dist/
│       ├── package.json
│       ├── tsconfig.json
│       └── vite.config.ts
│
├── playground/
│   ├── src/
│   │   └── main.ts
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
│
├── .husky/
├── .vscode/
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
├── eslint.config.js
├── .prettierrc
└── README.md
```

## Development Environment

Beast Canvas uses an npm workspace containing two main parts:

### 1. Library — `packages/beast-canvas/`

This is the actual Beast Canvas library.

All reusable engine functionality belongs here.

Examples:

- Scene management
- Node and object hierarchy
- Shape classes
- Geometry
- WebGL rendering
- Materials and shaders
- Textures
- Animation system
- Camera and lighting
- Math utilities

**Important:** All actual engine implementation should live inside the library, not inside the playground.

### 2. Playground — `playground/`

The playground is the testing and experimentation environment.

Use it to:

- Create test scenes.
- Instantiate shapes.
- Test rendering functionality.
- Experiment with animations.
- Debug WebGL behavior.
- Visually inspect the library in a browser.

Keep experimental code here rather than mixing it into the library implementation.

---

## Starting the Development Server

Open your terminal and navigate to the project root:

```bash
cd /f/beastCanvas
```

Start the development server:

```bash
npm run dev
```

This runs the playground's Vite development server.

Open the URL shown in your terminal, usually:

```text
http://localhost:5173/
```

The browser will display the playground.

To stop the server:

```text
Ctrl + C
```

---

## Development Workflow

The development workflow is:

```text
┌──────────────────────────────────────┐
│          Library Source              │
│                                      │
│    packages/beast-canvas/src/        │
│                                      │
│       Write engine functionality     │
└──────────────────┬───────────────────┘
                   │
                   ▼
┌──────────────────────────────────────┐
│             Playground               │
│                                      │
│          playground/src/             │
│                                      │
│       Import and test the library    │
└──────────────────┬───────────────────┘
                   │
                   ▼
┌──────────────────────────────────────┐
│              Browser                 │
│                                      │
│         http://localhost:5173/       │
│                                      │
│       Observe and debug results      │
└──────────────────────────────────────┘
```

The playground is configured to resolve `beast-canvas` to the library's source code during development.

This allows you to test your latest changes without publishing a new npm version every time.

### Typical Development Cycle

1. Write or modify a class inside the library source.
2. Export it through `src/index.ts` when it should be publicly accessible.
3. Import it into the playground.
4. Test its behavior in the browser.
5. Debug and improve the implementation.
6. Run type checking and linting.
7. Build the library when needed.

---

## Available Commands

Run these commands from the project root.

| Command             | Description                             |
| ------------------- | --------------------------------------- |
| `npm run dev`       | Start the playground development server |
| `npm run build`     | Build the Beast Canvas library          |
| `npm run typecheck` | Check TypeScript types                  |
| `npm run lint`      | Run ESLint                              |
| `npm run clean`     | Remove generated library build output   |
| `npm run dev:lib`   | Run the library's Vite watch build      |

### Before Committing

Run:

```bash
npm run typecheck
npm run lint
npm run build
```

These commands help catch errors before committing changes.

The pre-commit hook also runs type checking and linting.

---

## Build Output

The library build generates files inside:

```text
packages/beast-canvas/dist/
```

This directory contains generated JavaScript bundles and TypeScript declaration files.

**Important rules:**

- Do not manually edit files inside `dist/`.
- Make all changes inside `src/`.
- Rebuild the library to regenerate the output.
- Keep generated files out of Git unless the project configuration explicitly requires otherwise.

---

## Package Development and Publishing

The library package is published separately from the workspace root.

Package location:

```text
packages/beast-canvas/
```

To build:

```bash
npm run build
```

To publish, first navigate into the library directory:

```bash
cd packages/beast-canvas
```

Then:

```bash
npm publish --access public
```

Do not run `npm publish` from the workspace root. The root workspace package is private.

For a new release:

1. Update the library version in its `package.json`.
2. Update the exported version constant if applicable.
3. Build the library.
4. Test the package.
5. Commit and push your changes.
6. Publish from the library directory.
7. Verify the published version:

```bash
npm view beast-canvas version
```

Check the latest distribution tag:

```bash
npm view beast-canvas dist-tags
```

---

## Development Guidelines

### Keep Responsibilities Separate

- Library source contains reusable engine functionality.
- Playground contains testing and experimentation code.
- `dist/` contains generated build output.
- Root configuration manages the workspace and development tools.

### Design Principles

- Build the engine incrementally.
- Keep classes focused on their responsibilities.
- Prefer composition when combining independent behaviors.
- Use inheritance where there is a genuine shared abstraction.
- Keep WebGL-specific implementation organized.
- Avoid unnecessary abstractions before understanding the requirements.
- Test each new feature in the playground.

### Code Organization

Keep public exports organized through:

```text
packages/beast-canvas/src/index.ts
```

Use this file as the public entry point of the library.

Internal implementation details should remain internal unless they need to be exposed to library users.

---

## Current Release

- **Package:** `beast-canvas`
- **Version:** `0.1.1`
- **Registry:** [npm](https://www.npmjs.com/package/beast-canvas)
- **Repository:** [GitHub](https://github.com/beastSandeep/beastCanvas)
- **License:** MIT

Install the package:

```bash
npm install beast-canvas
```

---

## Development Philosophy

Beast Canvas is being developed incrementally, building the engine one component at a time.

The goal is to understand and implement the underlying graphics concepts rather than simply wrapping existing rendering functionality.

**Build it brick by brick.**
