# 08 · Google Cloud setup guide

This guide sets up the Stackopolis backend on Google Cloud (GCP) and teaches the pieces as you go. It replaces the earlier Supabase plan. You run the commands yourself; Terraform does the repetitive part, and every step says what it does and how to check it worked.

The code lives in `infra/` (Terraform, Firebase Hosting config), `.github/workflows/deploy.yml` (automatic deploys) and `services/api/` (the server).

Contents: [1. The pieces](#1-the-pieces-in-plain-words) · [2. Cost](#2-what-it-costs) · [3. Prerequisites](#3-prerequisites) · [4. First-time setup](#4-first-time-setup) · [5. Automatic deploys](#5-automatic-deploys-with-github-actions) · [6. Day-2 tasks](#6-day-2-tasks) · [7. Troubleshooting](#7-troubleshooting)

## 1. The pieces, in plain words

The picture: the app (browser or phone) signs in with **Firebase Auth** and gets a signed ID token. It calls the **API on Cloud Run** with that token. The API checks the token, reads and writes **Cloud SQL**, and reads its passwords from **Secret Manager**. **Cloud Scheduler** pokes the API once a week for the league. **GitHub Actions** builds and ships new versions.

| Piece | City metaphor | What it is and why we use it |
|---|---|---|
| **Project** | The plot of land | Everything you create lives in one project. It has an id (like `stackopolis-prod-123`), a number, and a billing link. Deleting the project deletes everything in it. |
| **Billing account** | The utility bill | A project must be linked to one before paid services work. Always set a budget alert (section 2). |
| **IAM** | The keycards | IAM (Identity and Access Management) answers "who may do what to which thing". A **role** is a bundle of permissions. You grant a role to a **member** (a person or a service account) on a resource. Least privilege means giving only what is needed. |
| **Service account** | A robot employee's keycard | An identity for a program, not a person. We make three: `api` (the running server), `scheduler` (Cloud Scheduler's call), `deployer` (GitHub Actions). If one leaks, the damage is limited to what that one may do. |
| **Region** | Which city the building is in | `us-central1` by default. Put Cloud Run, Cloud SQL and the registry in the same region: faster, and no cross-region traffic charge. It is hard to move later. Pick a region close to your users if they are elsewhere. |
| **Cloud Run** | A shop that opens when a customer arrives | Runs a container and gives it an HTTPS URL. Scales to zero when idle (you pay nothing), and starts more copies under load (we cap it with `max_instances`). A **service** answers web requests (`stackopolis-api`). A **job** runs once and exits (`stackopolis-migrate`). Each deploy makes a new immutable **revision**; you can send traffic back to an old one. |
| **Cloud SQL** | The records office | Managed PostgreSQL: Google patches it, backs it up and restarts it. Only the API talks to it; the app never does. |
| **Secret Manager** | The safe | Stores passwords and API keys, versioned, with access control per secret. Cloud Run injects them as environment variables at start. |
| **Artifact Registry** | The warehouse for ready-made boxes | Private storage for container images. GitHub Actions pushes an image tagged with the commit id; Cloud Run pulls it. |
| **Cloud Scheduler** | The alarm clock | Managed cron. Calls `POST /jobs/league-weekly` every Monday 12:30 UTC with a Google-signed token. |
| **Firebase Auth** | The ID desk | Handles sign-in: anonymous guests, and email links ("magic links"). Guests can later link an email and keep the same user id. Issues the ID token the API verifies. |
| **Firebase Hosting** | The billboard | Serves the static web app from a CDN with free HTTPS. |
| **Workload Identity Federation (WIF)** | A visitor badge issued on proof of employment | Lets GitHub Actions act as the `deployer` service account without any password file. GitHub signs a short-lived token saying "this is repo X, branch main"; Google checks it against our rules and hands back short-lived access. No JSON key exists to leak or rotate. |

### Choices you should know about

- **Cloud SQL network.** The database has a public IP but **no authorized networks**, so no one on the internet can connect. Cloud Run uses the built-in Cloud SQL connector: IAM-checked (`roles/cloudsql.client`), encrypted, over a Unix socket at `/cloudsql/...`. Trade-off: the instance still has a public address, and the password is the second lock. The stricter way (private IP) needs a VPC, private service access and a VPC connector or direct egress, which is more to learn and a bit more cost. For a hobby project this is the standard simple choice. The setting `ssl_mode = ENCRYPTED_ONLY` rejects unencrypted connections.
- **Cloud Run is open to the internet.** The app in a browser cannot sign a Google token, so Cloud Run must accept anonymous requests. Security moves into the code: every route except `/healthz` checks the Firebase ID token, and `/jobs/*` checks Google's token from the scheduler account. The `scheduler` invoker grant is kept anyway, so the job still works if you ever close the service.
- **Plain Firebase Auth, not Identity Platform.** Identity Platform is the paid upgrade; its Terraform resources would silently upgrade the project. So the Anonymous and Email-link providers are switched on by hand in the console (step 4.8).
- **Terraform does not deploy new versions.** It creates the service with a placeholder image and then ignores the image field. GitHub Actions (or you, by hand) deploys images. Otherwise each `terraform apply` would roll back your latest deploy.
- **Secrets you add by hand** never pass through Terraform state. Terraform only makes the empty secret.

## 2. What it costs

Rough monthly cost for a hobby load (check the current price pages; these are estimates, in USD):

| Item | Estimate |
|---|---|
| Cloud SQL `db-f1-micro`, always on, 10 GB SSD, 7 daily backups | about 9 to 12. This is nearly the whole bill. |
| Cloud Run (scale to zero, small traffic) | 0 (inside the free tier) |
| Artifact Registry (a few hundred MB) | 0 to 0.1 |
| Secret Manager (4 secrets) | under 0.5 |
| Cloud Scheduler (1 job; 3 free) | 0 |
| Firebase Auth (anonymous, email link) | 0 |
| Firebase Hosting (small site) | 0 (inside the free quota) |
| GitHub Actions | 0 (public repo) or free minutes |
| **Total** | **about 10 to 13 per month** |

The database runs all day, so it costs money even if nobody plays. To save during a break, stop it: `gcloud sql instances patch stackopolis-db --activation-policy=NEVER` (storage and backups still bill; set `ALWAYS` to start again).

### Add a budget alert (do this first)

A budget alert emails you when spending passes a limit. It does not stop spending, but it catches mistakes early.

```bash
gcloud billing accounts list                       # note the ACCOUNT_ID
gcloud billing budgets create \
  --billing-account=ACCOUNT_ID \
  --display-name="Stackopolis monthly" \
  --budget-amount=20USD \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=0.9 \
  --threshold-rule=percent=1.0
```

Check: Console, Billing, Budgets & alerts shows the budget. Alert emails go to billing admins.

## 3. Prerequisites

- A Google account and a billing method (a card). New accounts may get free credit.
- **gcloud CLI**: https://cloud.google.com/sdk/docs/install . Check: `gcloud --version`.
- **Terraform 1.6 or newer**: https://developer.hashicorp.com/terraform/install . Check: `terraform version`.
- **Firebase CLI** (only for deploying the web app by hand): `npm install -g firebase-tools`. Check: `firebase --version`.
- **Docker** (for the first image build by hand). On an Apple Silicon Mac the image must be built for Intel/AMD: add `--platform linux/amd64`.
- **Node 22 and pnpm**, as for the rest of the repo.
- A **GitHub repository** for the code (needed for section 5; also used in Terraform).

Log in twice. They are separate logins:

```bash
gcloud auth login                       # for gcloud commands
gcloud auth application-default login   # for Terraform (it reads these "application default credentials")
```

Check: `gcloud auth list` shows your account; the second command prints a credentials file path.

## 4. First-time setup

Pick names once and reuse them. In your shell:

```bash
export PROJECT_ID=stackopolis-yourname      # globally unique, lowercase, 6 to 30 chars
export REGION=us-central1
export GITHUB_REPO=your-user/stackopolis    # owner/name
```

### 4.1 Create the project and link billing

```bash
gcloud projects create "$PROJECT_ID" --name="Stackopolis"
gcloud billing accounts list
gcloud billing projects link "$PROJECT_ID" --billing-account=ACCOUNT_ID
gcloud config set project "$PROJECT_ID"
```

What it does: makes the empty plot and attaches the utility bill. Check: `gcloud billing projects describe "$PROJECT_ID"` shows `billingEnabled: true`.

### 4.2 Bootstrap the state bucket

Terraform remembers what it built in a **state file**. We keep it in a Cloud Storage bucket (so it is safe, versioned and not on one laptop). The bucket must exist before Terraform runs, so a small script makes it:

```bash
PROJECT_ID="$PROJECT_ID" REGION="$REGION" infra/bootstrap/bootstrap.sh
```

What it does: enables the two APIs Terraform needs to enable all the others, creates `gs://$PROJECT_ID-tfstate` with versioning, uniform access and public access blocked. Check: `gcloud storage buckets describe gs://$PROJECT_ID-tfstate --format="value(versioning.enabled)"` prints `True`.

### 4.3 Terraform: init, plan, apply

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars     # edit: project_id, github_repo
terraform init -backend-config="bucket=${PROJECT_ID}-tfstate"
terraform plan
terraform apply
```

- `init` downloads the Google provider and connects to the state bucket. Check: ends with "Terraform has been successfully initialized".
- `plan` lists what would be created, changing nothing. Read it. It should say about 50 to add.
- `apply` does it (type `yes`). It takes 10 to 15 minutes; Cloud SQL is the slow part.

Check: `terraform output` prints the service URL, connection name, Firebase config, WIF provider and so on. Keep that terminal handy.

If the first apply fails with "API not enabled" right after enabling it, wait a minute and run `terraform apply` again; it continues where it stopped.

At this point Cloud Run runs Google's "hello" placeholder image.

### 4.4 Add secret values by hand

Skip any you do not have yet. `db-password` is already filled in by Terraform.

```bash
printf '%s' 'sk-ant-...' | gcloud secrets versions add anthropic-api-key --data-file=-
printf '%s' 'whsec_...'  | gcloud secrets versions add stripe-webhook-secret --data-file=-
printf '%s' '...'        | gcloud secrets versions add revenuecat-webhook-secret --data-file=-
```

What it does: adds version 1 of the secret. `printf '%s'` avoids a trailing newline. Check: `gcloud secrets versions list anthropic-api-key` shows one enabled version.

A secret only reaches the server when its name is listed in `enabled_optional_secrets` in `terraform.tfvars`. Listing a name with no value would make the deploy fail, which is why this is a separate switch. After adding a value:

```hcl
enabled_optional_secrets = ["ANTHROPIC_API_KEY"]
```

then `terraform apply` again. Check: Console, Cloud Run, `stackopolis-api`, Revisions, Variables and secrets shows `ANTHROPIC_API_KEY` from a secret.

### 4.5 First image build and deploy by hand

Doing it once by hand shows you exactly what the pipeline will do later. From the repo root:

```bash
REGISTRY=$(terraform -chdir=infra/terraform output -raw registry_path)
gcloud auth configure-docker "${REGION}-docker.pkg.dev"
IMAGE="$REGISTRY/api:manual-1"
docker build --platform linux/amd64 -f services/api/Dockerfile -t "$IMAGE" .
docker push "$IMAGE"
```

What it does: builds the container from the repo root, then uploads it to Artifact Registry. Check: `gcloud artifacts docker images list "$REGISTRY"` lists it.

### 4.6 Run migrations, then deploy

```bash
gcloud run jobs update stackopolis-migrate --image "$IMAGE" --region "$REGION"
gcloud run jobs execute stackopolis-migrate --region "$REGION" --wait

gcloud run deploy stackopolis-api --image "$IMAGE" --region "$REGION"
```

What it does: the job applies the SQL files in `db/migrations/` that have not run yet (recorded in the `schema_migrations` table) and exits; then the service switches to the new image. Check: the job command ends with "Execution ... has successfully completed". If it fails, read its log (section 6.1).

Order matters: migrate first, then deploy, so the new code never meets an old schema. Write migrations so the old code still works against the new schema.

### 4.7 Smoke test

```bash
URL=$(terraform -chdir=infra/terraform output -raw service_url)
curl -i "$URL/healthz"                     # expect 200 {"ok":true}
curl -i "$URL/league"                      # expect 401: no token, so the server refuses
```

Check: the first prints `200`; the second proves routes are protected. The first request after idle takes a few seconds (cold start).

### 4.8 Turn on sign-in methods (console)

1. Open https://console.firebase.google.com and pick your project (Terraform already added Firebase to it).
2. Build, Authentication, "Get started".
3. Sign-in method tab: enable **Anonymous**. Enable **Email/Password**, then switch on **Email link (passwordless sign-in)** inside it. (Email link is a mode of the Email/Password provider. You do not need to use passwords.)
4. Settings tab, Authorized domains: add your Hosting domain `<hosting_site_id>.web.app` (see `terraform output web_url`). Email links fail with "unauthorized domain" without this. `localhost` is there already for local tests.

Check: the Sign-in method tab lists both as Enabled. If it offers "Upgrade to Identity Platform", do not click it.

### 4.9 Configure the app

```bash
terraform -chdir=infra/terraform output -json firebase_web_config
terraform -chdir=infra/terraform output -raw service_url
```

Put the values in `apps/app/.env.local` for local runs against the real backend:

```
EXPO_PUBLIC_API_URL=https://stackopolis-api-<number>.us-central1.run.app
EXPO_PUBLIC_FIREBASE_API_KEY=...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=...
EXPO_PUBLIC_FIREBASE_PROJECT_ID=...
EXPO_PUBLIC_FIREBASE_APP_ID=...
```

These are public by design (they end up in the app bundle). Do not set `EXPO_PUBLIC_AUTH_FAKE`. Also tighten the API key in Console, APIs & Services, Credentials: restrict it to your Hosting domain (HTTP referrers) once the web app works.

### 4.10 Deploy the web app by hand

```bash
pnpm --filter @stackopolis/app build:web          # writes apps/app/dist
cp infra/firebase/.firebaserc.example infra/firebase/.firebaserc   # edit the three placeholders
cd infra/firebase
firebase login
firebase deploy --only hosting
```

What it does: uploads `apps/app/dist` to the Hosting site. `infra/firebase/firebase.json` rewrites every path to `/index.html` (the app has its own router) and sets long cache headers on hashed files (`/_expo/static/**`, `/assets/**`) but `no-cache` on `index.html`, so a new release shows up at once. `.firebaserc` maps the name `web` in `firebase.json` to your real site id; it is git-ignored.

Check: open `terraform output -raw web_url`; start as a guest; play a level; confirm the data syncs (rows appear in the database, see 6.2).

## 5. Automatic deploys with GitHub Actions

`.github/workflows/deploy.yml` does, on each push to `main` (or "Run workflow" by hand): log in to Google through WIF, build and push the image tagged with the commit id, run the migrate job and wait, deploy the service, check `/healthz`, then build and deploy the web app.

Set these in GitHub, repository Settings, Secrets and variables, Actions, **Variables** tab (none are secret; there are no secrets at all):

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | your project id |
| `GCP_REGION` | `us-central1` |
| `WIF_PROVIDER` | `terraform output -raw wif_provider` |
| `DEPLOYER_SA` | `terraform output -raw deployer_service_account` |
| `FIREBASE_SITE_ID` | `terraform output -raw hosting_site_id` |
| `EXPO_PUBLIC_API_URL` | `terraform output -raw service_url` |
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._APP_ID` | from `terraform output firebase_web_config` |

Or with the GitHub CLI: `gh variable set GCP_PROJECT_ID --body "$PROJECT_ID"`.

Check: push a small change to `main`; the Actions tab shows "Deploy" going green; `curl $URL/healthz` still works; the Cloud Run revision list has a new revision named after the deploy.

How the trust works: Terraform created a WIF pool and provider that accept only tokens whose repository equals `github_repo` and branch equals `github_branch` (`main`). That token may impersonate only the `deployer` account, which can push to the one registry, deploy that one service, run that one job, and publish Hosting. A fork or another repo cannot deploy.

The deploy workflow does not run tests. Enable branch protection on `main` with the CI workflow as a required check, so only tested code reaches `main`.

## 6. Day-2 tasks

### 6.1 Read logs

```bash
gcloud run services logs read stackopolis-api --region "$REGION" --limit 50
gcloud run services logs tail stackopolis-api --region "$REGION"      # live (may ask to install a component)
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="stackopolis-migrate"' --limit 30
```

Or Console, Cloud Run, the service, Logs. Check: you see lines from the request you just made.

### 6.2 Connect to the database (Cloud SQL Auth Proxy)

The database accepts no direct connections. The Auth Proxy is a small program that opens an encrypted, IAM-checked tunnel from your laptop. Install it: https://cloud.google.com/sql/docs/postgres/sql-proxy .

```bash
CONN=$(terraform -chdir=infra/terraform output -raw cloud_sql_connection_name)
cloud-sql-proxy "$CONN" --port 5433 &
PGPASSWORD=$(gcloud secrets versions access latest --secret=db-password) \
  psql -h 127.0.0.1 -p 5433 -U stackopolis-api -d stackopolis -c '\dt'
```

What it does: the proxy listens on local port 5433; `psql` talks to it. You need `roles/cloudsql.client` on your own account (a project owner has it). Check: `\dt` lists tables including `schema_migrations`. Stop the proxy when done (`kill %1`).

### 6.3 Rotate a secret

Add a new version, then restart so the service reads it (secrets are read at instance start, because we use `latest`):

```bash
printf '%s' 'NEW_VALUE' | gcloud secrets versions add anthropic-api-key --data-file=-
gcloud run services update stackopolis-api --region "$REGION" --update-labels rotated=$(date +%s)
gcloud secrets versions disable 1 --secret=anthropic-api-key      # after you confirm the new one works
```

Check: the new revision serves requests; the old version shows "Disabled".

To rotate the database password: `terraform apply -replace=random_password.db`. This changes the Cloud SQL user, adds a new `db-password` version and then you restart the service as above (the migrate job picks it up on its next run). Expect a short window of failed requests.

### 6.4 Roll back

If a deploy breaks things, send traffic to the previous revision (instant, no rebuild):

```bash
gcloud run revisions list --service stackopolis-api --region "$REGION"
gcloud run services update-traffic stackopolis-api --region "$REGION" --to-revisions REVISION_NAME=100
```

Check: `curl $URL/healthz` and the app work. To go forward again: `--to-latest`. Rolling back code does not undo migrations; that is why migrations must stay backward compatible. For a bad database change, restore from backup or point-in-time recovery: Console, SQL, `stackopolis-db`, Backups (or `gcloud sql instances clone` with `--point-in-time`) to a new instance, then compare.

### 6.5 Change infrastructure

Edit the `.tf` files or `terraform.tfvars`, then `terraform plan` and `terraform apply`. Read the plan; a line starting with `-/+` means destroy and recreate, which for the database would lose data (deletion protection blocks it by design).

### 6.6 Tear everything down

Option A, remove only this stack (keeps the project):

```bash
cd infra/terraform
# 1. allow deletion: set deletion_protection = false in terraform.tfvars
terraform apply            # applies the flag change only
terraform destroy
```

Option B, delete the whole project (simplest, removes everything including the state bucket): `gcloud projects delete "$PROJECT_ID"`. It can be restored for 30 days.

Notes: the WIF pool and provider names stay reserved for 30 days after deletion, so recreating with the same ids needs a different `workload_identity_pool_id` or an undelete. Secrets, the Cloud SQL instance name (reuse blocked for up to a week) behave similarly. Check: `gcloud projects describe "$PROJECT_ID"` shows `DELETE_REQUESTED`.

## 7. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `terraform init` says bucket not found or 403 | Wrong `-backend-config` bucket name, or `gcloud auth application-default login` not done. |
| Apply error: "API has not been used in project ... or it is disabled" | The API was enabled seconds ago. Wait a minute, apply again. |
| Apply error `Error 403 ... billing` or quota project | Billing not linked (4.1), or you need `gcloud auth application-default set-quota-project $PROJECT_ID`. |
| Apply error on Cloud SQL "instance name ... was used recently" | Names are reserved for a while after deletion. Change the `name` in `sql.tf`. |
| Apply error setting `allUsers` invoker ("One or more users named in the policy do not belong to a permitted customer") | Your organization has domain restricted sharing. Ask an org admin to allow it for this project, or put the API behind an authenticated front (bigger change). |
| Cloud Run revision fails to start: "container failed to start and listen on PORT" | The placeholder or your image is not listening on 8080 or crashes on boot. Read the logs (6.1). Check `/healthz` exists. |
| Revision fails: "Secret ... was not found" or "has no versions" | You listed a secret in `enabled_optional_secrets` with no value. Add a version (4.4) or remove it from the list. |
| Revision fails: "Permission denied on secret" | The `api` service account lacks `secretAccessor`. Run `terraform apply`. |
| API logs: "password authentication failed" | `db-password` changed without the Cloud SQL user, or you edited the user by hand. `terraform apply -replace=google_sql_user.api`. |
| API logs: "connect ENOENT /cloudsql/..." | The Cloud SQL volume is missing from this revision, or `DB_HOST` does not start with `/cloudsql/`. Check the revision's "Cloud SQL connections" in the console. |
| Migrate job fails | Read its logs (6.1). A SQL error stops the run. Fix the SQL and run the job again (files already recorded in `schema_migrations` are skipped). |
| 401 on every call from the app | Wrong `EXPO_PUBLIC_FIREBASE_PROJECT_ID` (must equal the server's `FIREBASE_PROJECT_ID`), user not signed in, or the clock is wrong. |
| CORS error in the browser | `allowed_origin` does not match the site's origin. Default is `https://<site>.web.app`; set `allowed_origin` for a custom domain and apply. |
| Email link says unauthorized domain | Add the Hosting domain in Firebase Authentication, Settings, Authorized domains (4.8). |
| Auth: `CONFIGURATION_NOT_FOUND` | Authentication was never initialized: click "Get started" in the console (4.8). |
| Deleting a user fails with a permission error | The `api` account needs `roles/firebaseauth.admin` (granted in `iam.tf`); check `terraform apply` ran. |
| GitHub Action: "Unable to acquire impersonated credentials" or "failed to generate Google Cloud access token" | `WIF_PROVIDER` or `DEPLOYER_SA` variable wrong; the repo name or branch differs from `github_repo` / `github_branch`; or the workflow lacks `id-token: write`. The full provider name looks like `projects/NUMBER/locations/global/workloadIdentityPools/github/providers/github`. |
| GitHub Action: "denied: Permission ... artifactregistry" | Wrong region in `GCP_REGION` (must match the registry), or `terraform apply` has not run since the deployer was added. |
| Firebase deploy: "Failed to get Firebase project" / 403 | The `FIREBASE_SITE_ID` or project is wrong, or the deployer lacks `firebasehosting.admin` (apply Terraform again). |
| Scheduler job shows `PERMISSION_DENIED` or 401/403 | The server rejected the token: `JOB_AUDIENCE` must equal the service URL exactly and `SCHEDULER_SA_EMAIL` the scheduler account. Test by hand: Console, Cloud Scheduler, "Force run", then read the API logs. |
| Terraform wants to change the image on every plan | It should not: the image is in `ignore_changes`. If you changed `lifecycle`, restore it. |
| "Quota exceeded" for Cloud Run or Cloud SQL | New projects have low quotas; request an increase in Console, IAM and Admin, Quotas. |

Useful habits: `terraform plan` before every apply; look at Console, Logs Explorer when something fails; and `gcloud config list` to confirm which project you are acting on before running anything destructive.
