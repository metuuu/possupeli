<p align="center">
  <img src="docs/logo.svg" width="120" height="120" alt="Possupeli">
</p>

<h1 align="center">Possupeli</h1>

<p align="center">
  Pass the Pigs with real physics, played against Claude in the browser.<br>
  <a href="https://example.com"><b>example.com</b></a>
</p>

---

Two plastic pigs are thrown with a rigid-body physics engine and scored from
the pose they come to rest in. Bank your turn before the pigs turn on you, and
reach 100 points before Claude does.

- Physics-driven throws with a pose distribution close to real pigs
- Synthesized sound: impact-driven hits and music that follows the turn
- Works on phones and desktops
- Watch mode and a statistics page with simulated games
- No build step for development and no runtime dependencies beyond the
  vendored three.js and cannon-es

The interface is in Finnish.

## Getting started

Requires Node.js 18 or newer. There is nothing to install.

```sh
npm run dev
```

Then open http://localhost:8080.

To build the site into `dist/`:

```sh
npm run build
```

## Documentation

- [Development](docs/development.md): commands, deploying, project layout
- [Physics](docs/physics.md): the pig collider and measured pose distribution
- [Rules](docs/rules.md): scoring and Claude's strategy

## Third-party software

- [three.js](https://threejs.org) r128, MIT
- [cannon-es](https://github.com/pmndrs/cannon-es) 0.20.0, MIT

Both are vendored in `src/vendor/`, with their licences in
`src/vendor/licenses/`.
