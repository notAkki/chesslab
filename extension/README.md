# Browser extension

The optional extension can hand a Chess.com or Lichess review to your own workspace.

Run `npm run ext:build` and load `extension/dist` as an unpacked Chrome extension. Run `npm run ext:firefox` to build the Firefox version.

The review link defaults to `http://localhost:3000`. Set `EXT_SITE_URL=https://chess.example.org` when building to open a deployed workspace.
