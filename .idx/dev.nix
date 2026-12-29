{ pkgs, ... }: {
  channel = "stable-24.05";
  packages = [
    pkgs.nodejs_20
    pkgs.rustup
    pkgs.wasm-pack
    pkgs.lld
    pkgs.pkg-config
    pkgs.openssl
  ];
  idx = {
    extensions = [
      "rust-lang.rust-analyzer"
      "bradlc.vscode-tailwindcss"
    ];
    previews = {
      enable = true;
      previews = {
        web = {
          command = ["npm" "run" "dev" "--prefix" "web" "--" "--port" "$PORT" "--webpack"];
          manager = "web";
        };
      };
    };
  };
}
