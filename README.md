# Leo Lin portfolio

One repository, [leolin06/leolin06.github.io](https://github.com/leolin06/leolin06.github.io), holds the editable source on `main`. The site is built from `portfolio.json`, `assets/`, `src/` and `build.js`. GitHub Pages serves only the generated `dist/`. The unlisted [editor](https://leolin06.github.io/editor/) is available **after migration**. There is no write server on Pages.

## Review before switching Pages

Use an existing Node.js 22+ installation. The project has no package dependencies. From the extracted source folder run

```sh
npm test
npm run build
npm run dev
```

Open [the site](http://127.0.0.1:8080/) and [the local editor](http://127.0.0.1:8080/editor). If busy, set PORT to a free port. Keep the server on loopback. Stop it with Ctrl+C. Use a disposable copy for experimental saves. The local editor writes files in this folder and never contacts GitHub. Opening dist directly previews public pages only. Hosted sign-in is disabled on other origins.

Check content permissions, contact details and metadata before sharing. The reviewed source uses the published files from commit `14ee47f16fb2de90c8862461e25feadd7b63c4a1`. Any file pushed to a public branch or PR is public immediately, even when Pages does not serve it. Keep archives, credentials, private drafts and unneeded media outside Git.

## One-time migration for the repository owner

1. Record the existing Settings → Pages source, branch and folder and the current main commit for rollback. Keep any custom domain and HTTPS settings. Verify that the current main tree still contains only the prebuilt site. If it has moved, compare the changes and reconcile them with the source before proceeding.
2. Use the existing repository and its history. In a fresh clone use the commands below. Extract the reviewed ZIP **into the repository root** alongside the existing files, including the hidden .github folder. Use a clean copy without local test edits. The first change should add source files only. Keep every legacy root HTML, stylesheet, script, image, video, uploads folder and .nojekyll in place.

```sh
git clone https://github.com/leolin06/leolin06.github.io.git
cd leolin06.github.io
git switch -c portfolio-migration
git rev-parse HEAD
# Extract the source ZIP here.
npm test
npm run build
git add -- .gitattributes .gitignore .github/workflows/pages.yml README.md build.js dev.js package.json portfolio.json src test.js assets
git diff --cached --name-status
git diff --cached --stat
```

3. Compare staged files with your reviewed inventory. Check for unexpected changes, hidden files and unused media. Only when ready to share the source, commit and publish the migration branch using the owner's normal Git authentication that can add a workflow. The editor token is never used for this step.

```sh
git commit -m "Add portfolio source and verified Pages build"
git push -u origin portfolio-migration
```

4. Open a PR into main. Confirm the **Portfolio Pages** build passes. Migration-branch and PR runs only test and build. If Actions is disabled or restricted, the owner must first allow the reviewed workflow and its official actions. Review the actual ZIP and the PR diff before merging. Keep the old Pages source selected during validation.
5. After the build passes, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**, then merge the reviewed PR into main. Confirm the github-pages environment permits main. The main push runs the production deployment. If necessary run **Actions → Portfolio Pages → Run workflow → main**. The deployment job starts only after tests, build and artifact upload succeed. The transition is not guaranteed downtime-free. If Pages temporarily serves the branch root, source files there are public too.
6. Check the Actions deployment URL, the eight public pages, video playback, hover cards, navigation, and a direct visit and refresh at /editor and /editor/. Check one intended small edit after you set up access. Verify a single new commit on main, its Actions run and the public result before cleaning up.
7. After successful verification remove only the superseded static root files in a separate reviewed PR. Compare against `git ls-tree -r --name-only 14ee47f16fb2de90c8862461e25feadd7b63c4a1`. Preserve source, assets/, workflow and any domain configuration. Never automate a bulk deletion against a changed tree. Do not track dist.

**Rollback.** If validation fails, leave the old configuration and files intact. If the first deployment fails, restore the recorded Pages branch/folder while the old root files remain. If already cleaned up, revert that cleanup first. For later build failures the previous successful artifact normally remains live. Revert the specific faulty commit via a reviewed Git revert and let main rebuild. Do not rewind main or rerun a stale deployment.

## Hosted editing and access

- The path is unlinked and marked noindex. Anyone can discover it and read the public repository. GitHub authorizes every write. No Pages secret, OAuth client, application installation or personal token in Actions is required.
- After verifying the deployed code, the owner can create a **fine-grained personal access token** in GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens. Select resource owner **leolin06**, **Only select repositories** and **leolin06/leolin06.github.io** only. Choose a short expiration, **Contents → Read and write** and the required Metadata read access. Leave other permissions off, including Workflows, Actions, Pages and Administration. Do not use a classic token. Repository policies must permit this owner to commit directly to main. If reviews or signed commits are mandatory, keep the rule and use the local editor with PRs.
- Verify the exact HTTPS address **https://leolin06.github.io/editor/** in a trusted top-level tab. Never enter credentials on a preview, fork, framed page or unexpected prompt. Paste only into the GitHub connection dialog. Decline password saving, clear the clipboard and disconnect when finished. Disconnect clears the tab's token and requires reconnecting on the next save. Refresh, leaving the page or closing the tab ends the session. Revoke an exposed token at GitHub immediately.
- The app keeps the token in memory, clears the password input and sends it only as a Bearer authorization header to the fixed GitHub API. Requests omit cookies, reject redirects, use no referrer and disable caching. No app logs, storage, source files, query strings or commits receive it. Never paste it into content, a Git remote, terminal, chat or screenshots. Avoid sharing network captures or HAR files.
- Contents write can change **other files in this repository**. The browser cannot enforce path-scoped GitHub permissions. Anyone able to change the deployed scripts, a compromised same-origin application or service worker, extensions, developer tools, password managers, clipboard managers or a compromised device could capture secrets. Review code, workflow and dependency changes before deployment. Use an isolated trusted browser or the local workflow if the origin is shared with untrusted code.

## Editing, media and conflicts

Choose a page and select text or media. The existing controls include Edit, Copy, Cut, Paste, reorder, media layout, Crop & rotate, + Module, + Project, Top bar, Page options, undo/redo, Preview and Mobile. Edit hover changes the expanded gallery. A new summary photo is mirrored to hover. Deleting either copy leaves the other intact.

Save or Ctrl/⌘+S commits on the hosted editor. It loads portfolio.json from the exact main commit, checks media against a build manifest and reads changed files and crop originals from GitHub. A save checks main, stages binary blobs and UTF-8 JSON in a tree based on that commit, creates one child commit, rechecks main and requests a non-forced fast-forward. No other branch or workflow file is updated. The commit triggers Actions with the editor user's GitHub identity. A successful commit precedes deployment. Check Actions for the result and allow for Pages caching.

- JPG, PNG, GIF, WebP, AVIF, MP4, MOV and WebM are supported up to 40 MiB per file. The local server limits each complete request to 180 MiB. Large saves need memory and bandwidth for Base64 and may hit API limits. Media signatures are checked, without full decoding or malware scanning. Browser codec support varies.
- Only referenced staged files are uploaded. Reset original needs the full source for a crop. Including it exposes uncropped pixels and metadata in the repository, even when the build omits it from dist. The hosted editor warns before uploading a new original used only for reset. Pre-crop and remove sensitive metadata **before selecting files**. Failed saves can leave unreferenced Git objects. Never submit private media, even as a trial.
- Removing content does not purge files from the repository or its history. Review obsolete files separately while checking all pages, both galleries, posters, image links, inline drawings and photo.original. Public builds copy only rendered references and the favicon. Local multipart saves validate files together and rename JSON last. A crash can leave unused local files. Avoid simultaneous external file edits during a local save.
- IndexedDB recovery drafts contain portfolio text and media on this device, without the token. Matching-version drafts can be restored on reopening. Old versions are not automatically applied. Clear site data when retiring a device, after saving work.
- On conflict keep the tab open, use **Open latest** in a new tab, compare and reapply the intended changes. Never refresh away unsaved work. No automatic merge or force push is attempted. Do not allow main to be force-reset or deleted during editing. A non-forced update rejects a competing forward commit, but GitHub's REST endpoint has no exact old-SHA condition for an administrative rewind.
- A 401 indicates a rejected or expired token. For 403/404 check the selected repository, Contents permission, organization approval, branch rules and rate limits. For 409/422 check recent commits and branch policy. Reduce oversized uploads or use local Git. After a network timeout on the last update, check main and Actions before retrying. If a commit exists and deployment fails, fix or revert that commit.

## Subsequent Codex or local changes

Start from a fresh checkout of **leolin06/leolin06.github.io** at current main. Fetch and fast-forward first. Work on a short-lived branch, edit the same portfolio.json, src/, assets/ or build files and use the local server for review. Run `npm test` and `npm run build`. Stage only intended paths, review the diff and open a PR. Fetch again before merging and reconcile intervening hosted edits explicitly. Preserve current JSON and media changes. Merging to main triggers the same Pages workflow. Reopen the hosted editor after a merge.

The build job has read-only contents access. Only the main deployment job gets Pages write and OIDC permissions. The pinned official actions should be reviewed periodically. Unit and integration tests use local fixtures and simulated GitHub calls. They do not verify live access or deployment.
