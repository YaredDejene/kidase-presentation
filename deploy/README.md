# Deploying the server (web + api)

Target: single-node k3s on Hetzner behind Cloudflare, manifests in `k8s/` (Kustomize). `k8s/bootstrap/` holds the Namespace, the ClusterIssuer and the deployer identity; it is applied once by hand with the admin kubeconfig and never by CI. Background and first-time provisioning: `.claude/plans/deployment-plan.md`.

## Release

1. Merge to `main` through a pull request (the `main` ruleset requires green CI).
2. In that PR, run `scripts/bump-version.sh X.Y.Z` (root, desktop, Tauri and Cargo versions). The API and web images are tagged from the release tag and do not read these files.
3. Publish a GitHub Release with tag `vX.Y.Z`. `deploy.yml` builds `kidase-api` and `kidase-web`, pushes them to GHCR tagged `X.Y.Z`, `<12-char sha>` and `latest`, and applies `k8s/` with the SHA tag. `release.yml` ships the desktop installers from the same event.
4. Watch the repo's Deployments page (environment `production`). `rollout status` fails the job if a pod does not become ready within 120 s.

## Rollback

Fast, no build, back to the previous ReplicaSet of each Deployment:
```sh
kubectl -n kidase rollout undo deployment/kidase-api
kubectl -n kidase rollout undo deployment/kidase-web
```
Exact, redeploy an image that already exists in GHCR (any release tag or SHA tag):
```sh
gh workflow run deploy.yml -f tag=<release-tag-or-sha> -f skip_build=true
```
Or run the "Deploy (server)" workflow from the Actions tab with "skip_build" ticked.

## Secrets

The API reads its secrets from the `kidase-api` Secret (`MONGODB_URI`, `MONGODB_DB`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). In production the API refuses to start if any of the first, third or fifth is missing or still a development default, so a typo in the Secret shows up as a failed rollout, not a running pod with a known password.

Create or rotate it from an env file kept in a password manager (never in the repo):
```sh
JWT_SECRET=$(openssl rand -base64 48)
ADMIN_PASSWORD=$(openssl rand -base64 24)
kubectl -n kidase create secret generic kidase-api \
  --from-literal=MONGODB_URI='mongodb+srv://...' --from-literal=MONGODB_DB=kidase \
  --from-literal=JWT_SECRET="$JWT_SECRET" --from-literal=ADMIN_EMAIL=... --from-literal=ADMIN_PASSWORD="$ADMIN_PASSWORD" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n kidase rollout restart deployment/kidase-api
```
Rotating `JWT_SECRET` signs every admin and church session out, which is the point.

### Password reset emails

Churches that forget their password get a link by email through [Resend](https://resend.com). To switch it on:
1. Add `kidase.org` as a domain in Resend, copy the DNS records it shows into Cloudflare, and wait until it is verified.
2. Create an API key with sending access only, and add `RESEND_API_KEY` to the Secret above. `EMAIL_FROM` (default `Kidase <noreply@kidase.org>`) and `SITE_URL` (default `https://kidase.org`) are optional.

Without the key everything else works, and reset links can be made by hand under Admin, Churches.

Church accounts are in the `churches` and `church_usage` collections, which `.kidase` backups leave out on purpose. Back those up with Atlas.

## Cloudflare cache rule for slides

Slide addresses carry the content version and the release (`&v=<version>.<sha>`), so an address never changes its content and Cloudflare can keep it. A publish or a release changes the addresses, which means the cache never needs purging. Create the rule once, in the dashboard of kidase.org:

1. Caching, Cache Rules, Create rule. Name: `Slides`.
2. Custom filter expression, Edit expression, and paste:
   ```
   (starts_with(http.request.uri.path, "/api/v1/presentations/") and http.request.uri.query contains "v=")
   ```
   Keep the slash at the end of the path. Without it the rule also matches the presentation list, which has to reach the server to announce a new version.
3. Eligible for cache. Edge TTL: use the cache-control header if present, bypass cache if not. Browser TTL: respect origin.
4. Deploy. Then open kidase.org twice in private windows: the second time, the `render` requests in the browser's network tab show `cf-cache-status: HIT`.

## Deployer identity for GitHub Actions

`KUBE_CONFIG` (GitHub environment `production`) should be a kubeconfig for the namespace-scoped `github-deployer` ServiceAccount, not the cluster-admin config from the node. One-time setup on the server:
```sh
kubectl apply -k deploy/k8s/bootstrap
TOKEN=$(kubectl -n kidase get secret github-deployer-token -o jsonpath='{.data.token}' | base64 -d)
CA=$(kubectl -n kidase get secret github-deployer-token -o jsonpath='{.data.ca\.crt}')
cat <<KC
apiVersion: v1
kind: Config
clusters: [{ name: k3s, cluster: { server: https://<server-public-ip>:6443, certificate-authority-data: $CA } }]
users: [{ name: github-deployer, user: { token: $TOKEN } }]
contexts: [{ name: deploy, context: { cluster: k3s, user: github-deployer, namespace: kidase } }]
current-context: deploy
KC
```
Paste the output into the `KUBE_CONFIG` secret of the `production` environment. Verify from a laptop with that file: `kubectl get deploy` works, `kubectl get nodes` is forbidden.
