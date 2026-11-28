# Releasing

## First release (once)

npm only lets a package that already exists use Trusted Publishing, so the first version is published from your machine:

```bash
git clone https://github.com/AhmedNnasser11/next-fetch-inspector.git
cd next-fetch-inspector
npm test
npm login                      # signs in through npmjs.com in your browser
npm publish --access public
```

Then connect GitHub Actions on npmjs.com: **next-fetch-inspector → Settings → Trusted Publisher → GitHub Actions**.

| Field | Value |
| --- | --- |
| Organization or user | `AhmedNnasser11` |
| Repository | `next-fetch-inspector` |
| Workflow filename | `publish.yml` |

## Every release after that

```bash
npm version patch      # or minor / major. Updates package.json and creates a git tag
git push --follow-tags
```

Then create a GitHub Release for the tag (**Releases → Draft a new release**). The [Publish to npm](./.github/workflows/publish.yml) workflow:

1. runs the tests
2. publishes with **provenance**, through OIDC

No npm token is stored anywhere. You can also run the workflow by hand from the **Actions** tab.

Remember to update `VERSION` in `src/core.js` and the `CHANGELOG.md`.
