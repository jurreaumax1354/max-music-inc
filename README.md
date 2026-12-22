<!-- coderabbit-ai-generated:v1 -->

# MAX MUSIC INC.

Independent repository for the MAX MUSIC INC. music streaming commission. The current WP003 foundation is a loopback-only development service with no external dependencies, customer data or music. The repository has no published history yet.

## Run locally

Use Node.js 24. From the repository root:

```sh
NODE_ENV=development npm start
npm test
```

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:869d3eb4b2340e41eb92fac1cfb2af6c24f52f22afb3d42f0482acb2ec5b5d43 -->

`npm run build` prepares the canonical listener and Studio in `.platform-build/public`. Run `npm run build:demo` only for historical WP020. The Worker requires a separately qualified private PLATFORM backend. For local evaluation follow docs/institution.md.

<!-- /coderabbit-ai-generated:v1 -->

The local entry point is `http://127.0.0.1:3000/`. `GET /healthz` checks process response; `GET /readyz` reports readiness of the local foundation only. Override `PORT` with an available local port if needed. The runtime refuses production mode and shuts down on SIGINT or SIGTERM.

## Ownership and next gate

The [GitHub repository](https://github.com/jurreaumax1354/max-music-inc) exists as an empty public repository under a personal account. Confirm the authorized namespace and visibility before initializing or publishing it. Establish separate listener identity, workload identity, databases, assets, secrets, audit storage and release approval. MAX providers require evidence and an explicit scoped interface. There is no dependency on MAX-PORTAL, Portal-OS1 or MAX customer data.

Continue with synthetic catalog and rights fixtures while obtaining the governance decision and the authorized MAX service evidence. Cloud accounts, production workloads, licenses and payment flows are separate decisions. See [the foundation record](docs/foundation.md) for the verified local baseline and gates.