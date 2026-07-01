# HN Keyboard Boost

Minimal keyboard navigation for Hacker News.

HN Keyboard Boost adds lightweight shortcuts to `news.ycombinator.com` for moving through stories and comments, opening links, collapsing comment threads, and showing an in-page shortcut reference.

## Shortcuts

| Key | Action |
| --- | --- |
| `j` / `k` | Next / previous visible item |
| Item shortcuts | Catch up after mouse scroll before acting |
| `h` / `l` | Parent / first child comment |
| `J` / `K` | Next / previous sibling comment |
| `[` / `]` | Previous / next top-level thread |
| `1`...`9` | Jump to item number |
| `Enter` | Jump immediately |
| `Esc` | Cancel number jump |
| `x` | HN-native collapse / reveal |
| `n` / `b` | Next / previous link in comment |
| `o` / `O` / `p` | Open selected comment link (or story link) / open in new tab / open in private tab |
| `c` / `.` | Comments |
| `r` | Reply |
| `v` | Upvote |
| `m` | More / next page |
| `u` | HN home |
| `g` / `G` | First / last item |
| `?` | Toggle help |
| `` ` `` | Enable / disable |

## Privacy

The extension only runs on `https://news.ycombinator.com/*`.

It does not collect, store, transmit, sell, or share user data. It does not use remote code. All JavaScript is packaged with the extension.

## Build

Requires Node.js.

```sh
npm run package
```

Outputs are written to `dist/`:

- `dist/hn-keyboard-boost-firefox-0.1.2.zip`
- `dist/hn-keyboard-boost-chrome-0.1.2.zip`
- `dist/safari/`

## Local Development

For Chrome, load the unpacked extension from:

```text
dist/chrome
```

For Firefox, load the temporary add-on from:

```text
dist/firefox/manifest.json
```

## License

MIT
