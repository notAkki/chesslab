# what’sthisposition

Personal chess review workspace. Import a Chess.com or Lichess game, paste a PGN, or analyse a position from a FEN, board setup, or screenshot. Stockfish searches in the browser.

## Run locally

Requires Node.js 22.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Game history and puzzle progress are saved in the browser. See [deployment and sharing](docs/DEPLOY.md) for running your own hosted instance.

## Source and credits

This GPL-3.0-or-later fork is based on [what’sthisposition by Ayushman Chaudhuri](https://github.com/acunli/whatsthisposition). See [Credits](src/app/credits/page.tsx), the [license](LICENSE), and [how the review works](docs/HOW-IT-WORKS.md).
