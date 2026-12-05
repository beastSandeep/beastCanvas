# Beast Canvas

A WebGL-based animation and graphics library built with TypeScript.

**Beast Canvas** aims to make GPU-accelerated graphics and animation easier to create through a developer-friendly API.

## Installation

```bash
npm install beast-canvas
```

## Usage

```ts
import { Person } from "beast-canvas";

const person = new Person("Sandeep");

console.log(person.greet());
```

## Features

- TypeScript support
- WebGL2-based rendering (in development)
- GPU-accelerated graphics (planned)
- Animation tools (planned)
- Extensible architecture

## Development

Clone the repository:

```bash
git clone https://github.com/beastSandeep/beastCanvas.git
```

Install dependencies:

```bash
npm install
```

Build the library:

```bash
npm run build -w beast-canvas
```

## License

MIT License. See [LICENSE](./LICENSE).
