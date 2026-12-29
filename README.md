# ChronoChess 5D — Step 1 Starter (Environment & Hello WASM)

Browser-based 5D Multiverse Chess powered by **Rust + WebAssembly (WASM)** and **Next.js**.

## Setup in Firebase Studio (Project IDX)

1. Upload/extract this folder into a blank Firebase Studio workspace and click **Rebuild Environment** when prompted for `.idx/dev.nix`.
2. Open the terminal (`Ctrl + ~`) and run:

```bash
# 1. Initialize Rust toolchain & WASM target (once)
rustup default stable
rustup target add wasm32-unknown-unknown

# 2. Install Next.js dependencies
npm install --prefix web

# 3. Compile the Rust 5D engine to WebAssembly
wasm-pack build engine --target web --out-dir ../web/wasm
rm -f web/wasm/.gitignore

# 4. Run the local dev server
npm run dev --prefix web
```

## Deploy to Vercel

1. Commit all files (including `web/wasm/`) and push to GitHub.
2. Import the repository in Vercel, set **Root Directory** to `web`, and click **Deploy**.
