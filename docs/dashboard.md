# The dashboard

`/fetch-inspector` is a Network tab for your Next.js **server**. It lists the last 50 server-side `fetch()` calls. The list refreshes once a second, and only when something changed.

Open it with the `#token=…` link printed in your terminal. The token stays in that tab, so a new tab needs the link again.

![Dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-warning.png)

## The list

| Column | Meaning |
| --- | --- |
| **#** | Request number since the dev server started |
| **Method** | Exactly as sent. A lowercase `patch` stays lowercase, with a warning. |
| **Status** | Colored by class (2xx green, 3xx teal, 4xx orange, 5xx red). `failed` means no response: DNS, connection refused, timeout, or an invalid URL. |
| **URL** | Host + path + query. A `⚠ n` badge means there are hints. |
| **From** | The file and line in your code that called `fetch` |
| **Time** | Time until the response headers arrived, or `⚡ cache` when Next.js answered from its cache |

**Filter:** type anything, e.g. `POST 500 api.github.com page.tsx`. Every word must match. The dropdown filters by status class or errors only.

**Keyboard:** `/` focuses the filter, `↑`/`↓` or `j`/`k` move through the list.

## Detail tabs

| Tab | Shows |
| --- | --- |
| **Overview** | Hints, URL, status, duration, called from, runtime, Next.js cache options, served from, and the cURL |
| **Request** | Request headers and body (JSON pretty-printed, form fields listed) |
| **Response** | Response headers and body |
| **cURL** | The command, with **Copy cURL** and **Copy redacted** |
| **fetch()** | The same request as a `fetch()` call |

![Response tab](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-response.png)

## Copy cURL vs Copy redacted

![cURL tab](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-curl.png)

- **Copy cURL** is the request **exactly as sent**: the real `Authorization`, cookies, API keys and body. Send it to your backend developer and they can reproduce the bug in one paste.
- **Copy redacted** is the same command with secrets replaced by `[REDACTED]`. Use it for GitHub issues, public channels and documentation.

If a body was bigger than `maxBodySize`, the cURL starts with a `# ⚠ … the body was cut` comment line. That way nobody replays half a body without knowing it.

## Hide secrets

Screen sharing? Click **Hide secrets** to mask tokens, cookies and passwords everywhere on screen. The choice is remembered in this browser.

![Hide secrets](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-hide-secrets.png)

## Pause / Resume

**Pause** stops *recording*. Your app keeps making requests normally; they just aren't captured. A yellow bar shows while paused, and the terminal prints `⏸ recording paused` / `▶ recording resumed`. The pause lasts until you resume or restart `next dev`.

![Paused](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-paused.png)

**Clear** empties the list.

## Export HAR

Two buttons, like Chrome DevTools:

- **Export HAR**: secrets masked. Safe to attach to an issue.
- **Export HAR (with secrets)**: real values, for your own use.

Drag a `.har` file into Chrome DevTools → Network to inspect it there, or open it in any HAR viewer.

## Dark mode

The dashboard follows your system theme.

![Dark mode](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-dark.png)
